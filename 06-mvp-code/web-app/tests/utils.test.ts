import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { slugify } from "../src/lib/slug";
import { normalizePhone } from "../src/lib/phone";
import { nextMondayWIB, endOfWeek, namaSiklus, waktuWatermark } from "../src/lib/dates";
import { parseKapasitas, reqString, optString } from "../src/lib/validate";
import { overallStatus } from "../src/lib/status";
import { maskPhone, maskEmail } from "../src/lib/log";
import { HttpError } from "../src/lib/errors";
import { readJson, toResponse } from "../src/lib/http";
import { sniffImage, saveImage, readImage, isOurFileUrl, FILE_NAME_RE } from "../src/lib/storage";
import { skipNoFfmpeg, makeJpeg } from "./fixtures";

test("slugify", () => {
  assert.equal(slugify("Lab Komputer 1"), "lab-komputer-1");
  assert.equal(slugify("  Kantin!! "), "kantin");
  assert.equal(slugify("Café Ünï"), "cafe-uni");
  assert.equal(slugify("@@@"), "");
});

test("normalizePhone", () => {
  assert.equal(normalizePhone("0812-3456-7890"), "6281234567890");
  assert.equal(normalizePhone("+62 812 3456 7890"), "6281234567890");
  assert.equal(normalizePhone("81234567890"), "6281234567890");
  assert.equal(normalizePhone("abc"), null);
  assert.equal(normalizePhone("123"), null);
});

test("parseKapasitas", () => {
  assert.equal(parseKapasitas(3), 3);
  assert.equal(parseKapasitas("12"), 12);
  for (const bad of [0, 51, 2.5, "1e1", "abc", "", null, undefined, -1, "-3"]) {
    assert.throws(() => parseKapasitas(bad), HttpError, String(bad));
  }
});

test("reqString / optString", () => {
  assert.equal(reqString("  a ", "x"), "a");
  assert.throws(() => reqString("", "x"), HttpError);
  assert.throws(() => reqString(5, "x"), HttpError);
  assert.throws(() => reqString("a".repeat(11), "x", 10), HttpError);
  assert.equal(optString(undefined, "x"), null);
  assert.equal(optString("   ", "x"), null);
});

test("nextMondayWIB: selalu Senin 00:00 WIB, strictly setelah input, tidak tergantung zona server", () => {
  const cases: [string, string][] = [
    ["2026-11-01T10:00:00Z", "2026-11-01T17:00:00.000Z"], // Minggu -> Senin 2 Nov 00:00 WIB
    ["2026-11-02T00:30:00+07:00", "2026-11-08T17:00:00.000Z"], // Senin 00:30 WIB -> Senin berikutnya (9 Nov)
    ["2026-11-07T20:00:00Z", "2026-11-08T17:00:00.000Z"], // Minggu 8 Nov 03:00 WIB -> Senin 9 Nov 00:00 WIB
    ["2026-11-02T17:30:00Z", "2026-11-08T17:00:00.000Z"], // Selasa 3 Nov 00:30 WIB -> Senin 9 Nov 00:00 WIB
  ];
  for (const [inp, exp] of cases) {
    const d = nextMondayWIB(new Date(inp));
    assert.equal(d.toISOString(), exp, inp);
    assert.equal(new Date(d.getTime() + 7 * 3600_000).getUTCDay(), 1);
    assert.ok(d.getTime() > new Date(inp).getTime());
  }
  const m = nextMondayWIB(new Date("2026-11-01T10:00:00Z"));
  assert.equal(endOfWeek(m).toISOString(), "2026-11-08T16:59:59.000Z"); // Minggu 23:59:59 WIB
  assert.match(namaSiklus(m), /^Minggu 2 November 2026$/);
});

test("overallStatus: status terburuk di antara anggota; kosong = BELUM", () => {
  assert.equal(overallStatus([]), "BELUM");
  assert.equal(overallStatus(["DISETUJUI", "DISETUJUI"]), "DISETUJUI");
  assert.equal(overallStatus(["DISETUJUI", "BELUM"]), "BELUM");
  assert.equal(overallStatus(["DISETUJUI", "MENUNGGU"]), "MENUNGGU");
  assert.equal(overallStatus(["DISETUJUI", "MENUNGGU", "DITOLAK"]), "DITOLAK");
  assert.equal(overallStatus(["DITOLAK", "TIDAK_DIKERJAKAN", "MENUNGGU"]), "TIDAK_DIKERJAKAN");
});

