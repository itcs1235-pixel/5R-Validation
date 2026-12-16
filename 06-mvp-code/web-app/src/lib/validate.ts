import { HttpError } from "./errors";

export function reqString(v: unknown, field: string, max = 200): string {
  if (typeof v !== "string" || !v.trim()) throw new HttpError(400, `${field} wajib diisi`);
  if (v.length > max) throw new HttpError(400, `${field} maksimal ${max} karakter`);
  return v.trim();
}
export function optString(v: unknown, field: string, max = 500): string | null {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string") throw new HttpError(400, `${field} harus teks`);
  if (v.length > max) throw new HttpError(400, `${field} maksimal ${max} karakter`);
  return v.trim() || null;
}

/** Satu aturan kapasitas (sebelumnya ditulis ulang 4x: API POST, API PATCH, bot tambah, bot ubah). */
export function parseKapasitas(x: unknown): number {
  const n = typeof x === "number" ? x : typeof x === "string" && /^\d{1,3}$/.test(x.trim()) ? Number(x) : NaN;
  if (!Number.isInteger(n) || n < 1 || n > 50) throw new HttpError(400, "Kapasitas harus bilangan bulat 1-50");
  return n;
}
