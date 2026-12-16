# Laporan Audit Bug - Sistem Jadwal 5R (Web + Bot WhatsApp)

> **Catatan kemutakhiran:** audit ini merujuk kode **sebelum Tahap 1 laporan spesifikasi**. Sebagian fitur yang disebut (sesi tombol `WaSession`,
> validasi oleh PIC, `/api/upload`, `/api/validasi/:id`) sudah diganti oleh alur mahasiswa -> Tim 5R. Temuan umum (Prisma, error handling, gateway,
> dependensi, algoritma) tetap berlaku. Status terkini fitur: `03-arsitektur/pemenuhan-spesifikasi.md`.

Prinsip kerja (CLAUDE.md): setiap perubahan harus bisa ditelusuri ke satu temuan; tambahan yang bukan perbaikan bug
**tidak** dikerjakan, hanya dilaporkan (bagian C) agar Anda yang memutuskan.

## Cara temuan didapat (bukan hanya membaca)
`tsc --noUnusedLocals --noUnusedParameters` (kode mati) · `jscpd` (duplikasi) · `npm audit` (dependensi) · `grep` pola
berisiko · simulasi algoritma lama vs baru · tes otomatis (web-app 22, gateway 6) · `next build` · uji asap gateway.

| Metrik | Sebelum | Sesudah |
|---|---|---|
| Duplikasi kode (jscpd) | 4,40% (9 klon, 61 baris) | 1,16% (3 klon, 20 baris) |
| `await req.json()` tanpa guard | 6 titik | 0 |
| Query SQL mentah (`$queryRaw`, dst.) | 0 | 0 |
| Kode mati (flag unused) | 0 | 0 |
| Selisih kunjungan siswa-ke-tempat setelah 40 siklus (maks) | 9-11 | 1-2 |
| Query DB saat generate jadwal (N=300, **diukur** di PostgreSQL) | 901 | 12 |
| Kerentanan `npm audit` (web-app) | Next 14.2.15: banyak, termasuk bypass middleware | Next 16.4.6: **0** |

## A. Temuan yang DIPERBAIKI

### Dependensi
| # | Temuan | Bukti | Perbaikan |
|---|---|---|---|
| A1 | Next 14.2.15 rentan; termasuk **bypass otorisasi middleware** (proteksi halaman memakai middleware) | `npm audit` | **Migrasi ke Next 16 + React 19 (kini 16.4.6; naik dari 16.4.3 karena advisori moderat baru pada <=16.4.4, perbaikan non-breaking)** (audit: 0 kerentanan). Perubahan: `middleware.ts` -> `proxy.ts`, `@types/react` 19, komentar `turbopackIgnore` pada 3 baris `storage.ts` (Turbopack memperingatkan penelusuran seluruh proyek; kini 0 peringatan), dan `images.unoptimized` dihapus karena hanya mitigasi untuk 14.x |

### Logika / data
| # | Temuan | Bukti | Perbaikan |
|---|---|---|---|
| A2 | Distribusi **tidak merata** jangka panjang (pilih acak murni) padahal spesifikasi mensyaratkan merata | Simulasi 40 siklus x 5 seed: selisih maks 9-11 (rata-rata 3,3-5,5) | Pilih tempat paling jarang dikunjungi siswa; selisih maks 1-2 |
| A3 | Riwayat ditulis saat status DRAFT; draft yang dibuang tetap meracuni Fairness Rule, dan generate ulang mustahil (409) | Baca alur `generateJadwal` + `/acak` | Riwayat siklus berjalan dikecualikan; re-roll DRAFT menghapus jadwal+riwayat; `/acak` memakai ulang DRAFT |
| A4 | Hari/minggu dihitung dengan zona server (server UTC -> Senin bergeser 7 jam); akhir siklus = Minggu 00:00 | Baca `nextMonday`; tes 4 kasus (dihitung independen di Python) | `nextMondayWIB`, `endOfWeek` (Minggu 23:59:59 WIB), format tanggal Asia/Jakarta |
| A5 | `isActive`/`role` hanya dicek saat login; JWT berlaku 8 jam, jadi user nonaktif/diturunkan tetap bisa mengakses API | Baca `authorize` + middleware | `requireUser()` memverifikasi ulang ke DB (konsekuensi: 1 query per permintaan API) |
| A6 | `riwayat_penempatan` dan `wa_session` tanpa FK (baris yatim), tanpa indeks `expiresAt`/`picId` | Baca skema | FK + cascade + indeks; `unique(siklusId,userId)` pada riwayat |
| A7 | Foto di `public/` yang ditulis saat runtime tidak disajikan `next start` (per dokumentasi Next; **tidak diuji di sini**) | Baca kode + dokumentasi | Simpan di `UPLOAD_DIR`, sajikan lewat `/api/files/:name` |
| A8 | Sesi WA kedaluwarsa dan fotonya tidak pernah dibersihkan (tabel dan disk tumbuh) | Baca `handleImage` | Pembersihan oportunistik sesi + file yatim |

