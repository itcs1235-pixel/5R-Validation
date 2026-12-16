import { describe, test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import { skip, setup, reset, mkUser, mkSiswa, mkTempat, mkSiklus, queries } from "./db";

describe("generateJadwal terhadap PostgreSQL", { skip }, () => {
  let p: PrismaClient;
  let generateJadwal: typeof import("../../src/lib/scheduler").generateJadwal;
  let HttpError: typeof import("../../src/lib/errors").HttpError;

  before(async () => {
    p = await setup(); // set instance global SEBELUM modul aplikasi dimuat
    ({ generateJadwal } = await import("../../src/lib/scheduler"));
    ({ HttpError } = await import("../../src/lib/errors"));
  });
  beforeEach(() => reset(p));
  after(() => p.$disconnect());

  const placement = async (siklusId: string) => new Map((await p.jadwalAnggota.findMany({ where: { siklusId } })).map((j) => [j.userId, j.tempatPiketId]));

  test("end-to-end: jadwal, validasi BELUM, dan riwayat tersimpan; kapasitas dihormati; 1 siswa = 1 tempat", async () => {
    const admin = await mkUser(p, { nama: "Admin", role: "ADMIN" });
    await mkSiswa(p, 12); await mkTempat(p, 4, 3);
    const s = await mkSiklus(p, admin.id, "S1");
    const r = await generateJadwal(s.id);
    assert.equal(r.totalSiswa, 12);
    assert.equal(await p.jadwalAnggota.count({ where: { siklusId: s.id } }), 12);
    assert.equal(await p.validasi.count({ where: { status: "BELUM", jadwalAnggota: { siklusId: s.id } } }), 12);
    assert.equal(await p.riwayatPenempatan.count({ where: { siklusId: s.id } }), 12);
    const per = await p.jadwalAnggota.groupBy({ by: ["tempatPiketId"], where: { siklusId: s.id }, _count: { _all: true } });
    for (const g of per) assert.ok(g._count._all <= 3, "kapasitas terlampaui");
  });

  test("A3: generate ulang (re-roll) tidak menggandakan jadwal/validasi/riwayat", async () => {
    const admin = await mkUser(p, { nama: "Admin", role: "ADMIN" });
    await mkSiswa(p, 12); await mkTempat(p, 4, 3);
    const s = await mkSiklus(p, admin.id, "S1");
    await generateJadwal(s.id); await generateJadwal(s.id); await generateJadwal(s.id);
    assert.equal(await p.jadwalAnggota.count({ where: { siklusId: s.id } }), 12);
    assert.equal(await p.validasi.count({ where: { jadwalAnggota: { siklusId: s.id } } }), 12);
    assert.equal(await p.riwayatPenempatan.count({ where: { siklusId: s.id } }), 12);
  });

  test("A3: draft yang dibuang/diacak ulang TIDAK meracuni Fairness Rule (pembanding = siklus sebelumnya)", async () => {
    const admin = await mkUser(p, { nama: "Admin", role: "ADMIN" });
    await mkSiswa(p, 12); await mkTempat(p, 4, 3);
    const s1 = await mkSiklus(p, admin.id, "S1");
    await generateJadwal(s1.id);
    await p.siklusJadwal.update({ where: { id: s1.id }, data: { status: "CLOSED" } });
    const p1 = await placement(s1.id);

    const s2 = await mkSiklus(p, admin.id, "S2");
    for (let i = 0; i < 4; i++) {
      await generateJadwal(s2.id); // draft dibuat, lalu diacak ulang 3x
      const p2 = await placement(s2.id);
      for (const [u, t] of p2) assert.notEqual(t, p1.get(u), `siswa ${u} mengulang tempat siklus lalu pada percobaan ${i + 1}`);
    }
    assert.equal(await p.riwayatPenempatan.count({ where: { siklusId: s2.id } }), 12, "riwayat draft menumpuk");

    // Kontrol: logika LAMA (riwayat terbaru tanpa mengecualikan siklus berjalan) akan memakai draft sebagai 'terakhir'
    const naif = new Map<string, string>();
    for (const r of await p.riwayatPenempatan.findMany({ orderBy: { createdAt: "desc" } })) if (!naif.has(r.userId)) naif.set(r.userId, r.tempatPiketId);
    const p2 = await placement(s2.id);
    const salah = [...naif].filter(([u, t]) => t === p2.get(u)).length;
    assert.ok(salah > 0, "kontrol: logika lama seharusnya menganggap draft sebagai riwayat");
  });

  test("siklus bukan DRAFT -> 409; siklus tak ada -> 404; tidak ada data tertulis", async () => {
    const admin = await mkUser(p, { nama: "Admin", role: "ADMIN" });
    await mkSiswa(p, 4); await mkTempat(p, 2, 2);
    const aktif = await mkSiklus(p, admin.id, "AKTIF", "ACTIVE");
    await assert.rejects(generateJadwal(aktif.id), (e: unknown) => e instanceof HttpError && e.status === 409);
    await assert.rejects(generateJadwal("tidak-ada"), (e: unknown) => e instanceof HttpError && e.status === 404);
    assert.equal(await p.jadwalAnggota.count(), 0);
  });

  test("kapasitas kurang -> 409 dan TIDAK ada tulisan parsial", async () => {
    const admin = await mkUser(p, { nama: "Admin", role: "ADMIN" });
    await mkSiswa(p, 12); await mkTempat(p, 2, 3); // 6 slot < 12 siswa
    const s = await mkSiklus(p, admin.id, "S1");
    await assert.rejects(generateJadwal(s.id), (e: unknown) => e instanceof HttpError && e.status === 409);
    assert.equal(await p.jadwalAnggota.count(), 0);
    assert.equal(await p.riwayatPenempatan.count(), 0);
  });

  test("A9 (ukur): 300 siswa / 30 tempat -> jumlah query tetap kecil; pola LAMA (3N+1 insert berurutan) jauh lebih banyak", async () => {
    const admin = await mkUser(p, { nama: "Admin", role: "ADMIN" });
    const siswa = await mkSiswa(p, 300); const tempat = await mkTempat(p, 30, 10);
    const s = await mkSiklus(p, admin.id, "S1");

    queries.n = 0; let t0 = performance.now();
    await generateJadwal(s.id);
    const baruQ = queries.n, baruMs = performance.now() - t0;

    const s2 = await mkSiklus(p, admin.id, "S2");
    queries.n = 0; t0 = performance.now();
    await p.$transaction(async (tx) => { // pola lama
      for (const [i, u] of siswa.entries()) {
        const tp = tempat[i % tempat.length].id;
        const j = await tx.jadwalAnggota.create({ data: { siklusId: s2.id, tempatPiketId: tp, userId: u.id } });
        await tx.validasi.create({ data: { jadwalAnggotaId: j.id } });
        await tx.riwayatPenempatan.create({ data: { siklusId: s2.id, tempatPiketId: tp, userId: u.id } });
      }
    });
    const lamaQ = queries.n, lamaMs = performance.now() - t0;
    console.log(`  [A9] baru: ${baruQ} query, ${baruMs.toFixed(0)} ms | lama: ${lamaQ} query, ${lamaMs.toFixed(0)} ms (DB lokal, latensi ~0; pada DB jarak jauh waktu lama ~ jumlah query x RTT)`);
    assert.ok(baruQ <= 25, `terlalu banyak query: ${baruQ}`);
    assert.ok(lamaQ >= 10 * baruQ, "pola lama seharusnya jauh lebih banyak query");
  });
});
