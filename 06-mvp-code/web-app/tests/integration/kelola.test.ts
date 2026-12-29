import { describe, test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import { skip, setup, reset, mkUser } from "./db";

describe("kelola jadwal: pindah area, tanda, impor berkas (PostgreSQL)", { skip }, () => {
  let p: PrismaClient;
  let svc: typeof import("../../src/lib/services/kelola-jadwal.service");
  before(async () => { p = await setup(); svc = await import("../../src/lib/services/kelola-jadwal.service"); });
  beforeEach(() => reset(p));
  after(() => p.$disconnect());

  async function seed(status: "DRAFT" | "ACTIVE" | "CLOSED" = "DRAFT") {
    const admin = await mkUser(p, { nama: "Admin", role: "ADMIN" });
    const tim = await mkUser(p, { nama: "Tim Satu", role: "TIM5R" });
    const [andi, sari, budi] = [await mkUser(p, { nama: "Andi" }), await mkUser(p, { nama: "Sari" }), await mkUser(p, { nama: "Budi" })];
    const kantin = await p.tempatPiket.create({ data: { namaTempat: "Kantin", slug: "kantin", kapasitas: 5 } });
    const lab = await p.tempatPiket.create({ data: { namaTempat: "Lab", slug: "lab", kapasitas: 5 } });
    const siklus = await p.siklusJadwal.create({ data: { namaSiklus: "S1", tanggalMulai: new Date(), tanggalSelesai: new Date(), status, dibuatOlehId: admin.id } });
    const ja = async (userId: string, tempatPiketId: string) => {
      const j = await p.jadwalAnggota.create({ data: { siklusId: siklus.id, userId, tempatPiketId } });
      await p.validasi.create({ data: { jadwalAnggotaId: j.id } });
      await p.riwayatPenempatan.create({ data: { siklusId: siklus.id, userId, tempatPiketId } });
      return j;
    };
    return { admin, tim, andi, sari, budi, kantin, lab, siklus, jAndi: await ja(andi.id, kantin.id), jSari: await ja(sari.id, kantin.id), jBudi: await ja(budi.id, lab.id) };
  }

  test("pindah: BELUM boleh (riwayat ikut), sudah melapor / area tujuan sudah dilaporkan / siklus CLOSED ditolak", async () => {
    const s = await seed();
    await svc.pindahAnggota(s.jAndi.id, s.lab.id);
    assert.equal((await p.jadwalAnggota.findUniqueOrThrow({ where: { id: s.jAndi.id } })).tempatPiketId, s.lab.id);
    assert.equal((await p.riwayatPenempatan.findFirstOrThrow({ where: { userId: s.andi.id } })).tempatPiketId, s.lab.id);
    await p.validasi.updateMany({ where: { jadwalAnggotaId: s.jBudi.id }, data: { status: "MENUNGGU" } });
    await assert.rejects(svc.pindahAnggota(s.jSari.id, s.lab.id), /sudah dilaporkan/); // area tujuan sudah melapor
    await assert.rejects(svc.pindahAnggota(s.jBudi.id, s.kantin.id), /sudah melapor/);  // orangnya sudah melapor
    await assert.rejects(svc.pindahAnggota(s.jSari.id, "tidak-ada"), /tidak ditemukan/);
    await p.siklusJadwal.update({ where: { id: s.siklus.id }, data: { status: "CLOSED" } });
    await assert.rejects(svc.pindahAnggota(s.jSari.id, s.kantin.id), /ditutup/);
  });

  test("tanda: idempoten per (orang, label), bisa dicari lewat daftar, dihapus, label dibatasi", async () => {
    const s = await seed();
    await svc.tambahTanda(s.tim, s.andi.id, "  sering   telat ", null);
    await svc.tambahTanda(s.tim, s.andi.id, "sering telat", "catatan");
    assert.equal(await p.tandaAnggota.count(), 1);
    const l = await svc.listKelola();
    assert.deepEqual(l.label, ["sering telat"]);
    assert.equal(l.anggota.find((a) => a.userId === s.andi.id)!.tanda.length, 1);
    await assert.rejects(svc.tambahTanda(s.tim, s.andi.id, "x".repeat(31), null), /maks 30/);
    await svc.hapusTanda((await p.tandaAnggota.findFirstOrThrow()).id);
    assert.equal(await p.tandaAnggota.count(), 0);
    await assert.rejects(svc.hapusTanda("nope"), /tidak ditemukan/);
  });
});
