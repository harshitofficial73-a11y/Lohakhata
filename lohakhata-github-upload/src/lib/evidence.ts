import { createHash } from "crypto";

export const MAX_EVIDENCE_BYTES = 15 * 1024 * 1024;

export const ALLOWED_EVIDENCE_MIME = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
] as const;

export type EvidenceMime = (typeof ALLOWED_EVIDENCE_MIME)[number];

/**
 * Decides the file type from its first bytes, not from the name or the browser's claim.
 * Returns null when the content does not match an allowed type.
 */
export function sniffEvidenceType(bytes: Uint8Array): EvidenceMime | null {
  const head = bytes.subarray(0, 8);
  const hex = Array.from(head, (b) => b.toString(16).padStart(2, "0")).join("");
  if (hex.startsWith("25504446")) return "application/pdf"; // %PDF
  if (hex.startsWith("ffd8ff")) return "image/jpeg";
  if (hex.startsWith("89504e47")) return "image/png";
  if (hex.startsWith("504b0304")) {
    // XLSX is a zip; accept it only when it contains the spreadsheet marker
    const text = Buffer.from(bytes.subarray(0, Math.min(bytes.length, 4096))).toString("latin1");
    if (text.includes("xl/")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  }
  return null;
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Keeps letters, digits, dot, dash and underscore. Anything else becomes an underscore. */
export function safeFilename(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+/, "");
  return cleaned.slice(0, 120) || "file";
}

export function evidenceStoragePath(companyId: string, targetType: string, targetId: string, uuid: string, filename: string): string {
  return `${companyId}/${targetType}/${targetId}/${uuid}-${safeFilename(filename)}`;
}
