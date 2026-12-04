// ============================================================
// TONDE DESKTOP — FeedbackPanel
// File de traitement des retours clients (avis, bugs, suggestions).
//
// Jusqu'ici les retours n'existaient que sous forme d'e-mail : un message
// envoyé pendant une panne SMTP était perdu de vue alors qu'il était bien
// enregistré. Ce panneau lit la même source que l'API et permet de faire
// avancer le statut, pour que « reçu » veuille enfin dire quelque chose.
// ============================================================

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bug,
  Check,
  Eye,
  Lightbulb,
  MessageSquare,
  Phone,
  RefreshCw,
  Star,
  X,
} from "lucide-react";
import {
  fetchClientFeedback,
  setClientFeedbackStatus,
  type ClientFeedback,
  type FeedbackStatus,
} from "../../services/api/apiService";

interface FeedbackPanelProps {
  onClose: () => void;
}

const CATEGORY_LABELS: Record<ClientFeedback["category"], string> = {
  review: "Avis",
  bug: "Problème",
  suggestion: "Suggestion",
};

const CATEGORY_CLASSES: Record<ClientFeedback["category"], string> = {
  review: "bg-violet/15 text-violet border-violet/30",
  bug: "bg-rose/15 text-rose border-rose/30",
  suggestion: "bg-cyan/15 text-cyan border-cyan/30",
};

const CATEGORY_ICONS: Record<ClientFeedback["category"], typeof Bug> = {
  review: Star,
  bug: Bug,
  suggestion: Lightbulb,
};

const STATUS_LABELS: Record<FeedbackStatus, string> = {
  received: "Reçu",
  read: "Lu",
  resolved: "Traité",
};

const STATUS_CLASSES: Record<FeedbackStatus, string> = {
  received: "bg-amber/15 text-amber border-amber/30",
  read: "bg-cyan/15 text-cyan border-cyan/30",
  resolved: "bg-emerald/15 text-emerald border-emerald/30",
};

type Filter = FeedbackStatus | "all";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "Tous" },
  { value: "received", label: "Reçus" },
  { value: "read", label: "Lus" },
  { value: "resolved", label: "Traités" },
];

