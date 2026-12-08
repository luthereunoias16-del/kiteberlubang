import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mysql from 'mysql2/promise';

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'db_jalan_berlubang',
  waitForConnections: true,
  connectionLimit: 5,
});

const districts = [
  'Bukit Intan',
  'Gabek',
  'Gerunggang',
  'Girimaya',
  'Pangkal Balam',
  'Rangkui',
  'Taman Sari',
];

const demoUsers = [
  ['Admin Demo', 'admin@kiteberlubang.local', 'admin'],
  ['Petugas Demo', 'petugas@kiteberlubang.local', 'petugas'],
  ['Warga Demo', 'warga@kiteberlubang.local', 'warga'],
];

const roads = [
  ['Jl. Jenderal Sudirman', 'kota', 'Rangkui', 'LINESTRING(106.1120 -2.1280,106.1150 -2.1310,106.1180 -2.1340)'],
  ['Jl. Ahmad Yani', 'kota', 'Girimaya', 'LINESTRING(106.1100 -2.1230,106.1130 -2.1250,106.1160 -2.1270)'],
  ['Jl. Bukit Merapin', 'kota', 'Gerunggang', 'LINESTRING(106.1200 -2.1180,106.1230 -2.1200,106.1260 -2.1220)'],
  ['Jl. Masjid Jamik', 'kota', 'Bukit Intan', 'LINESTRING(106.0970 -2.1210,106.1000 -2.1230,106.1030 -2.1250)'],
  ['Jl. Soekarno', 'provinsi', 'Gabek', 'LINESTRING(106.0820 -2.1250,106.0860 -2.1280,106.0900 -2.1310)'],
  ['Jl. Depati Hamzah', 'kota', 'Pangkal Balam', 'LINESTRING(106.1320 -2.1060,106.1350 -2.1090,106.1380 -2.1120)'],
  ['Jl. Tanjungpandan', 'kota', 'Taman Sari', 'LINESTRING(106.1060 -2.1420,106.1090 -2.1450,106.1120 -2.1480)'],
];

const reports = [
  {
    road: 'Jl. Jenderal Sudirman',
    district: 'Rangkui',
    point: 'POINT(106.1150 -2.1310)',
    severity: 'berat',
    status: 'diverifikasi',
    diameter: 180,
    depth: 25,
    address: 'Contoh demo · Jl. Jenderal Sudirman',
    note: 'Foto referensi jalan rusak di Indonesia; bukan bukti dari titik lokasi Pangkalpinang. Ukuran simulasi, bukan hasil pengukuran lapangan.',
  },
  {
    road: 'Jl. Ahmad Yani',
    district: 'Girimaya',
    point: 'POINT(106.1130 -2.1250)',
    severity: 'berat',
    status: 'dilaporkan',
    diameter: 180,
    depth: 25,
    address: 'Contoh demo · Jl. Ahmad Yani',
    note: 'Foto jalan rusak di Surabaya; bukan bukti dari titik lokasi Pangkalpinang. Ukuran simulasi, bukan hasil pengukuran lapangan.',
  },
  {
    road: 'Jl. Bukit Merapin',
    district: 'Gerunggang',
    point: 'POINT(106.1231 -2.1201)',
    severity: 'berat',
    status: 'dilaporkan',
    diameter: 180,
    depth: 25,
    address: 'Contoh demo · Jl. Bukit Merapin',
    note: 'Foto jalan berlubang di Jalan Braga, Bandung; bukan bukti dari titik lokasi Pangkalpinang. Ukuran simulasi, bukan hasil pengukuran lapangan.',
  },
  {
    road: 'Jl. Jenderal Sudirman',
    district: 'Rangkui',
    point: 'POINT(106.1152 -2.1312)',
    severity: 'sedang',
    status: 'dalam_perbaikan',
    diameter: 50,
    depth: 8,
    address: 'Contoh demo · dekat Jl. Jenderal Sudirman',
    note: 'Foto perbaikan jalan rusak di Jl. Kaswari, Kebumen; bukan bukti dari titik lokasi Pangkalpinang. Ukuran simulasi, bukan hasil pengukuran lapangan.',
  },
  {
    road: 'Jl. Masjid Jamik',
    district: 'Bukit Intan',
    point: 'POINT(106.1012 -2.1238)',
    severity: 'sedang',
    status: 'selesai',
    diameter: 50,
    depth: 8,
    address: 'Contoh demo · Jl. Masjid Jamik',
    note: 'Foto perbaikan jalan di Kebumen; bukan bukti dari titik lokasi Pangkalpinang. Ukuran simulasi, bukan hasil pengukuran lapangan.',
  },
  {
    road: 'Jl. Soekarno',
    district: 'Gabek',
    point: 'POINT(106.0864 -2.1285)',
    severity: 'berat',
    status: 'diverifikasi',
    diameter: 180,
    depth: 25,
    address: 'Contoh demo · Jl. Soekarno',
    note: 'Foto jalan rusak di Tinombo, Sulawesi Tengah; bukan bukti dari titik lokasi Pangkalpinang. Ukuran simulasi, bukan hasil pengukuran lapangan.',
  },
  {
    road: 'Jl. Depati Hamzah',
    district: 'Pangkal Balam',
    point: 'POINT(106.1354 -2.1092)',
    severity: 'berat',
    status: 'dilaporkan',
    diameter: 180,
    depth: 25,
    address: 'Contoh demo · Jl. Depati Hamzah',
    note: 'Foto jalan rusak di Padang Bai, Bali; bukan bukti dari titik lokasi Pangkalpinang. Ukuran simulasi, bukan hasil pengukuran lapangan.',
  },
  {
    road: 'Jl. Tanjungpandan',
    district: 'Taman Sari',
    point: 'POINT(106.1093 -2.1454)',
    severity: 'sedang',
    status: 'dalam_perbaikan',
    diameter: 50,
    depth: 8,
    address: 'Contoh demo · Jl. Tanjungpandan',
    note: 'Foto akses jalan rusak menuju Temajuk, Kalimantan Barat; bukan bukti dari titik lokasi Pangkalpinang. Ukuran simulasi, bukan hasil pengukuran lapangan.',
  },
  {
    road: null,
    district: 'Bukit Intan',
    point: 'POINT(106.0997 -2.1198)',
    severity: 'berat',
    status: 'ditolak',
    diameter: 180,
    depth: 25,
    address: 'Contoh demo · Jalan lingkungan Bukit Intan',
    note: 'Foto jalan berlubang pada rute Batusangkar–Padang Panjang; bukan bukti dari titik lokasi Pangkalpinang. Ukuran simulasi, bukan hasil pengukuran lapangan.',
  },
  {
    road: null,
    district: 'Gabek',
    point: 'POINT(106.0892 -2.1335)',
    severity: 'berat',
    status: 'dilaporkan',
    diameter: 180,
    depth: 25,
    address: 'Contoh demo · Jalan lingkungan Gabek',
    note: 'Foto jalan berlubang di Ambal, Kebumen; bukan bukti dari titik lokasi Pangkalpinang. Ukuran simulasi, bukan hasil pengukuran lapangan.',
  },
  {
    road: 'Jl. Ahmad Yani',
    district: 'Girimaya',
    point: 'POINT(106.1127 -2.1248)',
    severity: 'berat',
    status: 'diverifikasi',
    diameter: 180,
    depth: 25,
    address: 'Contoh demo · Area Jl. Ahmad Yani',
    note: 'Foto jalan berlubang di Ambal, Kebumen; bukan bukti dari titik lokasi Pangkalpinang. Ukuran simulasi, bukan hasil pengukuran lapangan.',
  },
];

