import { describe, test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import { skip, setup, reset, mkUser, mkSiklus } from "./db";

const ADMIN = "6281000000099", ADMIN2 = "6281000000098", PIC1 = "6281000000001", PIC2 = "6281000000002";
const ANDI = "6281000000011", SARI = "6281000000012", BUDI = "6281000000021", DEWI = "6281000000022", EKO = "6281000000031", RINI = "6281000000041";

describe("/pesan dan /siaran (admin -> tempat piket) terhadap PostgreSQL", { skip }, () => {
  let p: PrismaClient;
  let handleBot: typeof import("../../src/lib/bot/handlers").handleBot;

  before(async () => { p = await setup(); ({ handleBot } = await import("../../src/lib/bot/handlers")); });
  beforeEach(() => reset(p));
  after(() => p.$disconnect());

  /** Kantin: PIC1 + Andi, Sari, Tono (tanpa WA), Nonaktif (WA tapi nonaktif). Lab: PIC2 + Budi, Dewi. Perpustakaan: tanpa PIC + Eko. Rini: punya WA, tidak terjadwal. */
  async function seed(o: { siklus?: "ACTIVE" | "CLOSED" } = {}) {
    const admin = await mkUser(p, { nama: "Admin", role: "ADMIN", wa: ADMIN });
    const pic1 = await mkUser(p, { nama: "Pic Satu", role: "PIC", wa: PIC1, nis: "P1" });
    const pic2 = await mkUser(p, { nama: "Pic Dua", role: "PIC", wa: PIC2, nis: "P2" });
    const u = {
      andi: await mkUser(p, { nama: "Andi", wa: ANDI }), sari: await mkUser(p, { nama: "Sari", wa: SARI }),
      tono: await mkUser(p, { nama: "Tono" }), nonaktif: await mkUser(p, { nama: "Nonaktif", wa: "6281000000050", isActive: false }),
      budi: await mkUser(p, { nama: "Budi", wa: BUDI }), dewi: await mkUser(p, { nama: "Dewi", wa: DEWI }), eko: await mkUser(p, { nama: "Eko", wa: EKO }),
    };
    await mkUser(p, { nama: "Rini", wa: RINI });
    const kantin = await p.tempatPiket.create({ data: { namaTempat: "Kantin", slug: "kantin", kapasitas: 5, picId: pic1.id } });
    const lab = await p.tempatPiket.create({ data: { namaTempat: "Lab", slug: "lab", kapasitas: 5, picId: pic2.id } });
    const perpus = await p.tempatPiket.create({ data: { namaTempat: "Perpustakaan", slug: "perpustakaan", kapasitas: 5 } });
    const siklus = await mkSiklus(p, admin.id, "S1", o.siklus ?? "ACTIVE");
    const masuk = (t: { id: string }, usr: { id: string }) => p.jadwalAnggota.create({ data: { siklusId: siklus.id, tempatPiketId: t.id, userId: usr.id } });
    for (const usr of [u.andi, u.sari, u.tono, u.nonaktif]) await masuk(kantin, usr);
    for (const usr of [u.budi, u.dewi]) await masuk(lab, usr);
    await masuk(perpus, u.eko);
    return { admin, pic1, pic2, kantin, lab, perpus, u, masuk };
  }

  const cmd = (from: string, text: string) => handleBot({ from, text });
  const nomor = (r: { notify?: { to: string }[] }) => (r.notify ?? []).map((n) => n.to).sort();

  test("pratinjau TIDAK mengirim; /ya mengirim ke anggota + PIC tempat saja; /ya kedua tidak berlaku", async () => {
    await seed();
    const pv = await cmd(ADMIN, "/pesan kantin Halo semua, besok piket mulai 07.00");
    assert.match(pv.reply, /3 penerima/); assert.match(pv.reply, /2 siswa, 1 PIC/); assert.match(pv.reply, /2 kontak dilewati/);
    assert.equal(pv.notify, undefined, "pratinjau tidak boleh mengirim");
    const kirim = await cmd(ADMIN, "/ya");
    assert.match(kirim.reply, /Diantrekan ke 3 penerima/);
    assert.deepEqual(nomor(kirim), [ANDI, PIC1, SARI].sort());
    assert.ok(kirim.notify!.every((n) => /Pesan Admin Piket/.test(n.text) && /Kantin/.test(n.text) && /Halo semua, besok piket mulai 07\.00/.test(n.text)));
    assert.match((await cmd(ADMIN, "/ya")).reply, /Tidak ada aksi/);
  });

  test("beberapa tempat sekaligus: gabungan, tanpa nomor kembar", async () => {
    const s = await seed();
    await s.masuk(s.lab, s.pic1); // PIC1 juga anggota Lab -> tidak boleh dobel
    await cmd(ADMIN, "/pesan kantin,lab Info");
    const kirim = await cmd(ADMIN, "/ya");
    const n = nomor(kirim);
    assert.deepEqual(n, [ANDI, BUDI, DEWI, PIC1, PIC2, SARI].sort());
    assert.equal(new Set(n).size, n.length, "ada nomor kembar");
  });

  test("/siaran: semua tempat aktif (anggota + PIC); bukan yang tidak terjadwal, bukan admin pengirim", async () => {
    await seed();
    assert.match((await cmd(ADMIN, "/siaran Libur piket Jumat")).reply, /7 penerima.*SEMUA tempat piket/s);
    const kirim = await cmd(ADMIN, "/ya");
    assert.deepEqual(nomor(kirim), [ANDI, BUDI, DEWI, EKO, PIC1, PIC2, SARI].sort());
    assert.ok(!nomor(kirim).includes(RINI), "orang yang tidak terjadwal menerima siaran");
    assert.ok(kirim.notify!.every((n) => /^\*Pengumuman Admin Piket\*\n/.test(n.text)));
  });

  test("teks multi-baris dipertahankan persis (baris baru dan baris kosong)", async () => {
    await seed();
    await cmd(ADMIN, "/siaran Baris satu\nBaris dua\n\nBaris empat");
    const kirim = await cmd(ADMIN, "/ya");
    assert.ok(kirim.notify![0].text.endsWith("Baris satu\nBaris dua\n\nBaris empat"), JSON.stringify(kirim.notify![0].text));
  });

  test("pengirim dikeluarkan dari penerima (admin yang juga PIC)", async () => {
    const s = await seed();
    await p.tempatPiket.update({ where: { id: s.kantin.id }, data: { picId: s.admin.id } });
    assert.match((await cmd(ADMIN, "/pesan kantin x")).reply, /2 penerima.*2 siswa, 0 PIC/s);
    assert.deepEqual(nomor(await cmd(ADMIN, "/ya")), [ANDI, SARI].sort());
  });

  test("tanpa siklus aktif: hanya PIC yang menerima siaran", async () => {
    await seed({ siklus: "CLOSED" });
    assert.match((await cmd(ADMIN, "/siaran x")).reply, /2 penerima.*0 siswa, 2 PIC/s);
  });

  test("RBAC: PIC dan siswa ditolak, dan tidak bisa mengonfirmasi apa pun", async () => {
    await seed();
    for (const dari of [PIC1, ANDI]) {
      for (const c of ["/pesan kantin x", "/siaran x"]) assert.match((await cmd(dari, c)).reply, /khusus ADMIN/, `${dari} ${c}`);
      assert.match((await cmd(dari, "/ya")).reply, /Tidak ada aksi/);
    }
  });

  test("konfirmasi hanya berlaku untuk nomor admin yang sama", async () => {
    await seed();
    await mkUser(p, { nama: "Admin Dua", role: "ADMIN", wa: ADMIN2 });
    await cmd(ADMIN, "/siaran x");
    assert.match((await cmd(ADMIN2, "/ya")).reply, /Tidak ada aksi/);
    assert.match((await cmd(ADMIN, "/ya")).reply, /Diantrekan/);
  });

  test("validasi: format salah, tempat tak ada, tanpa penerima, terlalu panjang -> tidak ada yang tertunda", async () => {
    const s = await seed();
    await p.tempatPiket.create({ data: { namaTempat: "Gudang", slug: "gudang", kapasitas: 2 } });
    assert.match((await cmd(ADMIN, "/pesan")).reply, /Format/);
    assert.match((await cmd(ADMIN, "/pesan kantin")).reply, /Format/);
    assert.match((await cmd(ADMIN, "/siaran")).reply, /Format/);
    assert.match((await cmd(ADMIN, "/pesan tidakada x")).reply, /tidak ditemukan/);
    assert.match((await cmd(ADMIN, "/pesan gudang x")).reply, /Tidak ada penerima/);
    assert.match((await cmd(ADMIN, "/siaran " + "a".repeat(1000))).reply, /terlalu panjang/);
    assert.match((await cmd(ADMIN, "/ya")).reply, /Tidak ada aksi/);
    void s;
  });

  test("data berubah antara pratinjau dan /ya: penerima dihitung ulang", async () => {
    const s = await seed();
    await cmd(ADMIN, "/pesan kantin x");
    await p.user.update({ where: { id: s.u.andi.id }, data: { isActive: false } });
    assert.deepEqual(nomor(await cmd(ADMIN, "/ya")), [PIC1, SARI].sort());
  });
});
