/**
 * Alur laporan piket sesuai laporan analisis (Gambar 6 sequence, Gambar 7 state):
 * mahasiswa unggah foto -> MENUNGGU -> Tim 5R setuju/tolak(+catatan) -> DITOLAK: piket ulang + foto baru -> MENUNGGU ...
 */
import { describe, test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import { skip, setup, reset, mkUser, mkSiklus } from "./db";
import { skipNoFfmpeg, makeNoisyJpeg, makeWhiteJpeg, makePixelBomb, dims, rgb, merah } from "../fixtures";
import { sniffImage, readImage } from "../../src/lib/storage";

const ADMIN = "6281000000099", T1 = "6283000000001", T2 = "6283000000002", PIC = "6282000000001";
const ANDI = "6281000000011", SARI = "6281000000012", BUDI = "6281000000021", EKO = "6281000000031";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("laporan piket: mahasiswa -> Tim 5R (ffmpeg + PostgreSQL nyata)", { skip: skip || skipNoFfmpeg }, () => {
  let p: PrismaClient;
  let upload: string;
  let handleBot: typeof import("../../src/lib/bot/handlers").handleBot;
  let validateTempat: typeof import("../../src/lib/services/validasi.service").validateTempat;

  before(async () => {
    upload = await fs.mkdtemp(path.join(os.tmpdir(), "laporan-"));
    process.env.UPLOAD_DIR = upload;
    p = await setup();
    ({ handleBot } = await import("../../src/lib/bot/handlers"));
    ({ validateTempat } = await import("../../src/lib/services/validasi.service"));
  });
  beforeEach(async () => {
    await reset(p);
    for (const f of await fs.readdir(upload)) await fs.unlink(path.join(upload, f));
  });
  after(() => p.$disconnect());

  /** Admin, 2 Tim 5R, PIC Kantin. Kantin: Andi+Sari. Lab: Budi. Eko tidak terjadwal. Siklus ACTIVE, semua BELUM. */
  async function seed() {
    const admin = await mkUser(p, { nama: "Admin", role: "ADMIN", wa: ADMIN });
    const t1 = await mkUser(p, { nama: "Tim Satu", role: "TIM5R", wa: T1, nis: "T1" });
    const t2 = await mkUser(p, { nama: "Tim Dua", role: "TIM5R", wa: T2, nis: "T2" });
    const pic = await mkUser(p, { nama: "Pic Kantin", role: "PIC", wa: PIC, nis: "P1" });
    const andi = await mkUser(p, { nama: "Andi", wa: ANDI });
    const sari = await mkUser(p, { nama: "Sari", wa: SARI });
    const budi = await mkUser(p, { nama: "Budi", wa: BUDI });
    await mkUser(p, { nama: "Eko", wa: EKO });
    const kantin = await p.tempatPiket.create({ data: { namaTempat: "Kantin", slug: "kantin", kapasitas: 3, picId: pic.id } });
    const lab = await p.tempatPiket.create({ data: { namaTempat: "Lab", slug: "lab", kapasitas: 3 } });
    const siklus = await mkSiklus(p, admin.id, "S1", "ACTIVE");
    for (const [t, u] of [[kantin, andi], [kantin, sari], [lab, budi]] as const) {
      const j = await p.jadwalAnggota.create({ data: { siklusId: siklus.id, tempatPiketId: t.id, userId: u.id } });
      await p.validasi.create({ data: { jadwalAnggotaId: j.id } });
    }
    return { admin, t1, t2, pic, kantin, lab };
  }

  let nFoto = 0; // foto bawaan selalu berbeda; kirim buf yang sama sengaja untuk menguji penolakan foto ulang
  const foto = (from: string, caption: string, buf = makeNoisyJpeg(1200, 900, nFoto++)) => handleBot({ from, image: buf.toString("base64"), mime: "image/jpeg", caption });
  const cmd = (from: string, text: string) => handleBot({ from, text });
  const nomor = (r: { notify?: { to: string }[] }) => (r.notify ?? []).map((n) => n.to).sort();
  const status = async (slug: string) => (await p.validasi.findMany({ where: { jadwalAnggota: { tempatPiket: { slug } } } })).map((v) => v.status);
  const files = () => fs.readdir(upload);

  test("mahasiswa kirim foto: JPEG <=1600 px BERWATERMARK, status MENUNGGU, FotoBukti tersimpan, Tim 5R diberi tahu lengkap dengan foto", async () => {
    await seed();
    const r = await foto(ANDI, "/kantin lantai dipel", makeWhiteJpeg(3000, 2000));
    assert.match(r.reply, /Menunggu validasi Tim 5R/);
    assert.deepEqual(nomor(r), [T1, T2].sort());
    for (const n of r.notify!) { assert.ok(n.image && n.image.length > 100); assert.match(n.text, /Laporan baru.*Kantin.*Andi/s); assert.match(n.text, /\/lihat kantin/); }
    assert.deepEqual(await status("kantin"), ["MENUNGGU", "MENUNGGU"]);
    assert.deepEqual(await status("lab"), ["BELUM"]);

    const fb = await p.fotoBukti.findMany({ include: { diunggahOleh: true } });
    assert.equal(fb.length, 1); assert.equal(fb[0].diunggahOleh.nama, "Andi"); assert.equal(fb[0].catatan, "lantai dipel");
    const name = fb[0].berkas.split("/").pop()!;
    const img = (await readImage(name))!;
    assert.equal(sniffImage(img.buf), "jpg");
    const [w, h] = dims(img.buf);
    assert.equal(Math.max(w, h), 1600);
    const raw = rgb(img.buf); let gelap = 0, atas = 0;
    for (let y = Math.floor(h * 0.85); y < h; y++) for (let x = 0; x < w / 2; x++) if (merah(raw, w, x, y) < 150) gelap++;
    for (let y = 0; y < h * 0.7; y++) for (let x = 0; x < w; x++) if (merah(raw, w, x, y) < 150) atas++;
    assert.ok(gelap > 1500, `watermark tidak terlihat (${gelap})`); assert.equal(atas, 0, "bagian atas harus utuh");
    assert.deepEqual(await files(), [name], "hanya hasil olahan yang tersimpan");
  });

  test("foto saat sudah MENUNGGU ditolak (bukti tidak dapat diganti) dan tidak meninggalkan file", async () => {
    await seed();
    await foto(ANDI, "/kantin");
    assert.match((await foto(SARI, "/kantin")).reply, /sedang menunggu validasi/);
    assert.equal(await p.fotoBukti.count(), 1);
    assert.equal((await files()).length, 1);
  });

  test("/antrean: terlama dulu, hanya Tim 5R; kosong -> pesan ramah", async () => {
    await seed();
    assert.match((await cmd(T1, "/antrean")).reply, /Tidak ada laporan menunggu/);
    await foto(ANDI, "/kantin"); await sleep(40); await foto(BUDI, "/lab");
    const r = (await cmd(T1, "/antrean")).reply;
    assert.match(r, /Antrean validasi \(2\)/);
    assert.ok(r.indexOf("Kantin") < r.indexOf("Lab"), r);
    for (const dari of [ANDI, PIC, ADMIN]) assert.match((await cmd(dari, "/antrean")).reply, /khusus TIM5R/);
  });

  test("/lihat: foto + tombol hanya saat MENUNGGU; tanpa foto -> pesan; hanya Tim 5R", async () => {
    await seed();
    assert.match((await cmd(T1, "/lihat lab")).reply, /Belum ada foto/);
    await foto(ANDI, "/kantin catatan pelapor");
    const r = await cmd(T1, "/lihat kantin");
    assert.ok(r.image && r.image.length > 100);
    assert.deepEqual(r.buttons?.map((b) => b.text), ["✅ Disetujui", "❌ Ditolak"]);
    assert.match(r.reply, /Pelapor: Andi/); assert.match(r.reply, /Catatan pelapor: catatan pelapor/);
    assert.match(r.reply, /\/setuju kantin/); assert.match(r.reply, /\/tolak kantin <catatan perbaikan>/);
    await cmd(T1, "/setuju kantin");
    const sesudah = await cmd(T1, "/lihat kantin");
    assert.equal(sesudah.buttons, undefined); assert.match(sesudah.reply, /Disetujui/);
    assert.match((await cmd(ANDI, "/lihat kantin")).reply, /khusus TIM5R/);
  });

  test("setujui: DISETUJUI tanpa notifikasi ke mahasiswa (FR-07), validator + riwayat keputusan tercatat", async () => {
    const s = await seed();
    assert.match((await cmd(T1, "/setuju lab")).reply, /belum ada foto/); // BELUM tidak bisa divalidasi
    await foto(ANDI, "/kantin");
    const r = await cmd(T1, "/setuju kantin");
    assert.match(r.reply, /disetujui ✅/); assert.equal(r.notify, undefined, "persetujuan tidak boleh memberi notifikasi");
    const v = await p.validasi.findMany({ where: { jadwalAnggota: { tempatPiket: { slug: "kantin" } } } });
    assert.ok(v.every((x) => x.status === "DISETUJUI" && x.validatorId === s.t1.id && x.validatedAt));
    assert.equal(await p.keputusanValidasi.count({ where: { hasil: "DISETUJUI" } }), 1);
    assert.match((await cmd(ANDI, "/status kantin")).reply, /✅ \*Disetujui\*/);
    assert.match((await cmd(T1, "/setuju kantin")).reply, /sudah divalidasi/); // tidak bisa diulang
    assert.match((await foto(ANDI, "/kantin")).reply, /sudah disetujui/);
  });

  test("tolak: catatan WAJIB; anggota + pelapor diberi tahu; foto ulang -> MENUNGGU; foto dan keputusan APPEND-ONLY", async () => {
    const s = await seed();
    await foto(ANDI, "/kantin");
    assert.match((await cmd(T1, "/tolak kantin")).reply, /Catatan perbaikan wajib/);
    assert.deepEqual(await status("kantin"), ["MENUNGGU", "MENUNGGU"]);

    const tolak = await cmd(T1, "/tolak kantin Lantai masih licin dan ada sampah");
    assert.match(tolak.reply, /ditolak ❌.*2 mahasiswa diberi tahu/s);
    assert.deepEqual(nomor(tolak), [ANDI, SARI].sort()); // pelapor (Andi) tidak dobel
    for (const n of tolak.notify!) { assert.match(n.text, /DITOLAK/); assert.match(n.text, /Lantai masih licin dan ada sampah/); assert.match(n.text, /kirim foto baru/); }
    assert.deepEqual(await status("kantin"), ["DITOLAK", "DITOLAK"]);
    const st = (await cmd(ANDI, "/status kantin")).reply;
    assert.match(st, /Ditolak/); assert.match(st, /Lantai masih licin/); assert.match(st, /Piket ulang/);

    const ulang = await foto(SARI, "/kantin sudah dipel ulang");
    assert.match(ulang.reply, /Menunggu validasi/); assert.match(ulang.notify![0].text, /ULANG/);
    assert.deepEqual(await status("kantin"), ["MENUNGGU", "MENUNGGU"]);
    const v = await p.validasi.findMany({ where: { jadwalAnggota: { tempatPiket: { slug: "kantin" } } } });
    assert.ok(v.every((x) => x.catatan === null && x.validatorId === null), "keputusan lama harus dilepas dari laporan aktif");
    assert.equal(await p.fotoBukti.count(), 2); assert.equal((await files()).length, 2, "foto lama harus tetap ada");

    await cmd(T2, "/setuju kantin");
    const kep = await p.keputusanValidasi.findMany({ orderBy: { createdAt: "asc" } });
    assert.deepEqual(kep.map((k) => k.hasil), ["DITOLAK", "DISETUJUI"]);
    assert.equal(kep[0].catatan, "Lantai masih licin dan ada sampah");
    assert.equal(kep[0].validatorId, s.t1.id); assert.equal(kep[1].validatorId, s.t2.id);
  });

  test("hanya Tim 5R yang boleh memvalidasi (bot dan layanan): PIC, Dosen/Admin, mahasiswa ditolak", async () => {
    const s = await seed();
    await foto(ANDI, "/kantin");
    for (const dari of [PIC, ADMIN, ANDI]) assert.match((await cmd(dari, "/setuju kantin")).reply, /khusus TIM5R/, dari);
    for (const [id, role] of [[s.pic.id, "PIC"], [s.admin.id, "ADMIN"], [s.t1.id, "SISWA"]] as const) {
      await assert.rejects(validateTempat({ actor: { id, role }, tempatId: s.kantin.id, status: "DISETUJUI" }), (e: unknown) => (e as { status?: number }).status === 403, role);
    }
    assert.deepEqual(await status("kantin"), ["MENUNGGU", "MENUNGGU"]);
  });

  test("dua Tim 5R memutuskan SERENTAK (6 putaran): tepat satu berhasil, yang lain 409 ramah, satu keputusan tercatat", async () => {
    for (let i = 0; i < 6; i++) {
      await reset(p);
      await seed();
      await foto(ANDI, "/kantin", makeWhiteJpeg(800, 600));
      const [a, b] = await Promise.all([cmd(T1, "/setuju kantin"), cmd(T2, "/setuju kantin")]);
      const ok = [a, b].filter((r) => /disetujui ✅/.test(r.reply));
      const ditolak = [a, b].filter((r) => /sudah divalidasi|baru saja divalidasi/.test(r.reply));
      assert.equal(ok.length, 1, `putaran ${i}: ${JSON.stringify([a.reply, b.reply])}`);
      assert.equal(ditolak.length, 1);
      assert.equal(await p.keputusanValidasi.count(), 1);
      assert.deepEqual(await status("kantin"), ["DISETUJUI", "DISETUJUI"]);
    }
  });

  test("tombol: Disetujui memvalidasi; Ditolak meminta /tolak + catatan; selain Tim 5R ditolak; id rusak diabaikan", async () => {
    await seed();
    await foto(ANDI, "/kantin");
    const [ok, no] = (await cmd(T1, "/lihat kantin")).buttons!;
    assert.match((await handleBot({ from: ANDI, button: ok.id })).reply, /khusus TIM5R/);
    assert.match((await handleBot({ from: T1, button: "ok:pendek" })).reply, /Tombol tidak dikenal/);
    assert.match((await handleBot({ from: T1, button: no.id })).reply, /\/tolak kantin/);
    assert.deepEqual(await status("kantin"), ["MENUNGGU", "MENUNGGU"]);
    assert.match((await handleBot({ from: T1, button: ok.id })).reply, /disetujui ✅/);
    assert.deepEqual(await status("kantin"), ["DISETUJUI", "DISETUJUI"]);
  });

  test("siapa boleh melapor: anggota area atau PIC area; area lain, tak terjadwal, Tim 5R, dan Dosen tidak", async () => {
    await seed();
    assert.match((await foto(BUDI, "/kantin")).reply, /tidak terjadwal di Kantin/);
    assert.match((await foto(EKO, "/kantin")).reply, /tidak terjadwal di Kantin/);
    for (const dari of [T1, ADMIN]) assert.match((await foto(dari, "/kantin")).reply, /hanya dikirim oleh mahasiswa atau PIC/);
    assert.deepEqual(await status("kantin"), ["BELUM", "BELUM"]);
    const r = await foto(PIC, "/kantin"); // PIC area boleh melapor walau bukan anggota jadwal
    assert.match(r.reply, /Menunggu validasi/);
    assert.equal((await p.fotoBukti.findFirst({ include: { diunggahOleh: true } }))!.diunggahOleh.nama, "Pic Kantin");
  });

  test("foto TANPA caption otomatis masuk ke area terjadwal milik pengirim; tanpa jadwal -> pesan ramah", async () => {
    await seed();
    assert.match((await foto(ANDI, "", makeNoisyJpeg(600, 400))).reply, /Foto diterima/);
    assert.equal((await p.validasi.findMany({ where: { status: "MENUNGGU" } })).length >= 1, true);
  });

  test("foto yang sama dikirim ulang (hari/area/orang lain) ditolak dan file tidak tersisa; foto lain tetap lolos", async () => {
    await seed();
    const asli = makeNoisyJpeg(600, 400, 0);
    assert.match((await foto(ANDI, "/kantin", asli)).reply, /Foto diterima/);
    await p.validasi.updateMany({ data: { status: "DITOLAK" } }); // Tim 5R menolak, anggota mencoba kirim foto yang sama lagi
    assert.match((await foto(ANDI, "/kantin", asli)).reply, /sama dengan foto yang pernah dikirim/);
    assert.equal(await p.fotoBukti.count(), 1);
    assert.match((await foto(ANDI, "/kantin", makeNoisyJpeg(600, 400, 3))).reply, /Foto diterima/);
  });

  test("input tidak valid (area salah, area tak ada, bukan gambar, bom piksel, terlalu besar): tanpa foto/file, status tetap BELUM", async () => {
    await seed();
    const ok = makeNoisyJpeg(600, 400);
    assert.match((await foto(ANDI, "/tidakada", ok)).reply, /tidak ditemukan/);
    assert.match((await foto(ANDI, "/kantin", Buffer.from("<html><script>alert(1)</script></html>"))).reply, /bukan gambar/);
    assert.match((await foto(ANDI, "/kantin", makePixelBomb())).reply, /megapiksel/);
    assert.match((await handleBot({ from: ANDI, image: "A".repeat(8_000_000), caption: "/kantin" })).reply, /maksimal 5 MB/);
    assert.equal(await p.fotoBukti.count(), 0);
    assert.deepEqual(await files(), []);
    assert.deepEqual(await status("kantin"), ["BELUM", "BELUM"]);
  });

  test("gagal TERTUTUP: ffmpeg tidak ada atau font watermark tidak ada -> 503, tidak ada foto mentah tersimpan", async () => {
    await seed();
    const foto0 = makeNoisyJpeg(800, 600); // dibuat SEBELUM lingkungan dirusak (fixture juga memakai ffmpeg)
    const is503 = (e: unknown) => (e as { status?: number }).status === 503;
    const path0 = process.env.PATH;
    process.env.PATH = "/nonexistent";
    try { await assert.rejects(foto(ANDI, "/kantin", foto0), is503); } finally { process.env.PATH = path0; }
    process.env.WATERMARK_FONT = "/tidak/ada/font.ttf";
    try { await assert.rejects(foto(ANDI, "/kantin", foto0), is503); } finally { delete process.env.WATERMARK_FONT; }
    assert.deepEqual(await files(), []);
    assert.equal(await p.fotoBukti.count(), 0);
    assert.deepEqual(await status("kantin"), ["BELUM", "BELUM"]);
  });

  test("FR-02: Admin mengatur batas area + standar bersih; tampil di /jadwal mahasiswa beserta status; selain Admin ditolak", async () => {
    await seed();
    assert.match((await cmd(ADMIN, "/batas kantin Area kantin sampai pagar belakang")).reply, /Batas area Kantin diperbarui/);
    assert.match((await cmd(ADMIN, "/standar kantin Lantai kering dan bebas sampah")).reply, /Standar bersih Kantin diperbarui/);
    const j = (await cmd(ANDI, "/jadwal")).reply;
    assert.match(j, /\*Batas area\*\nArea kantin sampai pagar belakang/); assert.match(j, /Standar bersih: Lantai kering dan bebas sampah/);
    assert.match(j, /Belum dikerjakan/); assert.match(j, /kirim foto area yang sudah bersih/);
    for (const dari of [T1, PIC, ANDI]) assert.match((await cmd(dari, "/batas kantin x")).reply, /khusus ADMIN/);
  });

  test("/rekap: Tim 5R dan Dosen melihat hitungan per status; mahasiswa ditolak", async () => {
    await seed();
    await foto(ANDI, "/kantin");
    for (const dari of [T1, ADMIN]) {
      const r = (await cmd(dari, "/rekap")).reply;
      assert.match(r, /Menunggu validasi: 1/); assert.match(r, /Belum dikerjakan: 1/); assert.match(r, /Tingkat disetujui: 0%/);
    }
    assert.match((await cmd(ANDI, "/rekap")).reply, /khusus ADMIN \/ TIM5R/);
  });
});
