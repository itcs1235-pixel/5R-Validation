/**
 * Gateway WhatsApp (Baileys) - hanya TRANSPORT.
 * Semua logika perintah, RBAC, dan database ada di web-app (POST /api/bot).
 *
 * Jalankan: npm install && cp .env.example .env && npm start, lalu scan QR dengan WhatsApp
 * (Perangkat tertaut) milik nomor bot.
 */
import "dotenv/config";
import pino from "pino";
import qrcode from "qrcode-terminal";
import QRCode from "qrcode";
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import makeWASocket, {
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  downloadMediaMessage,
  DisconnectReason,
  normalizeMessageContent,
} from "vamx-baileys";
import { createOutbox, createSenderQueues, createDedupe, createRateLimiter, isStale, maskPhone, sendReply, kirim, buttonIdOf, numberMenu } from "./lib.js";

const API_URL = process.env.API_URL ?? "http://localhost:3000";
const BOT_API_KEY = process.env.BOT_API_KEY ?? "";
const PORT = Number(process.env.PORT ?? 0);
const RATE = Number(process.env.RATE_LIMIT_PER_MIN ?? 20);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
let lastQr = null;
let connected = false;
const logger = pino({ level: "warn" });

if (!BOT_API_KEY) {
  console.error("BOT_API_KEY belum diisi di .env");
  process.exit(1);
}

const limiter = createRateLimiter(RATE);
const dedupe = createDedupe(10 * 60_000);
const queues = createSenderQueues();
const MAX_AGE_SEC = 120; // pesan lebih tua dari ini (backlog offline) diabaikan agar perintah lama tidak dieksekusi ulang
setInterval(() => limiter.prune(), 60_000).unref();

// Notifikasi massal dikirim di latar (jeda 1,2 dtk antar pesan) tanpa menahan pemrosesan pesan masuk
let currentSock = null;
const outbox = createOutbox(
  (n) => kirim(currentSock, `${n.to}@s.whatsapp.net`, n),
  { onError: (n, e) => logger.warn({ to: maskPhone(n.to), err: e.message }, "gagal kirim notifikasi") }
);

/** Ambil nomor telepon pengirim. WhatsApp kadang memakai alamat @lid; nomor asli ada di field alternatif. */
function phoneOf(key) {
  const cands = [key.senderPn, key.remoteJidAlt, key.participantPn, key.remoteJid];
  for (const c of cands) {
    if (c && c.endsWith("@s.whatsapp.net")) return c.split("@")[0].split(":")[0];
  }
  return null;
}