test("waktuWatermark: zona WIB, jam bertitik, hanya karakter aman untuk filter ffmpeg", () => {
  assert.equal(waktuWatermark(new Date("2026-11-26T23:47:00Z")), "27 Nov 2026 06.47 WIB"); // UTC+7 melewati tengah malam
  assert.equal(waktuWatermark(new Date("2026-08-17T00:05:00Z")), "17 Agu 2026 07.05 WIB");
  assert.match(waktuWatermark(new Date()), /^[A-Za-z0-9 .\-]+$/);
});

test("mask PII untuk log", () => {
  assert.equal(maskPhone("6281234567890"), "6281****890");
  assert.equal(maskEmail("budi@sekolah.id"), "b***@sekolah.id");
});

test("readJson: content-type, ukuran, JSON rusak, bukan objek", async () => {
  const mk = (body: string, ct = "application/json") => new Request("http://x/api", { method: "POST", headers: { "content-type": ct }, body });
  assert.deepEqual(await readJson(mk('{"a":1}')), { a: 1 });
  await assert.rejects(readJson(mk('{"a":1}', "text/plain")), (e: unknown) => e instanceof HttpError && e.status === 415);
  await assert.rejects(readJson(mk("{bad")), (e: unknown) => e instanceof HttpError && e.status === 400);
  await assert.rejects(readJson(mk("[1,2]")), (e: unknown) => e instanceof HttpError && e.status === 400);
  await assert.rejects(readJson(mk("null")), (e: unknown) => e instanceof HttpError && e.status === 400);
  await assert.rejects(readJson(mk(JSON.stringify({ x: "a".repeat(200) })), 50), (e: unknown) => e instanceof HttpError && e.status === 413);
});

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(16)]);

test("sniffImage: hanya JPEG/PNG/WebP asli; HTML/SVG/PDF/EXE ditolak walau diberi nama .jpg", () => {
  assert.equal(sniffImage(JPG), "jpg");
  assert.equal(sniffImage(PNG), "png");
  assert.equal(sniffImage(WEBP), "webp");
  for (const bad of ["<html><script>alert(1)</script>", "<svg onload=alert(1)>", "%PDF-1.7", "MZ\x90\x00", "GIF89a", ""]) {
    assert.equal(sniffImage(Buffer.from(bad)), null, bad);
  }
});

test("storage: simpan, baca, tolak path traversal, tolak URL asing", { skip: skipNoFfmpeg }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "up-"));
  process.env.UPLOAD_DIR = dir;
  process.env.PUBLIC_BASE_URL = "https://5r.sekolah.id";
  const url = await saveImage(makeJpeg(64, 48));
  assert.match(url, /^https:\/\/5r\.sekolah\.id\/api\/files\/[0-9a-f-]{36}\.jpg$/);
  assert.ok(isOurFileUrl(url));
  const name = url.split("/").pop()!;
  assert.equal((await readImage(name))?.type, "image/jpeg");
  for (const evil of ["../../etc/passwd", "..%2f..%2fx.jpg", "a.jpg", "/etc/passwd", name + "/../x", "x".repeat(36) + ".jpg"]) {
    assert.equal(await readImage(evil), null, evil);
    assert.equal(FILE_NAME_RE.test(evil), false);
  }
  for (const bad of ["javascript:alert(1)", "https://evil.com/api/files/" + name, "data:text/html,<script>", "/uploads/" + name, "https://5r.sekolah.id/api/files/../../x"]) {
    assert.equal(isOurFileUrl(bad), false, bad);
  }
  await assert.rejects(saveImage(Buffer.from("<html>")), (e: unknown) => e instanceof HttpError && e.status === 400);
  await assert.rejects(saveImage(Buffer.concat([JPG, Buffer.alloc(5 * 1024 * 1024)])), (e: unknown) => e instanceof HttpError && e.status === 413);
});

test("toResponse (A20): P2002->409, P2003->400, P2025->404, HttpError apa adanya; error tak dikenal -> 500 tanpa membocorkan pesan", async () => {
  const out = async (e: unknown) => { const r = toResponse(e); return { status: r.status, body: (await r.json()) as { error: string; reqId?: string } }; };
  const withCode = (code: string) => Object.assign(new Error("x"), { code });
  assert.equal((await out(withCode("P2002"))).status, 409);
  assert.equal((await out(withCode("P2003"))).status, 400);
  assert.equal((await out(withCode("P2025"))).status, 404);
  assert.deepEqual(await out(new HttpError(403, "no")), { status: 403, body: { error: "no" } });
  const unk = await out(new Error("password=rahasia dan detail internal"));
  assert.equal(unk.status, 500);
  assert.ok(!JSON.stringify(unk.body).includes("rahasia"), "pesan internal tidak boleh bocor ke klien");
  assert.ok(unk.body.reqId, "harus ada reqId untuk dicocokkan dengan log");
});
