import { getJadwalAktif } from "@/lib/services/siklus.service";
import { LABEL_STATUS } from "@/lib/status";

export const dynamic = "force-dynamic";
const badge: Record<string, string> = { BELUM: "bg-slate-100 text-slate-700", MENUNGGU: "bg-amber-100 text-amber-800", DISETUJUI: "bg-emerald-100 text-emerald-800", DITOLAK: "bg-red-100 text-red-800", TIDAK_DIKERJAKAN: "bg-red-200 text-red-900" };

// Publik (Siswa/Umum): jadwal piket siklus berjalan. Data yang sama dengan GET /api/jadwal (satu sumber).
export default async function JadwalPage() {
  const { siklus, tempat } = await getJadwalAktif();
  if (!siklus) return <p>Belum ada jadwal piket yang aktif.</p>;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Jadwal Piket 5R - {siklus.namaSiklus}</h1>
      <div className="grid md:grid-cols-2 gap-4">
        {tempat.map((t) => (
          <section key={t.id} className="bg-white rounded-xl shadow p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">{t.namaTempat}</h2>
              <span className={`text-xs px-2 py-1 rounded ${badge[t.status]}`}>{LABEL_STATUS[t.status]}</span>
            </div>
            <p className="text-xs text-slate-500 mb-2">PIC: {t.pic?.nama ?? "-"}</p>
            <ul className="text-sm list-disc ml-5">{t.jadwalAnggota.map((a) => <li key={a.id}>{a.user.nama}{a.user.kelas ? ` (${a.user.kelas})` : ""}</li>)}</ul>
          </section>
        ))}
      </div>
    </div>
  );
}
