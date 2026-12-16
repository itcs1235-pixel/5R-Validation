"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { LABEL_STATUS, type StatusValidasi } from "@/lib/status";

type Laporan = {
  id: string; namaTempat: string; slug: string; status: StatusValidasi; catatanValidator: string | null; anggota: string[];
  batasArea: string | null; standarBersih: string | null;
  foto: { berkas: string; waktuAmbil: string; pelapor: string; catatan: string | null } | null;
};

const badge: Record<StatusValidasi, string> = { BELUM: "bg-slate-100 text-slate-700", MENUNGGU: "bg-amber-100 text-amber-800", DISETUJUI: "bg-emerald-100 text-emerald-800", DITOLAK: "bg-red-100 text-red-800", TIDAK_DIKERJAKAN: "bg-red-200 text-red-900" };
const waktu = (iso: string) => new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });

export default function ValidasiPage() {
  const [data, setData] = useState<Laporan[]>([]);
  const [catatan, setCatatan] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setData((await api<{ tempat: Laporan[] }>("/api/validasi")).tempat); } catch (e) { setMsg((e as Error).message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function putuskan(t: Laporan, status: "DISETUJUI" | "DITOLAK") {
    if (busy) return;
    setBusy(true); setMsg("");
    try {
      const r = await api<{ diberitahu: number }>(`/api/validasi/tempat/${t.id}`, { method: "POST", json: { status, catatan: catatan[t.id] || undefined } });
      setMsg(status === "DITOLAK" ? `${t.namaTempat} ditolak; ${r.diberitahu} mahasiswa diberi tahu.` : `${t.namaTempat} disetujui.`);
      await load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  // Antrean: MENUNGGU, terlama dulu (FR-04). Sisanya di bawah sebagai riwayat siklus ini.
  const urut = [...data].sort((a, b) => Number(b.status === "MENUNGGU") - Number(a.status === "MENUNGGU") || (a.foto?.waktuAmbil ?? "").localeCompare(b.foto?.waktuAmbil ?? ""));
  const antrean = data.filter((d) => d.status === "MENUNGGU").length;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Validasi Tim 5R <span className="text-base font-normal text-slate-500">({antrean} menunggu)</span></h1>
      {msg && <p className="text-sm text-slate-600" role="status">{msg}</p>}
      {data.length === 0 && <p>Belum ada laporan pada siklus aktif.</p>}
      {urut.map((t) => (
        <section key={t.id} className="bg-white rounded-xl shadow p-4 space-y-3">
          <div className="flex items-center gap-3">
            <h2 className="font-semibold text-lg">{t.namaTempat}</h2>
            <span className={`text-xs px-2 py-1 rounded ${badge[t.status]}`}>{LABEL_STATUS[t.status]}</span>
          </div>
          <p className="text-sm text-slate-600">Anggota: {t.anggota.join(", ") || "-"}</p>
          <p className="text-xs text-slate-500">Batas area: {t.batasArea ?? "-"} · Standar bersih: {t.standarBersih ?? "-"}</p>
          {t.foto ? (
            <a href={t.foto.berkas} target="_blank" rel="noreferrer" className="block w-fit">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={t.foto.berkas} alt={`Foto laporan ${t.namaTempat}`} loading="lazy" className="h-56 w-auto rounded border" />
              <span className="text-xs text-slate-500">Pelapor {t.foto.pelapor}, {waktu(t.foto.waktuAmbil)}{t.foto.catatan ? ` · "${t.foto.catatan}"` : ""}. Klik untuk ukuran penuh.</span>
            </a>
          ) : <p className="text-sm text-slate-500">Belum ada foto.</p>}
          {t.status === "DITOLAK" && t.catatanValidator && <p className="text-sm text-red-700">Catatan perbaikan: {t.catatanValidator}</p>}
          {t.status === "MENUNGGU" && (
            <>
              <textarea className="w-full border rounded p-2 text-sm" maxLength={500} placeholder="Catatan perbaikan (wajib bila ditolak)" value={catatan[t.id] ?? ""} onChange={(e) => setCatatan({ ...catatan, [t.id]: e.target.value })} />
              <div className="flex gap-2">
                <button disabled={busy} onClick={() => putuskan(t, "DISETUJUI")} className="bg-emerald-700 text-white rounded px-4 py-2 disabled:opacity-60">Setujui</button>
                <button disabled={busy || !(catatan[t.id] ?? "").trim()} onClick={() => putuskan(t, "DITOLAK")} className="bg-red-600 text-white rounded px-4 py-2 disabled:opacity-60">Tolak</button>
              </div>
            </>
          )}
        </section>
      ))}
    </div>
  );
}
