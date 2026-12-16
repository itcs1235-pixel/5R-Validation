import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAssignment, type Visits } from "../src/lib/scheduler-core";
import { HttpError } from "../src/lib/errors";

// RNG deterministik (mulberry32) -> tes tidak flaky
function rngSeed(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function simulate(nSiswa: number, caps: number[], cycles: number, seed = 1) {
  const siswa = Array.from({ length: nSiswa }, (_, i) => ({ id: `s${i}`, nama: `S${i}` }));
  const tempat = caps.map((k, i) => ({ id: `t${i}`, kapasitas: k }));
  const rng = rngSeed(seed);
  const visits: Visits = new Map();
  let terakhir = new Map<string, string>();
  const r = { missing: 0, overCap: 0, repeats: 0, warnings: 0, spread: 0 };
  for (let c = 0; c < cycles; c++) {
    const out = buildAssignment({ siswa, tempat, terakhir, visits, rng });
    r.warnings += out.warnings.length;
    const cur = new Map(out.hasil.map((h) => [h.siswaId, h.tempatId]));
    if (cur.size !== nSiswa || out.hasil.length !== nSiswa) r.missing++;
    const per = new Map<string, number>();
    for (const h of out.hasil) per.set(h.tempatId, (per.get(h.tempatId) ?? 0) + 1);
    for (const t of tempat) if ((per.get(t.id) ?? 0) > t.kapasitas) r.overCap++;
    for (const [u, t] of cur) {
      if (terakhir.get(u) === t) r.repeats++;
      const m = visits.get(u) ?? new Map<string, number>();
      m.set(t, (m.get(t) ?? 0) + 1);
      visits.set(u, m);
    }
    terakhir = cur;
  }
  for (const s of siswa) {
    const v = tempat.map((t) => visits.get(s.id)?.get(t.id) ?? 0);
    r.spread = Math.max(r.spread, Math.max(...v) - Math.min(...v));
  }
  return r;
}

for (const [n, caps] of [[8, [3, 3, 3]], [9, [3, 3, 3]], [30, [5, 5, 5, 5, 5, 5, 5]], [20, [10, 10]], [45, [6, 6, 6, 6, 6, 6, 6, 6]]] as [number, number[]][]) {
  test(`feasible ${n} siswa / kapasitas ${caps.join("+")}: semua terjadwal, tidak melebihi kapasitas, 0 pengulangan`, () => {
    const r = simulate(n, caps, 300);
    assert.equal(r.missing, 0);
    assert.equal(r.overCap, 0);
    assert.equal(r.repeats, 0);
    assert.equal(r.warnings, 0);
  });
}

test("distribusi merata: selisih kunjungan per tempat per siswa kecil setelah banyak siklus", () => {
  const r = simulate(9, [3, 3, 3], 90);
  assert.ok(r.spread <= 2, `spread terlalu besar: ${r.spread}`);
});

test("konfigurasi mustahil (kapasitas 8/1/1): tetap terjadwal, kapasitas aman, SETIAP pengulangan dilaporkan", () => {
  const r = simulate(10, [8, 1, 1], 100);
  assert.equal(r.missing, 0);
  assert.equal(r.overCap, 0);
  assert.ok(r.repeats > 0);
  assert.equal(r.warnings, r.repeats, "pengulangan tidak boleh diam-diam");
});

test("kapasitas kurang -> HttpError 409", () => {
  assert.throws(() => buildAssignment({ siswa: [{ id: "a", nama: "A" }, { id: "b", nama: "B" }], tempat: [{ id: "t", kapasitas: 1 }], terakhir: new Map(), visits: new Map() }),
    (e: unknown) => e instanceof HttpError && e.status === 409);
});

test("tanpa siswa -> HttpError 409", () => {
  assert.throws(() => buildAssignment({ siswa: [], tempat: [{ id: "t", kapasitas: 1 }], terakhir: new Map(), visits: new Map() }), HttpError);
});

test("tempat kapasitas 0 diabaikan", () => {
  const out = buildAssignment({ siswa: [{ id: "a", nama: "A" }], tempat: [{ id: "x", kapasitas: 0 }, { id: "y", kapasitas: 1 }], terakhir: new Map(), visits: new Map() });
  assert.equal(out.hasil[0].tempatId, "y");
});

test("performa: 1000 siswa / 100 tempat < 500 ms", () => {
  const siswa = Array.from({ length: 1000 }, (_, i) => ({ id: `s${i}`, nama: `S${i}` }));
  const tempat = Array.from({ length: 100 }, (_, i) => ({ id: `t${i}`, kapasitas: 11 }));
  const t0 = performance.now();
  const out = buildAssignment({ siswa, tempat, terakhir: new Map(), visits: new Map(), rng: rngSeed(7) });
  const ms = performance.now() - t0;
  assert.equal(out.hasil.length, 1000);
  assert.ok(ms < 500, `terlalu lambat: ${ms.toFixed(0)} ms`);
});
