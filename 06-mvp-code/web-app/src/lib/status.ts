export type StatusValidasi = "BELUM" | "MENUNGGU" | "DISETUJUI" | "DITOLAK" | "TIDAK_DIKERJAKAN";

export const LABEL_STATUS: Record<StatusValidasi, string> = {
  BELUM: "Belum dikerjakan",
  MENUNGGU: "Menunggu validasi",
  DISETUJUI: "Disetujui",
  DITOLAK: "Ditolak (piket ulang)",
  TIDAK_DIKERJAKAN: "Tidak dikerjakan",
};

// Status satu area = status terburuk di antara anggotanya (normalnya seragam karena diperbarui bersamaan per area).
const URUTAN: StatusValidasi[] = ["TIDAK_DIKERJAKAN", "DITOLAK", "MENUNGGU", "BELUM", "DISETUJUI"];
export function overallStatus(statuses: StatusValidasi[]): StatusValidasi {
  if (statuses.length === 0) return "BELUM";
  return URUTAN.find((s) => statuses.includes(s)) ?? "BELUM";
}
