import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { processImage, createLimiter, bersihkanTeks, MAX_DIM } from "../src/lib/image";
import { HttpError } from "../src/lib/errors";
import { sniffImage } from "../src/lib/storage";
import { skipNoFfmpeg, makeJpeg, makeNoisyJpeg, makePng, makeWebp, makePixelBomb, makeHalves, makeWhiteJpeg, merah, withOrientation, withSecret, dims, rgb, color } from "./fixtures";

test("bersihkanTeks: membuang karakter yang bisa jadi perintah filter ffmpeg, menormalkan aksen, memotong", () => {
  assert.equal(bersihkanTeks("Kantin':x=0,drawtext=text='%{pid}\\;[a]", 99), "Kantinx0drawtexttextpida");
  assert.equal(bersihkanTeks("Mahasiswa Tésting  Üji", 99), "Mahasiswa Testing Uji");
  assert.equal(bersihkanTeks("26 Nov 2026 06.47 WIB - Kantin", 99), "26 Nov 2026 06.47 WIB - Kantin");
  assert.equal(bersihkanTeks("a".repeat(100), 10), "aaaaaaaaaa");
  assert.equal(bersihkanTeks("%{}'\\:;", 10), "");
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("pemrosesan gambar dengan ffmpeg", { skip: skipNoFfmpeg }, () => {
  test("foto besar 12 MP: JPEG, sisi terpanjang = MAX_DIM, rasio terjaga, jauh lebih kecil", async () => {
    const inp = makeNoisyJpeg();
    const out = await processImage(inp, "jpg");
    assert.equal(sniffImage(out), "jpg");
    const [w, h] = dims(out);
    assert.equal(Math.max(w, h), MAX_DIM);
    assert.ok(Math.abs(w / h - 4032 / 3024) < 0.01, `rasio berubah: ${w}x${h}`);
    assert.ok(out.length < inp.length / 4, `kurang kecil: ${inp.length} -> ${out.length}`);
    console.log(`  [ukuran] ${(inp.length / 1048576).toFixed(2)} MB (4032x3024) -> ${(out.length / 1024).toFixed(0)} KB (${w}x${h})`);
  });

  test("gambar kecil TIDAK diperbesar", async () => {
    assert.deepEqual(dims(await processImage(makeJpeg(640, 480), "jpg")), [640, 480]);
  });

  test("PNG dan WebP diubah menjadi JPEG berukuran sama-konsisten", async () => {
    const png = await processImage(makePng(2400, 1800), "png");
    assert.equal(sniffImage(png), "jpg");
    assert.equal(Math.max(...dims(png)), MAX_DIM);
    const webpIn = makeWebp(2400, 1800);
    if (webpIn) { const w = await processImage(webpIn, "webp"); assert.equal(sniffImage(w), "jpg"); assert.equal(Math.max(...dims(w)), MAX_DIM); }
  });

  test("orientasi EXIF 1/3/6/8 diterapkan dengan ARAH yang benar (verifikasi warna piksel)", async () => {
    const want: Record<number, [string, string]> = { 1: ["MERAH", "BIRU"], 3: ["BIRU", "MERAH"], 6: ["MERAH", "BIRU"], 8: ["BIRU", "MERAH"] };
    for (const o of [1, 3, 6, 8]) {
      const out = await processImage(withOrientation(makeHalves(), o), "jpg");
      const [w, h] = dims(out); const raw = rgb(out);
      const horizontal = o === 1 || o === 3; // 1,3 tetap landscape (kiri/kanan); 6,8 jadi portrait (atas/bawah)
      assert.equal(horizontal ? w > h : h > w, true, `orientasi ${o}: dimensi ${w}x${h}`);
      const got = horizontal ? [color(raw, w, 5, h / 2), color(raw, w, w - 6, h / 2)] : [color(raw, w, w / 2, 5), color(raw, w, w / 2, h - 6)];
      assert.deepEqual(got, want[o], `orientasi ${o}`);
    }
  });

  test("metadata dibuang: teks rahasia ada di masukan, TIDAK ada di keluaran", async () => {
    const inp = withSecret(makeJpeg(320, 240), "GPS-RAHASIA-6.2088,106.8456");
    assert.ok(inp.includes(Buffer.from("GPS-RAHASIA")), "kontrol: masukan memang memuatnya");
    const out = await processImage(inp, "jpg");
    assert.ok(!out.includes(Buffer.from("GPS-RAHASIA")), "metadata bocor ke keluaran");
  });

  test("bom piksel (56 MP, berkas kecil) ditolak 400 dengan cepat, tanpa didekode penuh", async () => {
    const bomb = makePixelBomb();
    assert.ok(bomb.length < 1024 * 1024, `kontrol: berkas kecil (${bomb.length} B)`);
    const t0 = Date.now();
    await assert.rejects(processImage(bomb, "png"), (e: unknown) => e instanceof HttpError && e.status === 400 && /megapiksel/.test(e.message));
    assert.ok(Date.now() - t0 < 4000, "penolakan terlalu lambat");
  });

  test("data rusak berheader JPEG valid -> 400 (bukan 500)", async () => {
    const rusak = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
    await assert.rejects(processImage(rusak, "jpg"), (e: unknown) => e instanceof HttpError && e.status === 400);
  });

  test("watermark: kotak gelap di kiri-bawah (dua baris), bagian lain utuh; tanpa watermark tidak ada kotak", async () => {
    const w = 1200, h = 900;
    const putih = makeWhiteJpeg(w, h);
    const dengan = await processImage(putih, "jpg", { baris1: "26 Nov 2026 06.47 WIB", baris2: "Kantin - Andi" });
    const tanpa = await processImage(putih, "jpg");
    const rd = rgb(dengan), rt = rgb(tanpa);
    // Kotak berlatar hitam 60% -> piksel gelap (<150) pada kanvas putih; huruf tetap putih. Hitung per wilayah (tidak rapuh terhadap posisi huruf).
    const gelap = (raw: Buffer, x0: number, x1: number, y0: number, y1: number) => {
      let n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (merah(raw, w, x, y) < 150) n++;
      return n;
    };
    assert.ok(gelap(rd, 30, 470, 780, 880) > 3000, "kotak watermark tidak terlihat di kiri-bawah");
    assert.equal(gelap(rd, 0, w, 0, 700), 0, "bagian atas harus utuh");
    assert.equal(gelap(rd, 700, w, 780, h), 0, "sisi kanan-bawah harus utuh (teks tidak meluber)");
    assert.equal(gelap(rt, 0, w, 0, h), 0, "tanpa watermark tidak boleh ada kotak");
  });

  test("watermark: teks berbahaya (injeksi filter) tidak dieksekusi dan hasil tetap gambar valid", async () => {
    const out = await processImage(makeWhiteJpeg(800, 600), "jpg", { baris1: "x:y=1,drawtext=text=%{pid}", baris2: "Area';[0:v]scale=1:1[o]" });
    assert.deepEqual(dims(out), [800, 600]);
  });

  test("watermark: font tidak ada -> 503 yang jelas (gagal tertutup)", async () => {
    const lama = process.env.WATERMARK_FONT;
    process.env.WATERMARK_FONT = "/tidak/ada/font.ttf";
    try {
      await assert.rejects(processImage(makeJpeg(320, 240), "jpg", { baris1: "a", baris2: "b" }), (e: unknown) => e instanceof HttpError && e.status === 503);
    } finally { if (lama === undefined) delete process.env.WATERMARK_FONT; else process.env.WATERMARK_FONT = lama; }
  });

  test("createLimiter: tidak pernah melebihi batas serentak dan semua tugas selesai", async () => {
    const limited = createLimiter(2); let active = 0, maxActive = 0, done = 0;
    await Promise.all(Array.from({ length: 9 }, () => limited(async () => { active++; maxActive = Math.max(maxActive, active); await sleep(15); active--; done++; })));
    assert.equal(maxActive, 2); assert.equal(done, 9);
    await assert.rejects(limited(async () => { throw new Error("x"); }), /x/); // kegagalan tidak membocorkan slot
    assert.equal(await limited(async () => "ok"), "ok");
  });
});
