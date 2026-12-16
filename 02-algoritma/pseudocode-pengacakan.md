# Algoritma Pengacakan Jadwal Piket 5R

**Tujuan:** (1) distribusi merata, baik per siklus (sesuai kapasitas) maupun jangka panjang per siswa;
(2) **Fairness Rule**: siswa tidak mendapat tempat yang sama dengan siklus sebelumnya.

**Bukti pemerataan (simulasi 40 siklus x 5 seed):** algoritma acak murni membiarkan satu siswa mengunjungi satu tempat
hingga 9-11 kali lebih sering daripada tempat lain (rata-rata selisih 3,3-5,5). Dengan pemilihan "paling jarang
dikunjungi": selisih maksimum 1-2. Kedua versi cepat di CPU (1000 siswa: ~10 ms vs ~8 ms), jadi pemilihan ini
dibuat demi pemerataan, bukan performa.

## Struktur data
- `remaining: Map<tempatId, sisaSlot>` (bukan array slot yang difilter ulang): per siswa O(T), total O(N log N + N*T).
- `visits: Map<userId, Map<tempatId, jumlah>>` dan `terakhir: Map<userId, tempatId>` dari SATU query `groupBy`.

## Pseudocode (scheduler-core.ts, murni, tanpa DB)
```
buildAssignment(siswa, tempat, terakhir, visits):
  remaining = {tempat.id: kapasitas}; IF sum(remaining) < len(siswa): THROW 409
  order = SHUFFLE(siswa) lalu SORT STABIL BY totalKunjungan ASC   // seri tidak selalu berurutan sama
  FOR s IN order:
     cand = [t FOR t IN remaining IF remaining[t] > 0 AND t != terakhir[s]]
     IF cand tidak kosong:
        t = tempat di cand dengan visits[s][t] terkecil (seri: acak berbobot sisa slot)
     ELSE IF trySwap(s):          // 1 langkah: s ambil tempat entri lain, entri itu pindah ke slot sisa
        continue
     ELSE: t = acak dari slot sisa; WARNING("fairness dilanggar")   // pengulangan SELALU dilaporkan
     remaining[t] -= 1; hasil[s] = t
```

## Persistensi (scheduler.ts) - 1 transaksi, ~6 query (bukan 3N+1)
```
cek status DRAFT (di dalam transaksi) -> deleteMany riwayat+jadwal siklus ini (re-roll aman)
-> createMany jadwal -> findMany id -> createMany validasi(PENDING) -> createMany riwayat
```
Riwayat siklus yang sedang di-generate DIKECUALIKAN saat membaca riwayat, dan dihapus saat re-roll, sehingga draft yang
dibuang tidak mencemari Fairness Rule.

## Trigger
- Manual: web (`POST /api/siklus/:id/generate`, boleh diulang selama DRAFT) atau WhatsApp admin (`/acak` lalu `/ya`).
- Otomatis (roadmap, belum ada di MVP): cron memanggil `generateJadwal` yang sama.

## Edge case
| Kasus | Penanganan |
|---|---|
| Siswa baru tanpa riwayat | Semua tempat valid |
| Tidak ada siswa / kapasitas < jumlah siswa | HttpError 409 dengan pesan jelas |
| Tempat dinonaktifkan | `isActive=false`, histori aman; dikecualikan saat generate berikutnya |
| Konfigurasi mustahil (mis. kapasitas 8/1/1 untuk 10 siswa) | Semua tetap terjadwal, kapasitas tidak terlampaui, tiap pengulangan = 1 peringatan |
| Dua admin menekan generate/publish bersamaan | Status DRAFT dicek ulang di dalam transaksi; publish memakai updateMany bersyarat |
