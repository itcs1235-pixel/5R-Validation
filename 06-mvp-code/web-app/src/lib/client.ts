/** fetch ke API internal dengan penanganan error seragam (melempar Error berisi pesan dari server). */
export async function api<T = unknown>(url: string, init: Omit<RequestInit, "body"> & { json?: unknown; body?: BodyInit } = {}): Promise<T> {
  const { json, ...rest } = init;
  const headers = new Headers(rest.headers);
  let body = rest.body;
  if (json !== undefined) { headers.set("Content-Type", "application/json"); body = JSON.stringify(json); }
  const res = await fetch(url, { ...rest, headers, body });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Permintaan gagal (${res.status})`);
  return data as T;
}
