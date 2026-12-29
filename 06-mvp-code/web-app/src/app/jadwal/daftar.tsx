"use client";
import { useState } from "react";

type Area = { id: string; namaTempat: string; status: string; badge: string; pic: string | null; anggota: { id: string; nama: string; kelas: string | null }[] };

export function JadwalDaftar({ tempat }: { tempat: Area[] }) {
  const [q, setQ] = useState("");
  const kata = q.trim().toLowerCase();
  const tampil = tempat
    .map((t) => (!kata || t.namaTempat.toLowerCase().includes(kata) ? t : { ...t, anggota: t.anggota.filter((a) => `${a.nama} ${a.kelas ?? ""}`.toLowerCase().includes(kata)) }))
    .filter((t) => !kata || t.namaTempat.toLowerCase().includes(kata) || t.anggota.length);
  return (
    <>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama, kelas, atau area…" className="border rounded px-3 py-2 w-full max-w-md bg-white" />
      {!tampil.length && <p className="text-slate-500">Tidak ada yang cocok.</p>}
      <div className="grid md:grid-cols-2 gap-4">
        {tampil.map((t) => (
          <section key={t.id} className="bg-white rounded-xl shadow p-4">
            <div className="flex items-center justify-between"><h2 className="font-semibold">{t.namaTempat}</h2><span className={`text-xs px-2 py-1 rounded ${t.badge}`}>{t.status}</span></div>
            <p className="text-xs text-slate-500 mb-2">PIC: {t.pic ?? "-"}</p>
            <ul className="text-sm list-disc ml-5">{t.anggota.map((a) => <li key={a.id}>{a.nama}{a.kelas ? ` (${a.kelas})` : ""}</li>)}</ul>
          </section>
        ))}
      </div>
    </>
  );
}
