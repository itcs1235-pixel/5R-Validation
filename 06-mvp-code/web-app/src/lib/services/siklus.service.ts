import { prisma } from "../prisma";
import { HttpError } from "../errors";
import { endOfWeek, namaSiklus, nextMondayWIB } from "../dates";
import { overallStatus } from "../status";
export { overallStatus };

export const getActiveSiklus = () => prisma.siklusJadwal.findFirst({ where: { status: "ACTIVE" }, orderBy: { tanggalMulai: "desc" } });

export async function createSiklus(dibuatOlehId: string, o: { namaSiklus?: string; tanggalMulai?: Date; tanggalSelesai?: Date } = {}) {
  const mulai = o.tanggalMulai ?? nextMondayWIB();
  const selesai = o.tanggalSelesai ?? endOfWeek(mulai);
  if (Number.isNaN(mulai.getTime()) || Number.isNaN(selesai.getTime()) || selesai < mulai) throw new HttpError(400, "Tanggal tidak valid");
  return prisma.siklusJadwal.create({ data: { namaSiklus: o.namaSiklus ?? namaSiklus(mulai), tanggalMulai: mulai, tanggalSelesai: selesai, dibuatOlehId } });
}

/** Draft terbaru yang belum dipublish (dipakai ulang oleh /acak = re-roll, bukan membuat draft baru lagi). */
export const getLatestDraft = () => prisma.siklusJadwal.findFirst({ where: { status: "DRAFT" }, orderBy: { createdAt: "desc" } });

/** DRAFT -> ACTIVE secara atomik; siklus ACTIVE sebelumnya ditutup. Aman terhadap publish ganda bersamaan. */
export async function publishSiklus(id: string) {
  return prisma.$transaction(async (tx) => {
    const s = await tx.siklusJadwal.findUnique({ where: { id } });
    if (!s) throw new HttpError(404, "Siklus tidak ditemukan");
    if (s.status !== "DRAFT") throw new HttpError(409, "Hanya siklus DRAFT yang bisa diaktifkan");
    if ((await tx.jadwalAnggota.count({ where: { siklusId: id } })) === 0) throw new HttpError(409, "Generate jadwal dulu");
    await tx.siklusJadwal.updateMany({ where: { status: "ACTIVE", id: { not: id } }, data: { status: "CLOSED" } });
    const r = await tx.siklusJadwal.updateMany({ where: { id, status: "DRAFT" }, data: { status: "ACTIVE" } });
    if (r.count !== 1) throw new HttpError(409, "Siklus sudah diproses admin lain");
    return s;
  });
}

export async function closeSiklus(id: string) {
  await prisma.siklusJadwal.update({ where: { id }, data: { status: "CLOSED" } });
}

/** Satu sumber data untuk halaman /jadwal dan GET /api/jadwal (sebelumnya query ditulis dua kali). */
export async function getJadwalAktif() {
  const siklus = await getActiveSiklus();
  if (!siklus) return { siklus: null, tempat: [] };
  const rows = await prisma.tempatPiket.findMany({
    where: { isActive: true, jadwalAnggota: { some: { siklusId: siklus.id } } },
    orderBy: { namaTempat: "asc" },
    select: {
      id: true, namaTempat: true, slug: true, pic: { select: { nama: true } },
      jadwalAnggota: {
        where: { siklusId: siklus.id },
        select: { id: true, user: { select: { nama: true, kelas: true } }, validasi: { select: { status: true, catatan: true, validatedAt: true } } },
      },
    },
  });
  return { siklus, tempat: rows.map((t) => ({ ...t, status: overallStatus(t.jadwalAnggota.map((a) => a.validasi?.status ?? "BELUM")) })) };
}
