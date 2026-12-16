# Spesifikasi Bot WhatsApp: Validasi Piket 5R

Bot adalah antarmuka utama (selain web). Semua logika dan hak akses ada di server (`/api/bot`); proses bot hanya **transport**.
Pemenuhan terhadap laporan: lihat `pemenuhan-spesifikasi.md`.

## Identitas dan peran
Pengguna dikenali dari **nomor WhatsApp** (`users.noWhatsapp`, diisi Admin). Peran dicek di server, bukan dari isi pesan.

| Peran | Padanan di laporan | Yang boleh |
|---|---|---|
| `SISWA` | Mahasiswa | Lihat jadwal/status, **kirim foto laporan** untuk area tempat ia terjadwal |
| `PIC` | Mahasiswa penanggung jawab area | Sama dengan mahasiswa, juga boleh melapor untuk areanya. **Tidak memvalidasi** |
| `TIM5R` | Tim 5R / Pataka | Antrean, melihat foto, **setuju/tolak**, rekap |
| `ADMIN` | Dosen Kemahasiswaan | Kelola data/jadwal/area, rekap, pesan massal. **Tidak memvalidasi** |

## Perintah
| Perintah | Peran | Fungsi |
|---|---|---|
| `/help`, `/tempat`, `/jadwal [tempat]`, `/status <tempat>` | Semua | Bantuan, daftar area, jadwal saya (+ batas area, standar bersih, status), status laporan area |
| **Foto + caption `/<tempat> [catatan]`** | Mahasiswa, PIC | Kirim laporan. Server memberi watermark, status menjadi **Menunggu validasi**, Tim 5R diberi tahu |
| `/antrean` | Tim 5R | Laporan menunggu validasi, terlama dulu |
| `/lihat <tempat>` | Tim 5R | Foto laporan + tombol **Disetujui / Ditolak** (tombol hanya saat menunggu) |
| `/setuju <tempat> [catatan]` | Tim 5R | Setujui |
| `/tolak <tempat> <catatan perbaikan>` | Tim 5R | Tolak, **catatan wajib** |
| `/rekap` | Tim 5R, Admin | Rekap per area siklus aktif |
| `/acak`, `/publish`, `/ya` | Admin | Buat/acak ulang jadwal DRAFT, aktifkan, konfirmasi |
| `/tempat tambah|ubah|hapus`, `/setpic`, `/batas`, `/standar` | Admin | Kelola area, PIC, batas area, standar bersih |
| `/pesan <tempat[,tempat2]> <isi>`, `/siaran <isi>` | Admin | Pesan ke anggota + PIC area terpilih / semua area (pratinjau jumlah penerima, lalu `/ya`) |

## Mesin status laporan (Gambar 7)
`BELUM -> MENUNGGU -> DISETUJUI | DITOLAK`; `DITOLAK -> MENUNGGU` lewat foto baru; batas waktu -> `TIDAK_DIKERJAKAN` (belum aktif, Tahap 2).

| Transisi | Siapa | Aturan | Notifikasi |
|---|---|---|---|
| BELUM / DITOLAK -> MENUNGGU | Mahasiswa/PIC area | Harus anggota jadwal area itu (atau PIC area). Foto diproses + watermark | **Tim 5R** (dengan foto); "ULANG" bila setelah ditolak |
| MENUNGGU -> DISETUJUI | Tim 5R | Satu keputusan; dua validator serentak -> yang kedua 409 | **Tidak ada** (FR-07) |
| MENUNGGU -> DITOLAK | Tim 5R | **Catatan wajib** | **Anggota area + pelapor** (perintah piket ulang + catatan) |
| MENUNGGU / DISETUJUI saat unggah | Mahasiswa | **Ditolak**: bukti tidak dapat diganti (NFR-06) | - |

Foto (`foto_bukti`) dan keputusan (`keputusan_validasi`) **append-only**: unggah ulang dan keputusan baru menambah baris, tidak menimpa.

## Contoh percakapan
```
Andi (mahasiswa): [foto dari kamera WhatsApp]  caption: /kantin lantai dipel
Bot  -> Andi    : Foto diterima untuk Kantin (26 Nov 2026 06.47 WIB). Status: Menunggu validasi Tim 5R.
Bot  -> Tim 5R  : [foto berwatermark] Laporan baru: Kantin oleh Andi. Cek: /lihat kantin

Tim 5R: /lihat kantin
Bot   : [foto] Kantin - Menunggu validasi. Pelapor: Andi (06.47). Batas area: ... Standar bersih: ...  [Disetujui] [Ditolak]
Tim 5R: /tolak kantin Lantai masih licin dan ada sampah
Bot  -> Andi dan Sari: Piket Kantin DITOLAK. Catatan Tim 5R: Lantai masih licin dan ada sampah. Silakan piket ulang, lalu kirim foto baru /kantin
```

## Foto: pemrosesan
ffmpeg di server: JPEG, sisi terpanjang 1600 px (tidak diperbesar), metadata/EXIF/GPS dibuang, orientasi diterapkan, watermark dua baris
(tanggal-jam WIB; area - nama pelapor) di kiri-bawah. Teks watermark disaring ketat (hanya huruf, angka, spasi, titik, strip) karena
karakter khusus terbukti dieksekusi sebagai perintah filter. Resolusi diperiksa sebelum didekode (maks 50 MP), batas waktu 15 detik,
maks 2 proses serentak. Gagal tertutup bila ffmpeg atau font tidak ada.

## Pesan admin (`/pesan`, `/siaran`)
Penerima = PIC + anggota siklus aktif dari area terpilih; nomor unik, pengirim dikeluarkan, kontak tanpa nomor/nonaktif dilewati dan
dilaporkan. Teks multi-baris dipertahankan (maks 1000 karakter). Pengiriman lewat antrean gateway (jeda ±1,2 dtk per pesan). Satu arah.
Pesan massal dari klien tidak resmi dapat membuat nomor dibatasi WhatsApp; kirim seperlunya.

## Teknologi transport
| Opsi | Kelebihan | Risiko |
|---|---|---|
| **Baileys** (dipakai) | Gratis, login QR | Tidak resmi: nomor dapat dibatasi; tombol legacy tidak selalu tampil |
| **WhatsApp Cloud API** | Resmi, tombol interaktif stabil | Perlu akun Business dan verifikasi |

Karena tombol tidak selalu tampil, teks fallback (`/setuju`, `/tolak`) selalu tersedia. Untuk produksi, pertimbangkan Cloud API
(cukup mengganti `whatsapp-bot/index.js`).

## Keamanan
Rate limit per nomor di gateway; pesan grup diabaikan; gambar maks 5 MB (dicek sebelum decode); secret `BOT_API_KEY` hanya di env;
konfirmasi `/ya` (2 menit) untuk aksi massal/destruktif; log tanpa isi pesan dan dengan nomor disamarkan.
