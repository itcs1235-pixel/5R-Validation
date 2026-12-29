// Deteksi foto yang dipakai ulang: sidik visual 64-bit (dHash) + jarak Hamming. Murni, tanpa ffmpeg/DB agar mudah diuji.

/** Bit sidik dari 72 piksel abu-abu 9x8: bandingkan tiap piksel dengan tetangga kanannya. Hasil heksadesimal 16 karakter. */
export function dHashDariPiksel(p: Uint8Array): string {
  if (p.length < 72) throw new Error("piksel kurang");
  let v = 0n;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) v = (v << 1n) | (p[y * 9 + x] > p[y * 9 + x + 1] ? 1n : 0n);
  return v.toString(16).padStart(16, "0");
}

export function hamming(a: string, b: string): number {
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`), n = 0;
  for (; x; x &= x - 1n) n++;
  return n;
}

/** Ambang (bisa diatur lewat env): <= TOLAK ditolak sebagai foto yang sama; <= PERINGATAN diberi tanda untuk Tim 5R. */
export const AMBANG = {
  tolak: Number(process.env.FOTO_MIRIP_TOLAK ?? 5),
  peringatan: Number(process.env.FOTO_MIRIP_PERINGATAN ?? 12),
};

export type FotoLama = { hash: string | null; waktu: Date; area: string };

export function cariMirip(hash: string, lama: FotoLama[]): { jarak: number; foto: FotoLama } | null {
  let terbaik: { jarak: number; foto: FotoLama } | null = null;
  for (const f of lama) {
    if (!f.hash) continue;
    const jarak = hamming(hash, f.hash);
    if (!terbaik || jarak < terbaik.jarak) terbaik = { jarak, foto: f };
  }
  return terbaik && terbaik.jarak <= AMBANG.peringatan ? terbaik : null;
}
