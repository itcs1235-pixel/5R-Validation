"use client";
import { useState } from "react";
import { signIn, getSession } from "next-auth/react";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setErr("");
    try {
      const r = await signIn("credentials", { email, password, redirect: false });
      if (r?.error) return setErr("Email atau password salah (atau terlalu banyak percobaan, tunggu beberapa menit).");
      const role = ((await getSession())?.user as { role?: string } | undefined)?.role;
      window.location.href = role === "ADMIN" ? "/admin/tempat-piket" : role === "TIM5R" ? "/tim5r/validasi" : "/jadwal";
    } catch {
      setErr("Tidak bisa terhubung ke server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="max-w-sm mx-auto mt-16 bg-white p-6 rounded-xl shadow space-y-4">
      <h1 className="text-xl font-semibold">Masuk</h1>
      <input className="w-full border rounded px-3 py-2" placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <input className="w-full border rounded px-3 py-2" placeholder="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
      <button disabled={busy} className="w-full bg-emerald-700 text-white rounded py-2 font-medium disabled:opacity-60">{busy ? "Memproses..." : "Masuk"}</button>
    </form>
  );
}
