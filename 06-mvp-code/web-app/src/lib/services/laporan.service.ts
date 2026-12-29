/**
 * Laporan piket (FR-03, FR-04, FR-06): mahasiswa/PIC mengunggah foto bukti -> status MENUNGGU -> antrean Tim 5R.
 * Foto diberi watermark tanggal-jam + area + nama pelapor oleh server (bukan ditulis mahasiswa) dan disimpan append-only.
 */
import { cariMirip, AMBANG, type FotoLama } from "../foto-hash";
import { prisma } from "../prisma";
import { HttpError } from "../errors";
import { log } from "../log";
import { saveImage, readImage, deleteImageByUrl } from "../storage";
import { sidikFoto } from "../image";
import { waktuWatermark } from "../dates";
import { overallStatus, type StatusValidasi } from "../status";
import { getActiveSiklus } from "./siklus.service";

const TOLAK_UNGGAH: Partial<Record<StatusValidasi, string>> = {
  DISETUJUI: "Laporan %t sudah disetujui. Tidak perlu mengunggah lagi.",
  MENUNGGU: "Laporan %t sedang menunggu validasi Tim 5R. Foto yang sudah terkirim tidak dapat diganti.",
  TIDAK_DIKERJAKAN: "Batas waktu terlewat: piket %t tercatat tidak dikerjakan.",
};

export async function submitLaporan(a: { actor: { id: string; role: string; nama: string }; tempatId: string; buf: Buffer; catatan?: string | null }) {
  if (a.actor.role !== "SISWA" && a.actor.role !== "PIC") throw new HttpError(403, "Hanya mahasiswa atau PIC area yang dapat mengirim laporan piket.");
  const tempat = await prisma.tempatPiket.findFirst({ where: { id: a.tempatId, isActive: true } });
  if (!tempat) throw new HttpError(404, "Tempat tidak ditemukan.");
  const siklus = await getActiveSiklus();
  if (!siklus) throw new HttpError(409, "Belum ada siklus jadwal yang aktif.");

  const terjadwal = await prisma.jadwalAnggota.count({ where: { siklusId: siklus.id, tempatPiketId: tempat.id, userId: a.actor.id } });
  if (!terjadwal && tempat.picId !== a.actor.id) throw new HttpError(403, `Kamu tidak terjadwal di ${tempat.namaTempat}.`);

  const rows = await prisma.validasi.findMany({ where: { jadwalAnggota: { siklusId: siklus.id, tempatPiketId: tempat.id } }, select: { id: true, status: true } });
  if (!rows.length) throw new HttpError(409, `${tempat.namaTempat} tidak punya jadwal pada siklus ini.`);
  const status = overallStatus(rows.map((r) => r.status));
  const tolak = TOLAK_UNGGAH[status];
  if (tolak) throw new HttpError(409, tolak.replace("%t", tempat.namaTempat));

  const sekarang = new Date();
  // Foto diproses SEBELUM transaksi (ffmpeg lambat; jangan menahan koneksi DB)
  const url = await saveImage(a.buf, { baris1: waktuWatermark(sekarang), baris2: `${tempat.namaTempat} - ${a.actor.nama}` });
  // Foto lama/dipakai ulang: bandingkan sidik visual dengan semua foto 90 hari terakhir (area mana pun, siapa pun)
  let hash: string | null = null, mirip: { jarak: number; foto: FotoLama } | null = null;
  try {
    const saved = await readImage(url.split("/").pop()!);
    if (saved) hash = await sidikFoto(saved.buf);
    if (hash) {
      const lama = await prisma.fotoBukti.findMany({ where: { hash: { not: null }, createdAt: { gte: new Date(Date.now() - 90 * 864e5) } }, select: { hash: true, waktuAmbil: true, tempatPiket: { select: { namaTempat: true } } } });
      mirip = cariMirip(hash, lama.map((f) => ({ hash: f.hash, waktu: f.waktuAmbil, area: f.tempatPiket.namaTempat })));
    }
  } catch (e) { log.warn("sidik foto gagal; pemeriksaan foto ulang dilewati", { err: (e as Error).message }); }
  if (mirip && mirip.jarak <= AMBANG.tolak) {
    await deleteImageByUrl(url);
    log.warn("foto ulang ditolak", { oleh: a.actor.id, tempatId: tempat.id, jarak: mirip.jarak });
    throw new HttpError(409, `Foto ini sama dengan foto yang pernah dikirim (${mirip.foto.area}, ${waktuWatermark(mirip.foto.waktu)}). Ambil foto BARU sekarang di area piket, lalu kirim.`);
  }
  try {
    await prisma.$transaction(async (tx) => {
      // Hanya BELUM/DITOLAK yang boleh menjadi MENUNGGU; dua anggota mengunggah serentak -> yang kedua ditolak
      const r = await tx.validasi.updateMany({
        where: { id: { in: rows.map((x) => x.id) }, status: { in: ["BELUM", "DITOLAK"] } },
        data: { status: "MENUNGGU", fotoBuktiUrl: url, catatan: null, validatorId: null, validatedAt: null },
      });
      if (r.count !== rows.length) throw new HttpError(409, "Laporan baru saja diperbarui anggota lain. Cek /status.");
      await tx.fotoBukti.create({ data: { siklusId: siklus.id, tempatPiketId: tempat.id, diunggahOlehId: a.actor.id, berkas: url, waktuAmbil: sekarang, hash, catatan: a.catatan?.slice(0, 500) || null } });
    });
  } catch (e) {
    await deleteImageByUrl(url); // jangan meninggalkan file yatim
    throw e;
  }
  const tim5r = await prisma.user.findMany({ where: { role: "TIM5R", isActive: true, noWhatsapp: { not: null } }, select: { noWhatsapp: true } });
  log.info("laporan piket masuk", { tempatId: tempat.id, oleh: a.actor.id, ulang: status === "DITOLAK", tim5r: tim5r.length });
  return { tempat, url, waktu: sekarang, mirip: mirip ? { area: mirip.foto.area, waktu: mirip.foto.waktu } : null, ulang: status === "DITOLAK", tim5r: tim5r.map((u) => u.noWhatsapp!) };
}

