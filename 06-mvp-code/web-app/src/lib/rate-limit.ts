/**
 * Pembatas laju jendela-geser per kunci (nomor WA / email). Memori proses: cukup untuk satu instance;
 * pakai Redis bila nanti dijalankan lebih dari satu instance.
 * hit() -> "ok" (lolos) | "tegur" (pertama kali ditolak dalam jendela: beri tahu pengguna) | "diam" (tolak tanpa membalas).
 */
export type Hasil = "ok" | "tegur" | "diam";

export function createLimiter(max: number, windowMs: number, now: () => number = Date.now) {
  const hits = new Map<string, number[]>();
  const tegur = new Map<string, number>();
  return {
    hit(key: string): Hasil {
      const t = now();
      if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || v[v.length - 1] < t - windowMs) { hits.delete(k); tegur.delete(k); }
      const arr = (hits.get(key) ?? []).filter((x) => x > t - windowMs);
      if (arr.length < max) { arr.push(t); hits.set(key, arr); return "ok"; }
      hits.set(key, arr);
      const tg = tegur.get(key);
      if (tg !== undefined && tg > t - windowMs) return "diam";
      tegur.set(key, t);
      return "tegur";
    },
  };
}

/** Pesan beruntun yang sama persis dalam jeda pendek dianggap pantulan/spam. */
export function createDuplicateGuard(gapMs: number, now: () => number = Date.now) {
  const last = new Map<string, { s: string; t: number }>();
  return (key: string, isi: string): boolean => {
    const t = now(), p = last.get(key);
    last.set(key, { s: isi, t });
    if (last.size > 5000) for (const [k, v] of last) if (v.t < t - gapMs) last.delete(k);
    return !!p && p.s === isi && t - p.t < gapMs;
  };
}

export const botLimiter = createLimiter(15, 60_000);          // 15 pesan / menit / nomor
export const fotoLimiter = createLimiter(6, 10 * 60_000);     // 6 foto / 10 menit / nomor
export const loginLimiter = createLimiter(8, 10 * 60_000);    // 8 percobaan masuk / 10 menit / email
export const duplikat = createDuplicateGuard(2_500);

/** Satu pintu untuk pesan bot: laju umum, laju foto, lalu pesan kembar. Setiap pesan dihitung tepat sekali. */
export function cekSpamBot(from: string, isi: { image?: boolean; text?: string; button?: string }, l = { umum: botLimiter, foto: fotoLimiter, kembar: duplikat }): Hasil {
  const umum = l.umum.hit(from);
  if (umum !== "ok") return umum;
  if (isi.image) return l.foto.hit(from);
  return l.kembar(from, `${isi.text ?? ""}|${isi.button ?? ""}`) ? "diam" : "ok";
}
