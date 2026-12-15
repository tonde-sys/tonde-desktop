// ============================================================
// TONDE DESKTOP — LoginPage
// Connexion agent — panneau de marque courbe + formulaire
// ============================================================

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useTranslation } from "react-i18next";
import { useAuthStore } from "../store/authStore";
import { useOfflineStore } from "../store/offlineStore";
import { API_HOST, IS_MOCK_MODE } from "../config/api";
import { Eye, EyeOff, Lock, LogIn, Mail } from "lucide-react";
import { LegalLinks } from "../components/ui/LegalLinks";
import pkg from "../../package.json";

const loginSchema = z.object({
  email: z.string().email("Email invalide"),
  password: z.string().min(1, "Mot de passe requis"),
});

type LoginForm = z.infer<typeof loginSchema>;

// Champ « pilule » du formulaire, avec icône d'appel à gauche.
const fieldClass =
  "w-full h-[52px] rounded-full bg-obsidian border border-border-subtle pl-14 pr-12 " +
  "text-text-primary text-sm placeholder-text-muted transition-colors " +
  "focus:outline-none focus:border-violet focus:ring-2 focus:ring-violet/20";

export function LoginPage() {
  const { t } = useTranslation();
  const { login, isLoading, isWaking, error, clearError } = useAuthStore();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (data: LoginForm) => {
    clearError();
    await login(data);
  };

  const serverLine = IS_MOCK_MODE
    ? t("auth.mockServer")
    : t("auth.server", { host: API_HOST });

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-midnight">
      {/* ── Panneau de marque : forme courbe, aucun halo ── */}
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <svg
          className="h-full w-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient
              id="tonde-brand-panel"
              x1="0%"
              y1="0%"
              x2="100%"
              y2="100%"
            >
              <stop offset="0%" stopColor="#6C47FF" />
              <stop offset="55%" stopColor="#4A2AC4" />
              <stop offset="100%" stopColor="#251466" />
            </linearGradient>
          </defs>
          <path
            d="M0 0 H52 C58 26 44 74 30 100 H0 Z"
            fill="url(#tonde-brand-panel)"
          />
        </svg>
      </div>

      {/* ── Colonne de marque ── */}
      <div className="relative z-10 hidden h-full w-[46%] flex-col justify-center pl-16 pr-10 lg:flex">
        {/* Le logo est affiché tel quel : ni rayon imposé, ni ombre colorée. */}
        <img
          src="/logo/tonde-logo.png"
          alt={t("app.name")}
          className="h-32 w-32"
          draggable={false}
        />
        <h1 className="mt-8 font-mono text-4xl font-bold tracking-[0.3em] text-white">
          TONDE
        </h1>
        <p className="mt-3 max-w-[260px] text-sm leading-relaxed text-white/70">
          {t("app.tagline")}
        </p>

        {/* Info technique ancrée en bas du panneau, comme dans la référence */}
        <div className="absolute bottom-10 left-16 text-xs leading-relaxed text-white/45">
          <span className="block">v{pkg.version}</span>
          <span className="block">{serverLine}</span>
        </div>
      </div>
      {/* ── Formulaire ── */}
      <div className="relative z-10 ml-auto flex h-full w-full items-center justify-center px-8 lg:w-[52%]">
        <div className="w-full max-w-[400px]">
          <h2 className="mb-10 text-center text-3xl font-bold tracking-tight text-text-primary">
            {t("auth.login")}
          </h2>

          {/* Erreur globale */}
          {error && (
            <div className="mb-5 rounded-2xl border border-rose/30 bg-rose/10 px-5 py-3 text-sm text-rose">
              {error}
            </div>
          )}

          {/* Poste sans Internet : la connexion reprendra seule */}
          {!isOnline && (
            <div className="mb-5 rounded-2xl border border-amber/30 bg-amber/10 px-5 py-3 text-sm text-amber">
              {t("auth.offlineNotice")}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
            {/* Email */}
            <div>
              <div className="relative">
                <Mail
                  size={18}
                  className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-text-muted"
                />
                <input
                  {...register("email")}
                  type="email"
                  autoComplete="email"
                  aria-label={t("auth.email")}
                  className={fieldClass}
                  placeholder={t("auth.email")}
                />
              </div>
              {errors.email && (
                <span className="mt-1.5 block pl-5 text-xs text-rose">
                  {errors.email.message}
                </span>
              )}
            </div>

            {/* Mot de passe */}
            <div>
              <div className="relative">
                <Lock
                  size={18}
                  className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-text-muted"
                />
                <input
                  {...register("password")}
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  aria-label={t("auth.password")}
                  className={fieldClass}
                  placeholder={t("auth.password")}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={t("auth.password")}
                  className="absolute right-5 top-1/2 -translate-y-1/2 text-text-muted transition-colors hover:text-text-secondary"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {errors.password && (
                <span className="mt-1.5 block pl-5 text-xs text-rose">
                  {errors.password.message}
                </span>
              )}
            </div>

            {/* Soumission */}
            <button
              type="submit"
              disabled={isLoading}
              className="mx-auto mt-6 flex h-[52px] min-w-[220px] items-center justify-center gap-2
                rounded-full bg-violet px-10 text-sm font-semibold text-white
                transition-all duration-200 hover:bg-violet/90 active:scale-[0.98]
                focus:outline-none focus:ring-2 focus:ring-violet/50
                disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLoading ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  {isWaking ? t("auth.wakingServer") : t("auth.loggingIn")}
                </>
              ) : (
                <>
                  <LogIn size={16} />
                  {t("auth.loginButton")}
                </>
              )}
            </button>
          </form>

          {/* Sur petit écran, la colonne de marque disparaît : l'info technique revient ici */}
          <p className="mt-10 text-center text-xs leading-relaxed text-text-muted lg:hidden">
            v{pkg.version} · {serverLine}
          </p>

          {/* Pages légales publiques : accessibles avant même la connexion. */}
          <div className="mt-6 border-t border-border-subtle pt-4 text-center">
            <p className="mb-2 text-[11px] uppercase tracking-wider text-text-muted">
              {t("legal.title")}
            </p>
            <LegalLinks className="justify-center" />
          </div>
        </div>
      </div>
    </div>
  );
}
