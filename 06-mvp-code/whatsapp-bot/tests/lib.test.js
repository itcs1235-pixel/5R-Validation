import { test } from "node:test";
import assert from "node:assert/strict";
import { createOutbox, createSenderQueues, createDedupe, createRateLimiter, tsSeconds, isStale, maskPhone, sendReply, kirim, payloadPesan, buttonIdOf } from "../lib.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("outbox: push TIDAK memblokir (50 notifikasi), pengiriman berjalan di latar, urutan terjaga", async () => {
  const sent = [];
  const ob = createOutbox(async (x) => { sent.push(x); }, { delayMs: 5 });
  const t0 = Date.now();
  ob.push(Array.from({ length: 50 }, (_, i) => i));
  assert.ok(Date.now() - t0 < 20, "push harus kembali segera");
  await sleep(400);
  assert.deepEqual(sent, Array.from({ length: 50 }, (_, i) => i));
});

test("outbox: kegagalan satu pesan tidak menghentikan antrean; antrean penuh dilaporkan", async () => {
  const sent = [], errs = [];
  const ob = createOutbox(async (x) => { if (x === 2) throw new Error("gagal"); sent.push(x); }, { delayMs: 1, max: 4, onError: (it, e) => errs.push([it, e.message]) });
  ob.push([1, 2, 3, 4, 5, 6]); // 5 dan 6 melebihi max sebelum drain sempat berjalan
  await sleep(100);
  assert.deepEqual(sent, [1, 3, 4]);
  assert.deepEqual(errs.map((e) => e[1]).sort(), ["gagal", "outbox penuh", "outbox penuh"]);
});

test("senderQueues: berurutan per pengirim, paralel antar pengirim, bersih setelah selesai, error tidak merusak rantai", async () => {
  const q = createSenderQueues(); const log = [];
  q.run("A", async () => { await sleep(40); log.push("A1"); });
  q.run("A", async () => { log.push("A2"); });
  q.run("B", async () => { log.push("B1"); });
  q.run("A", async () => { throw new Error("x"); });
  q.run("A", async () => { log.push("A4"); });
  await sleep(120);
  assert.deepEqual(log, ["B1", "A1", "A2", "A4"]); // B tidak menunggu A yang lambat
  assert.equal(q.size, 0);
});

test("dedupe: id kembar ditolak; entri kedaluwarsa dipangkas", () => {
  let now = 0; const d = createDedupe(1000, () => now);
  assert.equal(d.isDuplicate("a"), false);
  assert.equal(d.isDuplicate("a"), true);
  now = 500; assert.equal(d.isDuplicate("b"), false);
  now = 1200; assert.equal(d.isDuplicate("c"), false);
  assert.equal(d.size, 2, "a sudah dipangkas, b dan c tersisa");
  assert.equal(d.isDuplicate("a"), false, "a kedaluwarsa -> boleh lagi");
});

test("rateLimiter: batas per jendela, kunci kedaluwarsa dibuang (tidak bocor)", () => {
  let now = 0; const r = createRateLimiter(2, 1000, () => now);
  assert.equal(r.limited("x"), false); assert.equal(r.limited("x"), false); assert.equal(r.limited("x"), true);
  for (let i = 0; i < 100; i++) r.limited("u" + i);
  assert.equal(r.size, 101);
  now = 5000; r.prune();
  assert.equal(r.size, 0);
});

test("timestamp: number / Long / null; pesan basi", () => {
  assert.equal(tsSeconds(100), 100);
  assert.equal(tsSeconds({ toString: () => "123" }), 123);
  assert.equal(tsSeconds(undefined), null);
  assert.equal(isStale(1000, 1_200_000, 120), true);   // 200 dtk lalu
  assert.equal(isStale(1100, 1_200_000, 120), false);  // 100 dtk lalu
  assert.equal(isStale(null, 1_200_000, 120), false);
  assert.equal(maskPhone("6281234567890"), "6281****890");
});

const fakeSock = ({ gagalKartu = false } = {}) => {
  const calls = [], relayed = [];
  return {
    calls, relayed,
    sendMessage: async (jid, msg) => { calls.push({ jid, msg }); },
    relayMessage: async (jid, message, opts) => { if (gagalKartu) throw new Error("kartu tidak didukung"); relayed.push({ jid, message, opts }); },
    waUploadToServer: async () => ({ mediaUrl: "https://mmg.whatsapp.net/x", directPath: "/x" }),
  };
};
const IMG = Buffer.from("fotoBeneran").toString("base64");
// PNG 1x1 valid: kartu bergambar membuat thumbnail (sharp); string acak akan gagal dan diam-diam jatuh ke fallback
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const TOMBOL = [{ id: "ok:1", text: "Disetujui" }, { id: "no:1", text: "Ditolak" }];
const tombolDari = (relay) => relay.message.interactiveMessage.nativeFlowMessage.buttons.map((x) => [x.name, JSON.parse(x.buttonParamsJson).id, JSON.parse(x.buttonParamsJson).display_text]);

test("sendReply: teks biasa -> satu pesan teks; notifikasi masuk outbox", async () => {
  const sock = fakeSock(); const pushed = [];
  await sendReply(sock, "a@s", { reply: "halo", notify: [{ to: "1", text: "x" }] }, { push: (n) => pushed.push(...n) });
  assert.deepEqual(sock.calls, [{ jid: "a@s", msg: { text: "halo" } }]);
  assert.deepEqual(pushed, [{ to: "1", text: "x" }]);
});

