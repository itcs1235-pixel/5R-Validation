# Pemenuhan Spesifikasi: Laporan Analisis Kebutuhan dan Perancangan Sistem Validasi Piket

Sumber: laporan .docx (FR-01..FR-11, NFR-01..NFR-08, Gambar 5-9). Status per butir, dengan bukti tes. **Tahap 1** = alur inti
(Gambar 6 sequence dan Gambar 7 state). **Tahap 2/3** = butir yang bergantung keputusan/angka yang laporan sendiri nyatakan belum ditetapkan.

## Kebutuhan fungsional

| ID | Isi (ringkas) | Status | Keterangan dan bukti |
|---|---|---|---|
| FR-01 | Tiga peran: mahasiswa, Tim 5R, dosen | **Selesai** | `SISWA` = mahasiswa, `TIM5R` = Tim 5R/Pataka, `ADMIN` = dosen. `PIC` = mahasiswa penanggung jawab area (boleh melapor, tidak memvalidasi). Tes: "hanya Tim 5R yang boleh memvalidasi" (bot dan layanan), RBAC |
| FR-02 | Jadwal bulanan, area, anggota, batas area, standar bersih | **Sebagian** | Area, anggota, batas area, standar bersih: ada (`/jadwal`, `/status`, `/batas`, `/standar`). **Jadwal bulanan belum**: model saat ini mingguan per siklus (lihat keputusan 1) |
| FR-03 | Kamera aplikasi, watermark tanggal-jam otomatis, tidak di galeri | **Sebagian** | **Watermark otomatis: selesai** (ffmpeg di server: tanggal-jam WIB + area + nama pelapor; teks disaring dari injeksi filter). **Kamera-saja dan "tidak di galeri" tidak dapat ditegakkan lewat WhatsApp** (lihat Deviasi) |
| FR-04 | Antrean laporan per area untuk Tim 5R | **Selesai** | `/antrean` (terlama dulu), `/lihat`, halaman `/tim5r/validasi`. Tes: urutan antrean |
| FR-05 | Setuju/tolak dari HP + catatan | **Selesai** | `/setuju`, `/tolak`, tombol, dan web. Catatan **wajib** saat menolak. Tes: catatan wajib, status |
| FR-06 | Foto baru setelah piket ulang | **Selesai** | `DITOLAK -> MENUNGGU` lewat foto baru. Tes: alur tolak-unggah ulang-setuju |
| FR-07 | Notifikasi hanya saat ditolak (perintah piket ulang + catatan) | **Selesai** | Persetujuan **tanpa** notifikasi. Tes: persetujuan tidak memberi notifikasi; penolakan memberi tahu anggota + pelapor (tanpa dobel). Terbukti dengan uji mutasi |
| FR-08 | Rekap harian dan bulanan | **Sebagian** | `/rekap` per area untuk siklus aktif (Tim 5R dan Dosen). **Harian/bulanan belum** (Tahap 2) |
| FR-09 | Pelanggaran, akumulasi bulanan, tombol sanksi | **Belum** | Status `TIDAK_DIKERJAKAN` ada di model, tetapi **belum ada pemicunya** karena batas waktu belum ditetapkan (keputusan 2) |
| FR-10 | Mahasiswa melihat riwayat piket | **Belum** | Datanya sudah tersimpan append-only (`foto_bukti`, `keputusan_validasi`, `riwayat_penempatan`); perintah/halaman `/riwayat` belum ada |
| FR-11 | Notifikasi ke Tim 5R saat laporan baru | **Selesai** | Dikirim ke semua Tim 5R aktif **beserta fotonya**. Tes: notifikasi memuat foto |

## Kebutuhan non-fungsional

| ID | Status | Keterangan |
|---|---|---|
| NFR-01 dari HP | **Selesai** | WhatsApp, dan halaman web responsif |
| NFR-02 unggah sebelum HP dikumpulkan | **Belum** | Jam pastinya belum diketahui (keputusan 2) |
| NFR-03 validasi <= 15 menit | **Sebagian** | Antrean terlama-dulu dan notifikasi langsung ke Tim 5R; **tidak ada pengingat/eskalasi** dan waktu tidak diukur |
| NFR-04 rekap 07.30 | **Belum** | Belum ada rekap harian terjadwal (keputusan 4) |
| NFR-05 mudah dipakai | **Tidak terukur** | Belum diuji dengan pengguna |
| NFR-06 bukti tak dapat diubah mahasiswa | **Selesai (dalam aplikasi)** | `foto_bukti` dan `keputusan_validasi` **append-only**; mahasiswa tidak bisa mengganti foto saat `MENUNGGU`/`DISETUJUI`. Bukan tamper-proof di tingkat database (admin DB tetap bisa mengubah) |
| NFR-07 foto tidak membebani penyimpanan HP | **Tidak terpenuhi lewat WhatsApp** | Foto kamera WhatsApp bisa tersimpan di HP sesuai pengaturan pengguna; kompresi ffmpeg hanya menghemat server |
| NFR-08 layanan aktif selama jendela piket | **Bergantung deployment** | Tidak ada pemantauan; lihat panduan VPS |

## Deviasi dari laporan karena memakai WhatsApp
1. **Kamera dalam aplikasi tidak ada.** Bot tidak bisa memaksa sumber foto, jadi foto lama dari galeri secara teknis bisa dikirim.
   Mitigasi yang ada: watermark memakai **waktu server saat foto diterima**. WhatsApp membuang EXIF, sehingga waktu jepret asli tidak
   tersedia. Mitigasi penuh membutuhkan batas jam unggah (Tahap 2) atau aplikasi kamera sendiri (di luar bot).
2. **"Tidak disimpan di galeri" tidak dapat dijamin** (NFR-07 di atas).
3. **Pelapor per area, bukan per orang:** satu foto mewakili area; status berlaku untuk seluruh anggota area itu.

## Keputusan yang dibutuhkan untuk Tahap 2/3
1. **Model jadwal.** Laporan/ERD: jadwal per **kelas x area x tanggal**, bulanan (SOP: kelas 1-2 seminggu sekali, kelas 3 setiap hari).
   Aplikasi saat ini: **acak per siswa, mingguan** (sesuai spesifikasi awal Anda, lengkap dengan fairness rule). Menyatukan keduanya
   menyentuh algoritma pengacakan, jadi saya tidak mengubahnya tanpa keputusan Anda.
2. **Angka yang laporan nyatakan belum ditetapkan:** jam batas unggah, batas waktu perbaikan setelah ditolak, jenis dan ambang sanksi.
   Tanpa ini transisi `-> TIDAK_DIKERJAKAN -> PelanggaranDicatat` (Gambar 7) tidak bisa dipicu otomatis.
3. **Peran:** apakah `TIM5R` sebagai akun terpisah (yang saya pakai) sudah sesuai, dengan PIC hanya pelapor?
4. **Rekap 07.30:** cukup dibuka di `/rekap` (pull, sesuai Gambar 6), atau dikirim otomatis ke Dosen/Tim 5R?
