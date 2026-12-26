// ============================================================
// TONDE DESKTOP — Timezone utilities (Lot B tâche 6)
//
// Les calculs de créneaux et rappels respectent le fuseau de l'agence,
// pas un fuseau unique ou UTC brut. Le poste ne connaît le fuseau que
// s'il lui est communiqué par le serveur (Branch.timezone).
//
// Principe : ne jamais afficher un horaire sans savoir dans quel fuseau
// il est exprimé. Si le fuseau est inconnu, repli sur le fuseau local
// du poste (comportement actuel — rétrocompatible).
// ============================================================

/**
 * Formate une date ISO dans le fuseau de l'agence.
 *
 * @param iso      - Date ISO 8601 (ex. "2026-12-26T09:00:00Z")
 * @param timezone - Fuseau IANA de l'agence (ex. "Africa/Bujumbura").
 *                   Si absent ou invalide, repli sur le fuseau local.
 * @param options  - Options `Intl.DateTimeFormatOptions` (défaut : heure HH:MM)
 */
export function formatInBranchTz(
  iso: string,
  timezone?: string | null,
  options: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" }
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  const tz = resolveTz(timezone);
  try {
    return new Intl.DateTimeFormat("fr-BI", { ...options, timeZone: tz }).format(
      date
    );
  } catch {
    // Fuseau invalide ou non supporté par le moteur JS : repli local.
    return new Intl.DateTimeFormat("fr-BI", options).format(date);
  }
}

/**
 * Formate une date ISO en date + heure lisibles dans le fuseau de l'agence.
 * Ex. "26 déc. 2026, 09:00"
 */
export function formatDateTimeInBranchTz(
  iso: string,
  timezone?: string | null
): string {
  return formatInBranchTz(iso, timezone, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Retourne le décalage UTC de l'agence sous forme lisible.
 * Ex. "UTC+2" pour "Africa/Bujumbura"
 */
export function branchTzLabel(timezone?: string | null): string {
  const tz = resolveTz(timezone);
  try {
    const offset = new Intl.DateTimeFormat("en", {
      timeZone: tz,
      timeZoneName: "shortOffset",
    })
      .formatToParts(new Date())
      .find((p) => p.type === "timeZoneName")?.value;
    return offset ?? tz;
  } catch {
    return tz;
  }
}

/**
 * Vérifie si un fuseau IANA est valide côté client.
 */
export function isValidTz(timezone: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

/** Résout le fuseau : valide le candidat, repli sur le fuseau local. */
function resolveTz(timezone?: string | null): string {
  if (timezone && isValidTz(timezone)) return timezone;
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
