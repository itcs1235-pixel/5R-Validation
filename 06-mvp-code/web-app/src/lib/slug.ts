/** "Lab Komputer 1" -> "lab-komputer-1" (dipakai sebagai tag WhatsApp: /lab-komputer-1) */
export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
