import { prisma } from "./prisma";
import { log } from "./log";
import { HttpError } from "./errors";
import { buildAssignment, type Visits } from "./scheduler-core";

/**
 * Generate (atau generate ULANG) jadwal untuk siklus berstatus DRAFT.
 * - Membaca riwayat dengan 1 query groupBy (bukan 1-2 query per siswa).
 * - Menyimpan dengan createMany (±6 query, bukan 3N query) dalam satu transaksi.
 * - Re-roll aman: jadwal + riwayat milik siklus ini dihapus dulu, jadi riwayat "hantu" dari draft
 *   yang dibuang tidak mencemari Fairness Rule.
 */
export async function generateJadwal(siklusId: string) {
  const siklus = await prisma.siklusJadwal.findUnique({ where: { id: siklusId } });
  if (!siklus) throw new HttpError(404, "Siklus tidak ditemukan");
  if (siklus.status !== "DRAFT") throw new HttpError(409, "Hanya siklus DRAFT yang bisa digenerate");

  const [siswa, tempat] = await Promise.all([
    prisma.user.findMany({ where: { role: "SISWA", isActive: true }, select: { id: true, nama: true } }),
    prisma.tempatPiket.findMany({ where: { isActive: true }, select: { id: true, kapasitas: true } }),
  ]);

  const grouped = await prisma.riwayatPenempatan.groupBy({
    by: ["userId", "tempatPiketId"],
    where: { userId: { in: siswa.map((s) => s.id) }, siklusId: { not: siklusId } },
    _count: { _all: true },
    _max: { createdAt: true },
  });
  const visits: Visits = new Map();
  const lastAt = new Map<string, { t: number; tempat: string }>();
  for (const g of grouped) {
    (visits.get(g.userId) ?? visits.set(g.userId, new Map()).get(g.userId)!).set(g.tempatPiketId, g._count._all);
    const t = g._max.createdAt?.getTime() ?? 0;
    const cur = lastAt.get(g.userId);
    if (!cur || t > cur.t) lastAt.set(g.userId, { t, tempat: g.tempatPiketId });
  }
  const terakhir = new Map([...lastAt].map(([u, v]) => [u, v.tempat]));

  const { hasil, warnings, totalSlot } = buildAssignment({ siswa, tempat, terakhir, visits });

  await prisma.$transaction(
    async (tx) => {
      // Cek ulang di dalam transaksi: siklus bisa saja sudah di-publish oleh admin lain
      const fresh = await tx.siklusJadwal.findUnique({ where: { id: siklusId }, select: { status: true } });
      if (fresh?.status !== "DRAFT") throw new HttpError(409, "Siklus sudah tidak berstatus DRAFT");
      await tx.riwayatPenempatan.deleteMany({ where: { siklusId } });
      await tx.jadwalAnggota.deleteMany({ where: { siklusId } }); // cascade ke validasi
      await tx.jadwalAnggota.createMany({ data: hasil.map((h) => ({ siklusId, tempatPiketId: h.tempatId, userId: h.siswaId })) });
      const rows = await tx.jadwalAnggota.findMany({ where: { siklusId }, select: { id: true } });
      await tx.validasi.createMany({ data: rows.map((r) => ({ jadwalAnggotaId: r.id })) });
      await tx.riwayatPenempatan.createMany({ data: hasil.map((h) => ({ siklusId, tempatPiketId: h.tempatId, userId: h.siswaId })) });
    },
    { timeout: 30_000, maxWait: 10_000 }
  );

  log.info("jadwal digenerate", { siklusId, siswa: siswa.length, slot: totalSlot, warnings: warnings.length });
  return { siklusId, hasil, warnings, totalSiswa: siswa.length, totalSlot };
}
