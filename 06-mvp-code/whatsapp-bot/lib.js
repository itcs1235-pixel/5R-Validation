// Helper untuk gateway (tanpa koneksi WhatsApp; hanya builder pesan vamx-baileys) agar bisa diuji. Tiap fungsi menutup satu bug nyata:
//  - createOutbox       : notifikasi massal tidak lagi memblokir pemrosesan pesan (dulu: sleep 1,2 dtk x N di dalam handler)
//  - createSenderQueues : pesan dari satu pengirim tetap berurutan, tetapi satu pengirim lambat tidak menahan pengirim lain
//  - createDedupe       : pesan yang dikirim ulang saat reconnect tidak dijalankan dua kali (mis. /tempat tambah -> duplikat)
//  - createRateLimiter  : kunci lama dibuang (dulu: Map tumbuh tanpa batas)
import { MB } from "vamx-baileys";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createOutbox(send, { delayMs = 1200, max = 5000, onError = () => {} } = {}) {
  const q = [];
  let running = false;
  async function drain() {
    if (running) return;
    running = true;
    try {
      while (q.length) {
        const item = q.shift();
        try { await send(item); } catch (e) { onError(item, e); }
        if (q.length) await sleep(delayMs);
      }
    } finally { running = false; }
  }
  return {
    push(items) {
      for (const it of items) {
        if (q.length >= max) { onError(it, new Error("outbox penuh")); continue; }
        q.push(it);
      }
      void drain(); // tidak di-await: pemanggil langsung lanjut
    },
    get size() { return q.length; },
  };
}

export function createSenderQueues() {
  const chains = new Map();
  return {
    run(key, task) {
      const next = (chains.get(key) ?? Promise.resolve()).then(task).catch(() => {}).finally(() => {
        if (chains.get(key) === next) chains.delete(key);
      });
      chains.set(key, next);
      return next;
    },
    get size() { return chains.size; },
  };
}

export function createDedupe(ttlMs, now = Date.now) {
  const seen = new Map(); // urutan sisip = urutan waktu -> pemangkasan cukup berhenti di entri pertama yang masih segar
  return {
    isDuplicate(id) {
      const t = now();
      for (const [k, ts] of seen) { if (t - ts > ttlMs) seen.delete(k); else break; }
      if (seen.has(id)) return true;
      seen.set(id, t);
      return false;
    },
    get size() { return seen.size; },
  };
}

export function createRateLimiter(max, windowMs = 60_000, now = Date.now) {
  const hits = new Map();
  return {
    limited(key) {
      const t = now();
      const arr = (hits.get(key) ?? []).filter((x) => t - x < windowMs);
      if (arr.length >= max) { hits.set(key, arr); return true; }
      arr.push(t);
      hits.set(key, arr);
      return false;
    },
    prune() {
      const t = now();
      for (const [k, a] of hits) if (!a.some((x) => t - x < windowMs)) hits.delete(k);
    },
    get size() { return hits.size; },
  };
}

/** messageTimestamp Baileys bisa number atau objek Long; kembalikan detik (number) atau null. */
export function tsSeconds(ts) {
  if (ts == null) return null;
  const n = Number(typeof ts === "object" && ts.toString ? ts.toString() : ts);
  return Number.isFinite(n) ? n : null;
}
export const isStale = (ts, nowMs, maxAgeSec) => { const s = tsSeconds(ts); return s !== null && nowMs / 1000 - s > maxAgeSec; };
export const maskPhone = (s) => (String(s).length > 6 ? `${String(s).slice(0, 4)}****${String(s).slice(-3)}` : "***");

/** Muatan pesan Baileys untuk notifikasi: foto dengan caption bila ada gambar (base64), selain itu teks. */
export const payloadPesan = (n) => (n.image ? { image: Buffer.from(n.image, "base64"), caption: n.text } : { text: n.text });

/** Cadangan angka untuk klien yang tidak merender tombol. Hanya navigasi (m:, v:); keputusan ok:/no: tidak diberi nomor agar "1" tidak mengenai area yang salah. Sekali pakai. */
export function createNumberMenu(ttlMs = 5 * 60_000, now = Date.now) {
  const menus = new Map();
  return {
    render(jid, text, buttons = []) {
      menus.delete(jid);
      for (const [k, v] of menus) if (v.exp < now()) menus.delete(k);
      const list = buttons.filter((b) => /^[mv]:/.test(b.id));
      if (!list.length) return text;
      menus.set(jid, { ids: list.map((b) => b.id), exp: now() + ttlMs });
      return text; // daftar angka hanya ditampilkan bila kartu tombol gagal terkirim
    },
    take(jid, input) {
      const m = menus.get(jid);
      menus.delete(jid);
      return m && m.exp >= now() && /^\d{1,2}$/.test(input.trim()) ? (m.ids[Number(input) - 1] ?? null) : null;
    },
  };
}
export const numberMenu = createNumberMenu();

/** ID tombol dari balasan pengguna: kartu native-flow (baru) atau format legacy (pesan lama yang baru ditekan sekarang). */
export function buttonIdOf(m) {
  const flow = m.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson;
  if (flow) {
    try { const id = JSON.parse(flow).id; if (typeof id === "string") return id; } catch { /* paramsJson rusak -> abaikan */ }
  }
  return m.listResponseMessage?.singleSelectReply?.selectedRowId ?? m.buttonsResponseMessage?.selectedButtonId ?? m.templateButtonReplyMessage?.selectedId ?? null;
}

/** Kartu interaktif native-flow. quick_reply tampil di Android, iOS, dan Web (tombol legacy tidak). Foto menjadi header kartu: foto + tombol = SATU pesan. */
async function kirimTombol(sock, jid, { text, image, buttons }) {
  try {
    const kartu = new MB.Button(sock).setBody(text).setFooter("Piket Harian");
    if (image) kartu.setImage(image);
    for (const b of buttons) kartu.addReply(b.text, b.id);
    await kartu.send(jid);
  } catch {
    const angka = buttons.filter((b) => /^[mv]:/.test(b.id)).map((b, i) => `${i + 1}. ${b.text}`);
    if (angka.length) text = `${text}\n\nBalas angka:\n${angka.join("\n")}`;
    // Fallback: pesan tetap sampai; teks balasan sudah memuat perintah /setuju dan /tolak
    await sock.sendMessage(jid, image ? { image, caption: text } : { text });
  }
}

/** Kirim satu pesan: teks, foto (+caption), atau kartu tombol. `image` base64. Dipakai untuk balasan DAN notifikasi massal. */
export async function kirim(sock, jid, { text, image, buttons }) {
  if (buttons?.length) return kirimTombol(sock, jid, { text, image: image ? Buffer.from(image, "base64") : null, buttons });
  await sock.sendMessage(jid, payloadPesan({ text, image }));
}

/** Kirim balasan server (teks, foto, atau kartu tombol), lalu antrekan notifikasi. */
export async function sendReply(sock, jid, out, outbox) {
  if (!out.reply && !out.image) return; // diblokir pelindung spam: tidak dibalas
  await kirim(sock, jid, { text: numberMenu.render(jid, out.reply, out.buttons), image: out.image, buttons: out.buttons });
  if (out.notify?.length) outbox.push(out.notify);
}
