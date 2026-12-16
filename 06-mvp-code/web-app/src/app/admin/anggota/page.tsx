"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";

type U = { id: string; nis: string | null; nama: string; email: string; role: "ADMIN" | "TIM5R" | "PIC" | "SISWA"; kelas: string | null; tingkat: number | null; noAbsen: number | null; noWhatsapp: string | null; isActive: boolean };

export default function AnggotaPage() {
  const [list, setList] = useState<U[]>([]);
  const [msg, setMsg] = useState("");
  const [f, setF] = useState({ nama: "", email: "", password: "", role: "SISWA", nis: "", kelas: "", noWhatsapp: "" });

  const load = useCallback(async () => {
    try { setList(await api<U[]>("/api/users")); } catch (e) { setMsg((e as Error).message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function tambah(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/api/users", { method: "POST", json: f });
      setMsg(""); setF({ ...f, nama: "", email: "", password: "", nis: "", noWhatsapp: "" });
    } catch (er) { setMsg((er as Error).message); }
    load();
  }
  async function patch(id: string, body: object) {
    try { await api(`/api/users/${id}`, { method: "PATCH", json: body }); setMsg(""); } catch (er) { setMsg((er as Error).message); }
    load();
  }
  const inp = "border rounded px-2 py-1 text-sm";
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Anggota, PIC, dan Nomor WhatsApp</h1>
      <form onSubmit={tambah} className="grid grid-cols-2 md:grid-cols-4 gap-2 bg-white p-4 rounded-xl shadow">
        <input className={inp} placeholder="Nama" value={f.nama} onChange={(e) => setF({ ...f, nama: e.target.value })} required />
        <input className={inp} placeholder="Email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
        <input className={inp} placeholder="Password (min. 8)" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />
        <select className={inp} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}><option>SISWA</option><option>PIC</option><option>TIM5R</option><option>ADMIN</option></select>
        <input className={inp} placeholder="NIS" value={f.nis} onChange={(e) => setF({ ...f, nis: e.target.value })} />
        <input className={inp} placeholder="Kelas" value={f.kelas} onChange={(e) => setF({ ...f, kelas: e.target.value })} />
        <input className={inp} placeholder="No. WhatsApp (08xx / 628xx)" value={f.noWhatsapp} onChange={(e) => setF({ ...f, noWhatsapp: e.target.value })} />
        <button className="bg-emerald-700 text-white rounded px-4">Tambah</button>
      </form>
      {msg && <p className="text-sm text-red-600">{msg}</p>}
      <table className="w-full bg-white rounded-xl shadow text-sm">
        <thead><tr className="text-left border-b"><th className="p-3">Nama</th><th>Kelas</th><th>No</th><th>Role</th><th>No. WhatsApp</th><th>Aktif</th></tr></thead>
        <tbody>
          {list.map((u) => (
            <tr key={u.id} className="border-b last:border-0">
              <td className="p-3">{u.nama}<div className="text-xs text-slate-500">{u.email}</div></td>
              <td>{u.kelas ?? "-"}</td><td>{u.noAbsen ?? "-"}</td>
              <td><select className={inp} value={u.role} onChange={(e) => patch(u.id, { role: e.target.value })}><option>SISWA</option><option>PIC</option><option>TIM5R</option><option>ADMIN</option></select></td>
              <td><input className={inp} defaultValue={u.noWhatsapp ?? ""} placeholder="belum ada" onBlur={(e) => e.target.value !== (u.noWhatsapp ?? "") && patch(u.id, { noWhatsapp: e.target.value })} /></td>
              <td><input type="checkbox" checked={u.isActive} onChange={(e) => patch(u.id, { isActive: e.target.checked })} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-slate-500">Hanya siswa aktif ber-role SISWA yang ikut diacak. Bot mengenali pengguna dari nomor WhatsApp di sini.</p>
    </div>
  );
}
