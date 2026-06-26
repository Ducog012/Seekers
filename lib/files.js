// Shared attachment rules — used by both the browser (compose) and the server
// (upload token + Gmail MIME builder). Only PDF / Word / Excel are allowed,
// 25 MB per file (Gmail parity).

export const MAX_BYTES = 25 * 1024 * 1024; // 25 MB

// extension -> display + MIME info
const TYPES = {
  pdf:  { kind: "pdf",   label: "PDF", color: "#e5484d", contentType: "application/pdf" },
  doc:  { kind: "word",  label: "DOC", color: "#2f6df0", contentType: "application/msword" },
  docx: { kind: "word",  label: "DOC", color: "#2f6df0", contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
  xls:  { kind: "excel", label: "XLS", color: "#0e9f6e", contentType: "application/vnd.ms-excel" },
  xlsx: { kind: "excel", label: "XLS", color: "#0e9f6e", contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  csv:  { kind: "excel", label: "CSV", color: "#0e9f6e", contentType: "text/csv" },
};

export const ALLOWED_EXTS = Object.keys(TYPES);
export const ACCEPT = ALLOWED_EXTS.map((e) => "." + e).join(",");
export const ALLOWED_CONTENT_TYPES = [...new Set(Object.values(TYPES).map((t) => t.contentType))];

export function extOf(name = "") {
  const m = String(name).toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : "";
}
export function fileInfo(name = "") {
  return TYPES[extOf(name)] || { kind: "file", label: "FILE", color: "#8b8f9c", contentType: "application/octet-stream" };
}
export function isAllowedName(name = "") {
  return !!TYPES[extOf(name)];
}
export function contentTypeFor(name = "", fallback) {
  const t = TYPES[extOf(name)];
  return (t && t.contentType) || fallback || "application/octet-stream";
}
export function fmtBytes(b) {
  if (b == null) return "";
  if (b < 1024) return b + " B";
  if (b < 1024 * 1024) return (b / 1024).toFixed(0) + " KB";
  return (b / 1048576).toFixed(b < 10485760 ? 1 : 0) + " MB";
}
