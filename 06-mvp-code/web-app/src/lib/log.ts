/** Logger JSON-lines sederhana. Tidak mencatat isi pesan/PII; nomor telepon dan email disamarkan. */
type Level = "info" | "warn" | "error";
const ORDER: Record<Level, number> = { info: 20, warn: 30, error: 40 };
const MIN = ORDER[(process.env.LOG_LEVEL as Level) in ORDER ? (process.env.LOG_LEVEL as Level) : "info"];

export const maskPhone = (s: string) => (s.length > 6 ? `${s.slice(0, 4)}****${s.slice(-3)}` : "***");
export const maskEmail = (s: string) => s.replace(/^(.).*(@.*)$/, "$1***$2");

function errInfo(e: unknown) {
  if (!(e instanceof Error)) return { message: String(e) };
  const code = (e as { code?: string }).code;
  return { name: e.name, message: e.message, ...(code ? { code } : {}), ...(process.env.NODE_ENV !== "production" ? { stack: e.stack } : {}) };
}

function emit(level: Level, msg: string, ctx?: Record<string, unknown>) {
  if (ORDER[level] < MIN) return;
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg, ...ctx });
  (level === "error" ? console.error : level === "warn" ? console.warn : console.log)(line);
}

export const log = {
  info: (msg: string, ctx?: Record<string, unknown>) => emit("info", msg, ctx),
  warn: (msg: string, ctx?: Record<string, unknown>) => emit("warn", msg, ctx),
  error: (msg: string, err?: unknown, ctx?: Record<string, unknown>) => emit("error", msg, { ...ctx, err: err === undefined ? undefined : errInfo(err) }),
};
