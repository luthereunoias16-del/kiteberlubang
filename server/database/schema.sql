-- Safe baseline based on db_jalan_berlubang_pangkalpinang.sql.
-- This file never drops a database or existing rows. Back up before any manual migrations.
CREATE DATABASE IF NOT EXISTS db_jalan_berlubang
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE db_jalan_berlubang;

CREATE TABLE IF NOT EXISTS pengguna (
  id_pengguna INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nama VARCHAR(100) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  peran ENUM('warga','petugas','admin') NOT NULL DEFAULT 'warga',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS kecamatan (
  id_kecamatan INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nama_kecamatan VARCHAR(80) NOT NULL UNIQUE,
  batas_wilayah POLYGON SRID 4326 NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ruas_jalan (
  id_ruas INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nama_jalan VARCHAR(120) NOT NULL,
  status_jalan ENUM('nasional','provinsi','kota','lingkungan') NOT NULL DEFAULT 'kota',
  id_kecamatan INT UNSIGNED NULL,
  geometri LINESTRING SRID 4326 NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  SPATIAL INDEX sidx_ruas (geometri),
  INDEX idx_ruas_kecamatan (id_kecamatan),
  CONSTRAINT fk_ruas_kec FOREIGN KEY (id_kecamatan) REFERENCES kecamatan(id_kecamatan)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS laporan_lubang (
  id_laporan INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_pelapor INT UNSIGNED NOT NULL,
  id_ruas INT UNSIGNED NULL,
  id_kecamatan INT UNSIGNED NULL,
  lokasi POINT SRID 4326 NOT NULL,
  alamat_deskripsi VARCHAR(255) NULL,
  keparahan ENUM('ringan','sedang','berat') NOT NULL DEFAULT 'sedang',
  diameter_cm DECIMAL(6,1) NULL,
  kedalaman_cm DECIMAL(5,1) NULL,
  catatan TEXT NULL,
  status ENUM('dilaporkan','diverifikasi','dalam_perbaikan','selesai','ditolak')
    NOT NULL DEFAULT 'dilaporkan',
  jumlah_konfirmasi INT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  SPATIAL INDEX sidx_lubang (lokasi),
  INDEX idx_laporan_status (status),
  INDEX idx_laporan_keparahan (keparahan),
  INDEX idx_laporan_ruas (id_ruas),
  INDEX idx_laporan_kecamatan (id_kecamatan),
  CONSTRAINT fk_lap_user FOREIGN KEY (id_pelapor) REFERENCES pengguna(id_pengguna),
  CONSTRAINT fk_lap_ruas FOREIGN KEY (id_ruas) REFERENCES ruas_jalan(id_ruas)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_lap_kec FOREIGN KEY (id_kecamatan) REFERENCES kecamatan(id_kecamatan)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT chk_diameter CHECK (diameter_cm IS NULL OR diameter_cm > 0),
  CONSTRAINT chk_kedalaman CHECK (kedalaman_cm IS NULL OR kedalaman_cm > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS foto_lubang (
  id_foto INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_laporan INT UNSIGNED NOT NULL,
  path_foto VARCHAR(255) NOT NULL,
  jenis ENUM('sebelum','sesudah') NOT NULL DEFAULT 'sebelum',
  uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_foto_lap FOREIGN KEY (id_laporan) REFERENCES laporan_lubang(id_laporan)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS konfirmasi_lubang (
  id_konfirmasi INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_laporan INT UNSIGNED NOT NULL,
  id_pengguna INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_konfirmasi (id_laporan, id_pengguna),
  CONSTRAINT fk_konf_lap FOREIGN KEY (id_laporan) REFERENCES laporan_lubang(id_laporan)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_konf_user FOREIGN KEY (id_pengguna) REFERENCES pengguna(id_pengguna)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS riwayat_status (
  id_riwayat INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_laporan INT UNSIGNED NOT NULL,
  status_lama VARCHAR(20) NULL,
  status_baru VARCHAR(20) NOT NULL,
  id_petugas INT UNSIGNED NULL,
  keterangan VARCHAR(255) NULL,
  waktu TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_riw_lap FOREIGN KEY (id_laporan) REFERENCES laporan_lubang(id_laporan)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_riw_user FOREIGN KEY (id_petugas) REFERENCES pengguna(id_pengguna)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifikasi (
  id_notifikasi INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_pengguna INT UNSIGNED NOT NULL,
  id_laporan INT UNSIGNED NOT NULL,
  status_baru ENUM('dilaporkan','diverifikasi','dalam_perbaikan','selesai','ditolak') NOT NULL,
  pesan VARCHAR(255) NOT NULL,
  dibaca_at TIMESTAMP NULL DEFAULT NULL,
  dibuat_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notifikasi_penerima (id_pengguna, dibaca_at, dibuat_at),
  CONSTRAINT fk_notif_user FOREIGN KEY (id_pengguna) REFERENCES pengguna(id_pengguna)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_notif_laporan FOREIGN KEY (id_laporan) REFERENCES laporan_lubang(id_laporan)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;

DELIMITER $$
CREATE TRIGGER IF NOT EXISTS trg_konfirmasi_ai
AFTER INSERT ON konfirmasi_lubang FOR EACH ROW
BEGIN
  UPDATE laporan_lubang
  SET jumlah_konfirmasi = jumlah_konfirmasi + 1
  WHERE id_laporan = NEW.id_laporan;
END$$

CREATE TRIGGER IF NOT EXISTS trg_konfirmasi_ad
AFTER DELETE ON konfirmasi_lubang FOR EACH ROW
BEGIN
  UPDATE laporan_lubang
  SET jumlah_konfirmasi = GREATEST(jumlah_konfirmasi - 1, 0)
  WHERE id_laporan = OLD.id_laporan;
END$$

CREATE TRIGGER IF NOT EXISTS trg_laporan_au
AFTER UPDATE ON laporan_lubang FOR EACH ROW
BEGIN
  IF OLD.status <> NEW.status THEN
    INSERT INTO riwayat_status (id_laporan, status_lama, status_baru, id_petugas)
    VALUES (NEW.id_laporan, OLD.status, NEW.status, @kiteberlubang_actor_id);
  END IF;
END$$
DELIMITER ;

CREATE OR REPLACE VIEW v_rekap_kecamatan AS
SELECT k.nama_kecamatan,
  COUNT(l.id_laporan) AS total_laporan,
  COALESCE(SUM(l.status IN ('dilaporkan','diverifikasi','dalam_perbaikan')), 0) AS belum_selesai,
  COALESCE(SUM(l.keparahan = 'berat'), 0) AS lubang_berat
FROM kecamatan k
LEFT JOIN laporan_lubang l ON l.id_kecamatan = k.id_kecamatan
GROUP BY k.id_kecamatan, k.nama_kecamatan;
