"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";

type Tempat = { id: string; namaTempat: string; slug: string; kapasitas: number; pic: { nama: string } | null };

export default function TempatPiketPage() {
  const [list, setList] = useState<Tempat[]>([]);
  const [nama, setNama] = useState("");
  const [kap, setKap] = useState(2);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setList(await api<Tempat[]>("/api/tempat-piket")); } catch (e) { setMsg((e as Error).message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  /** Bungkus aksi: cegah klik ganda + tampilkan error server apa adanya. */
  async function run(fn: () => Promise<string | void>) {
    if (busy) return;
    setBusy(true); setMsg("");
    try { const m = await fn(); if (m) setMsg(m); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  const tambah = (e: React.FormEvent) => { e.preventDefault(); return run(async () => { await api("/api/tempat-piket", { method: "POST", json: { namaTempat: nama, kapasitas: kap } }); setNama(""); await load(); }); };
  const ubahKap = (id: string, k: number) => run(async () => { await api(`/api/tempat-piket/${id}`, { method: "PATCH", json: { kapasitas: k } }); await load(); });
  const hapus = (id: string) => confirm("Nonaktifkan tempat ini? Riwayat tetap tersimpan.") && run(async () => { await api(`/api/tempat-piket/${id}`, { method: "DELETE" }); await load(); });
  const acak = () => run(async () => {
    const siklus = draftId ? { id: draftId } : await api<{ id: string }>("/api/siklus", { method: "POST" });
    const d = await api<{ totalSiswa: number; totalSlot: number; warnings: string[] }>(`/api/siklus/${siklus.id}/generate`, { method: "POST" });
    setDraftId(siklus.id);
    return `Jadwal DRAFT ${draftId ? "diacak ulang" : "dibuat"} untuk ${d.totalSiswa} siswa (${d.totalSlot} slot).` + (d.warnings.length ? ` Peringatan: ${d.warnings.length} pelanggaran fairness.` : "");
  });
  const publish = () => run(async () => { await api(`/api/siklus/${draftId}`, { method: "PATCH", json: { status: "ACTIVE" } }); setDraftId(null); return "Jadwal diaktifkan."; });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Tempat Piket</h1>
      <form onSubmit={tambah} className="flex gap-2 bg-white p-4 rounded-xl shadow">
        <input className="border rounded px-3 py-2 flex-1" placeholder="Nama tempat (mis. Kantin)" value={nama} maxLength={100} onChange={(e) => setNama(e.target.value)} required />
        <input className="border rounded px-3 py-2 w-24" type="number" min={1} max={50} value={kap} onChange={(e) => setKap(+e.target.value)} />
        <button disabled={busy} className="bg-emerald-700 text-white rounded px-4 disabled:opacity-60">Tambah</button>
      </form>
      <table className="w-full bg-white rounded-xl shadow text-sm">
        <thead><tr className="text-left border-b"><th className="p-3">Tempat</th><th>Kode WA</th><th>Kapasitas</th><th>PIC</th><th /></tr></thead>
        <tbody>
          {list.map((t) => (
            <tr key={t.id} className="border-b last:border-0">
              <td className="p-3 font-medium">{t.namaTempat}</td>
              <td><code>/{t.slug}</code></td>
              <td><input className="border rounded w-16 px-2 py-1" type="number" min={1} max={50} defaultValue={t.kapasitas} onBlur={(e) => +e.target.value !== t.kapasitas && ubahKap(t.id, +e.target.value)} /></td>
              <td>{t.pic?.nama ?? "-"}</td>
              <td><button onClick={() => hapus(t.id)} className="text-red-600">Hapus</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex items-center gap-3">
        <button disabled={busy} onClick={acak} className="bg-slate-900 text-white rounded px-4 py-2 disabled:opacity-60">{draftId ? "Acak Ulang Jadwal DRAFT" : "Buat Siklus dan Acak Jadwal"}</button>
        {draftId && <button disabled={busy} onClick={publish} className="bg-emerald-700 text-white rounded px-4 py-2 disabled:opacity-60">Aktifkan Jadwal</button>}
        <span className="text-sm text-slate-600" role="status">{msg}</span>
      </div>
    </div>
  );
}