const demoPhotos = [
  'demo-indonesia-jalan-rusak.jpg',
  'demo-indonesia-surabaya-jalan-rusak.jpg',
  'demo-indonesia-braga-berlubang.jpg',
  'demo-indonesia-kaswari-perbaikan.jpg',
  'demo-indonesia-perbaikan.jpg',
  'demo-indonesia-tinombo-jalan-rusak.jpg',
  'demo-indonesia-padang-bai-jalan-rusak.jpg',
  'demo-indonesia-temajuk-jalan-rusak.jpg',
  'demo-indonesia-batusangkar-jalan-rusak.jpg',
  'demo-indonesia-ambal-berlubang-2023.jpg',
  'demo-indonesia-ambal-berlubang-2022.jpg',
];
const demoAfterPhoto = 'demo-indonesia-jalan-selesai.jpg';

async function seed() {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    for (const [name, email, role] of demoUsers) {
      const passwordHash = await bcrypt.hash('KiteDemo2026!', 10);
      await connection.execute(
        'INSERT IGNORE INTO pengguna (nama, email, password_hash, peran) VALUES (?, ?, ?, ?)',
        [name, email, passwordHash, role],
      );
    }

    for (const name of districts) {
      await connection.execute('INSERT IGNORE INTO kecamatan (nama_kecamatan) VALUES (?)', [name]);
    }

    for (const [name, roadType, districtName, geometry] of roads) {
      const [[district]] = await connection.execute(
        'SELECT id_kecamatan FROM kecamatan WHERE nama_kecamatan = ?',
        [districtName],
      );
      await connection.execute(
        `INSERT INTO ruas_jalan (nama_jalan, status_jalan, id_kecamatan, geometri)
         SELECT ?, ?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat')
         WHERE NOT EXISTS (SELECT 1 FROM ruas_jalan WHERE nama_jalan = ?)`,
        [name, roadType, district.id_kecamatan, geometry, name],
      );
    }

    const [[reporter]] = await connection.execute(
      'SELECT id_pengguna FROM pengguna WHERE email = ?',
      ['warga@kiteberlubang.local'],
    );
    for (const [index, report] of reports.entries()) {
      const [[district]] = await connection.execute(
        'SELECT id_kecamatan FROM kecamatan WHERE nama_kecamatan = ?',
        [report.district],
      );
      let roadId = null;
      if (report.road) {
        const [[road]] = await connection.execute(
          'SELECT id_ruas FROM ruas_jalan WHERE nama_jalan = ?',
          [report.road],
        );
        roadId = road?.id_ruas || null;
      }
      await connection.execute(
        `INSERT INTO laporan_lubang
          (id_pelapor, id_ruas, id_kecamatan, lokasi, alamat_deskripsi, keparahan,
           diameter_cm, kedalaman_cm, catatan, status)
         SELECT ?, ?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'), ?, ?, ?, ?, ?, ?
         WHERE NOT EXISTS (SELECT 1 FROM laporan_lubang WHERE alamat_deskripsi = ?)`,
        [
          reporter.id_pengguna,
          roadId,
          district.id_kecamatan,
          report.point,
          report.address,
          report.severity,
          report.diameter,
          report.depth,
          report.note,
          report.status,
          report.address,
        ],
      );
      const [[seedReport]] = await connection.execute(
        'SELECT id_laporan, status FROM laporan_lubang WHERE alamat_deskripsi = ?',
        [report.address],
      );
      if (seedReport) {
        await connection.execute(
          `UPDATE laporan_lubang
           SET keparahan = ?, diameter_cm = ?, kedalaman_cm = ?, catatan = ?
           WHERE id_laporan = ?`,
          [report.severity, report.diameter, report.depth, report.note, seedReport.id_laporan],
        );
        await connection.execute(
          `INSERT IGNORE INTO foto_lubang (id_laporan, path_foto, jenis)
           SELECT ?, ?, 'sebelum'
           WHERE NOT EXISTS (
             SELECT 1 FROM foto_lubang
             WHERE id_laporan = ? AND jenis = 'sebelum'
           )`,
          [seedReport.id_laporan, demoPhotos[index], seedReport.id_laporan],
        );
        await connection.execute(
          `UPDATE foto_lubang SET path_foto = ?
           WHERE id_laporan = ? AND jenis = 'sebelum'`,
          [demoPhotos[index], seedReport.id_laporan],
        );
        if (seedReport.status === 'selesai') {
          await connection.execute(
            `INSERT INTO foto_lubang (id_laporan, path_foto, jenis)
             SELECT ?, ?, 'sesudah'
             WHERE NOT EXISTS (
               SELECT 1 FROM foto_lubang
               WHERE id_laporan = ? AND jenis = 'sesudah'
             )`,
            [seedReport.id_laporan, demoAfterPhoto, seedReport.id_laporan],
          );
        }
      }
    }

    const [[staff]] = await connection.execute(
      'SELECT id_pengguna FROM pengguna WHERE email = ?',
      ['petugas@kiteberlubang.local'],
    );
    const [[admin]] = await connection.execute(
      'SELECT id_pengguna FROM pengguna WHERE email = ?',
      ['admin@kiteberlubang.local'],
    );
    const confirmationMap = [
      ['Contoh demo · Jl. Jenderal Sudirman', 2],
      ['Contoh demo · Jl. Ahmad Yani', 1],
      ['Contoh demo · Jl. Soekarno', 2],
      ['Contoh demo · Jl. Tanjungpandan', 1],
      ['Contoh demo · Area Jl. Ahmad Yani', 2],
    ];
    for (const [address, confirmationCount] of confirmationMap) {
      const [[report]] = await connection.execute(
        'SELECT id_laporan FROM laporan_lubang WHERE alamat_deskripsi = ?',
        [address],
      );
      if (!report) continue;
      const users = confirmationCount === 2 ? [staff, admin] : [staff];
      for (const user of users) {
        await connection.execute(
          `INSERT IGNORE INTO konfirmasi_lubang (id_laporan, id_pengguna)
           VALUES (?, ?)`,
          [report.id_laporan, user.id_pengguna],
        );
      }
    }

    for (const report of reports) {
      if (report.status === 'dilaporkan') continue;
      const [[reportRow]] = await connection.execute(
        'SELECT id_laporan FROM laporan_lubang WHERE alamat_deskripsi = ?',
        [report.address],
      );
      if (!reportRow) continue;
      await connection.execute(
        `INSERT INTO riwayat_status
          (id_laporan, status_lama, status_baru, id_petugas, keterangan)
         SELECT ?, NULL, ?, ?, ?
         WHERE NOT EXISTS (
           SELECT 1 FROM riwayat_status
           WHERE id_laporan = ? AND status_baru = ? AND keterangan = ?
         )`,
        [
          reportRow.id_laporan,
          report.status,
          staff.id_pengguna,
          'Perubahan status data dummy.',
          reportRow.id_laporan,
          report.status,
          'Perubahan status data dummy.',
        ],
      );
    }

    await connection.commit();
    console.log('Seed demo berhasil. Akun demo memakai password KiteDemo2026!.');
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
    await pool.end();
  }
}

seed().catch((error) => {
  console.error('Seed gagal:', error.message);
  process.exitCode = 1;
});
