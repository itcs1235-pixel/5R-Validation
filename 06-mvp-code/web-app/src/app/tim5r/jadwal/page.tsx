"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import { LABEL_STATUS, type StatusValidasi } from "@/lib/status";

type Tanda = { id: string; label: string; catatan: string | null };
type Anggota = { id: string; userId: string; nama: string; kelas: string | null; tempatId: string; area: string; status: StatusValidasi; tanda: Tanda[] };
type Data = { siklus: { namaSiklus: string; status: string } | null; anggota: Anggota[]; tempat: { id: string; namaTempat: string }[]; label: string[] };

const cocok = (a: Anggota, q: string) => !q || [a.nama, a.kelas ?? "", a.area, ...a.tanda.map((t) => t.label)].some((x) => x.toLowerCase().includes(q));

export default function KelolaJadwalPage() {
  const [data, setData] = useState<Data | null>(null);
  const [q, setQ] = useState("");
  const [filterTanda, setFilterTanda] = useState("");
  const [msg, setMsg] = useState("");
  const [tandaBaru, setTandaBaru] = useState<Record<string, string>>({});

  const load = useCallback(async () => { try { setData(await api<Data>("/api/kelola/jadwal")); } catch (e) { setMsg((e as Error).message); } }, []);
  useEffect(() => { load(); }, [load]);
  const jalan = async (fn: () => Promise<unknown>, ok?: string) => { setMsg(""); try { await fn(); if (ok) setMsg(ok); await load(); } catch (e) { setMsg((e as Error).message); } };

  const tampil = useMemo(() => (data?.anggota ?? []).filter((a) => cocok(a, q.trim().toLowerCase()) && (!filterTanda || a.tanda.some((t) => t.label === filterTanda))), [data, q, filterTanda]);

  if (!data) return <p>{msg || "Memuat…"}</p>;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Kelola Jadwal</h1>
      {msg && <p className="text-sm bg-amber-50 border border-amber-200 rounded p-2">{msg}</p>}
      {!data.siklus ? <p>Belum ada jadwal. Admin dapat membuatnya dari menu Tempat.</p> : (
        <section className="bg-white rounded-xl shadow p-4 space-y-3">
          <p className="text-sm text-slate-600">{data.siklus.namaSiklus} · {data.siklus.status === "DRAFT" ? "DRAFT (belum dikirim ke siswa)" : "Aktif"} · {tampil.length} dari {data.anggota.length} orang</p>
          <div className="flex flex-wrap gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama, kelas, area, atau tanda…" className="border rounded px-3 py-2 flex-1 min-w-60" />
            <select value={filterTanda} onChange={(e) => setFilterTanda(e.target.value)} className="border rounded px-3 py-2">
              <option value="">Semua tanda</option>{data.label.map((l) => <option key={l}>{l}</option>)}
            </select>
          </div>
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-left text-slate-500"><th className="p-2">Nama</th><th>Kelas</th><th>Area (ubah)</th><th>Status</th><th>Tanda</th></tr></thead>
            <tbody>{tampil.map((a) => (
              <tr key={a.id} className="border-t align-top">
                <td className="p-2 font-medium">{a.nama}</td><td>{a.kelas ?? "-"}</td>
                <td><select value={a.tempatId} onChange={(e) => jalan(() => api(`/api/kelola/jadwal/${a.id}`, { method: "PATCH", json: { tempatId: e.target.value } }), `${a.nama} dipindah.`)} className="border rounded px-2 py-1 max-w-52">
                  {data.tempat.map((t) => <option key={t.id} value={t.id}>{t.namaTempat}</option>)}</select></td>
                <td>{LABEL_STATUS[a.status]}</td>
                <td className="space-y-1">
                  <div className="flex flex-wrap gap-1">{a.tanda.map((t) => (
                    <span key={t.id} title={t.catatan ?? ""} className="bg-amber-100 text-amber-900 rounded px-2 py-0.5 text-xs">{t.label}
                      <button aria-label={`Hapus tanda ${t.label}`} className="ml-1" onClick={() => jalan(() => api(`/api/kelola/tanda/${t.id}`, { method: "DELETE" }))}>×</button></span>))}</div>
                  <input list="daftar-tanda" value={tandaBaru[a.userId] ?? ""} placeholder="+ tanda, Enter"
                    onChange={(e) => setTandaBaru({ ...tandaBaru, [a.userId]: e.target.value })}
                    onKeyDown={(e) => { if (e.key === "Enter" && tandaBaru[a.userId]?.trim()) { const label = tandaBaru[a.userId]; setTandaBaru({ ...tandaBaru, [a.userId]: "" }); jalan(() => api("/api/kelola/tanda", { method: "POST", json: { userId: a.userId, label } })); } }}
                    className="border rounded px-2 py-1 text-xs w-32" />
                </td>
              </tr>))}</tbody>
          </table></div>
          <datalist id="daftar-tanda">{data.label.map((l) => <option key={l} value={l} />)}</datalist>
        </section>
      )}
    </div>
  );
}