/** « 3 déc. 2026 à 14:12 » — la date suffit, l'heure précise n'aide pas. */
function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function FeedbackPanel({ onClose }: FeedbackPanelProps) {
  const [items, setItems] = useState<ClientFeedback[]>([]);
  const [counts, setCounts] = useState<Record<FeedbackStatus, number>>({
    received: 0,
    read: 0,
    resolved: 0,
  });
  const [filter, setFilter] = useState<Filter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Le bouton Recharger passe par un événement utilisateur : il peut afficher
  // le spinner immédiatement. Le chargement initial, lui, est un effet : tous
  // ses setState arrivent après l'await, sinon eslint signale une cascade de
  // rendus (react-hooks/set-state-in-effect).
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await fetchClientFeedback();
      setItems(page.items);
      setCounts(page.counts);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Impossible de charger les retours."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const page = await fetchClientFeedback();
        if (cancelled) return;
        setItems(page.items);
        setCounts(page.counts);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Impossible de charger les retours."
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const visible = useMemo(
    () => (filter === "all" ? items : items.filter((f) => f.status === filter)),
    [items, filter]
  );

  const advance = useCallback(
    async (feedback: ClientFeedback, status: FeedbackStatus) => {
      setBusyId(feedback.id);
      try {
        await setClientFeedbackStatus(feedback.id, status);
        // Mise à jour locale d'abord : attendre un rechargement complet ferait
        // clignoter toute la liste pour un seul statut.
        setItems((current) =>
          current.map((item) =>
            item.id === feedback.id ? { ...item, status } : item
          )
        );
        setCounts((current) => {
          const next = { ...current };
          next[feedback.status] = Math.max(0, next[feedback.status] - 1);
          next[status] += 1;
          return next;
        });
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Le statut n'a pas pu être changé."
        );
      } finally {
        setBusyId(null);
      }
    },
    []
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-midnight/80 p-6 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Retours clients"
      onMouseDown={(event) => {
        // Clic sur le fond uniquement : un clic dans la carte ne ferme pas.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[82vh] flex flex-col bg-obsidian border border-border-subtle rounded-card overflow-hidden">
        <header className="flex items-start justify-between gap-4 px-6 py-4 border-b border-border-subtle">
          <div>
            <h2 className="text-text-primary font-semibold text-lg flex items-center gap-2">
              <MessageSquare size={18} className="text-violet" />
              Retours clients
            </h2>
            <p className="text-text-secondary text-xs mt-1">
              {counts.received > 0
                ? `${counts.received} retour${counts.received > 1 ? "s" : ""} pas encore ouvert${counts.received > 1 ? "s" : ""}`
                : "Tout a été ouvert"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="p-2 rounded-btn text-text-secondary hover:text-text-primary hover:bg-ink transition-colors disabled:opacity-50"
              title="Recharger"
            >
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-btn text-text-secondary hover:text-text-primary hover:bg-ink transition-colors"
              title="Fermer"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="flex items-center gap-2 px-6 py-3 border-b border-border-subtle">
          {FILTERS.map((entry) => {
            const active = filter === entry.value;
            const count =
              entry.value === "all"
                ? items.length
                : counts[entry.value as FeedbackStatus];
            return (
              <button
                key={entry.value}
                type="button"
                onClick={() => setFilter(entry.value)}
                className={`px-3 py-1.5 rounded-btn text-xs font-medium border transition-colors ${
                  active
                    ? "bg-violet text-white border-violet"
                    : "bg-transparent text-text-secondary border-border-subtle hover:text-text-primary"
                }`}
              >
                {entry.label}
                <span className={active ? "ml-1.5 opacity-80" : "ml-1.5 text-text-muted"}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {error && (
          <div className="mx-6 mt-4 px-3 py-2 rounded-btn bg-rose/10 border border-rose/30 text-rose text-xs">
            {error}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
          {loading && items.length === 0 && (
            <p className="text-text-secondary text-sm text-center py-10">
              Chargement…
            </p>
          )}

          {!loading && visible.length === 0 && (
            <p className="text-text-secondary text-sm text-center py-10">
              Aucun retour dans cette catégorie.
            </p>
          )}

          {visible.map((feedback) => {
            const Icon = CATEGORY_ICONS[feedback.category];
            const busy = busyId === feedback.id;
            return (
              <article
                key={feedback.id}
                className="bg-ink border border-border-subtle rounded-card p-4"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium ${CATEGORY_CLASSES[feedback.category]}`}
                  >
                    <Icon size={11} />
                    {CATEGORY_LABELS[feedback.category]}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[11px] font-medium ${STATUS_CLASSES[feedback.status]}`}
                  >
                    {STATUS_LABELS[feedback.status]}
                  </span>
                  {feedback.rating != null && (
                    <span className="inline-flex items-center gap-0.5 text-amber text-[11px]">
                      {Array.from({ length: 5 }, (_, index) => (
                        <Star
                          key={index}
                          size={11}
                          fill={index < feedback.rating! ? "currentColor" : "none"}
                          className={index < feedback.rating! ? "" : "text-text-muted"}
                        />
                      ))}
                    </span>
                  )}
                  <span className="ml-auto text-text-muted text-[11px]">
                    {formatDate(feedback.created_at)}
                  </span>
                </div>

                <p className="mt-2 text-text-primary text-sm whitespace-pre-wrap break-words">
                  {feedback.message}
                </p>

                <div className="mt-3 flex items-center justify-between gap-3 flex-wrap">
                  <div className="text-text-secondary text-[11px] flex items-center gap-3 flex-wrap">
                    <span>{feedback.client_name || "Client"}</span>
                    {feedback.client_phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone size={11} />
                        {feedback.client_phone}
                      </span>
                    )}
                    {feedback.app_version && (
                      <span className="text-text-muted">
                        v{feedback.app_version}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {feedback.status === "received" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void advance(feedback, "read")}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-btn border border-border-subtle text-text-secondary text-[11px] hover:text-text-primary hover:border-border-strong transition-colors disabled:opacity-50"
                      >
                        <Eye size={12} />
                        Marquer lu
                      </button>
                    )}
                    {feedback.status !== "resolved" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void advance(feedback, "resolved")}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-btn bg-emerald/15 border border-emerald/30 text-emerald text-[11px] hover:bg-emerald/25 transition-colors disabled:opacity-50"
                      >
                        <Check size={12} />
                        Marquer traité
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