async function callApi(payload) {
  const res = await fetch(`${API_URL}/api/bot`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-bot-key": BOT_API_KEY },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}

async function onMessage(sock, msg) {
  const key = msg.key;
  if (!msg.message || key.fromMe) return;
  if (!key.remoteJid || key.remoteJid === "status@broadcast" || key.remoteJid.endsWith("@g.us")) return; // hanya chat pribadi

  if (isStale(msg.messageTimestamp, Date.now(), MAX_AGE_SEC)) return;
  if (key.id && dedupe.isDuplicate(key.id)) return;

  const jid = key.remoteJid;
  const from = phoneOf(key);
  if (!from) {
    await sock.sendMessage(jid, { text: "Nomor kamu belum bisa dikenali oleh bot. Hubungi Admin." });
    return;
  }
  if (limiter.limited(from)) return; // abaikan diam-diam bila spam

  const m = normalizeMessageContent(msg.message) ?? {}; // buka bungkus pesan sementara / sekali-lihat
  const text = m.conversation ?? m.extendedTextMessage?.text ?? "";
  const btnId = buttonIdOf(m) ?? numberMenu.take(jid, text);

  let payload;
  if (btnId) {
    payload = { from, button: btnId };
  } else if (m.imageMessage) {
    if (Number(m.imageMessage.fileLength ?? 0) > MAX_IMAGE_BYTES) {
      await sock.sendMessage(jid, { text: "Ukuran gambar maksimal 5 MB." });
      return;
    }
    let buf;
    try {
      buf = await downloadMediaMessage(msg, "buffer", {}, { logger, reuploadRequest: sock.updateMediaMessage });
    } catch (e) {
      logger.warn({ from: maskPhone(from), err: e.message }, "gagal mengunduh gambar");
      await sock.sendMessage(jid, { text: "Gambar gagal diunduh. Kirim ulang fotonya." });
      return;
    }
    payload = { from, image: buf.toString("base64"), mime: m.imageMessage.mimetype, caption: m.imageMessage.caption ?? "" };
  } else if (text) {
    payload = { from, text };
  } else {
    return;
  }

  try {
    await sendReply(sock, jid, await callApi(payload), outbox);
  } catch (e) {
    logger.error({ from: maskPhone(from), err: e.message }, "error memproses pesan");
    await sock.sendMessage(jid, { text: "Server sedang bermasalah. Coba lagi sebentar lagi." });
  }
}

const AUTH_DIR = process.env.AUTH_DIR ?? "./auth";
async function resetAuthDir() {
  for (const f of await fs.readdir(AUTH_DIR)) await fs.rm(path.join(AUTH_DIR, f), { recursive: true, force: true });
}

let attempt = 0;
let reconnectTimer = null;

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const { version } = await fetchLatestBaileysVersion();
  const sock = makeWASocket({ version, auth: state, logger, browser: ["Piket Harian", "Chrome", "1.0"] });

  currentSock = sock;
  sock.ev.on("creds.update", () => { if (sock === currentSock) saveCreds(); });
  sock.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      lastQr = qr;
      console.log(PORT ? "QR baru siap: buka /qr?key=<BOT_API_KEY> di domain publik bot." : "Scan QR ini dengan WhatsApp (Perangkat tertaut):");
      if (!PORT) qrcode.generate(qr, { small: true });
    }
    if (connection === "open") { attempt = 0; lastQr = null; connected = true; console.log("Bot terhubung."); }
    if (connection === "close") {
      connected = false;
      if (reconnectTimer) return; // cegah soket ganda (dan balasan ganda) bila event close muncul berulang
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        // Kosongkan ISI folder sesi (foldernya mount volume) lalu pairing ulang tanpa crash.
        console.log("Sesi logout dari perangkat. Menghapus sesi lama dan menyiapkan QR baru...");
        attempt = 0; lastQr = null;
        reconnectTimer = setTimeout(async () => {
          try { await resetAuthDir(); } catch (e) { console.error("gagal mengosongkan sesi:", e.message); }
          reconnectTimer = null; connect();
        }, 2000);
        return;
      }
      const delay = Math.min(30_000, 1000 * 2 ** attempt++);
      console.log(`Koneksi terputus, menyambung ulang dalam ${delay / 1000} dtk...`);
      reconnectTimer = setTimeout(() => { reconnectTimer = null; connect(); }, delay);
    }
  });
  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;
    for (const msg of messages) {
      queues.run(msg.key.remoteJid ?? "?", async () => {
        try { await onMessage(sock, msg); } catch (e) { logger.error({ err: e.message }, "handler gagal"); }
      });
    }
  });
}

// start() bisa gagal sebelum soket ada (mis. jaringan mati); tanpa ini bot berhenti mencoba selamanya
function connect() {
  start().catch((e) => {
    logger.error({ err: e.message }, "gagal memulai koneksi");
    reconnectTimer ??= setTimeout(() => { reconnectTimer = null; connect(); }, Math.min(30_000, 1000 * 2 ** attempt++));
  });
}

process.on("unhandledRejection", (e) => logger.error({ err: String(e) }, "unhandledRejection"));
connect();

// Halaman QR (dan health check) agar QR tidak terpotong di log. Dilindungi BOT_API_KEY.
if (PORT) {
  const same = (a, b) => crypto.timingSafeEqual(crypto.createHash("sha256").update(String(a)).digest(), crypto.createHash("sha256").update(String(b)).digest());
  http.createServer(async (req, res) => {
    const u = new URL(req.url, "http://x");
    if (u.pathname === "/health") { res.end("ok"); return; }
    if (u.pathname !== "/qr") { res.statusCode = 404; res.end("not found"); return; }
    if (!same(u.searchParams.get("key") ?? "", BOT_API_KEY)) { res.statusCode = 401; res.end("unauthorized"); return; }
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.setHeader("cache-control", "no-store");
    const body = connected ? "<h2>Bot terhubung ke WhatsApp.</h2>"
      : lastQr ? `<h2>Scan dengan WhatsApp &gt; Perangkat tertaut</h2>${await QRCode.toString(lastQr, { type: "svg", margin: 2, width: 320 })}`
      : "<h2>Menunggu QR...</h2>";
    res.end(`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><meta http-equiv=refresh content=5><body style="font-family:sans-serif;text-align:center;padding:24px">${body}`);
  }).listen(PORT, "0.0.0.0", () => console.log(`Halaman QR di port ${PORT}`));
}
