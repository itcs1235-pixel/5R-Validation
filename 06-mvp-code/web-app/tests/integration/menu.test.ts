/**
 * Menu tombol + validasi satu ketukan: chat apa pun memicu menu sesuai peran; Tim 5R memvalidasi lewat tombol
 * dan menolak cukup dengan mengetik alasan; admin punya laporan keseluruhan; aksi berisiko memakai konfirmasi.
 */
import { describe, test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import { skip, setup, reset, mkUser, mkSiklus } from "./db";
import { skipNoFfmpeg, makeNoisyJpeg } from "../fixtures";

const ADMIN = "6281000000099", T1 = "6283000000001", T2 = "6283000000002", PIC = "6282000000001";
const ANDI = "6281000000011", SARI = "6281000000012", BUDI = "6281000000021", EKO = "6281000000031";

describe("menu tombol (PostgreSQL + ffmpeg nyata)", { skip: skip || skipNoFfmpeg }, () => {
  let p: PrismaClient;
  let upload: string;
  let handleBot: typeof import("../../src/lib/bot/handlers").handleBot;

  before(async () => {
    upload = await fs.mkdtemp(path.join(os.tmpdir(), "menu-"));
    process.env.UPLOAD_DIR = upload;
    p = await setup();
    ({ handleBot } = await import("../../src/lib/bot/handlers"));
  });
  beforeEach(async () => {
    await reset(p);
    for (const f of await fs.readdir(upload)) await fs.unlink(path.join(upload, f));
  });
  after(() => p.$disconnect());

  /** Sama dengan laporan-piket: Kantin (Andi+Sari, PIC), Lab (Budi), Eko tidak terjadwal, 2 Tim 5R, siklus ACTIVE. */
  async function seed() {
    const admin = await mkUser(p, { nama: "Admin", role: "ADMIN", wa: ADMIN });
    await mkUser(p, { nama: "Tim Satu", role: "TIM5R", wa: T1, nis: "T1" });
    await mkUser(p, { nama: "Tim Dua", role: "TIM5R", wa: T2, nis: "T2" });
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
    return { kantin, lab };
  }

  let nFoto = 0; // tiap foto berbeda: foto yang sama persis ditolak
  const foto = (from: string, caption: string) => handleBot({ from, image: makeNoisyJpeg(1200, 900, nFoto++).toString("base64"), mime: "image/jpeg", caption });
  const cmd = (from: string, text: string) => handleBot({ from, text });
  const tap = (from: string, button: string) => handleBot({ from, button });
  const ids = (r: { buttons?: { id: string }[] }) => (r.buttons ?? []).map((b) => b.id);
  const status = async (slug: string) => (await p.validasi.findMany({ where: { jadwalAnggota: { tempatPiket: { slug } } } })).map((v) => v.status);

  test("chat apa pun memicu menu sesuai peran, dengan ringkasan yang relevan; nomor tak terdaftar tidak mendapat menu", async () => {
    await seed();
    const a = await cmd(ANDI, "halo");
    assert.match(a.reply, /Halo, \*Andi\*/); assert.match(a.reply, /Area kamu: \*Kantin\*/); assert.match(a.reply, /Belum dikerjakan/);
    assert.deepEqual(ids(a).slice(0, 3), ["m:jadwal", "m:status", "m:lapor"]);
    const t = await cmd(T1, "p");
    assert.match(t.reply, /Tidak ada laporan menunggu validasi/); assert.ok(ids(t).includes("m:antrean"));
    const ad = await cmd(ADMIN, "menu apa saja?");
    assert.match(ad.reply, /Disetujui: 0 dari 2 area/); assert.ok(["m:rekap", "m:kjadwal", "m:tempat", "m:lainnya"].every((x) => ids(ad).includes(x)));
    assert.deepEqual(ids(await cmd(ANDI, "/menu")), ids(a)); assert.deepEqual(ids(await cmd(ANDI, "/start")), ids(a));
    const asing = await cmd("6289999999999", "halo");
    assert.match(asing.reply, /belum terdaftar/); assert.equal(asing.buttons, undefined);
    await foto(ANDI, "/kantin");
    assert.match((await cmd(T1, "hai")).reply, /1 laporan\* menunggu validasi/);
  });

  test("menu mahasiswa: jadwal, status, tempat, cara lapor (memakai kode area sendiri), bantuan; semua bisa kembali ke Menu", async () => {
    await seed();
    const cek = async (from: string, id: string, re: RegExp) => { const r = await tap(from, id); assert.match(r.reply, re, id); assert.deepEqual(ids(r), ["m:menu"], id); return r; };
    await cek(ANDI, "m:jadwal", /Jadwal piket kamu/);
    await cek(ANDI, "m:status", /Status Kantin/);
    assert.match((await tap(ANDI, "m:tempat")).reply, /Daftar Area Piket/); // berisi tombol area + Menu
    await cek(ANDI, "m:lapor", /tanpa caption/);
    await cek(ANDI, "m:bantuan", /Bantuan Piket Harian/);
    await cek(EKO, "m:status", /tidak punya jadwal/);
    await cek(EKO, "m:lapor", /tanpa caption/);
    assert.match((await tap(ANDI, "m:menu")).reply, /Halo, \*Andi\*/);
  });

  test("peran dijaga juga lewat tombol; tombol liar ditolak", async () => {
    const { kantin } = await seed();
    for (const id of ["m:rekap"]) assert.match((await tap(ANDI, id)).reply, /khusus ADMIN \/ TIM5R/);
    assert.match((await tap(ANDI, "m:antrean")).reply, /khusus TIM5R/);
    for (const [dari, id] of [[ANDI, "m:acak"], [ANDI, "m:publish"], [T1, "m:publish"], [T1, "m:acak"]] as const) assert.match((await tap(dari, id)).reply, /khusus ADMIN/, `${dari} ${id}`);
    assert.match((await tap(ANDI, `v:${kantin.id}`)).reply, /khusus TIM5R/);
    assert.match((await tap(T1, "m:zzz")).reply, /Tombol tidak dikenal/);
    assert.match((await tap(T1, "m:")).reply, /Tombol tidak dikenal/);
  });

  test("validasi satu ketukan: notifikasi bertombol -> antrean -> lihat -> Ditolak -> ketik alasan -> mahasiswa diberi tahu", async () => {
    const { kantin } = await seed();
    const up = await foto(ANDI, "/kantin");
    assert.equal(up.notify!.length, 2);
    for (const n of up.notify!) { assert.deepEqual(n.buttons?.map((b) => b.id), [`ok:${kantin.id}`, `no:${kantin.id}`]); assert.ok(n.image, "notifikasi membawa foto"); }
    assert.deepEqual(ids(up), ["m:status", "m:menu"]);

    const ant = await tap(T1, "m:antrean");
    assert.equal(ant.buttons![0].id, `v:${kantin.id}`); assert.match(ant.buttons![0].text, /^🔍 Kantin/); assert.equal(ant.buttons!.at(-1)!.id, "m:menu");
    const lihat = await tap(T1, `v:${kantin.id}`);
    assert.ok(lihat.image, "foto ikut"); assert.deepEqual(ids(lihat), [`ok:${kantin.id}`, `no:${kantin.id}`]);

    const minta = await tap(T1, `no:${kantin.id}`);
    assert.match(minta.reply, /Ketik alasan penolakan/); assert.deepEqual(ids(minta), ["m:batal"]);
    assert.deepEqual(await status("kantin"), ["MENUNGGU", "MENUNGGU"], "belum ditolak sebelum alasan diketik");

    const r = await cmd(T1, "Lantai masih kotor, foto kurang jelas");
    assert.match(r.reply, /ditolak ❌.*2 mahasiswa diberi tahu/s);
    assert.deepEqual(r.notify!.map((n) => n.to).sort(), [ANDI, SARI].sort());
    assert.ok(r.notify!.every((n) => /Lantai masih kotor, foto kurang jelas/.test(n.text)));
    assert.deepEqual(ids(r), ["m:antrean", "m:menu"]);
    assert.deepEqual(await status("kantin"), ["DITOLAK", "DITOLAK"]);
    const k = await p.keputusanValidasi.findFirst({ where: { tempatPiketId: kantin.id } });
    assert.equal(k?.catatan, "Lantai masih kotor, foto kurang jelas");
    assert.match((await cmd(T1, "halo")).reply, /Halo, \*Tim Satu\*/, "pesan sesudahnya kembali menjadi menu, bukan alasan");
  });

  test("Disetujui lewat tombol memberi jalan ke antrean berikutnya; Tim 5R kedua yang menekan sesudahnya mendapat pesan ramah", async () => {
    const { kantin } = await seed();
    await foto(ANDI, "/kantin");
    const ok = await tap(T1, `ok:${kantin.id}`);
    assert.match(ok.reply, /disetujui ✅/); assert.equal(ok.notify, undefined); assert.deepEqual(ids(ok), ["m:antrean", "m:menu"]);
    assert.match((await tap(T2, `ok:${kantin.id}`)).reply, /sudah divalidasi|baru saja divalidasi/);
    assert.match((await tap(T2, `no:${kantin.id}`)).reply, /Ketik alasan/);
    assert.match((await cmd(T2, "terlambat")).reply, /sudah divalidasi|baru saja divalidasi/);
    assert.deepEqual(await status("kantin"), ["DISETUJUI", "DISETUJUI"], "keputusan yang sudah ada tidak berubah");
  });

  test("Batal (tombol atau kata 'batal') membatalkan penolakan; laporan tetap menunggu", async () => {
    const { kantin } = await seed();
    await foto(ANDI, "/kantin");
    await tap(T1, `no:${kantin.id}`);
    const b = await cmd(T1, "Batal");
    assert.match(b.reply, /dibatalkan/); assert.deepEqual(await status("kantin"), ["MENUNGGU", "MENUNGGU"]);
    assert.match((await cmd(T1, "halo")).reply, /Halo/);

    await tap(T1, `no:${kantin.id}`);
    assert.match((await tap(T1, "m:batal")).reply, /Dibatalkan/);
    assert.match((await cmd(T1, "alasan yang terlambat")).reply, /Halo/, "alasan setelah batal tidak menolak apa pun");
    assert.deepEqual(await status("kantin"), ["MENUNGGU", "MENUNGGU"]);
  });

  test("alasan hanya berlaku untuk SATU pesan teks berikutnya: tombol/perintah/foto lain membatalkannya; selain Tim 5R tak bisa memulai", async () => {
    const { kantin } = await seed();
    await foto(ANDI, "/kantin");
    for (const lain of [() => tap(T1, "m:menu"), () => cmd(T1, "/antrean"), () => tap(T1, "m:rekap"), () => foto(T1, "/kantin")]) {
      await tap(T1, `no:${kantin.id}`);
      await lain();
      assert.match((await cmd(T1, "ini bukan alasan")).reply, /Halo/);
    }
    assert.deepEqual(await status("kantin"), ["MENUNGGU", "MENUNGGU"]);
    // mahasiswa menekan tombol Ditolak: ditolak, dan ketikannya tidak menolak apa pun
    assert.match((await tap(ANDI, `no:${kantin.id}`)).reply, /khusus TIM5R/);
    assert.match((await cmd(ANDI, "Lantai kotor")).reply, /Halo, \*Andi\*/);
    assert.deepEqual(await status("kantin"), ["MENUNGGU", "MENUNGGU"]);
    // alasan satu Tim 5R tidak bocor ke Tim 5R lain
    await tap(T1, `no:${kantin.id}`);
    assert.match((await cmd(T2, "dari tim dua")).reply, /Halo, \*Tim Dua\*/);
    assert.deepEqual(await status("kantin"), ["MENUNGGU", "MENUNGGU"]);
  });

  test("alasan kedaluwarsa setelah 5 menit -> pesan itu menjadi menu biasa", async (t) => {
    const { kantin } = await seed();
    await foto(ANDI, "/kantin");
    await tap(T1, `no:${kantin.id}`);
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 5 * 60_000 + 1000 });
    const r = await cmd(T1, "terlambat sekali");
    t.mock.timers.reset();
    assert.match(r.reply, /Halo, \*Tim Satu\*/);
    assert.deepEqual(await status("kantin"), ["MENUNGGU", "MENUNGGU"]);
  });

  test("admin: Laporan Keseluruhan (ringkasan + per area, perhatian di atas); Tim 5R juga bisa; mahasiswa tidak", async () => {
    await seed();
    const awal = await tap(ADMIN, "m:rekap");
    assert.match(awal.reply, /Laporan Area/); assert.match(awal.reply, /Tingkat disetujui: 0% \(0 dari 2 area\)/);
    assert.match(awal.reply, /Kantin\*/); assert.deepEqual(ids(awal), ["m:menu"]);
    await foto(ANDI, "/kantin");
    const r = (await tap(T1, "m:rekap")).reply;
    assert.match(r, /Menunggu validasi: 1/); assert.match(r, /Belum dikerjakan: 1/);
    assert.ok(r.indexOf("*Kantin*") < r.indexOf("*Lab*"), "yang menunggu ditampilkan sebelum yang belum");
    assert.match(r, /Kantin\*/);
  });

  test("aksi berisiko lewat tombol memakai konfirmasi: publish, acak, siaran; Batal membersihkan; Ya = /ya", async () => {
    await seed();
    assert.deepEqual(ids(await cmd(ADMIN, "/publish")), ["m:ya", "m:batal"], "/publish diketik juga meminta konfirmasi");
    await tap(ADMIN, "m:batal");
    const pub = await tap(ADMIN, "m:publish");
    assert.match(pub.reply, /Kirim jadwal ke semua siswa/); assert.deepEqual(ids(pub), ["m:ya", "m:batal"]);
    assert.match((await tap(ADMIN, "m:batal")).reply, /Dibatalkan/);
    assert.match((await cmd(ADMIN, "/ya")).reply, /Tidak ada aksi/);

    await tap(ADMIN, "m:publish");
    const ya = await tap(ADMIN, "m:ya");
    assert.match(ya.reply, /Belum ada jadwal baru/, "m:ya menjalankan publish (tidak ada DRAFT di seed)");

    assert.deepEqual(ids(await tap(ADMIN, "m:acak")), ["m:ya", "m:batal"]);
    await tap(ADMIN, "m:batal");
    assert.match((await tap(ADMIN, "m:ya")).reply, /Tidak ada aksi/);

    const siaran = await cmd(ADMIN, "/siaran Besok piket mulai 07.00");
    assert.deepEqual(ids(siaran), ["m:ya", "m:batal"]);
    const kirim = await tap(ADMIN, "m:ya");
    assert.match(kirim.reply, /Diantrekan/); assert.ok(kirim.notify!.length >= 3);
    assert.match((await tap(T1, "m:ya")).reply, /Tidak ada aksi/, "konfirmasi milik admin, tak bisa dipakai nomor lain");
  });

  test("/help dan perintah salah tetap menyertakan tombol Menu", async () => {
    await seed();
    const h = await cmd(ANDI, "/help"); assert.match(h.reply, /Bantuan Piket Harian/); assert.match(h.reply, /\/menu/); assert.deepEqual(ids(h), ["m:menu"]);
    const x = await cmd(ANDI, "/ngawur"); assert.match(x.reply, /tidak dikenal/); assert.deepEqual(ids(x), ["m:menu"]);
  });
});

