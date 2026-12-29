/**
 * Pemrosesan foto bukti dengan ffmpeg: ukuran dan kualitas konsisten, EXIF/GPS dibuang.
 * Hasil SELALU JPEG, sisi terpanjang <= MAX_DIM (tidak pernah diperbesar). Orientasi EXIF diterapkan otomatis
 * oleh ffmpeg (diuji di 6.1.1: tests/image.test.ts memverifikasi arah putar lewat warna piksel).
 * Butuh `ffmpeg` dan `ffprobe` di PATH (Ubuntu: sudo apt install ffmpeg).
 *
 * Masukan dianggap tidak tepercaya: format dipaksa dari magic bytes (bukan tebakan ffmpeg), resolusi diperiksa
 * SEBELUM didekode (cegah "bom piksel"), ada batas waktu, batas keluaran, dan batas proses serentak.
 */
import { dHashDariPiksel } from "./foto-hash";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import { HttpError } from "./errors";
import { log } from "./log";

export const MAX_DIM = 1600; // px, sisi terpanjang hasil
export const JPEG_QUALITY = 4; // -q:v mjpeg (2 terbaik ... 31 terburuk); 4 = kualitas visual tinggi
const MAX_PIXELS = 50_000_000; // 50 MP; kamera HP terbesar umum ~50 MP
const TIMEOUT_MS = 15_000;
const MAX_OUT_BYTES = 5 * 1024 * 1024;
const MAX_CONCURRENT = 2; // ffmpeg memakai ratusan MB untuk foto besar; VPS kecil bisa kehabisan memori bila serentak banyak

const FORMAT = { jpg: "jpeg_pipe", png: "png_pipe", webp: "webp_pipe" } as const;
const VF_SKALA = `scale='min(${MAX_DIM},iw)':'min(${MAX_DIM},ih)':force_original_aspect_ratio=decrease:flags=lanczos`;
const fontPath = () => process.env.WATERMARK_FONT ?? "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"; // Ubuntu: sudo apt install fonts-dejavu-core

export type Watermark = { baris1: string; baris2: string };

/**
 * Teks watermark masuk ke filter ffmpeg: karakter khusus (' : % \\ , ; = [ ]) dapat disalahartikan sebagai perintah filter
 * (terbukti: "%{pid}" dieksekusi ffmpeg; ":" memotong teks). Hanya huruf, angka, spasi, titik, dan strip yang lolos.
 */
export function bersihkanTeks(s: string, max: number): string {
  return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 .\-]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}

async function filterWatermark(w: Watermark): Promise<string> {
  const FONT = fontPath();
  if (!/^[A-Za-z0-9_\/.\-]+$/.test(FONT)) throw new HttpError(503, "Pengaturan font watermark tidak valid. Hubungi Admin.");
  try { await fs.access(FONT); } catch {
    log.error("font watermark tidak ditemukan. Pasang: sudo apt install fonts-dejavu-core (atau set WATERMARK_FONT)", undefined, { FONT });
    throw new HttpError(503, "Watermark belum tersedia di server. Hubungi Admin.");
  }
  const t1 = bersihkanTeks(w.baris1, 40) || "-";
  const t2 = bersihkanTeks(w.baris2, 50) || "-";
  const kotak = "fontcolor=white:fontsize=w/36:box=1:boxcolor=black@0.6:boxborderw=w/150:x=w/40"; // ukuran relatif lebar -> tidak meluber di portrait
  return `,drawtext=fontfile=${FONT}:text=${t2}:${kotak}:y=h-2*th-w/40-w/60,drawtext=fontfile=${FONT}:text=${t1}:${kotak}:y=h-th-w/40`;
}
const BAD = () => new HttpError(400, "Gambar rusak atau tidak bisa diproses. Kirim ulang fotonya.");

/** Batasi jumlah tugas serentak; slot diserahkan langsung ke antrean berikutnya (tanpa celah balapan). */
export function createLimiter(max: number) {
  let active = 0;
  const waiting: Array<() => void> = [];
  return async function limited<T>(fn: () => Promise<T>): Promise<T> {
    if (active >= max) await new Promise<void>((r) => waiting.push(r));
    else active++;
    try {
      return await fn();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}
const limited = createLimiter(MAX_CONCURRENT);

function run(cmd: "ffmpeg" | "ffprobe", args: string[], input: Buffer, maxOut: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ["pipe", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let size = 0;
    let err = "";
    const timer = setTimeout(() => {
      p.kill("SIGKILL");
      log.warn("pemrosesan gambar melewati batas waktu", { cmd });
      reject(new HttpError(400, "Pemrosesan gambar terlalu lama. Kirim foto yang lebih kecil."));
    }, TIMEOUT_MS);
    p.stdout.on("data", (d: Buffer) => {
      size += d.length;
      if (size > maxOut) p.kill("SIGKILL");
      else out.push(d);
    });
    p.stderr.on("data", (d: Buffer) => { if (err.length < 500) err += d.toString(); });
    p.stdin.on("error", () => undefined); // EPIPE bila proses berhenti lebih awal; hasilnya ditangani oleh 'close'
    p.on("error", (e: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      if (e.code === "ENOENT") {
        log.error(`${cmd} tidak ditemukan. Pasang: sudo apt install ffmpeg`, e);
        reject(new HttpError(503, "Pemrosesan gambar belum tersedia di server. Hubungi Admin."));
      } else reject(e);
    });
    p.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0 && size <= maxOut) return resolve(Buffer.concat(out));
      log.warn("pemrosesan gambar gagal", { cmd, code, detail: err.trim().slice(0, 200) });
      reject(BAD());
    });
    p.stdin.end(input);
  });
}

/** Sidik visual foto hasil olahan. Bagian bawah (tempat watermark) dibuang agar jam di watermark tidak memengaruhi. */
export async function sidikFoto(jpeg: Buffer): Promise<string> {
  return limited(async () => {
    const raw = await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", FORMAT.jpg, "-i", "pipe:0", "-frames:v", "1", "-vf", "crop=iw:ih*0.8:0:0,scale=9:8:flags=area,format=gray", "-f", "rawvideo", "pipe:1"], jpeg, 1024);
    return dHashDariPiksel(raw);
  });
}

export async function processImage(buf: Buffer, type: keyof typeof FORMAT, watermark?: Watermark): Promise<Buffer> {
  return limited(async () => {
    const probe = await run("ffprobe", ["-v", "error", "-f", FORMAT[type], "-i", "pipe:0", "-show_entries", "stream=width,height", "-of", "csv=p=0"], buf, 1024);
    const [w, h] = probe.toString().trim().split(/[,\s]+/).map(Number);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1) throw BAD();
    if (w * h > MAX_PIXELS) throw new HttpError(400, "Resolusi foto terlalu besar (maks 50 megapiksel). Perkecil lalu kirim ulang.");
    const vf = `${VF_SKALA}${watermark ? await filterWatermark(watermark) : ""},format=yuvj420p`;
    return run(
      "ffmpeg",
      ["-hide_banner", "-loglevel", "error", "-f", FORMAT[type], "-i", "pipe:0", "-frames:v", "1", "-vf", vf, "-map_metadata", "-1", "-q:v", String(JPEG_QUALITY), "-f", "mjpeg", "pipe:1"],
      buf,
      MAX_OUT_BYTES
    );
  });
}
