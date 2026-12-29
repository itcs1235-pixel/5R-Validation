import test from "node:test";
import assert from "node:assert/strict";
import { dHashDariPiksel, hamming, cariMirip } from "../src/lib/foto-hash";

const gradasi = (balik = false) => Uint8Array.from({ length: 72 }, (_, i) => { const x = i % 9; return balik ? 255 - x * 28 : x * 28; });

test("dHash: foto sama -> jarak 0; kebalikan gradasi -> jarak besar; derau kecil -> jarak kecil", () => {
  const a = dHashDariPiksel(gradasi());
  assert.equal(hamming(a, dHashDariPiksel(gradasi())), 0);
  assert.ok(hamming(a, dHashDariPiksel(gradasi(true))) > 50);
  const derau = gradasi(); derau[3] += 40; derau[40] -= 30;
  assert.ok(hamming(a, dHashDariPiksel(derau)) <= 4);
});

test("cariMirip: pilih yang terdekat, abaikan hash kosong, null bila jauh", () => {
  const a = dHashDariPiksel(gradasi()), b = dHashDariPiksel(gradasi(true));
  const tgl = new Date("2026-12-21T01:00:00Z");
  const r = cariMirip(a, [{ hash: null, waktu: tgl, area: "X" }, { hash: b, waktu: tgl, area: "Jauh" }, { hash: a, waktu: tgl, area: "Aula" }]);
  assert.equal(r?.foto.area, "Aula"); assert.equal(r?.jarak, 0);
  assert.equal(cariMirip(a, [{ hash: b, waktu: tgl, area: "Jauh" }]), null);
});
