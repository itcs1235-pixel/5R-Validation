import { prisma } from "@/lib/prisma";
import { HttpError } from "@/lib/errors";
import { log } from "@/lib/log";
import { overallStatus, type StatusValidasi } from "@/lib/status";
import { getActiveSiklus, getLatestDraft } from "./siklus.service";

type Aktor = { id: string };
const LABEL_MAX = 30;

/** Jadwal yang sedang dikelola: draft terbaru bila ada, kalau tidak siklus aktif. */
async function siklusKelola() {
  return (await getLatestDraft()) ?? (await getActiveSiklus());
}

export async function listKelola() {
  const siklus = await siklusKelola();
  if (!siklus) return { siklus: null, anggota: [], tempat: [], label: [] };
  const [rows, tempat, tanda] = await Promise.all([
    prisma.jadwalAnggota.findMany({
      where: { siklusId: siklus.id },
      include: { user: { select: { id: true, nama: true, kelas: true } }, tempatPiket: { select: { id: true, namaTempat: true } }, validasi: { select: { status: true } } },
      orderBy: [{ tempatPiket: { namaTempat: "asc" } }, { user: { nama: "asc" } }],
    }),
    prisma.tempatPiket.findMany({ where: { isActive: true }, select: { id: true, namaTempat: true }, orderBy: { namaTempat: "asc" } }),
    prisma.tandaAnggota.findMany({ select: { id: true, userId: true, label: true, catatan: true }, orderBy: { label: "asc" } }),
  ]);
  const statusArea = new Map<string, StatusValidasi[]>();
  for (const r of rows) (statusArea.get(r.tempatPiketId) ?? statusArea.set(r.tempatPiketId, []).get(r.tempatPiketId)!).push((r.validasi?.status ?? "BELUM") as StatusValidasi);
  return {
    siklus: { id: siklus.id, namaSiklus: siklus.namaSiklus, status: siklus.status },
    anggota: rows.map((r) => ({
      id: r.id, userId: r.userId, nama: r.user.nama, kelas: r.user.kelas, tempatId: r.tempatPiketId, area: r.tempatPiket.namaTempat,
      status: overallStatus(statusArea.get(r.tempatPiketId) ?? []), tanda: tanda.filter((t) => t.userId === r.userId),
    })),
    tempat,
    label: [...new Set(tanda.map((t) => t.label))],
  };
}

/** Pindahkan anggota ke area lain. Hanya bila orangnya belum melapor dan area tujuan belum dilaporkan (tidak merusak bukti/validasi). */
export async function pindahAnggota(jadwalAnggotaId: string, tempatId: string) {
  return prisma.$transaction(async (tx) => {
    const j = await tx.jadwalAnggota.findUnique({ where: { id: jadwalAnggotaId }, include: { siklus: true } });
    if (!j) throw new HttpError(404, "Anggota jadwal tidak ditemukan");
    if (j.siklus.status === "CLOSED") throw new HttpError(409, "Siklus sudah ditutup");
    if (j.tempatPiketId === tempatId) return j;
    if (!(await tx.tempatPiket.findFirst({ where: { id: tempatId, isActive: true }, select: { id: true } }))) throw new HttpError(404, "Area tujuan tidak ditemukan");
    const [asal, tujuan] = await Promise.all([
      tx.validasi.findMany({ where: { jadwalAnggotaId: j.id }, select: { status: true } }),
      tx.validasi.findMany({ where: { jadwalAnggota: { siklusId: j.siklusId, tempatPiketId: tempatId } }, select: { status: true } }),
    ]);
    if (asal.some((v) => v.status !== "BELUM")) throw new HttpError(409, "Anggota ini sudah melapor/divalidasi, tidak bisa dipindah");
    if (tujuan.some((v) => v.status !== "BELUM")) throw new HttpError(409, "Area tujuan sudah dilaporkan, tidak bisa ditambah anggota");
    const r = await tx.jadwalAnggota.update({ where: { id: j.id }, data: { tempatPiketId: tempatId } });
    await tx.riwayatPenempatan.updateMany({ where: { siklusId: j.siklusId, userId: j.userId }, data: { tempatPiketId: tempatId } });
    log.info("anggota dipindah", { jadwalAnggotaId, tempatId });
    return r;
  });
}

export async function tambahTanda(aktor: Aktor, userId: string, labelMentah: string, catatan: string | null) {
  const label = labelMentah.trim().replace(/\s+/g, " ");
  if (!label || label.length > LABEL_MAX) throw new HttpError(400, `Tanda wajib diisi (maks ${LABEL_MAX} karakter)`);
  if (!(await prisma.user.findUnique({ where: { id: userId }, select: { id: true } }))) throw new HttpError(404, "Anggota tidak ditemukan");
  return prisma.tandaAnggota.upsert({ where: { userId_label: { userId, label } }, update: { catatan }, create: { userId, label, catatan, dibuatOlehId: aktor.id } });
}

export async function hapusTanda(id: string) {
  const r = await prisma.tandaAnggota.deleteMany({ where: { id } });
  if (!r.count) throw new HttpError(404, "Tanda tidak ditemukan");
}
