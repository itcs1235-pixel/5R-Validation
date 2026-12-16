import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { HttpError } from "./errors";
import { processImage, type Watermark } from "./image";

// Komentar turbopackIgnore: path ditentukan saat runtime (UPLOAD_DIR); tanpa ini Next 16 menelusuri seluruh proyek ke output build.
// Disimpan DI LUAR public/ dan disajikan lewat /api/files/<nama> (terautentikasi).
// Alasan: file yang ditambahkan ke public/ setelah build tidak disajikan oleh `next start`.
const dir = () => path.resolve(/*turbopackIgnore: true*/ process.env.UPLOAD_DIR ?? "./uploads");
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const FILE_NAME_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/;
export const MIME: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

/** Deteksi tipe dari magic bytes. Klaim MIME dari klien TIDAK dipercaya. */
export function sniffImage(b: Buffer): "jpg" | "png" | "webp" | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (b.length >= 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}

export async function saveImage(buf: Buffer, watermark?: Watermark): Promise<string> {
  if (buf.length > MAX_IMAGE_BYTES) throw new HttpError(413, "Ukuran gambar maksimal 5 MB.");
  const type = sniffImage(buf);
  if (!type) throw new HttpError(400, "File bukan gambar JPEG, PNG, atau WebP yang valid.");
  // Selalu disimpan sebagai JPEG hasil olahan ffmpeg (ukuran/kualitas konsisten, metadata dibuang); berkas asli tidak disimpan.
  const jpg = await processImage(buf, type, watermark);
  const name = `${crypto.randomUUID()}.jpg`;
  await fs.mkdir(dir(), { recursive: true });
  await fs.writeFile(path.join(dir(), name), jpg, { flag: "wx" });
  return `${process.env.PUBLIC_BASE_URL ?? ""}/api/files/${name}`;
}

export async function readImage(name: string): Promise<{ buf: Buffer; type: string } | null> {
  if (!FILE_NAME_RE.test(name)) return null; // cegah path traversal
  try {
    return { buf: await fs.readFile(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ dir(), name)), type: MIME[name.split(".")[1]] };
  } catch (e) {
    if ((e as { code?: string }).code === "ENOENT") return null;
    throw e;
  }
}

/** URL harus menunjuk ke file milik kita (cegah URL arbitrer / javascript: tersimpan lalu dirender). */
export function fileNameFromUrl(url: string): string | null {
  try {
    const u = new URL(url, "http://local");
    const m = /^\/api\/files\/([^/]+)$/.exec(u.pathname);
    if (!m || !FILE_NAME_RE.test(m[1])) return null;
    const base = process.env.PUBLIC_BASE_URL;
    if (base && /^https?:/i.test(url) && new URL(url).origin !== new URL(base).origin) return null;
    return m[1];
  } catch { return null; }
}
export const isOurFileUrl = (url: string) => fileNameFromUrl(url) !== null;

export async function deleteImageByUrl(url: string): Promise<void> {
  const name = fileNameFromUrl(url);
  if (!name) return;
  await fs.unlink(path.join(/*turbopackIgnore: true*/ dir(), name)).catch(() => undefined);
}