describe("hari libur: bot nonaktif kecuali Admin (PostgreSQL)", { skip }, () => {
  let p: PrismaClient; let handleBot: typeof import("../../src/lib/bot/handlers").handleBot;
  before(async () => { p = await setup(); ({ handleBot } = await import("../../src/lib/bot/handlers")); });
  beforeEach(() => reset(p));
  after(() => p.$disconnect());

  test("tanggal libur: siswa/Tim 5R diberi pemberitahuan, Admin tetap bisa; /libur hanya Admin; hapus mengaktifkan lagi", async () => {
    await mkUser(p, { nama: "Admin", role: "ADMIN", wa: "6281000000099" });
    await mkUser(p, { nama: "Andi", wa: "6281000000011" });
    const { tanggalWIB } = await import("../../src/lib/libur");
    const hariIni = tanggalWIB();
    const kirim = (from: string, text: string) => handleBot({ from, text });
    const ADM = "6281000000099", ANDI = "6281000000011";
    assert.match((await kirim(ANDI, "/libur " + hariIni)).reply, /khusus ADMIN/);
    assert.match((await kirim(ADM, `/libur ${hariIni} Natal`)).reply, /ditetapkan libur/);
    const blok = await kirim(ANDI, "/menu");
    assert.match(blok.reply, /Hari libur/); assert.match(blok.reply, /Natal/); assert.equal(blok.buttons, undefined);
    assert.doesNotMatch((await kirim(ADM, "/menu")).reply, /Hari libur/);
    assert.match((await kirim(ADM, "/libur")).reply, new RegExp(hariIni));
    await kirim(ADM, `/libur hapus ${hariIni}`);
    if (![0, 6].includes(new Date(hariIni + "T00:00:00Z").getUTCDay())) assert.doesNotMatch((await kirim(ANDI, "/menu")).reply, /Hari libur/);
    assert.match((await kirim(ADM, "/libur 2026-02-30")).reply, /Tanggal tidak valid/);
  });
});