/** Semua area berjadwal pada siklus aktif + status + foto terbaru. Antrean = yang berstatus MENUNGGU, terlama dulu. */
export async function getDaftarLaporan() {
  const siklus = await getActiveSiklus();
  if (!siklus) return { siklus: null, tempat: [] };
  const tempat = await prisma.tempatPiket.findMany({
    where: { isActive: true, jadwalAnggota: { some: { siklusId: siklus.id } } },
    orderBy: { namaTempat: "asc" },
    select: {
      id: true, namaTempat: true, slug: true, jenis: true, batasArea: true, standarBersih: true,
      jadwalAnggota: { where: { siklusId: siklus.id }, select: { user: { select: { nama: true } }, validasi: { select: { status: true, catatan: true, validatedAt: true } } } },
    },
  });
  const foto = await prisma.fotoBukti.findMany({
    where: { siklusId: siklus.id, tempatPiketId: { in: tempat.map((t) => t.id) } },
    orderBy: { createdAt: "desc" },
    distinct: ["tempatPiketId"], // foto TERBARU per area
    select: { tempatPiketId: true, berkas: true, waktuAmbil: true, catatan: true, diunggahOleh: { select: { nama: true } } },
  });
  const fotoPer = new Map(foto.map((f) => [f.tempatPiketId, f]));
  const hasil = tempat.map((t) => {
    const f = fotoPer.get(t.id);
    const vs = t.jadwalAnggota.map((a) => a.validasi).filter((v): v is NonNullable<typeof v> => !!v);
    return {
      id: t.id, namaTempat: t.namaTempat, slug: t.slug, jenis: t.jenis, batasArea: t.batasArea, standarBersih: t.standarBersih,
      status: overallStatus(vs.map((v) => v.status)),
      catatanValidator: vs.find((v) => v.catatan)?.catatan ?? null,
      anggota: t.jadwalAnggota.map((a) => a.user.nama),
      foto: f ? { berkas: f.berkas, waktuAmbil: f.waktuAmbil, pelapor: f.diunggahOleh.nama, catatan: f.catatan } : null,
    };
  });
  return { siklus, tempat: hasil };
}
