/** Pembuat gambar uji memakai ffmpeg sendiri (tanpa berkas biner di repo). Tes yang memakainya dilewati bila ffmpeg tidak ada. */
import { spawnSync } from "node:child_process";

const has = (c: string) => { try { return spawnSync(c, ["-version"]).status === 0; } catch { return false; } };
export const hasFfmpeg = has("ffmpeg") && has("ffprobe");
export const skipNoFfmpeg = hasFfmpeg ? false : "ffmpeg/ffprobe tidak terpasang (sudo apt install ffmpeg)";

function ff(input: string[], out: string[]): Buffer {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", ...input, "-frames:v", "1", ...out, "pipe:1"], { maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error("fixture gagal: " + r.stderr?.toString().slice(0, 200));
  return r.stdout;
}
export const makeJpeg = (w: number, h: number, q = 3) => ff(["-f", "lavfi", "-i", `testsrc2=s=${w}x${h}:r=1`], ["-q:v", String(q), "-f", "mjpeg"]);
/** Foto "berisik" besar (mendekati foto asli): 4032x3024 sekitar 2 MB. */
/** `variasi` 0 = pola uji standar; 1..n = pola gelombang berbeda (foto yang sama persis kini ditolak, jadi tes yang mengirim banyak foto memakai variasi). */
export const makeNoisyJpeg = (w = 4032, h = 3024, variasi = 0) => {
  const k = variasi, geq = `geq=lum='128+110*sin(X/W*${(3 + k * 2.9).toFixed(2)}+Y/H*${(2 + k * 4.1).toFixed(2)}*sin(X/W*${(1 + k * 1.3).toFixed(2)})+${k * 1.7})':cb=128:cr=128`;
  return ff(["-f", "lavfi", "-i", variasi ? `color=c=gray:s=${w}x${h}:r=1,format=yuv420p,${geq}` : `testsrc2=s=${w}x${h}:r=1`, "-vf", "noise=alls=25:allf=t+u"], ["-q:v", "5", "-f", "mjpeg"]);
};
export const makePng = (w: number, h: number) => ff(["-f", "lavfi", "-i", `testsrc2=s=${w}x${h}:r=1`], ["-f", "image2pipe", "-c:v", "png"]);
export const makeWebp = (w: number, h: number): Buffer | null => { try { return ff(["-f", "lavfi", "-i", `testsrc2=s=${w}x${h}:r=1`], ["-c:v", "libwebp", "-f", "webp"]); } catch { return null; } };
/** PNG polos beresolusi sangat besar (ukuran berkas kecil, tetapi didekode jadi ratusan MB): "bom piksel". */
export const makePixelBomb = (w = 8000, h = 7000) => ff(["-f", "lavfi", "-i", `color=c=white:s=${w}x${h}`], ["-f", "image2pipe", "-c:v", "png"]);

/** 400x200: kiri MERAH, kanan BIRU. */
export const makeHalves = () => {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=red:s=200x200", "-f", "lavfi", "-i", "color=c=blue:s=200x200", "-filter_complex", "[0][1]hstack", "-frames:v", "1", "-q:v", "2", "-f", "mjpeg", "pipe:1"]);
  return r.stdout;
};

/** Sisipkan tag orientasi EXIF (1-8) tepat setelah SOI. */
export function withOrientation(jpg: Buffer, o: number): Buffer {
  const tiff = Buffer.from([0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0]);
  const body = Buffer.concat([Buffer.from("Exif\0\0", "binary"), tiff]);
  const seg = Buffer.concat([Buffer.from([0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255]), body]);
  return Buffer.concat([jpg.subarray(0, 2), seg, jpg.subarray(2)]);
}
/** Sisipkan teks rahasia di segmen COM dan APP1(XMP) -> meniru metadata (GPS/penulis) pada foto HP. */
export function withSecret(jpg: Buffer, secret: string): Buffer {
  const seg = (marker: number, payload: Buffer) => Buffer.concat([Buffer.from([0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 255]), payload]);
  const com = seg(0xfe, Buffer.from(secret));
  const xmp = seg(0xe1, Buffer.from("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>" + secret + "</x:xmpmeta>"));
  return Buffer.concat([jpg.subarray(0, 2), com, xmp, jpg.subarray(2)]);
}

export function dims(buf: Buffer, fmt = "jpeg_pipe"): [number, number] {
  const r = spawnSync("ffprobe", ["-v", "error", "-f", fmt, "-i", "pipe:0", "-show_entries", "stream=width,height", "-of", "csv=p=0"], { input: buf });
  const [w, h] = r.stdout.toString().trim().split(",").map(Number);
  return [w, h];
}
export function rgb(jpg: Buffer): Buffer {
  return spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "mjpeg", "-i", "pipe:0", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"], { input: jpg, maxBuffer: 1 << 28 }).stdout;
}
export function color(raw: Buffer, w: number, x: number, y: number): "MERAH" | "BIRU" | "?" {
  const i = (Math.floor(y) * w + Math.floor(x)) * 3;
  return raw[i] > 150 && raw[i + 2] < 100 ? "MERAH" : raw[i + 2] > 150 && raw[i] < 100 ? "BIRU" : "?";
}

export const makeWhiteJpeg = (w: number, h: number) => ff(["-f", "lavfi", "-i", `color=c=white:s=${w}x${h}`], ["-q:v", "2", "-f", "mjpeg"]);
/** Nilai kanal merah piksel (x,y) dari keluaran rgb(). */
export const merah = (raw: Buffer, w: number, x: number, y: number) => raw[(Math.floor(y) * w + Math.floor(x)) * 3];
