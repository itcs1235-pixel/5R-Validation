// Fungsi murni hari libur (tanpa database) agar mudah diuji.

/** Tanggal kalender WIB "YYYY-MM-DD". */
export const tanggalWIB = (d: Date = new Date()) => d.toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });

/** Hari aktif bot (0=Minggu..6=Sabtu) dari BOT_HARI_AKTIF, bawaan Senin-Jumat. */
export function hariAktif(env = process.env.BOT_HARI_AKTIF): number[] {
  const v = (env ?? "1,2,3,4,5").split(",").map((x) => Number(x.trim())).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6);
  return v.length ? v : [1, 2, 3, 4, 5];
}

export function adalahLibur(ymd: string, daftarLibur: Set<string>, aktif: number[] = hariAktif()): boolean {
  const hari = new Date(`${ymd}T00:00:00Z`).getUTCDay();
  return !aktif.includes(hari) || daftarLibur.has(ymd);
}

export function tanggalValid(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
}