### Efisiensi / struktur data
| # | Temuan | Bukti | Perbaikan |
|---|---|---|---|
| A9 | Simpan jadwal: 3N+1 insert berurutan dalam transaksi interaktif (default timeout Prisma 5 dtk). **Risiko gagal pada data besar / DB jarak jauh** | **Diukur** (PostgreSQL 16, 300 siswa): 901 vs 12 query; waktu lokal 1,1-1,4 dtk vs 0,14-0,19 dtk. Pada DB jarak jauh waktu pola lama ≈ 901 x RTT (mis. RTT 20 ms ≈ 18 dtk > timeout default 5 dtk; ini ekstrapolasi, bukan pengukuran. Di DB lokal pola lama masih di bawah 5 dtk) | `createMany`, timeout 30 dtk, cek status DRAFT ulang di dalam transaksi |
| A10 | `findTempat` memuat seluruh tabel tiap perintah | Baca kode | Cari persis lewat indeks unik; baru `contains` (maks 10) |
| A11 | Panel PIC mengirim N request PATCH paralel (tidak atomik, sebagian bisa gagal) | Baca UI | 1 request `POST /api/validasi/tempat/:id` dalam 1 transaksi |
| A12 | Slot sebagai array yang difilter tiap siswa (O(N·S)) | - | `Map<tempat, sisa>` O(N·T). **Catatan koreksi:** ini bukan masalah CPU nyata (lama 9,8 ms vs baru 7,8 ms untuk 1000 siswa); alasan perubahan hanyalah mendukung A2 |

