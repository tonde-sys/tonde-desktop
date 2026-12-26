// ============================================================
// TONDE DESKTOP — Liens légaux publics
// ============================================================

import { openUrl } from "@tauri-apps/plugin-opener";
import { useTranslation } from "react-i18next";
import { API_BASE_URL } from "../../config/api";

const LINKS = [
  { key: "privacy", path: "/legal/privacy" },
  { key: "terms", path: "/legal/terms" },
  { key: "notice", path: "/legal/notice" },
  { key: "licenses", path: "/legal/licenses" },
] as const;

/// URL publique servie par le backend, hors préfixe `/api/v1`.
export function legalUrl(path: string): string {
  return new URL(path, API_BASE_URL).toString();
}

/// Ouvre dans le navigateur du poste, pas dans la webview Tauri.
export async function openExternal(url: string): Promise<void> {
  try {
    await openUrl(url);
  } catch {
    // Aperçu `npm run dev` dans un navigateur : le plugin Tauri n'existe pas.
    if (typeof window !== "undefined") {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }
}

interface LegalLinksProps {
  /// Disposition verticale, utilisée dans le menu de l'en-tête.
  vertical?: boolean;
  className?: string;
}

export function LegalLinks({ vertical = false, className = "" }: LegalLinksProps) {
  const { t } = useTranslation();

  return (
    <nav
      aria-label={t("legal.title")}
      className={
        vertical
          ? `flex flex-col gap-0.5 ${className}`
          : `flex flex-wrap items-center gap-x-3 gap-y-1 ${className}`
      }
    >
      {LINKS.map(({ key, path }) => (
        <button
          key={key}
          type="button"
          onClick={() => void openExternal(legalUrl(path))}
          className="rounded px-1 py-0.5 text-left text-xs text-text-muted underline-offset-2 transition-colors hover:text-violet hover:underline focus:outline-none focus:ring-1 focus:ring-violet"
        >
          {t(`legal.${key}`)}
        </button>
      ))}
    </nav>
  );
}
