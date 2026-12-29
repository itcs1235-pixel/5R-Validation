import { test } from "node:test";
import assert from "node:assert/strict";
import { potong, wa, teksMenu, tombolMenu, teksRekap, type AreaRingkas, type Role } from "../src/lib/bot/tampilan";

const ROLES: Role[] = ["ADMIN", "TIM5R", "PIC", "SISWA"];

test("potong: per karakter (emoji tidak terbelah), tidak memotong yang pendek", () => {
  assert.equal(potong("Kantin"), "Kantin");
  const p = potong("🔍 Laboratorium Komputer Lantai 2");
  assert.equal([...p].length, 20);
  assert.ok(p.endsWith("…"));
  assert.ok(!p.includes("\ufffd"));
});

test("tombolMenu: tiap peran <=10 tombol, label <=20 karakter, id unik dan cocok pola router", () => {
  for (const role of ROLES) {
    const t = tombolMenu(role);
    assert.ok(t.length >= 3 && t.length <= 10, `${role}: ${t.length} tombol`);
    for (const b of t) {
      assert.ok([...b.text].length <= 20, `${role}: label terlalu panjang: ${b.text}`);
      assert.match(b.id, /^m:[a-z]+$/);
    }
    assert.equal(new Set(t.map((b) => b.id)).size, t.length, `${role}: id kembar`);
  }
});

test("tombolMenu: isi sesuai peran (admin: laporan+acak+publish; Tim 5R: antrean; mahasiswa: jadwal+lapor)", () => {
  const ids = (r: Role) => tombolMenu(r).map((b) => b.id);
  assert.ok(["m:rekap", "m:kjadwal", "m:tempat", "m:lainnya", "m:bantuan"].every((x) => ids("ADMIN").includes(x)));
  assert.ok(ids("TIM5R").includes("m:antrean") && !ids("TIM5R").includes("m:kjadwal"));
  for (const r of ["SISWA", "PIC"] as Role[]) {
    assert.ok(["m:jadwal", "m:status", "m:lapor"].every((x) => ids(r).includes(x)));
    assert.ok(!ids(r).includes("m:kjadwal") && !ids(r).includes("m:antrean"));
  }
});

test("teksMenu: sapaan + info ringkas opsional; nama berformat aman", () => {
  const t = teksMenu("SISWA", "Andi *Bold*", "📍 Area kamu: *Kantin*");
  assert.match(t, /Halo, \*Andi \u200b\*Bold\u200b\*\*!/);
  assert.match(t, /Mahasiswa/); assert.match(t, /Area kamu: \*Kantin\*/);
  assert.doesNotMatch(teksMenu("ADMIN", "Dosen", null), /null|undefined/);
});

const area = (o: Partial<AreaRingkas> & { namaTempat: string; status: AreaRingkas["status"] }): AreaRingkas => ({ anggota: [], foto: null, catatanValidator: null, ...o });

test("teksRekap: ringkasan + persen + per area; butuh perhatian (ditolak/menunggu) di atas, disetujui di bawah", () => {
  const r = teksRekap("Minggu 1", [
    area({ namaTempat: "Aula", status: "DISETUJUI" }),
    area({ namaTempat: "Kantin", status: "MENUNGGU", foto: { pelapor: "Andi", waktuAmbil: new Date("2026-11-26T06:47:00Z") } }),
    area({ namaTempat: "Lab", status: "DITOLAK", catatanValidator: "Lantai masih kotor" }),
    area({ namaTempat: "Taman", status: "BELUM", anggota: ["Budi", "Eko"] }),
  ]);
  assert.match(r, /Tingkat disetujui: 25% \(1 dari 4 area\)/);
  assert.match(r, /Menunggu validasi: 1/); assert.match(r, /Belum dikerjakan: 1/); assert.match(r, /Ditolak \(piket ulang\): 1/);
  assert.doesNotMatch(r, /Tidak dikerjakan: 0/, "status kosong tidak ditampilkan (kecuali Disetujui)");
  assert.match(r, /Andi, 26 Nov 2026 13\.47 WIB/);
  assert.match(r, /“Lantai masih kotor”/);
  assert.match(r, /Taman\*\n.*2 orang/);
  const i = (s: string) => r.indexOf(`*${s}*`);
  assert.ok(i("Lab") < i("Kantin") && i("Kantin") < i("Taman") && i("Taman") < i("Aula"), r);
});

test("teksRekap: tanpa area -> 0% tanpa pembagian nol; Disetujui selalu tampil", () => {
  const r = teksRekap("S", []);
  assert.match(r, /Tingkat disetujui: 0% \(0 dari 0 area\)/);
  assert.match(r, /Disetujui: 0/);
  assert.doesNotMatch(r, /NaN|Infinity/);
});

test("teksRekap: teks pengguna (catatan, nama) tidak merusak format WhatsApp", () => {
  const r = teksRekap("S", [area({ namaTempat: "A*B", status: "DITOLAK", catatanValidator: "_miring_ `kode`" })]);
  assert.ok(r.includes(`*A${"\u200b"}*B*`), r);
  assert.ok(r.includes("\u200b_miring\u200b_"), r);
  assert.equal(wa("a*b"), "a\u200b*b");
});

test("teksTempat: satu tombol per area (5 per halaman), navigasi, tombol Tambah Area hanya Admin di halaman 1", async () => {
  const { teksTempat } = await import("../src/lib/bot/tampilan");
  const semua = Array.from({ length: 47 }, (_, i) => ({ id: `id-area-${String(i + 1).padStart(3, "0")}`, namaTempat: `Area ${i + 1}`, slug: `area-${i + 1}`, kapasitas: 8, pic: null }));
  const h1 = teksTempat(semua);
  assert.match(h1.reply, /Halaman 1 dari 10/);
  assert.ok(h1.reply.length < 700);
  assert.deepEqual(h1.buttons.map((b) => b.id), [...semua.slice(0, 5).map((a) => `a:${a.id}`), "m:tempat:2", "m:menu"]);
  assert.ok(teksTempat(semua, 1, true).buttons.some((b) => b.id === "p:tambah"));
  assert.ok(!teksTempat(semua, 2, true).buttons.some((b) => b.id === "p:tambah"));
  assert.match(teksTempat(semua, 99).reply, /Halaman 10 dari 10/);
});
