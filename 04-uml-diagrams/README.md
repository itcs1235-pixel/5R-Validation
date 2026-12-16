# Diagram UML / ERD

Setiap diagram ada dalam file terpisah: `.svg` (vektor, sumber) dan `.png` (screenshot).
Notasi mengikuti UML 2.5 (ISO/IEC 19505) untuk diagram perilaku dan struktur; ERD memakai kardinalitas 1 / 0..1 / 0..*.

| # | File | Jenis | Isi |
|---|---|---|---|
| 1 | 01-use-case-diagram | UML Use Case | Aktor Admin, PIC, Siswa, Cron; fitur web dan bot WhatsApp |
| 2 | 02-class-diagram | UML Class | Entitas, service (Scheduler, WhatsAppBot), enum, relasi |
| 3 | 03-erd-diagram | ERD | Tabel, PK/FK, kardinalitas (**versi sebelum Tahap 1**: masih memuat wa_session) |
| 4 | 04-sequence-pengacakan | UML Sequence | Trigger pengacakan jadwal dari dashboard |
| 5 | 05-sequence-validasi-pic-whatsapp | UML Sequence | Foto + tag + tombol (**versi lama**: PIC memotret dan memvalidasi) |
| 6 | 06-activity-pengacakan | UML Activity | Alur algoritma, fairness rule, swap, fallback |
| 7 | 07-component-diagram | UML Component | Web app, API, Bot, Scheduler, DB, storage |

Catatan: pada Component Diagram, "Notification Service" adalah komponen logis; di MVP implementasinya berupa field
`notify` pada respons `/api/bot` yang dikirim oleh gateway. "Cron Job" adalah roadmap.

## Status kemutakhiran (setelah Tahap 1 sesuai laporan)
Sumber kebenaran skema sekarang adalah `01-database/schema.prisma`. Diagram berikut **belum diperbarui** dan menggambarkan desain lama:
01 (use case: aktor Tim 5R belum ada), 02 (class), 03 (ERD: `wa_session` sudah dihapus; ada `foto_bukti` dan `keputusan_validasi`),
05 (sequence: alur kini mahasiswa -> Tim 5R). 04, 06, 07 masih berlaku, kecuali 07 yang belum menggambar Tim 5R. Rujukan desain resmi:
Gambar 5-9 pada laporan analisis. Perbarui diagram ini bila akan dikumpulkan sebagai dokumen.
