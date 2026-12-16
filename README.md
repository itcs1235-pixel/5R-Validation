# Sistem Otomatisasi Jadwal 5R Sekolah (Web + Bot WhatsApp)

## Isi Paket

| Folder | Isi |
|---|---|
| `01-database/` | Prisma schema (ERD ada di folder UML) |
| `02-algoritma/` | Pseudocode + implementasi `scheduler.ts` (pengacakan, fairness rule) |
| `03-arsitektur/` | Struktur folder + spesifikasi API, spesifikasi bot WhatsApp (perintah, alur, keamanan) |
| `04-uml-diagrams/` | 7 diagram (UML Use Case, Class, Sequence x2, Activity, Component, plus ERD), tiap diagram SVG + PNG |
| `05-ui-mockup/` | Wireframe web, mockup percakapan WhatsApp, alur interaksi |
| `AUDIT.md` | Laporan audit bug berbasis bukti: temuan, perbaikan, yang sengaja tidak diubah, keputusan Anda |
| `06-mvp-code/web-app/` | Next.js 16: Auth, RBAC (Dosen/Tim 5R/PIC/Mahasiswa), CRUD area, manajemen anggota + nomor WA, pengacakan, laporan foto berwatermark, validasi Tim 5R, jadwal publik, endpoint bot |
| `06-mvp-code/whatsapp-bot/` | Gateway WhatsApp (Baileys), hanya transport |

## Perintah Bot (ringkas)
`/help` · `/tempat` · `/jadwal [tempat]` · `/status <tempat>` · PIC: kirim **foto + caption `/<tempat> catatan`** lalu tombol
**Disetujui / Ditolak** (Tim 5R): `/antrean`, `/lihat`, `/setuju`, `/tolak`, `/rekap` · Admin: `/rekap`, `/acak`, `/publish`, `/tempat tambah|ubah|hapus`, `/setpic`, `/batas`, `/standar`, **`/pesan <tempat[,tempat2]> <isi>`** dan **`/siaran <isi>`** (kirim ke anggota + PIC tempat terpilih / semua tempat; pratinjau jumlah penerima, lalu `/ya`).
Detail lengkap: `03-arsitektur/whatsapp-bot-spec.md`.

## Menjalankan

Prasyarat: Node 20+ (disarankan 22), PostgreSQL, dan **ffmpeg + ffprobe** dan font **DejaVu** untuk memproses dan memberi watermark foto bukti (`sudo apt install ffmpeg fonts-dejavu-core`; diuji di 6.1.1 / Ubuntu 24.04. Di versi lain jalankan `npm test`: ada tes arah orientasi foto). Tanpa ffmpeg unggahan foto ditolak dengan pesan jelas (gagal tertutup), foto mentah tidak disimpan.

**1. Web app**
```bash
cd 06-mvp-code/web-app
cp .env.example .env          # isi DATABASE_URL, NEXTAUTH_SECRET, BOT_API_KEY
npm install
npx prisma db push
npm run db:seed               # data contoh; password semua akun: password123 (GANTI di produksi)
npm run dev                   # http://localhost:3000
```
Akun seed: `admin@sekolah.id`, `pic1@sekolah.id`, `siswa1..8@sekolah.id`. Nomor WA seed hanyalah contoh
(admin 6281111111111, PIC 6282222222222); ganti dengan nomor asli agar bot mengenali pengguna.

**2. Bot WhatsApp** (terminal lain)
```bash
cd 06-mvp-code/whatsapp-bot
cp .env.example .env          # BOT_API_KEY harus sama dengan web-app
npm install && npm start      # scan QR dengan WhatsApp (Perangkat tertaut) milik nomor bot
```

## Status Verifikasi (jujur) - rincian lengkap di `AUDIT.md`

Sudah dicek (otomatis, bisa diulang):
- `tsc --noEmit` bersih (termasuk flag kode mati) dan `next build` lolos pada Next 16.4.6 (Turbopack, 0 peringatan build); `npm audit --omit=dev`: 0 kerentanan.
- Tes integrasi PostgreSQL nyata 30/30 (generate end-to-end, re-roll, fairness lintas siklus, tombol ganda serentak, token basi, alur bot, laporan foto via bot, /pesan dan /siaran);
  dijalankan dengan Prisma 6 + adapter di sandbox (lihat AUDIT.md: belum pernah dijalankan di Prisma 5.22).
- Tes web-app 30/30 (algoritma pengacakan, validasi input, zona waktu WIB, path traversal, URL jahat, dan pemrosesan gambar ffmpeg: ukuran, arah orientasi EXIF, metadata dibuang, bom piksel, batas proses). Tes ffmpeg dilewati otomatis bila ffmpeg tidak terpasang.
- Tes gateway 6/6 (antrean notifikasi, antrean per pengirim, dedupe, rate limiter); uji asap reconnect backoff 1-2-4-8 dtk.
- Algoritma: selisih kunjungan siswa-ke-tempat maks 1-2 setelah 40 siklus (algoritma lama: 9-11); 0 pelanggaran fairness
  pada konfigurasi feasible; konfigurasi mustahil tetap terjadwal dan SETIAP pengulangan dilaporkan.
- Smoke `next start`: `/login` 200, `/admin` dan `/pic` tanpa login dialihkan (307), `POST /api/bot` tanpa kunci 401.

**Belum** dicek (butuh lingkungan Anda): tes integrasi di Prisma 5.22, route API lewat HTTP sungguhan, dan
koneksi WhatsApp nyata (tombol, pemetaan nomor). Baileys tidak resmi: ada risiko nomor dibatasi dan tombol legacy tidak
selalu tampil, karena itu ada fallback `/setuju` `/tolak`. Untuk produksi pertimbangkan WhatsApp Cloud API.

**Keputusan yang menunggu Anda:** daftar kontrol yang sengaja tidak ditambahkan
(AUDIT.md bagian C: batas percobaan login, header keamanan, password seed default, dll.).

## Perintah verifikasi
```bash
cd 06-mvp-code/web-app && npm install && npx prisma generate && npm run typecheck && npm test && npm audit --omit=dev
cd ../whatsapp-bot && npm install && npm test
# integrasi (DB uji kosong; tes mengosongkan tabel): npx prisma db push, lalu
DATABASE_URL_TEST=postgresql://... npm run test:integration
```

## Batasan MVP
- Validasi per tempat per siklus (foto terbaru menimpa hasil sebelumnya).
- Foto bukti selalu diolah ffmpeg menjadi JPEG (sisi terpanjang 1600 px, tidak diperbesar, metadata/GPS dibuang); berkas asli tidak disimpan. PNG ber-alpha belum diuji. Foto yang tersimpan tampil di panel PIC.
- `/pesan` dan `/siaran` satu arah: balasan penerima belum diteruskan ke admin. Pesan massal dari klien WhatsApp tidak resmi berisiko membuat nomor dibatasi; gateway memberi jeda ±1,2 dtk per pesan.
- Foto disimpan di `UPLOAD_DIR` (default `./uploads`, di luar `public/`) dan disajikan lewat `/api/files/:name` (wajib login);
  produksi: volume persisten atau ganti `lib/storage.ts` ke S3/Supabase Storage.
- Konfirmasi `/ya` di memori server (single instance). Publish dari web tidak mengirim notifikasi WhatsApp.
- Belum ada: cron otomatis, pengingat harian, impor siswa massal (CSV), edit PIC dari halaman Tempat (gunakan `/setpic`).
- Akun ber-role PIC tidak ikut diacak sebagai peserta piket.
