/**
 * Inti algoritma pengacakan (murni, tanpa database) -> mudah diuji dan disimulasikan.
 *
 * Struktur data: slot dikelompokkan per tempat -> Map<tempatId, sisaSlot>.
 * Per siswa kerja O(T) (T = jumlah tempat), total O(N log N + N*T), bukan O(N*S) seperti
 * saat setiap slot disimpan sebagai elemen array yang difilter ulang tiap iterasi.
 */
import { HttpError } from "./errors";

export type Siswa = { id: string; nama: string };
export type TempatSlot = { id: string; kapasitas: number };
export type Visits = Map<string, Map<string, number>>; // userId -> (tempatId -> berapa kali pernah piket)
export type Placement = { siswaId: string; tempatId: string };
export type Rng = () => number;

export function shuffle<T>(arr: T[], rng: Rng = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Dari kandidat, ambil yang paling jarang dikunjungi siswa; seri dipilih acak berbobot sisa slot. */
function pickLeastVisited(cand: string[], v: Map<string, number> | undefined, remaining: Map<string, number>, rng: Rng): string {
  let best = Infinity;
  let ties: string[] = [];
  for (const t of cand) {
    const n = v?.get(t) ?? 0;
    if (n < best) { best = n; ties = [t]; } else if (n === best) ties.push(t);
  }
  let total = 0;
  for (const t of ties) total += remaining.get(t) ?? 0;
  let r = rng() * total;
  for (const t of ties) { r -= remaining.get(t) ?? 0; if (r < 0) return t; }
  return ties[ties.length - 1];
}

/** Backtracking 1-langkah: siswa mengambil tempat entri lain; entri itu pindah ke slot sisa yang valid baginya. */
function trySwap(sid: string, last: Map<string, string>, assigned: Placement[], remaining: Map<string, number>): string | null {
  const lastS = last.get(sid);
  for (const e of assigned) {
    if (e.tempatId === lastS) continue;
    const lastE = last.get(e.siswaId);
    for (const [q, n] of remaining) {
      if (n > 0 && q !== lastE && q !== e.tempatId) {
        remaining.set(q, n - 1);
        const taken = e.tempatId;
        e.tempatId = q;
        return taken;
      }
    }
  }
  return null;
}

export function buildAssignment(i: { siswa: Siswa[]; tempat: TempatSlot[]; terakhir: Map<string, string>; visits: Visits; rng?: Rng }) {
  const rng = i.rng ?? Math.random;
  if (i.siswa.length === 0) throw new HttpError(409, "Tidak ada siswa aktif untuk dijadwalkan.");

  const remaining = new Map<string, number>();
  let totalSlot = 0;
  for (const t of i.tempat) if (t.kapasitas > 0) { remaining.set(t.id, t.kapasitas); totalSlot += t.kapasitas; }
  if (totalSlot < i.siswa.length) {
    throw new HttpError(409, `Kapasitas tempat piket (${totalSlot}) tidak cukup untuk ${i.siswa.length} siswa. Tambah tempat atau kapasitas terlebih dahulu.`);
  }

  // Prioritas: siswa dengan total riwayat paling sedikit diproses dulu. Shuffle sebelum sort stabil
  // supaya siswa seri tidak selalu berurutan sama (bias urutan DB).
  const totals = new Map<string, number>();
  for (const s of i.siswa) {
    let sum = 0;
    for (const n of i.visits.get(s.id)?.values() ?? []) sum += n;
    totals.set(s.id, sum);
  }
  const order = shuffle(i.siswa, rng).sort((a, b) => totals.get(a.id)! - totals.get(b.id)!);

  const nama = new Map(i.siswa.map((s) => [s.id, s.nama]));
  const hasil: Placement[] = [];
  const warnings: string[] = [];

  for (const s of order) {
    const last = i.terakhir.get(s.id);
    const cand: string[] = [];
    for (const [tid, n] of remaining) if (n > 0 && tid !== last) cand.push(tid);

    if (cand.length > 0) {
      const t = pickLeastVisited(cand, i.visits.get(s.id), remaining, rng);
      remaining.set(t, remaining.get(t)! - 1);
      hasil.push({ siswaId: s.id, tempatId: t });
      continue;
    }
    const swapped = trySwap(s.id, i.terakhir, hasil, remaining);
    if (swapped) { hasil.push({ siswaId: s.id, tempatId: swapped }); continue; }

    // Fallback terakhir: izinkan pengulangan, tetapi WAJIB dilaporkan
    const any = [...remaining].filter(([, n]) => n > 0).map(([t]) => t);
    const t = any[Math.floor(rng() * any.length)];
    remaining.set(t, remaining.get(t)! - 1);
    hasil.push({ siswaId: s.id, tempatId: t });
    warnings.push(`Fairness rule dilanggar untuk ${nama.get(s.id)}: tidak ada slot lain yang valid.`);
  }
  return { hasil, warnings, totalSlot };
}
