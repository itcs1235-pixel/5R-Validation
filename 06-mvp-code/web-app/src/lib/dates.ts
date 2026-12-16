// Semua perhitungan hari/minggu memakai zona Asia/Jakarta (WIB, UTC+7), bukan zona server,
// agar "Senin 00:00" tidak bergeser pada server berzona UTC.
const WIB_MS = 7 * 3600_000;
const DAY = 86_400_000;

/** Senin berikutnya pukul 00:00 WIB (strictly setelah `from`). */
export function nextMondayWIB(from = new Date()): Date {
  const t = new Date(from.getTime() + WIB_MS); // bidang UTC pada `t` = jam dinding WIB
  const add = ((8 - t.getUTCDay()) % 7) || 7;
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + add) - WIB_MS);
}
/** Akhir minggu: tepat sebelum Senin berikutnya (Minggu 23:59:59 WIB). */
export const endOfWeek = (mulai: Date) => new Date(mulai.getTime() + 7 * DAY - 1000);

const TZ = "Asia/Jakarta";
export const fmtTanggal = (d: Date | string) => new Date(d).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: TZ });
export const fmtWaktu = (d: Date | string) => new Date(d).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: TZ });
export const namaSiklus = (mulai: Date) => `Minggu ${fmtTanggal(mulai)}`;

/** "26 Nov 2026 06.47 WIB" (zona WIB; jam dengan titik seperti penulisan di laporan; aman untuk filter ffmpeg). */
export function waktuWatermark(d: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: TZ })
      .formatToParts(d).map((x) => [x.type, x.value])
  );
  return `${p.day} ${p.month} ${p.year} ${p.hour}.${p.minute} WIB`;
}
