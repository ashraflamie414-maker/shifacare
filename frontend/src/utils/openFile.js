import { api } from "../api/client.js";

// Files need the login token, so download them first and then open them.
// `overrideReason` is only for an admin who has the override permission (it is recorded in the audit log).
export async function openPrescription(id, overrideReason = "") {
  const q = overrideReason ? `?overrideReason=${encodeURIComponent(overrideReason)}` : "";
  const blob = await api(`/prescriptions/${encodeURIComponent(id)}/file${q}`, { blob: true });
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), { href: url, target: "_blank", rel: "noopener" });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
