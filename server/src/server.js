import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import cors from 'cors';
import express from 'express';
import jwt from 'jsonwebtoken';
import mysql from 'mysql2/promise';
import multer from 'multer';

const uploadDirectory = path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads');
fs.mkdirSync(uploadDirectory, { recursive: true });

const app = express();
const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'db_jalan_berlubang',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

const statuses = ['dilaporkan', 'diverifikasi', 'dalam_perbaikan', 'selesai', 'ditolak'];
const severities = ['ringan', 'sedang', 'berat'];
const rolesAllowedToUpdate = ['petugas', 'admin'];
const statusLabels = {
  dilaporkan: 'Baru dilaporkan',
  diverifikasi: 'Terverifikasi',
  dalam_perbaikan: 'Dalam perbaikan',
  selesai: 'Selesai',
  ditolak: 'Ditolak',
};

app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '1mb' }));
app.use('/uploads', express.static(uploadDirectory));

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, uploadDirectory),
  filename: (_req, file, callback) => {
    const extension = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
    }[file.mimetype];
    callback(null, `${crypto.randomUUID()}${extension}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 3 },
  fileFilter: (_req, file, callback) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      callback(Object.assign(new Error('Foto harus berformat JPG, PNG, atau WebP.'), { status: 400 }));
      return;
    }
    callback(null, true);
  },
});

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function createToken(user) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET belum dikonfigurasi.');
  return jwt.sign({ id: user.id_pengguna, role: user.peran }, secret, { expiresIn: '7d' });
}

function requireAuth(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
  try {
    req.auth = jwt.verify(token, process.env.JWT_SECRET);
    return next();
  } catch {
    return res.status(401).json({ error: 'Sesi tidak valid atau sudah berakhir.' });
  }
}

function requireStaff(req, res, next) {
  if (!rolesAllowedToUpdate.includes(req.auth.role)) {
    return res.status(403).json({ error: 'Hanya petugas atau admin yang dapat mengubah status.' });
  }
  return next();
}

function requireAdmin(req, res, next) {
  if (req.auth.role !== 'admin') {
    return res.status(403).json({ error: 'Hanya admin yang dapat menambahkan foto sesudah.' });
  }
  return next();
}

function numeric(value, name, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw Object.assign(new Error(`${name} tidak valid.`), { status: 400 });
  }
  return parsed;
}

function reportSelect(extraColumns = '') {
  return `
    SELECT l.id_laporan AS id, l.alamat_deskripsi AS address, l.keparahan AS severity,
      l.diameter_cm AS diameterCm, l.kedalaman_cm AS depthCm, l.catatan AS note,
      l.status AS status, l.jumlah_konfirmasi AS confirmations,
      l.created_at AS createdAt, l.updated_at AS updatedAt,
      ST_Longitude(l.lokasi) AS longitude, ST_Latitude(l.lokasi) AS latitude,
      p.id_pengguna AS reporterId, p.nama AS reporter, r.nama_jalan AS road, k.nama_kecamatan AS district,
      f.path_foto AS photoPath${extraColumns ? `, ${extraColumns}` : ''}
    FROM laporan_lubang l
    JOIN pengguna p ON p.id_pengguna = l.id_pelapor
    LEFT JOIN ruas_jalan r ON r.id_ruas = l.id_ruas
    LEFT JOIN kecamatan k ON k.id_kecamatan = l.id_kecamatan
    LEFT JOIN (
      SELECT id_laporan, MIN(path_foto) AS path_foto
      FROM foto_lubang WHERE jenis = 'sebelum' GROUP BY id_laporan
    ) f ON f.id_laporan = l.id_laporan`;
}

function shapeReport(row) {
  return {
    ...row,
    longitude: Number(row.longitude),
    latitude: Number(row.latitude),
    diameterCm: row.diameterCm === null ? null : Number(row.diameterCm),
    depthCm: row.depthCm === null ? null : Number(row.depthCm),
    photoUrl: row.photoPath ? `/uploads/${path.basename(row.photoPath)}` : null,
    photoPath: undefined,
  };
}

app.get('/api/health', asyncRoute(async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'ok', database: 'connected' });
}));

app.post('/api/auth/register', asyncRoute(async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (name.length < 2 || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) {
    return res.status(400).json({ error: 'Nama, email, atau kata sandi (minimal 8 karakter) tidak valid.' });
  }
  const passwordHash = await bcrypt.hash(password, 12);
  try {
    const [result] = await pool.execute(
      "INSERT INTO pengguna (nama, email, password_hash, peran) VALUES (?, ?, ?, 'warga')",
      [name, email, passwordHash],
    );
    const user = { id_pengguna: result.insertId, nama: name, email, peran: 'warga' };
    return res.status(201).json({ token: createToken(user), user: userPayload(user) });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Email sudah terdaftar.' });
    throw error;
  }
}));

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const [[user]] = await pool.execute(
    'SELECT id_pengguna, nama, email, password_hash, peran FROM pengguna WHERE email = ?',
    [email],
  );
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    return res.status(401).json({ error: 'Email atau kata sandi salah.' });
  }
  return res.json({ token: createToken(user), user: userPayload(user) });
}));

app.get('/api/auth/me', requireAuth, asyncRoute(async (req, res) => {
  const [[user]] = await pool.execute(
    'SELECT id_pengguna, nama, email, peran FROM pengguna WHERE id_pengguna = ?',
    [req.auth.id],
  );
  if (!user) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
  return res.json({ user: userPayload(user) });
}));

app.get('/api/notifications', requireAuth, asyncRoute(async (req, res) => {
  const [notifications] = await pool.execute(
    `SELECT n.id_notifikasi AS id, n.id_laporan AS reportId, n.status_baru AS status,
       n.pesan AS message, n.dibaca_at AS readAt, n.dibuat_at AS createdAt,
       l.alamat_deskripsi AS address, r.nama_jalan AS road
     FROM notifikasi n
     JOIN laporan_lubang l ON l.id_laporan = n.id_laporan
     LEFT JOIN ruas_jalan r ON r.id_ruas = l.id_ruas
     WHERE n.id_pengguna = ?
     ORDER BY n.dibuat_at DESC
     LIMIT 50`,
    [req.auth.id],
  );
  const [[{ unreadCount }]] = await pool.execute(
    'SELECT COUNT(*) AS unreadCount FROM notifikasi WHERE id_pengguna = ? AND dibaca_at IS NULL',
    [req.auth.id],
  );
  res.json({ notifications, unreadCount: Number(unreadCount) });
}));

app.patch('/api/notifications/read', requireAuth, asyncRoute(async (req, res) => {
  const [result] = await pool.execute(
    'UPDATE notifikasi SET dibaca_at = CURRENT_TIMESTAMP WHERE id_pengguna = ? AND dibaca_at IS NULL',
    [req.auth.id],
  );
  res.json({ readCount: result.affectedRows });
}));

app.patch('/api/notifications/:id/read', requireAuth, asyncRoute(async (req, res) => {
  const [result] = await pool.execute(
    `UPDATE notifikasi SET dibaca_at = CURRENT_TIMESTAMP
     WHERE id_notifikasi = ? AND id_pengguna = ? AND dibaca_at IS NULL`,
    [req.params.id, req.auth.id],
  );
  if (!result.affectedRows) {
    const [[notification]] = await pool.execute(
      'SELECT id_notifikasi FROM notifikasi WHERE id_notifikasi = ? AND id_pengguna = ?',
      [req.params.id, req.auth.id],
    );
    if (!notification) return res.status(404).json({ error: 'Notifikasi tidak ditemukan.' });
  }
  res.json({ read: true });
}));

function userPayload(user) {
  return { id: user.id_pengguna, name: user.nama, email: user.email, role: user.peran };
}

app.get('/api/meta', asyncRoute(async (_req, res) => {
  const [districts] = await pool.query('SELECT id_kecamatan AS id, nama_kecamatan AS name FROM kecamatan ORDER BY nama_kecamatan');
  const [roads] = await pool.query('SELECT id_ruas AS id, nama_jalan AS name, id_kecamatan AS districtId FROM ruas_jalan ORDER BY nama_jalan');
  res.json({ districts, roads });
}));

app.get('/api/reports', asyncRoute(async (req, res) => {
  const conditions = [];
  const params = [];
  if (req.query.status && statuses.includes(req.query.status)) {
    conditions.push('l.status = ?');
    params.push(req.query.status);
  }
  if (req.query.severity && severities.includes(req.query.severity)) {
    conditions.push('l.keparahan = ?');
    params.push(req.query.severity);
  }
  if (req.query.q) {
    conditions.push('(l.alamat_deskripsi LIKE ? OR r.nama_jalan LIKE ? OR k.nama_kecamatan LIKE ?)');
    const term = `%${String(req.query.q).slice(0, 100)}%`;
    params.push(term, term, term);
  }
  const sql = `${reportSelect()} ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
    ORDER BY FIELD(l.keparahan, 'berat', 'sedang', 'ringan'),
      l.jumlah_konfirmasi DESC,
      FIELD(l.status, 'dilaporkan', 'diverifikasi', 'dalam_perbaikan', 'selesai', 'ditolak'),
      l.created_at DESC LIMIT 300`;
  const [rows] = await pool.execute(sql, params);
  res.json({ reports: rows.map(shapeReport) });
}));

app.get('/api/reports/nearby', asyncRoute(async (req, res) => {
  const latitude = numeric(req.query.lat, 'Latitude', -90, 90);
  const longitude = numeric(req.query.lng, 'Longitude', -180, 180);
  const radius = numeric(req.query.radius || 500, 'Radius', 50, 5000);
  const point = `POINT(${longitude} ${latitude})`;
  const [rows] = await pool.execute(
    `${reportSelect("ST_Distance_Sphere(l.lokasi, ST_GeomFromText(?, 4326, 'axis-order=long-lat')) AS distanceM")}
     WHERE ST_Distance_Sphere(l.lokasi, ST_GeomFromText(?, 4326, 'axis-order=long-lat')) <= ?
     ORDER BY distanceM ASC LIMIT 100`,
    [point, point, radius],
  );
  res.json({ radiusM: radius, reports: rows.map((row) => ({ ...shapeReport(row), distanceM: Math.round(Number(row.distanceM)) })) });
}));

app.get('/api/reports/mine', requireAuth, asyncRoute(async (req, res) => {
  const [rows] = await pool.execute(
    `${reportSelect()}
     WHERE l.id_pelapor = ?
     ORDER BY l.created_at DESC
     LIMIT 300`,
    [req.auth.id],
  );
  res.json({ reports: rows.map(shapeReport) });
}));

app.get('/api/reports/:id', asyncRoute(async (req, res) => {
  const [[row]] = await pool.execute(`${reportSelect()} WHERE l.id_laporan = ?`, [req.params.id]);
  if (!row) return res.status(404).json({ error: 'Laporan tidak ditemukan.' });
  const [photos] = await pool.execute(
    "SELECT id_foto AS id, CONCAT('/uploads/', SUBSTRING_INDEX(path_foto, '/', -1)) AS url, jenis AS type, uploaded_at AS uploadedAt FROM foto_lubang WHERE id_laporan = ? ORDER BY uploaded_at",
    [req.params.id],
  );
  const [history] = await pool.execute(
    `SELECT h.status_lama AS previousStatus, h.status_baru AS status, h.keterangan AS note,
       h.waktu AS changedAt, p.nama AS actor
     FROM riwayat_status h LEFT JOIN pengguna p ON p.id_pengguna = h.id_petugas
     WHERE h.id_laporan = ? ORDER BY h.waktu DESC`,
    [req.params.id],
  );
  res.json({ report: { ...shapeReport(row), photos, history } });
}));

app.post('/api/reports', requireAuth, upload.array('photos', 3), asyncRoute(async (req, res) => {
  const latitude = numeric(req.body.latitude, 'Latitude', -90, 90);
  const longitude = numeric(req.body.longitude, 'Longitude', -180, 180);
  const severity = String(req.body.severity || '');
  if (!severities.includes(severity)) throw Object.assign(new Error('Tingkat keparahan tidak valid.'), { status: 400 });
  if (!req.files?.length) return res.status(400).json({ error: 'Sertakan minimal satu foto kondisi jalan.' });
  const diameter = req.body.diameterCm ? numeric(req.body.diameterCm, 'Diameter', 0.1, 9999) : null;
  const depth = req.body.depthCm ? numeric(req.body.depthCm, 'Kedalaman', 0.1, 999) : null;
  const roadId = req.body.roadId ? numeric(req.body.roadId, 'Ruas jalan', 1, Number.MAX_SAFE_INTEGER) : null;
  const districtId = numeric(req.body.districtId, 'Kecamatan', 1, Number.MAX_SAFE_INTEGER);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    if (roadId) {
      const [[road]] = await connection.execute('SELECT id_kecamatan FROM ruas_jalan WHERE id_ruas = ?', [roadId]);
      if (!road || (road.id_kecamatan && Number(road.id_kecamatan) !== districtId)) {
        throw Object.assign(new Error('Ruas jalan tidak ditemukan pada kecamatan yang dipilih.'), { status: 400 });
      }
    }
    const [result] = await connection.execute(
      `INSERT INTO laporan_lubang
        (id_pelapor, id_ruas, id_kecamatan, lokasi, alamat_deskripsi, keparahan,
         diameter_cm, kedalaman_cm, catatan)
       VALUES (?, ?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'), ?, ?, ?, ?, ?)`,
      [
        req.auth.id,
        roadId,
        districtId,
        `POINT(${longitude} ${latitude})`,
        String(req.body.address || '').trim().slice(0, 255) || null,
        severity,
        diameter,
        depth,
        String(req.body.note || '').trim().slice(0, 5000) || null,
      ],
    );
    for (const file of req.files || []) {
      await connection.execute(
        "INSERT INTO foto_lubang (id_laporan, path_foto, jenis) VALUES (?, ?, 'sebelum')",
        [result.insertId, file.filename],
      );
    }
    await connection.commit();
    const [[row]] = await pool.execute(`${reportSelect()} WHERE l.id_laporan = ?`, [result.insertId]);
    res.status(201).json({ report: { ...shapeReport(row), photos: (req.files || []).map((file) => ({ url: `/uploads/${file.filename}`, type: 'sebelum' })) } });
  } catch (error) {
    await connection.rollback();
    for (const file of req.files || []) fs.rmSync(file.path, { force: true });
    throw error;
  } finally {
    connection.release();
  }
}));

