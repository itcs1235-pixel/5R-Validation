import { getJadwalAktif } from "@/lib/services/siklus.service";
import { JadwalDaftar } from "./daftar";
import { LABEL_STATUS } from "@/lib/status";

export const dynamic = "force-dynamic";
const badge: Record<string, string> = { BELUM: "bg-slate-100 text-slate-700", MENUNGGU: "bg-amber-100 text-amber-800", DISETUJUI: "bg-emerald-100 text-emerald-800", DITOLAK: "bg-red-100 text-red-800", TIDAK_DIKERJAKAN: "bg-red-200 text-red-900" };

// Publik (Siswa/Umum): jadwal piket siklus berjalan. Data yang sama dengan GET /api/jadwal (satu sumber).
export default async function JadwalPage() {
  const { siklus, tempat } = await getJadwalAktif();
  if (!siklus) return <p>Belum ada jadwal piket yang aktif.</p>;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Jadwal Piket Harian - {siklus.namaSiklus}</h1>
      <JadwalDaftar tempat={tempat.map((t) => ({ id: t.id, namaTempat: t.namaTempat, status: LABEL_STATUS[t.status], badge: badge[t.status], pic: t.pic?.nama ?? null, anggota: t.jadwalAnggota.map((x) => ({ id: x.id, nama: x.user.nama, kelas: x.user.kelas })) }))} />
    </div>
  );
}
