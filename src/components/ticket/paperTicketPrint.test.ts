import { describe, expect, it } from "vitest";

import { paperTicketHtml } from "./paperTicketPrint";

const ticket = {
  id: "t-1",
  number: "A-042",
  qr_token: "5f0c2c1e-1111-4222-8333-444455556666",
  service_name: "Dépôts <& Retraits>",
  agency_name: "Agence Gitega",
  position: 4,
  total_in_queue: 9,
  estimated_wait_minutes: 12,
  created_at: "2026-12-08T09:30:00Z",
};

const labels = {
  title: "Votre ticket",
  position: "Position 4 sur 9",
  wait: "Attente estimée : ~12 min",
  scan: "Scannez ce code avec l'application TONDE.",
  footer: "Gardez ce ticket.",
};

describe("paperTicketHtml", () => {
  it("imprime le numéro, le service, la position et le QR", () => {
    const html = paperTicketHtml(ticket, "<svg id=\"qr\"></svg>", labels);
    expect(html).toContain("A-042");
    expect(html).toContain("Agence Gitega");
    expect(html).toContain("Position 4 sur 9");
    expect(html).toContain("~12 min");
    expect(html).toContain('<svg id="qr"></svg>');
  });

  it("échappe les textes venus du serveur", () => {
    const html = paperTicketHtml(ticket, "<svg></svg>", labels);
    expect(html).toContain("Dépôts &lt;&amp; Retraits&gt;");
    expect(html).not.toContain("<& Retraits>");
    expect(html).toContain("l&#39;application");
  });

  it("omet l'attente quand le serveur ne l'estime pas", () => {
    const html = paperTicketHtml(
      { ...ticket, estimated_wait_minutes: null },
      "<svg></svg>",
      { ...labels, wait: null }
    );
    expect(html).not.toContain("Attente estimée");
  });
});