app.post('/api/reports/:id/photos/after', requireAuth, requireAdmin, upload.array('photos', 3), asyncRoute(async (req, res) => {
  if (!req.files?.length) return res.status(400).json({ error: 'Sertakan minimal satu foto sesudah perbaikan.' });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[report]] = await connection.execute(
      'SELECT status FROM laporan_lubang WHERE id_laporan = ? FOR UPDATE',
      [req.params.id],
    );
    if (!report) throw Object.assign(new Error('Laporan tidak ditemukan.'), { status: 404 });
    if (report.status !== 'selesai') {
      throw Object.assign(new Error('Foto sesudah hanya dapat ditambahkan setelah laporan selesai.'), { status: 409 });
    }
    const [[{ photoCount }]] = await connection.execute(
      "SELECT COUNT(*) AS photoCount FROM foto_lubang WHERE id_laporan = ? AND jenis = 'sesudah'",
      [req.params.id],
    );
    if (Number(photoCount) + req.files.length > 3) {
      throw Object.assign(new Error('Maksimal 3 foto sesudah perbaikan untuk setiap laporan.'), { status: 400 });
    }
    for (const file of req.files) {
      await connection.execute(
        "INSERT INTO foto_lubang (id_laporan, path_foto, jenis) VALUES (?, ?, 'sesudah')",
        [req.params.id, file.filename],
      );
    }
    await connection.commit();
    res.status(201).json({
      photos: req.files.map((file) => ({ url: `/uploads/${file.filename}`, type: 'sesudah' })),
    });
  } catch (error) {
    await connection.rollback();
    for (const file of req.files || []) fs.rmSync(file.path, { force: true });
    throw error;
  } finally {
    connection.release();
  }
}));

