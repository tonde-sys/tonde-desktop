// ============================================================
// TONDE DESKTOP — PaperTicketModal
// Accueil : émettre un ticket papier (POST /tickets/paper) pour
// le client sans smartphone, l'afficher avec son QR et l'imprimer.
// ============================================================

import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import QRCode from "qrcode";
import { Loader2, Printer, RotateCcw, Ticket as TicketIcon, X } from "lucide-react";

import { useAppStore } from "../../store/app.store";
import { useOfflineStore } from "../../store/offlineStore";
import { useQueueStore } from "../../store/queueStore";
import {
  apiService,
  type PaperPriority,
  type PaperTicket,
} from "../../services/api/apiService";
import { formatTicketNumber } from "../../utils/formatters";
import { paperTicketHtml, printHtml } from "./paperTicketPrint";

export function PaperTicketModal() {
  const { t } = useTranslation();
  const { isPaperModalOpen, closePaperModal } = useAppStore();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const { queues, services } = useQueueStore();

  // Services ouverts de l'agence : ceux de la file, à défaut le catalogue.
  const choices = useMemo(() => {
    const fromQueues = queues.map((q) => ({ id: q.service_id, name: q.service_name }));
    if (fromQueues.length > 0) return fromQueues;
    return services.filter((s) => s.is_active).map((s) => ({ id: s.id, name: s.name }));
  }, [queues, services]);

  const [serviceId, setServiceId] = useState("");
  const [priority, setPriority] = useState<PaperPriority>("standard");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<PaperTicket | null>(null);
  const [qrSvg, setQrSvg] = useState<string>("");

  // Service retenu : le choix de l'agent, à défaut le premier proposé.
  const selectedServiceId = serviceId || choices[0]?.id || "";

  if (!isPaperModalOpen) return null;

  const handleClose = () => {
    setIssued(null);
    setQrSvg("");
    setError(null);
    setPriority("standard");
    closePaperModal();
  };

  const labels = (ticket: PaperTicket) => ({
    title: t("paper.printTitle"),
    position: t("paper.position", { position: ticket.position, total: ticket.total_in_queue }),
    wait:
      ticket.estimated_wait_minutes != null
        ? t("paper.wait", { minutes: ticket.estimated_wait_minutes })
        : null,
    scan: t("paper.printScan"),
    footer: t("paper.printFooter"),
  });

  const handleIssue = async () => {
    if (!selectedServiceId) return;
    setBusy(true);
    setError(null);
    try {
      const ticket = await apiService.issuePaperTicket(selectedServiceId, priority);
      // Le QR porte le jeton seul : l'application TONDE le reconnaît et
      // propose « C'est mon ticket » (POST /tickets/claim).
      const svg = await QRCode.toString(ticket.qr_token, {
        type: "svg",
        margin: 1,
        errorCorrectionLevel: "M",
      }).catch(() => "");
      setQrSvg(svg);
      setIssued(ticket);
    } catch (err) {
      setError(t("paper.error", { message: err instanceof Error ? err.message : "—" }));
    } finally {
      setBusy(false);
    }
  };

  const handlePrint = () => {
    if (!issued || !qrSvg) return;
    printHtml(paperTicketHtml(issued, qrSvg, labels(issued)));
  };

  return (
    <div
      className="fixed inset-0 bg-midnight/80 backdrop-blur-sm z-50 flex items-center justify-center animate-fade-in"
      onClick={handleClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("paper.title")}
        className="card w-full max-w-md mx-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2 text-text-primary font-semibold">
            <TicketIcon size={18} className="text-violet" />
            <span>{t("paper.title")}</span>
          </div>
          <button onClick={handleClose} className="btn-ghost p-1" aria-label={t("common.close")}>
            <X size={16} />
          </button>
        </div>

        {issued ? (
          <div className="text-center">
            <p className="text-text-muted text-xs">{issued.service_name ?? "—"}</p>
            <p className="font-mono font-bold text-5xl text-text-primary my-2 tracking-wider">
              {formatTicketNumber(issued.number)}
            </p>
            <p className="text-text-secondary text-sm">
              {labels(issued).position}
              {labels(issued).wait ? ` · ${labels(issued).wait}` : ""}
            </p>
            <div className="mx-auto my-4 w-44 h-44 rounded-btn bg-white p-2">
              {qrSvg ? (
                <div
                  className="w-full h-full [&>svg]:w-full [&>svg]:h-full"
                  // SVG produit localement par la bibliothèque qrcode à partir du jeton.
                  dangerouslySetInnerHTML={{ __html: qrSvg }}
                />
              ) : (
                <p className="font-mono text-[10px] break-all text-midnight pt-14">
                  {issued.qr_token}
                </p>
              )}
            </div>
            <p className="text-text-muted text-xs mb-4">{t("paper.claimHint")}</p>
            <div className="flex gap-2 justify-center">
              <button
                onClick={handlePrint}
                disabled={!qrSvg}
                className="btn-primary px-4 py-2 text-sm flex items-center gap-1.5"
              >
                <Printer size={15} />
                {t("paper.print")}
              </button>
              <button
                onClick={() => {
                  setIssued(null);
                  setQrSvg("");
                }}
                className="btn-ghost px-4 py-2 text-sm flex items-center gap-1.5"
              >
                <RotateCcw size={15} />
                {t("paper.another")}
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="text-text-muted text-xs mb-4">{t("paper.subtitle")}</p>
            {choices.length === 0 ? (
              <p className="text-text-muted text-sm">{t("paper.noService")}</p>
            ) : (
              <>
                <label className="block text-xs text-text-secondary mb-1" htmlFor="paper-service">
                  {t("paper.service")}
                </label>
                <select
                  id="paper-service"
                  value={selectedServiceId}
                  onChange={(e) => setServiceId(e.target.value)}
                  className="w-full bg-obsidian border border-border-subtle rounded-btn px-3 py-2 text-sm text-text-primary mb-3 focus:outline-none focus:border-violet"
                >
                  {choices.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <label className="block text-xs text-text-secondary mb-1" htmlFor="paper-priority">
                  {t("paper.priority")}
                </label>
                <select
                  id="paper-priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as PaperPriority)}
                  className="w-full bg-obsidian border border-border-subtle rounded-btn px-3 py-2 text-sm text-text-primary mb-4 focus:outline-none focus:border-violet"
                >
                  <option value="standard">{t("paper.priorityStandard")}</option>
                  <option value="priority">{t("paper.priorityPriority")}</option>
                </select>
              </>
            )}
            {!isOnline && (
              <div className="mb-3 px-3 py-2 rounded-btn bg-amber/10 border border-amber/30 text-amber text-xs">
                {t("paper.offline")}
              </div>
            )}
            {error && (
              <div className="mb-3 px-3 py-2 rounded-btn bg-rose/10 border border-rose/30 text-rose text-xs">
                {error}
              </div>
            )}
            <button
              onClick={handleIssue}
              disabled={busy || !selectedServiceId || !isOnline}
              className="btn-primary w-full px-4 py-2.5 text-sm flex items-center justify-center gap-1.5"
            >
              {busy ? <Loader2 size={15} className="animate-spin" /> : <TicketIcon size={15} />}
              {busy ? t("paper.issuing") : t("paper.issue")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