### Injeksi / validasi input
| # | Temuan | Bukti | Perbaikan |
|---|---|---|---|
| A13 | SQL injection | `grep` raw query = 0; seluruh akses via Prisma terparameter | Tidak ada temuan |
| A14 | `fotoBuktiUrl` menerima string bebas (`javascript:`/URL luar tersimpan; stored XSS bila dirender sebagai tautan) | Baca `PATCH /api/validasi/:id` | Harus URL `/api/files/<uuid>.<ext>` milik sistem; tes 5 URL jahat ditolak |
| A15 | Upload memercayai MIME dari klien | Baca `saveImage` | Deteksi magic bytes JPEG/PNG/WebP; tes: HTML, SVG, PDF, EXE, GIF ditolak |
| A16 | Path traversal pada penyajian file | Desain | Nama file wajib regex UUID; tes `../`, `%2f`, absolut ditolak |
| A17 | Base64 gambar di-decode tanpa batas ukuran di server (lonjakan memori) | Baca `handleImage` | Cek panjang sebelum decode + batas body 8 MB |
| A18 | 6 titik `req.json()` tanpa guard -> JSON rusak = HTTP 500; tanpa batas ukuran; tanpa cek content-type | `grep` | `readJson()` (415/413/400) + batas panjang per field |
| A19 | Teks buatan pengguna (nama, catatan) dapat merusak format WhatsApp (`*`, `_`, `~`, `` ` ``). Dampak kosmetik | Baca | Netralisasi `wa()` |

### Penanganan error dan logging
| # | Temuan | Bukti | Perbaikan |
|---|---|---|---|
| A20 | Semua error Prisma jadi 404 (PATCH tempat) atau 500 (P2002/P2003 di users/siklus) | Baca | `route()` memetakan P2002->409, P2003->400, P2025->404; sisanya 500 + `reqId` di log |
| A21 | Tombol Accepted ditekan dua kali: `delete` sesi gagal (P2025) -> 500 generik | Baca | Klaim sesi atomik di transaksi; yang kedua mendapat pesan 409 ramah |
| A22 | Hampir tanpa logging (satu `console.error`), tidak ada jejak aksi penting | `grep console.` | Log JSON: login berhasil/gagal, generate, publish, validasi, perubahan user. Nomor/email disamarkan; **isi pesan tidak dicatat** |
| A23 | UI: `list.map` crash saat API membalas objek error; klik ganda mengirim dua kali | Baca | `api()` helper + state `busy` |

### Gateway WhatsApp
| # | Temuan | Bukti | Perbaikan |
|---|---|---|---|
| A24 | Notifikasi massal `sleep(1,2 dtk) x N` di dalam handler memblokir **semua** pesan masuk (300 siswa ≈ 6 menit) | Baca; tes `outbox` | Antrean latar `createOutbox` |
| A25 | Semua pesan diproses berurutan lintas pengirim: satu panggilan API lambat (timeout 20 dtk) menahan semua orang | Baca | Antrean per pengirim (urut per orang, paralel antar orang) |
| A26 | Backlog offline / pesan terkirim ulang dijalankan ulang (mis. `/tempat tambah` -> duplikat) | Baca | Buang pesan > 2 menit + dedupe id pesan (TTL 10 menit) |
| A27 | Map rate-limit tak pernah dibersihkan (bocor memori) | Baca | Pemangkasan berkala; tes |
| A28 | Reconnect tetap 3 dtk tanpa penjagaan -> risiko soket/balasan ganda | Baca; **uji asap**: jeda 1,2,4,8 dtk tanpa crash | Backoff eksponensial (maks 30 dtk) + satu timer |
| A29 | Gagal unduh gambar tanpa balasan; nomor penuh di log; tanpa `unhandledRejection` | Baca | Balasan ramah, nomor disamarkan, handler global |

## Pemindaian ulang terhadap karpathy-guidelines
Dilakukan pada ZIP final yang diekstrak dari nol (bukan folder kerja): `tsc` (termasuk kode mati) bersih, 21 tes web-app + 6 tes gateway lulus. Temuan pemindaian dan tindak lanjutnya:

| Aturan | Temuan pada pekerjaan saya sendiri | Tindakan |
|---|---|---|
| #3 Surgical (yatim) | `addDays` di `dates.ts` kehilangan pemakainya akibat perubahan saya | Dihapus |
| #2 Simplicity | Level log `debug` tanpa pemanggil | Dihapus |
| #2 Simplicity | Batas `take: 2000` dan regex email di `/api/users` tidak berasal dari temuan | Dikembalikan ke perilaku asal |
| #4 Goal-driven | Pemetaan error (A20) belum punya tes reproduksi, padahal murni | Ditambah 1 tes (kini web-app 22) |
| #4 Goal-driven | Salah edit saya sendiri (kurung `}` hilang) tertangkap `tsc`, bukan tes | Diperbaiki; `tsc` + `next build` diulang |

**Peta bukti per temuan (aturan #4: tes yang mereproduksi bug):**
- Tes unit otomatis: A2, A4, A12, A14, A15, A16, A18, A20, A24-A27. A28: uji asap manual.
- **Tes integrasi PostgreSQL nyata (kini 30 tes, ditambahkan setelah pemindaian ini):** A3 (re-roll dan draft yang dibuang), A5 (token basi),
  A9 (diukur), A21 (tombol ganda serentak, 8 putaran), plus alur bot end-to-end (status, reject, catatan, accept, RBAC, kepemilikan PIC,
  rollback sesi). Tiap tes memuat **kontrol** yang membuktikan pola lama gagal: `delete` sesi tanpa klaim -> P2025; token lama tetap
  menyatakan ADMIN; logika riwayat naif memakai draft sebagai "terakhir"; pola lama 901 query.
  A6 (cascade) dan A10 (pencarian persis) tercakup sebagian oleh tes yang sama.
- A8 (foto yatim dibersihkan) dan A17 (batas ukuran base64) kini tercakup tes laporan-foto lewat bot.
- **Masih belum ada tes:** A7, A11 (route web), A19, A22, A23, A29, cabang `contains` pada A10, dan route API itu sendiri (HTTP).

## B. Koreksi klaim saya sendiri
- "Loop O(N·S) tidak efisien" **keliru** sebagai masalah CPU (lihat A12). Masalah nyata ada pada jumlah query DB (A9).
- Pada putaran sebelumnya saya menambah kontrol baru (rate limit login, header keamanan, dll.) tanpa temuan yang
  mendasarinya. Itu saya **hapus** dan pindahkan ke bagian C.
- Satu tes saya sendiri salah (ekspektasi tanggal), kode benar; diverifikasi independen sebelum tes diubah.

## C. Dilaporkan, TIDAK diubah (butuh keputusan Anda)
| # | Hal | Risiko |
|---|---|---|
| C1 | Tidak ada pembatasan percobaan login (brute-force) | Sedang-tinggi |
| C2 | Tidak ada header keamanan (CSP, X-Frame-Options, Referrer-Policy) | Sedang |
| C3 | Seed membuat akun dengan password default `password123` | Tinggi bila dipakai di produksi |
| C4 | Tidak ada rate limit di sisi server untuk `/api/bot` dan `/api/upload` (hanya di gateway) | Sedang |
| C5 | Nama + kelas siswa terlihat publik di `/jadwal` dan `/api/jadwal` | Kebijakan privasi sekolah |
| C6 | Admin terakhir bisa menonaktifkan/menurunkan dirinya (sistem tanpa admin) | Rendah-sedang |
| C7 | Publish dari web tidak mengirim notifikasi WhatsApp (notifikasi hanya lewat respons `/api/bot`); butuh outbox/polling | Fungsional |
| C8 | Konfirmasi `/ya` dan rate limiter di memori (satu instance saja) | Skala |
| C9 | `NEXTAUTH_SECRET`/`BOT_API_KEY` lemah tidak ditolak saat startup | Sedang |
| C10 | Akun ber-role PIC tidak ikut diacak sebagai peserta | Desain, konfirmasi |
| C11 | Tidak ada retensi/penghapusan otomatis foto lama | Penyimpanan |

## D. Versi Next.js: SELESAI (Next 16.4.6 + React 19)
Opsi yang sebelumnya diusulkan sudah dikerjakan. Verifikasi pada kode hasil migrasi:

| Pemeriksaan | Hasil |
|---|---|
| `tsc --noEmit --noUnusedLocals --noUnusedParameters` | bersih |
| `next build` (Turbopack) | terkompilasi, 0 peringatan, proxy terdaftar |
| `npm audit --omit=dev` | 0 kerentanan |
| Tes unit / tes integrasi PostgreSQL nyata | 35/35 unit / 34/34 integrasi (+ gateway 11/11) |
| Smoke `next start` | `/login` 200; `/admin/*` dan `/pic/*` tanpa login 307; `POST /api/bot` tanpa kunci 401 |

Catatan: `@types/react-dom` tidak diperlukan (tidak ada impor `react-dom` di kode). `next-auth` 4.24.15 terpasang tanpa konflik peer di Next 16.
`package-lock.json` belum disertakan: setelah `npm install` pertama, simpan lock file yang terbentuk.

## E. Fitur baru setelah audit (permintaan Anda)
| Fitur | Bukti |
|---|---|
| **Foto bukti diproses ffmpeg**: JPEG, sisi terpanjang 1600 px (tidak diperbesar), `-q:v 4`, metadata/EXIF/GPS dibuang, orientasi EXIF diterapkan | Foto 12 MP: **2,12 MB -> 114 KB** (±170 ms). Tes: arah putar EXIF 1/3/6/8 diverifikasi lewat **warna piksel**; teks rahasia di metadata hilang dari keluaran; PNG/WebP -> JPEG |
| Pengamanan ffmpeg: format dipaksa dari magic bytes, resolusi diperiksa **sebelum** didekode (maks 50 MP), batas waktu 15 dtk, batas keluaran 5 MB, maks 2 proses serentak, **gagal tertutup** bila ffmpeg tidak ada | Tes: bom piksel 56 MP (berkas <1 MB) ditolak <4 dtk; data rusak -> 400; limiter tidak melampaui batas; PATH tanpa ffmpeg -> 503 dan tidak ada file tersimpan |
| Foto tersimpan **ditampilkan** (kini di panel/bot **Tim 5R**, menggantikan panel PIC) | Tes ujung-ke-ujung via bot di PostgreSQL: foto -> olah -> tombol -> tersimpan di validasi -> bisa dibuka |
| `/pesan <tempat[,tempat2]> <isi>` dan `/siaran <isi>` (admin -> anggota + PIC), pratinjau jumlah penerima, konfirmasi `/ya` | 10 tes PostgreSQL + **uji mutasi** (3 perusakan kode kunci semuanya tertangkap tes yang dimaksud): penerima tepat, tanpa nomor kembar, pengirim dikecualikan, tanpa nomor/nonaktif dilewati, multi-baris, RBAC, hitung ulang saat `/ya` |

Batas: foto sebenarnya dari HP belum diuji (fixture sintetis); ukuran 114 KB berlaku untuk gambar uji, foto asli biasanya lebih besar. Diuji di ffmpeg 6.1.1. `/pesan` satu arah (balasan tidak diteruskan).

## Batas verifikasi (jujur)
- **Lingkungan tes integrasi berbeda dari yang dikirim:** engine Prisma 5.22 tidak bisa diunduh di sandbox, jadi tes berjalan dengan
  **Prisma 6.19 + driver adapter `pg`** terhadap **PostgreSQL 16 nyata**. Kode aplikasi sama persis (hanya instance `prisma` yang
  disuntikkan lewat `globalThis`), tetapi **tes belum pernah dijalankan di Prisma 5.22**. Tes dirancang berjalan di keduanya
  (type-check terhadap 5.22 bersih), namun jalankan sekali di mesin Anda untuk memastikan.
- Skema tabel di sandbox dibangkitkan dari skema Prisma lewat DMMF (tanpa `schema-engine`), bukan `prisma db push`. Unique, FK, dan
  cascade mengikuti skema; **indeks tidak ikut dibuat**, jadi tes tidak membuktikan manfaat indeks.
- Belum ada koneksi WhatsApp nyata; route HTTP (di luar `handlers.ts`/service) belum diuji lewat permintaan HTTP sungguhan.
- Blok error "Prisma Client could not locate the Query Engine" saat `next build` di sandbox adalah artefak sandbox, bukan bug kode.
- Server PostgreSQL di sandbox sempat mati di tengah sesi (dihentikan dari luar, bukan crash); tes diulang setelah server dijalankan
  kembali dan hasilnya konsisten.

## Verifikasi ulang
```bash
cd 06-mvp-code/web-app && npm install && npx prisma generate && npm run typecheck && npm test && npm audit --omit=dev
cd ../whatsapp-bot && npm install && npm test
# tes integrasi (DB uji KOSONG, bukan produksi; tes mengosongkan tabel):
DATABASE_URL="$DATABASE_URL_TEST" npx prisma db push && DATABASE_URL_TEST=postgresql://... npm run test:integration
```