app.post('/api/reports/:id/confirm', requireAuth, asyncRoute(async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[report]] = await connection.execute(
      'SELECT id_pelapor FROM laporan_lubang WHERE id_laporan = ? FOR UPDATE',
      [req.params.id],
    );
    if (!report) {
      await connection.rollback();
      return res.status(404).json({ error: 'Laporan tidak ditemukan.' });
    }
    if (Number(report.id_pelapor) === Number(req.auth.id)) {
      await connection.rollback();
      return res.status(403).json({ error: 'Anda tidak dapat mengonfirmasi laporan sendiri.' });
    }
    await connection.execute(
      'INSERT INTO konfirmasi_lubang (id_laporan, id_pengguna) VALUES (?, ?)',
      [req.params.id, req.auth.id],
    );
    await connection.commit();
    return res.json({ confirmed: true });
  } catch (error) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Anda sudah mengonfirmasi laporan ini.' });
    if (error.code === 'ER_NO_REFERENCED_ROW_2') return res.status(404).json({ error: 'Laporan tidak ditemukan.' });
    throw error;
  } finally {
    connection.release();
  }
}));

app.patch('/api/reports/:id/status', requireAuth, requireStaff, asyncRoute(async (req, res) => {
  const { status } = req.body;
  if (!statuses.includes(status)) return res.status(400).json({ error: 'Status perbaikan tidak valid.' });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[current]] = await connection.execute(
      'SELECT status, id_pelapor FROM laporan_lubang WHERE id_laporan = ? FOR UPDATE',
      [req.params.id],
    );
    if (!current) {
      await connection.rollback();
      return res.status(404).json({ error: 'Laporan tidak ditemukan.' });
    }
    if (current.status !== status) {
      await connection.execute('SET @kiteberlubang_actor_id = ?', [req.auth.id]);
      await connection.execute('UPDATE laporan_lubang SET status = ? WHERE id_laporan = ?', [status, req.params.id]);
      await connection.query('SET @kiteberlubang_actor_id = NULL');
      if (Number(current.id_pelapor) !== Number(req.auth.id)) {
        await connection.execute(
          `INSERT INTO notifikasi (id_pengguna, id_laporan, status_baru, pesan)
           VALUES (?, ?, ?, ?)`,
          [
            current.id_pelapor,
            req.params.id,
            status,
            `Status laporan Anda berubah menjadi ${statusLabels[status]}.`,
          ],
        );
      }
    }
    await connection.commit();
    res.json({ status });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    await connection.query('SET @kiteberlubang_actor_id = NULL');
    connection.release();
  }
}));

