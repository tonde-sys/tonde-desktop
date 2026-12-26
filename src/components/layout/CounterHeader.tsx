// ============================================================
// TONDE DESKTOP — CounterHeader
// En-tête guichet : nom, statut, stats du jour, agent
// ============================================================

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuthStore } from "../../store/authStore";
import { useCounterStore } from "../../store/counterStore";
import { useAppStore } from "../../store/app.store";
import {
  MessageSquare,
  Pause,
  Play,
  Power,
  QrCode,
  Scale,
  Ticket,
  User,
} from "lucide-react";
import { FeedbackPanel } from "../feedback/FeedbackPanel";
import { LegalLinks } from "../ui/LegalLinks";

interface CounterHeaderProps {
  onPause: () => void;
  onLogout: () => void;
}

const STATUS_CLASSES: Record<string, string> = {
  OPEN: "text-emerald",
  PAUSED: "text-amber",
  CLOSED: "text-rose",
};

export function CounterHeader({ onPause, onLogout }: CounterHeaderProps) {
  const { t } = useTranslation();
  const user = useAuthStore((s) => s.user);
  // Les retours contiennent des données personnelles : seuls les responsables
  // d'agence/d'organisation peuvent ouvrir cette file depuis le poste.
  const canManageFeedback =
    user?.role === "BranchAdmin" || user?.role === "OrgAdmin";
  const myCounter = useCounterStore((s) => s.myCounter);
  const openLookupModal = useAppStore((s) => s.openLookupModal);
  const openPaperModal = useAppStore((s) => s.openPaperModal);
  // Les retours clients sont une file de traitement, pas un écran du guichet :
  // un panneau superposé évite de quitter la file en cours pour les consulter.
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  const statusClass = myCounter ? STATUS_CLASSES[myCounter.status] : "text-text-muted";
  const statusLabel = myCounter
    ? t(`counter.status.${myCounter.status.toLowerCase()}`)
    : "—";

  return (
    <header className="flex items-center justify-between px-6 py-3 bg-ink border-b border-border-subtle">
      {/* Gauche : branding + guichet */}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2.5">
          <img
            src="/logo/tonde-logo.png"
            alt={t("app.name")}
            className="w-8 h-8"
          />
          <span className="font-mono font-bold text-violet text-lg tracking-widest">
            TONDE
          </span>
        </div>
        {myCounter && (
          <>
            <span className="text-border-strong">|</span>
            <div>
              <p className="text-text-primary font-semibold text-sm">
                {myCounter.name}
              </p>
              <p className={`text-xs font-medium ${statusClass}`}>
                {statusLabel}
              </p>
            </div>
          </>
        )}
      </div>

      {/* Centre : agent */}
      <div className="flex items-center gap-2 text-text-secondary text-sm">
        <User size={14} />
        <span>{user?.name ?? "—"}</span>
      </div>

      {/* Droite : actions */}
      <div className="flex items-center gap-2">
        <button
          onClick={openLookupModal}
          className="btn-ghost text-sm flex items-center gap-1.5"
          title={t("ticket.lookupTitle")}
        >
          <QrCode size={14} />
          <span className="hidden md:inline">{t("ticket.lookupButton")}</span>
          <span className="kbd">F</span>
        </button>

        <button
          onClick={openPaperModal}
          className="btn-ghost text-sm flex items-center gap-1.5"
          title={t("paper.title")}
        >
          <Ticket size={14} />
          <span className="hidden md:inline">{t("paper.button")}</span>
        </button>

        {canManageFeedback && (
          <button
            onClick={() => setFeedbackOpen(true)}
            className="btn-ghost text-sm flex items-center gap-1.5"
            title="Retours clients"
          >
            <MessageSquare size={14} />
            <span className="hidden md:inline">Retours</span>
          </button>
        )}

        {myCounter && myCounter.status !== "CLOSED" && (
          <button
            onClick={onPause}
            className="btn-ghost text-sm flex items-center gap-1.5"
            title={
              myCounter.status === "PAUSED"
                ? t("counter.resume")
                : t("counter.pause")
            }
          >
            {myCounter.status === "PAUSED" ? (
              <Play size={14} />
            ) : (
              <Pause size={14} />
            )}
            <span className="hidden md:inline">
              {myCounter.status === "PAUSED"
                ? t("counter.resume")
                : t("counter.pause")}
            </span>
            <span className="kbd">P</span>
          </button>
        )}

        {/* Les pages légales restent accessibles pendant le service, sans
            quitter la file : un <details> natif suffit, pas de fenêtre Tauri. */}
        <details className="relative">
          <summary
            className="btn-ghost text-sm flex cursor-pointer list-none items-center gap-1.5 [&::-webkit-details-marker]:hidden"
            title={t("legal.title")}
          >
            <Scale size={14} />
            <span className="hidden md:inline">{t("legal.title")}</span>
          </summary>
          <div className="absolute right-0 top-full z-50 mt-2 w-60 rounded-xl border border-border-subtle bg-obsidian p-3 shadow-2xl">
            <LegalLinks vertical />
          </div>
        </details>

        <button
          onClick={onLogout}
          className="btn-ghost text-sm flex items-center gap-1.5 text-rose/70 hover:text-rose"
          title={t("auth.logout")}
        >
          <Power size={14} />
          <span className="hidden md:inline">{t("auth.logout")}</span>
        </button>
      </div>

      {feedbackOpen && (
        <FeedbackPanel onClose={() => setFeedbackOpen(false)} />
      )}
    </header>
  );
}
