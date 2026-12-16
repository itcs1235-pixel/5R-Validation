# UI Layout dan Alur Interaksi

> Wireframe PNG/SVG di folder ini (`01`-`04`) menggambarkan **versi sebelum Tahap 1** (panel PIC dan tombol Accepted/Rejected oleh PIC).
> Alur yang berlaku sekarang ada di bawah dan di `03-arsitektur/whatsapp-bot-spec.md`. Halaman web yang berlaku: `/tim5r/validasi`
> (antrean + foto + setuju/tolak), `/admin/tempat-piket`, `/admin/anggota`, `/jadwal` (publik).

## Alur per peran (mengikuti Gambar 5-7 laporan)

**Mahasiswa / PIC area**
1. `/jadwal`: lihat area, batas area, standar bersih, status.
2. Setelah piket: kirim **foto dengan kamera WhatsApp**, caption `/<area>` (catatan opsional). Tanggal-jam + area ditambahkan otomatis.
3. Status menjadi *Menunggu validasi Tim 5R*. Foto yang sudah terkirim tidak dapat diganti selama menunggu atau setelah disetujui.
4. Bila **ditolak**: notifikasi berisi catatan perbaikan; piket ulang, lalu kirim foto baru. Bila disetujui: tidak ada notifikasi (cek `/status <area>`).

**Tim 5R**
1. Menerima notifikasi laporan baru (dengan foto), atau `/antrean` (terlama dulu), atau web `/tim5r/validasi`.
2. `/lihat <area>` -> foto + tombol **Disetujui / Ditolak**. Tolak wajib catatan: `/tolak <area> <catatan perbaikan>`.
3. `/rekap` untuk ringkasan per area.

**Dosen (Admin)**
1. Kelola area, batas area, standar bersih (`/tempat`, `/batas`, `/standar`, `/setpic`), anggota dan nomor WhatsApp (web Anggota).
2. `/acak` + `/ya` -> jadwal DRAFT (bisa diacak ulang), `/publish` -> aktif dan terkirim ke semua siswa.
3. `/rekap`, `/pesan`, `/siaran`. Dosen **tidak** memvalidasi; penetapan sanksi dan rekap harian/bulanan belum ada (Tahap 2).

## Aturan interaksi
- Tombol tidak tampil di semua akun WhatsApp: selalu ada perintah teks `/setuju` dan `/tolak`.
- Aksi massal/destruktif (acak, hapus area, `/pesan`, `/siaran`) meminta konfirmasi `/ya` (berlaku 2 menit).