app.get('/api/stats', asyncRoute(async (_req, res) => {
  const [summaryRows] = await pool.query(
    `SELECT COUNT(*) AS total,
       SUM(status IN ('dilaporkan','diverifikasi','dalam_perbaikan')) AS active,
       SUM(status = 'selesai') AS resolved,
       SUM(keparahan = 'berat' AND status NOT IN ('selesai','ditolak')) AS urgent
     FROM laporan_lubang`,
  );
  const [districtRows] = await pool.query(
    `SELECT k.id_kecamatan AS id, k.nama_kecamatan AS name,
       COUNT(l.id_laporan) AS total,
       COALESCE(SUM(l.status NOT IN ('selesai','ditolak')), 0) AS active
     FROM kecamatan k LEFT JOIN laporan_lubang l ON l.id_kecamatan = k.id_kecamatan
     GROUP BY k.id_kecamatan ORDER BY total DESC, k.nama_kecamatan`,
  );
  const [roadRows] = await pool.query(
    `SELECT r.id_ruas AS id, r.nama_jalan AS name,
       COUNT(l.id_laporan) AS total,
       COALESCE(SUM(l.status NOT IN ('selesai','ditolak')), 0) AS active
     FROM ruas_jalan r LEFT JOIN laporan_lubang l ON l.id_ruas = r.id_ruas
     GROUP BY r.id_ruas ORDER BY active DESC, total DESC LIMIT 10`,
  );
  const summary = Object.fromEntries(
    Object.entries(summaryRows[0]).map(([key, value]) => [key, Number(value || 0)]),
  );
  res.json({ summary, districts: districtRows, roads: roadRows });
}));

app.use((error, req, res, _next) => {
  for (const file of req.files || []) fs.rmSync(file.path, { force: true });
  if (error instanceof multer.MulterError) {
    const message = error.code === 'LIMIT_FILE_SIZE' ? 'Ukuran foto maksimal 5 MB.' : 'Jumlah foto maksimal 3.';
    return res.status(400).json({ error: message });
  }
  if (error.status) return res.status(error.status).json({ error: error.message });
  if (error.code === 'ER_NO_SUCH_TABLE' || error.code === 'ECONNREFUSED' || error.code === 'ER_BAD_DB_ERROR') {
    console.error('Database tidak siap:', error.message);
    return res.status(503).json({ error: 'Database belum siap. Jalankan schema.sql dan seed sesuai README.' });
  }
  console.error('API error:', error);
  return res.status(500).json({ error: error.message || 'Terjadi kesalahan pada server.' });
});

const port = Number(process.env.PORT || 4000);
app.listen(port, () => {
  console.log(`KiteBerlubang API aktif di http://localhost:${port}`);
});

process.on('SIGINT', async () => {
  await pool.end();
  process.exit(0);
});