describe("serba tombol: detail area, ketikan lewat tombol, hapus libur (PostgreSQL)", { skip }, () => {
  let p: PrismaClient; let handleBot: typeof import("../../src/lib/bot/handlers").handleBot;
  before(async () => { p = await setup(); ({ handleBot } = await import("../../src/lib/bot/handlers")); });
  beforeEach(() => reset(p));
  after(() => p.$disconnect());
  const ADM = "6281000000099", TIM = "6281000000001", ANDI = "6281000000011";
  const tap = (from: string, button: string) => handleBot({ from, button });
  const ketik = (from: string, text: string) => handleBot({ from, text });
  const ids = (r: { buttons?: { id: string }[] }) => (r.buttons ?? []).map((b) => b.id);

  test("area jadi tombol; admin dapat aksi, Tim 5R lihat foto, siswa hanya lihat; ketikan berikutnya = perintah setara, hanya satu kali", async () => {
    await mkUser(p, { nama: "Admin", role: "ADMIN", wa: ADM }); await mkUser(p, { nama: "Tim", role: "TIM5R", wa: TIM }); await mkUser(p, { nama: "Andi", wa: ANDI });
    const t = await p.tempatPiket.create({ data: { namaTempat: "Aula Utama", slug: "aula-utama", kapasitas: 4 } });
    const daftar = await tap(ADM, "m:tempat");
    assert.ok(ids(daftar).includes(`a:${t.id}`) && ids(daftar).includes("p:tambah"));
    assert.ok(!ids(await tap(ANDI, "m:tempat")).includes("p:tambah"));
    assert.deepEqual(ids(await tap(ADM, `a:${t.id}`)).slice(0, 4), [`p:pesan:${t.id}`, `p:batas:${t.id}`, `p:standar:${t.id}`, `p:setpic:${t.id}`]);
    assert.ok(ids(await tap(TIM, `a:${t.id}`)).includes(`v:${t.id}`));
    assert.deepEqual(ids(await tap(ANDI, `a:${t.id}`)), ["m:tempat", "m:menu"]);
    assert.match((await tap(ANDI, `p:batas:${t.id}`)).reply, /khusus ADMIN/);
    assert.match((await tap(ADM, `p:batas:${t.id}`)).reply, /Batas area/);
    assert.match((await ketik(ADM, "Sampai pagar")).reply, /Batas area Aula Utama diperbarui/);
    assert.equal((await p.tempatPiket.findUniqueOrThrow({ where: { id: t.id } })).batasArea, "Sampai pagar");
    assert.match((await ketik(ADM, "teks biasa lagi")).reply, /Halo/); // sesi habis: kembali menu, tidak menimpa apa pun
    await tap(ADM, "p:tambah"); assert.match((await ketik(ADM, "Taman Depan 8")).reply, /ditambahkan/);
    await tap(ADM, "p:tambah"); await tap(ADM, "m:batal"); assert.match((await ketik(ADM, "Taman X 3")).reply, /Halo/);
  });

  test("libur lewat tombol: tambah dengan ketikan, tanggal jadi tombol hapus", async () => {
    await mkUser(p, { nama: "Admin", role: "ADMIN", wa: ADM });
    const depan = new Date(Date.now() + 5 * 864e5).toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });
    await tap(ADM, "p:libur"); await ketik(ADM, `${depan} Cuti`);
    const l = await tap(ADM, "m:libur");
    assert.ok(ids(l).includes(`l:${depan}`));
    assert.doesNotMatch((await tap(ADM, `l:${depan}`)).reply, /Cuti/);
    assert.match((await tap(ADM, "m:lainnya")).reply, /Lainnya/);
  });
});
