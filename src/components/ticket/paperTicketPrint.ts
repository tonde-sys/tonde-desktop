// ============================================================
// TONDE DESKTOP — Impression d'un ticket papier
// Ticket 80 mm (imprimante thermique d'accueil), imprimé dans un
// cadre isolé : les styles de l'application ne s'y appliquent pas.
// ============================================================

import type { PaperTicket } from "../../services/api/apiService";

export interface PaperTicketLabels {
  title: string;
  position: string;
  wait: string | null;
  scan: string;
  footer: string;
}

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c
  );

/** Document HTML autonome du ticket (testable sans imprimante). */
export function paperTicketHtml(
  ticket: PaperTicket,
  qrSvg: string,
  labels: PaperTicketLabels
): string {
  const issued = new Date(ticket.created_at).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const line = (text: string | null, cls = "") =>
    text ? `<p class="${cls}">${escapeHtml(text)}</p>` : "";
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<title>${escapeHtml(ticket.number)}</title>
<style>
  @page { size: 80mm auto; margin: 4mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #000; text-align: center; width: 72mm; }
  .brand { font-weight: 700; letter-spacing: 4px; font-size: 14px; margin: 0 0 2px; }
  .muted { font-size: 11px; margin: 2px 0; }
  .number { font-size: 44px; font-weight: 800; letter-spacing: 2px; margin: 6px 0 2px; }
  .service { font-size: 14px; font-weight: 700; margin: 0 0 6px; }
  .qr { width: 44mm; height: 44mm; margin: 6px auto 2px; }
  .qr svg { width: 100%; height: 100%; }
  hr { border: 0; border-top: 1px dashed #000; margin: 8px 0; }
</style></head><body>
${line("TONDE", "brand")}
${line(ticket.agency_name, "muted")}
<hr>
${line(labels.title, "muted")}
<p class="number">${escapeHtml(ticket.number)}</p>
${line(ticket.service_name, "service")}
${line(labels.position, "muted")}
${line(labels.wait, "muted")}
<div class="qr">${qrSvg}</div>
${line(labels.scan, "muted")}
<hr>
${line(labels.footer, "muted")}
${line(issued, "muted")}
</body></html>`;
}

/** Imprime le document dans un iframe caché, puis le retire. */
export function printHtml(html: string): void {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.position = "fixed";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  // Laisser le SVG se mettre en page avant d'ouvrir la boîte d'impression.
  window.setTimeout(() => {
    win.focus();
    win.print();
    window.setTimeout(() => frame.remove(), 1000);
  }, 50);
}
