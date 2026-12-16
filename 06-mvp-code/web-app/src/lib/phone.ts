/** Normalisasi nomor WhatsApp ke format 628xxxxxxxxxx (tanpa '+'). Kembalikan null jika tidak valid. */
export function normalizePhone(input: string): string | null {
  let d = input.replace(/\D/g, "");
  if (d.startsWith("0")) d = "62" + d.slice(1);
  if (d.startsWith("8")) d = "62" + d;
  return /^\d{9,15}$/.test(d) ? d : null;
}
