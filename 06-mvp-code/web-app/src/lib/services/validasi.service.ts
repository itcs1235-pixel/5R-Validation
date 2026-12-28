/**
 * Validasi oleh Tim 5R (FR-05). Mesin status sesuai Gambar 7: hanya MENUNGGU -> DISETUJUI | DITOLAK.
 * Satu transaksi per keputusan; dua validator serentak -> yang kedua mendapat 409 (bukan menimpa).
 * Notifikasi ke mahasiswa HANYA bila ditolak (FR-07); persetujuan tidak memberi notifikasi.
 */
import { prisma } from "../prisma";
import { HttpError } from "../errors";
import { log } from "../log";
import { overallStatus, type StatusValidasi } from "../status";
import { getActiveSiklus } from "./siklus.service";

const BUKAN_MENUNGGU: Record<Exclude<StatusValidasi, "MENUNGGU">, string> = {
  BELUM: "%t belum ada foto laporan.",
  DISETUJUI: "%t sudah divalidasi (disetujui).",
  DITOLAK: "%t sudah ditolak; menunggu foto baru dari mahasiswa.",
  TIDAK_DIKERJAKAN: "%t tercatat tidak dikerjakan (batas waktu terlewat).",
};

export async function validateTempat(a: {
  actor: { id: string; role: string };
  tempatId: string;
  status: "DISETUJUI" | "DITOLAK";
  catatan?: string | null;
}) {
  if (a.actor.role !== "TIM5R") throw new HttpError(403, "Hanya Tim 5R yang dapat memvalidasi laporan piket.");
  const catatan = a.catatan?.trim().slice(0, 500) || null;
  if (a.status === "DITOLAK" && !catatan) throw new HttpError(400, "Catatan perbaikan wajib diisi saat menolak laporan.");

  // Di luar transaksi: fungsi ini memakai koneksi lain, bisa menghabiskan pool bila dipanggil dari dalam
  const siklus = await getActiveSiklus();

  const out = await prisma.$transaction(async (tx) => {
    const tempat = await tx.tempatPiket.findFirst({ where: { id: a.tempatId, isActive: true } });
    if (!tempat) throw new HttpError(404, "Tempat tidak ditemukan.");
    if (!siklus) throw new HttpError(409, "Belum ada siklus jadwal yang aktif.");
    const rows = await tx.validasi.findMany({
      where: { jadwalAnggota: { siklusId: siklus.id, tempatPiketId: tempat.id } },
      select: { id: true, status: true, jadwalAnggota: { select: { user: { select: { noWhatsapp: true, isActive: true } } } } },
    });
    if (!rows.length) throw new HttpError(409, `${tempat.namaTempat} tidak punya jadwal pada siklus ini.`);
    const st = overallStatus(rows.map((r) => r.status));
    if (st !== "MENUNGGU") throw new HttpError(409, BUKAN_MENUNGGU[st].replace("%t", tempat.namaTempat));

    const r = await tx.validasi.updateMany({
      where: { id: { in: rows.map((x) => x.id) }, status: "MENUNGGU" },
      data: { status: a.status, catatan, validatorId: a.actor.id, validatedAt: new Date() },
    });
    if (r.count !== rows.length) throw new HttpError(409, `${tempat.namaTempat} baru saja divalidasi Tim 5R lain.`);
    await tx.keputusanValidasi.create({ data: { siklusId: siklus.id, tempatPiketId: tempat.id, validatorId: a.actor.id, hasil: a.status, catatan } });
    const foto = await tx.fotoBukti.findFirst({ where: { siklusId: siklus.id, tempatPiketId: tempat.id }, orderBy: { createdAt: "desc" }, select: { diunggahOleh: { select: { noWhatsapp: true, isActive: true } } } });
    return { tempat, rows, pelapor: foto?.diunggahOleh ?? null };
  });

  // Penerima notifikasi (hanya saat ditolak): anggota area + pelapor, unik, aktif, ber-nomor WhatsApp
  const notify = new Set<string>();
  if (a.status === "DITOLAK") {
    for (const r of out.rows) { const u = r.jadwalAnggota.user; if (u.isActive && u.noWhatsapp) notify.add(u.noWhatsapp); }
    if (out.pelapor?.isActive && out.pelapor.noWhatsapp) notify.add(out.pelapor.noWhatsapp);
  }
  log.info("validasi tempat", { tempatId: a.tempatId, hasil: a.status, validatorId: a.actor.id, diberitahu: notify.size });
  return { tempat: out.tempat, catatan, notify: [...notify] };
}
