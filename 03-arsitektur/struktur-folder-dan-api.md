# Struktur Folder & Spesifikasi API

**Stack:** Next.js 14 (App Router, API Routes) · Tailwind CSS · Prisma + PostgreSQL · NextAuth (Credentials, JWT)
· Bot WhatsApp (Node.js + Baileys) sebagai proses terpisah.

## Struktur Folder

```
sistem-5r/
├── web-app/                         # Next.js (frontend + backend)
│   ├── prisma/schema.prisma, seed.ts
│   └── src/
│       ├── app/
│       │   ├── login/page.tsx
│       │   ├── admin/tempat-piket/page.tsx   # CRUD tempat + trigger acak
│       │   ├── admin/anggota/page.tsx         # kelola siswa/PIC + daftar nomor WhatsApp
│       │   ├── tim5r/validasi/page.tsx        # antrean + foto + setuju/tolak (Tim 5R)
│       │   ├── jadwal/page.tsx                # jadwal publik siswa
│       │   └── api/
│       │       ├── auth/[...nextauth]/route.ts
│       │       ├── tempat-piket/route.ts, [id]/route.ts
│       │       ├── siklus/route.ts, [id]/generate/route.ts
│       │       ├── jadwal/route.ts
│       │       ├── validasi/route.ts, [id]/route.ts, tempat/[tempatId]/route.ts
│       │       ├── files/[name]/route.ts           # sajikan foto bukti (login)
│       │       ├── users/route.ts, [id]/route.ts   # manajemen anggota/PIC + nomor WA
│       │       ├── upload/route.ts                 # foto bukti dari web
│       │       └── bot/route.ts               # gateway WhatsApp -> logika
│       ├── lib/ prisma.ts, auth.ts, rbac.ts, http.ts (route(), readJson), log.ts, storage.ts, image.ts (ffmpeg),
│       │        scheduler-core.ts (murni) + scheduler.ts (DB), dates.ts, status.ts, validate.ts,
│       │        services/ siklus.service.ts, tempat.service.ts, laporan.service.ts (unggah/antrean), validasi.service.ts (mesin status)
│       │        bot/handlers.ts                # parser + handler perintah WA
│       └── proxy.ts                           # proteksi halaman per role (JWT; di Next 16 menggantikan middleware.ts); data diamankan di API
└── whatsapp-bot/                    # transport WhatsApp (Baileys)
    ├── index.js, package.json, .env.example
```

## RBAC
```
/admin/**  -> ADMIN          /pic/**  -> PIC (hanya tempat miliknya)      /jadwal -> semua login
/api/**    -> cek role di tiap handler (defense in depth, middleware saja tidak cukup)
/api/bot   -> header x-bot-key; role ditentukan dari nomor WA terdaftar
```

## API Endpoints

| Method | Endpoint | Role | Deskripsi |
|---|---|---|---|
| POST | `/api/auth/callback/credentials` | Publik | Login (NextAuth) |
| GET | `/api/tempat-piket` | Semua login | Daftar tempat aktif |
| POST | `/api/tempat-piket` | Admin | Tambah tempat (slug otomatis) |
| PATCH | `/api/tempat-piket/:id` | Admin | Ubah nama/kapasitas/PIC/aktif |
| DELETE | `/api/tempat-piket/:id` | Admin | Soft delete |
| GET/POST | `/api/siklus` | Admin | Daftar / buat siklus (DRAFT) |
| POST | `/api/siklus/:id/generate` | Admin | Jalankan/ulang algoritma pengacakan (hanya siklus DRAFT) |
| PATCH | `/api/siklus/:id` | Admin | DRAFT -> ACTIVE -> CLOSED |
| GET | `/api/jadwal` | Semua login | Jadwal siklus aktif |
| GET | `/api/validasi` | Tim 5R, Admin (baca) | Semua area siklus aktif + status + foto terbaru (antrean = MENUNGGU) |
| POST | `/api/validasi/tempat/:tempatId` | **Tim 5R saja** | `{status: DISETUJUI\|DITOLAK, catatan}`; catatan wajib saat DITOLAK; 1 transaksi, mesin status Gambar 7 |
| GET | `/api/files/:name` | Semua login | Sajikan foto bukti (nama = UUID.ext, divalidasi regex) |
| GET/POST | `/api/users` | Admin | Daftar / tambah anggota (siswa, PIC, admin) + nomor WhatsApp |
| PATCH | `/api/users/:id` | Admin | Ubah role, nomor WA, aktif/nonaktif, reset password |
| POST | `/api/bot` | Gateway (x-bot-key) | Terima `{from, text}` atau `{from, image, caption}` atau `{from, button}`; balas `{reply, buttons?, notify?[]}` |

### Kontrak `/api/bot`
```jsonc
// Request teks
{ "from": "6281234567890", "text": "/status kantin" }
// Request gambar
{ "from": "6281234567890", "image": "<base64>", "mime": "image/jpeg", "caption": "/kantin lantai dipel" }
// Request tombol
{ "from": "6281234567890", "button": "ok:ckx123" }

// Response
{
  "reply": "Foto diterima untuk Kantin. Validasi hasil kebersihan?",
  "buttons": [ { "id": "ok:ckx123", "text": "Disetujui" }, { "id": "no:ckx123", "text": "Ditolak" } ],
  "image": "<base64 JPEG, opsional: balasan dikirim sebagai foto>",
  "notify": [ { "to": "6285555555555", "text": "Piket Kantin DITOLAK...", "image": "<base64, opsional>" } ]
}
```
