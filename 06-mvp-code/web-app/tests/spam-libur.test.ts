import test from "node:test";
import assert from "node:assert/strict";
import { createLimiter, createDuplicateGuard, cekSpamBot } from "../src/lib/rate-limit";
import { adalahLibur, hariAktif, tanggalValid, tanggalWIB } from "../src/lib/libur";

test("limiter: lolos sampai batas, teguran sekali, lalu diam; pulih setelah jendela; kunci terpisah", () => {
  let t = 0; const l = createLimiter(2, 1000, () => t);
  assert.deepEqual([l.hit("a"), l.hit("a"), l.hit("a"), l.hit("a")], ["ok", "ok", "tegur", "diam"]);
  assert.equal(l.hit("b"), "ok");
  t = 1001; assert.equal(l.hit("a"), "ok");
});

test("pesan kembar beruntun dalam jeda pendek ditolak; teks berbeda atau jeda panjang lolos", () => {
  let t = 0; const g = createDuplicateGuard(2000, () => t);
  assert.deepEqual([g("a", "x"), g("a", "x"), g("a", "y"), g("b", "y")], [false, true, false, false]);
  t = 5000; assert.equal(g("a", "y"), false);
});

test("cekSpamBot: foto punya batas sendiri; setiap pesan dihitung sekali", () => {
  let t = 0; const l = { umum: createLimiter(100, 1000, () => t), foto: createLimiter(1, 1000, () => t), kembar: createDuplicateGuard(0, () => t) };
  assert.equal(cekSpamBot("a", { image: true }, l), "ok");
  assert.equal(cekSpamBot("a", { image: true }, l), "tegur");
  assert.equal(cekSpamBot("a", { image: true }, l), "diam");
  assert.equal(cekSpamBot("a", { text: "/menu" }, l), "ok");
});

test("libur: akhir pekan, tanggal terdaftar, hari aktif dapat diatur", () => {
  assert.equal(adalahLibur("2026-12-27", new Set(), [1, 2, 3, 4, 5]), true);  // Minggu
  assert.equal(adalahLibur("2026-12-28", new Set(), [1, 2, 3, 4, 5]), false); // Senin
  assert.equal(adalahLibur("2026-12-28", new Set(["2026-12-28"]), [1, 2, 3, 4, 5]), true);
  assert.deepEqual(hariAktif("1,2,3,4"), [1, 2, 3, 4]);
  assert.equal(adalahLibur("2026-12-25", new Set(), [1, 2, 3, 4]), true); // Jumat bukan hari aktif
  assert.deepEqual(hariAktif("x"), [1, 2, 3, 4, 5]);
  assert.equal(tanggalValid("2026-02-30"), false); assert.equal(tanggalValid("2026-12-25"), true);
  assert.match(tanggalWIB(new Date("2026-12-27T20:00:00Z")), /^2026-12-28$/); // 03.00 WIB sudah hari berikutnya
});