test("sendReply: balasan FOTO -> gambar dengan caption = reply (satu pesan bila tanpa tombol)", async () => {
  const sock = fakeSock();
  await sendReply(sock, "a@s", { reply: "caption", image: IMG }, { push() {} });
  assert.equal(sock.calls.length, 1);
  assert.deepEqual(sock.calls[0].msg.image, Buffer.from("fotoBeneran"));
  assert.equal(sock.calls[0].msg.caption, "caption");
});

test("sendReply: teks + tombol -> SATU kartu native-flow quick_reply (bukan tombol legacy)", async () => {
  const sock = fakeSock();
  await sendReply(sock, "a@s", { reply: "pilih", buttons: TOMBOL }, { push() {} });
  assert.equal(sock.calls.length, 0, "tidak ada sendMessage legacy");
  assert.equal(sock.relayed.length, 1);
  const im = sock.relayed[0].message.interactiveMessage;
  assert.equal(im.body.text, "pilih");
  assert.equal(im.footer.text, "Piket Harian");
  assert.deepEqual(tombolDari(sock.relayed[0]), [["quick_reply", "ok:1", "Disetujui"], ["quick_reply", "no:1", "Ditolak"]]);
});

test("sendReply: foto + tombol -> foto jadi header kartu, caption jadi body, SATU pesan", async () => {
  const sock = fakeSock();
  await sendReply(sock, "a@s", { reply: "cap", image: PNG, buttons: TOMBOL }, { push() {} });
  assert.equal(sock.calls.length, 0, "tidak jatuh ke fallback");
  assert.equal(sock.relayed.length, 1, "foto dan tombol tidak lagi dua pesan");
  const im = sock.relayed[0].message.interactiveMessage;
  assert.equal(im.header.hasMediaAttachment, true);
  assert.ok(im.header.imageMessage, "foto ada di header");
  assert.equal(im.body.text, "cap");
  assert.deepEqual(tombolDari(sock.relayed[0]).map((x) => x[1]), ["ok:1", "no:1"]);
});

test("sendReply: kartu gagal dikirim -> fallback teks/foto biasa, tidak melempar", async () => {
  const t = fakeSock({ gagalKartu: true });
  await sendReply(t, "a@s", { reply: "pilih", buttons: TOMBOL }, { push() {} });
  assert.deepEqual(t.calls, [{ jid: "a@s", msg: { text: "pilih" } }]);

  const f = fakeSock({ gagalKartu: true });
  await sendReply(f, "a@s", { reply: "cap", image: PNG, buttons: TOMBOL }, { push() {} });
  assert.equal(f.calls.length, 1, "fallback satu pesan, tanpa duplikat");
  assert.deepEqual(f.calls[0].msg.image, Buffer.from(PNG, "base64"));
  assert.equal(f.calls[0].msg.caption, "cap");
});

test("buttonIdOf: native-flow (baru), legacy (lama), rusak, dan bukan tombol", () => {
  const flow = (p) => ({ interactiveResponseMessage: { nativeFlowResponseMessage: { name: "quick_reply", paramsJson: p } } });
  assert.equal(buttonIdOf(flow(JSON.stringify({ display_text: "Disetujui", id: "ok:abc" }))), "ok:abc");
  assert.equal(buttonIdOf({ buttonsResponseMessage: { selectedButtonId: "no:z" } }), "no:z");
  assert.equal(buttonIdOf({ templateButtonReplyMessage: { selectedId: "ok:t" } }), "ok:t");
  assert.equal(buttonIdOf(flow("{bukan json")), null, "paramsJson rusak tidak melempar");
  assert.equal(buttonIdOf(flow(JSON.stringify({ id: 42 }))), null, "id non-string ditolak");
  assert.equal(buttonIdOf({ conversation: "/help" }), null);
});

test("payloadPesan: notifikasi bergambar -> image+caption; tanpa gambar -> teks", () => {
  assert.deepEqual(payloadPesan({ text: "t" }), { text: "t" });
  const p = payloadPesan({ text: "cap", image: IMG });
  assert.equal(p.caption, "cap"); assert.deepEqual(p.image, Buffer.from("fotoBeneran"));
});

test("kirim (dipakai notifikasi massal): teks/foto biasa tetap pesan biasa; dengan tombol -> kartu; foto + tombol -> satu kartu", async () => {
  const biasa = fakeSock();
  await kirim(biasa, "a@s", { text: "halo" });
  assert.deepEqual(biasa.calls, [{ jid: "a@s", msg: { text: "halo" } }]);

  const kartu = fakeSock();
  await kirim(kartu, "a@s", { text: "Laporan baru: *Kantin*", image: PNG, buttons: TOMBOL });
  assert.equal(kartu.calls.length, 0); assert.equal(kartu.relayed.length, 1);
  assert.ok(kartu.relayed[0].message.interactiveMessage.header.imageMessage);
  assert.deepEqual(tombolDari(kartu.relayed[0]).map((x) => x[1]), ["ok:1", "no:1"]);

  const tanpa = fakeSock();
  await kirim(tanpa, "a@s", { text: "x", buttons: [] }); // daftar tombol kosong = pesan biasa
  assert.deepEqual(tanpa.calls, [{ jid: "a@s", msg: { text: "x" } }]);
});
