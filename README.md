# KiteBerlubang Pangkalpinang

Prototipe mobile-first pelaporan jalan berlubang. Frontend React/Tailwind dan API Express berada di folder berbeda, memakai MySQL 8 dan peta Leaflet/OpenStreetMap.

## Status database

Skema dari `db_jalan_berlubang_pangkalpinang.sql` sudah menyediakan tabel inti untuk pengguna/peran, kecamatan, ruas jalan, laporan bertitik GPS, foto, konfirmasi unik per pengguna, dan riwayat status. Indeks spasial serta pencarian jarak juga menjadi dasar yang sesuai untuk peta dan fitur laporan sekitar.

Sebelum dipakai sebagai data operasional, skema/lampiran masih perlu dilengkapi:

- `batas_wilayah` semua kecamatan masih `NULL`; agregasi per kecamatan butuh relasi kecamatan yang tervalidasi atau geometri batas resmi.
- Tiga ruas jalan dan empat titik laporan pada SQL lampiran adalah perkiraan/demo, bukan data survei resmi.
- Akun lampiran menggunakan `HASH_CONTOH`, bukan hash password yang bisa digunakan untuk login.
- Setiap laporan demo memakai foto berbeda sebagai ilustrasi kondisi jalan di Indonesia, bukan bukti dari lokasi Pangkalpinang. Detail ukuran pada data demo hanyalah perkiraan simulasi, bukan hasil pengukuran foto atau survei lapangan. Sumber, atribusi, dan lisensi foto ada di `server/uploads/PHOTO-SOURCES.md`.
- SQL lampiran melakukan `DROP DATABASE IF EXISTS`; **jangan impor file tersebut ke database yang berisi data penting**.

`server/database/schema.sql` adalah baseline aman turunan dari skema lampiran: membuat tabel yang belum ada dan trigger, tanpa menghapus database/baris. `npm run seed` memasukkan kecamatan, contoh ruas/laporan, dan akun demo secara idempotent. Relasi wilayah seed bersifat ilustratif. Untuk penggunaan nyata, masukkan batas kecamatan, jaringan ruas jalan, dan laporan hasil verifikasi dari sumber resmi.

## Fitur prototipe

- Peta dan daftar laporan dengan filter status/keparahan, pencarian, serta detail lokasi, tingkat keparahan, ukuran, status, pelapor, dan riwayat.
- Pelaporan untuk pengguna terdaftar, minimal satu foto JPG/PNG/WebP (maksimal 3 foto, 5 MB per file), GPS atau pemilihan titik pada peta mini, ukuran, kecamatan wajib, ruas opsional yang sesuai kecamatan, dan catatan.
- Pencarian laporan dalam radius 250 m–2 km dari lokasi pengguna; MySQL menghitung jarak geodesik.
- Peringatan kemungkinan laporan duplikat dalam radius 100 m saat mengirim laporan baru; laporan tetap dapat dikirim jika kerusakannya berbeda.
- Konfirmasi satu kali per akun untuk laporan, hanya oleh pengguna selain pelapor.
- Login/daftar warga; petugas/admin dapat memperbarui status perbaikan. Foto sesudah ditampilkan setelah laporan selesai dan hanya admin yang dapat menambahkan foto tersebut.
- Halaman "Laporan saya" untuk melihat status dan foto sebelum/sesudah; notifikasi status tersimpan dan diperbarui otomatis saat aplikasi terbuka.
- Statistik ringkasan, laporan per kecamatan, dan daftar ruas dengan laporan aktif.
- Foto disimpan lokal di `server/uploads`; database hanya menyimpan nama/path berkas.

## Kebutuhan

- Node.js dan npm
- MySQL 8.0.29+ (Laragon + MySQL 8.4 direkomendasikan)
- Browser modern; izin lokasi memerlukan localhost atau HTTPS.

## Setup database

1. Jalankan MySQL di Laragon.
2. Dari PowerShell, jalankan di root proyek. Sesuaikan lokasi `mysql.exe` bila berbeda:

   ```powershell
   Get-Content .\server\database\schema.sql -Raw | & 'C:\laragon\bin\mysql\mysql-8.4.3-winx64\bin\mysql.exe' -u root
   ```

   Tambahkan `-p` setelah `-u root` jika MySQL Anda memakai password. Alternatifnya, impor `server/database/schema.sql` melalui phpMyAdmin.
3. Jika database tujuan sudah berisi data, buat backup terlebih dahulu. Skrip ini tidak menghapus data, tetapi `CREATE TABLE IF NOT EXISTS` tidak mengubah tabel yang sudah ada. Skema lama dari lampiran telah memuat tabel inti dan trigger yang diperlukan.

## Jalankan aplikasi

### Terminal 1 — backend API

```powershell
Set-Location .\server
Copy-Item .env.example .env
npm.cmd install
npm.cmd run seed
npm.cmd run dev
```

Jika diperlukan, edit `server/.env` untuk kredensial MySQL. Atur `JWT_SECRET` menjadi nilai acak panjang sebelum dipakai di luar mesin lokal. API: `http://localhost:4000`; health check: `http://localhost:4000/api/health`.

### Terminal 2 — frontend

```powershell
Set-Location .\client
Copy-Item .env.example .env
npm.cmd install
npm.cmd run dev
```

Buka alamat Vite yang ditampilkan (default `http://localhost:5173`). Untuk dua terminal baru dari root proyek, gunakan `Set-Location .\server` dan `Set-Location .\client` masing-masing.

## Akun demo lokal

Seeder menambahkan akun berikut (password semua `KiteDemo2026!`):

- `admin@kiteberlubang.local`
- `petugas@kiteberlubang.local`
- `warga@kiteberlubang.local`

Akun hanya untuk development lokal. Jangan gunakan password demo di lingkungan publik. Registrasi publik hanya dapat membuat peran warga.

## API ringkas

- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`
- `GET /api/reports`, `GET /api/reports/mine` (token), `GET /api/reports/:id`, `GET /api/reports/nearby?lat=&lng=&radius=`
- `POST /api/reports` (multipart/form-data; token diperlukan)
- `POST /api/reports/:id/photos/after` (multipart/form-data; admin, laporan harus berstatus selesai)
- `GET /api/notifications` dan `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read` (token diperlukan)
- `POST /api/reports/:id/confirm` (token diperlukan)
- `PATCH /api/reports/:id/status` (petugas/admin)
- `GET /api/meta`, `GET /api/stats`, `GET /api/health`

## Validasi

```powershell
Set-Location .\client
npm.cmd run build
Set-Location ..\server
node --check .\src\server.js
node --check .\database\seed.js
```
