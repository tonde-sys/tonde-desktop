// ============================================================
// TONDE DESKTOP — StaffBookingModal
// Réservation effectuée par l'agent pour un visiteur sans compte TONDE.
// Flux : choix service → choix créneau → formulaire contact → confirmation
// Lot B tâche 5 — origin: "staff_created"
// ============================================================

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useTranslation } from "react-i18next";
import { CalendarClock, ChevronLeft, Loader2, User, X } from "lucide-react";
import { useAppStore } from "../../store/app.store";
import { useQueueStore } from "../../store/queueStore";
import { useAuthStore } from "../../store/authStore";
import { apiService, type SlotItem } from "../../services/api/apiService";
import type { ContactInfo } from "../../types";
import { formatInBranchTz } from "../../utils/timezone";

// ---- Validation Zod ----
const contactSchema = z
  .object({
    name: z.string().min(2, "Le nom est requis (2 caractères min.)"),
    phone: z.string().optional(),
    email: z.string().email("E-mail invalide").optional().or(z.literal("")),
  })
  .refine((data) => (data.phone?.trim() ?? "") || (data.email?.trim() ?? ""), {
    message: "Un numéro de téléphone ou une adresse e-mail est requis",
    path: ["phone"],
  });

type ContactForm = z.infer<typeof contactSchema>;

// ---- Étapes ----
type Step = "service" | "slot" | "contact" | "confirm";

export function StaffBookingModal() {
  const isOpen = useAppStore((s) => s.isStaffBookingModalOpen);
  if (!isOpen) return null;
  return <StaffBookingDialog />;
}

function StaffBookingDialog() {
  const { t } = useTranslation();
  const close = useAppStore((s) => s.closeStaffBookingModal);
  const services = useQueueStore((s) => s.services);
  const branchId = useAuthStore((s) => s.user?.branch_id ?? "");
  const branchTz = useAuthStore((s) => s.user?.branch_timezone ?? null);

  const [step, setStep] = useState<Step>("service");
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);
  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<SlotItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmedBookingId, setConfirmedBookingId] = useState<string | null>(null);
  const [pendingContact, setPendingContact] = useState<ContactInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<ContactForm>({ resolver: zodResolver(contactSchema) });

  // Fermeture au clavier
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); close(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  // Chargement des créneaux quand on choisit un service
  const handleSelectService = async (serviceId: string) => {
    setSelectedServiceId(serviceId);
    setSlots([]);
    setError(null);
    setSlotsLoading(true);
    setStep("slot");
    try {
      const data = await apiService.getSlots(serviceId, branchId);
      setSlots(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.generic"));
    } finally {
      setSlotsLoading(false);
    }
  };

  const handleSelectSlot = (slot: SlotItem) => {
    if (!slot.available) return;
    setSelectedSlot(slot);
    setStep("contact");
    setError(null);
  };

  const handleContactSubmit = (data: ContactForm) => {
    setPendingContact({
      name: data.name,
      phone: data.phone?.trim() || undefined,
      email: data.email?.trim() || undefined,
    });
    setStep("confirm");
    setError(null);
  };

  const handleConfirm = async () => {
    if (!selectedSlot || !selectedServiceId || !pendingContact) return;
    setSubmitting(true);
    setError(null);
    try {
      const booking = await apiService.createStaffBooking({
        slot_id: selectedSlot.id,
        service_id: selectedServiceId,
        contact: pendingContact,
      });
      setConfirmedBookingId(booking.id);
      setStep("confirm");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.generic"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setStep("service");
    setSelectedServiceId(null);
    setSelectedSlot(null);
    setSlots([]);
    setConfirmedBookingId(null);
    setPendingContact(null);
    setError(null);
    reset();
  };

  const selectedService = services.find((s) => s.id === selectedServiceId);

  const formatSlotTime = (iso: string) => {
    // Créneaux backend : date + heure locales de l'agence ("2026-12-29T09:00:00"),
    // déjà dans le fuseau de l'agence — on affiche l'heure telle quelle.
    if (
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(iso) &&
      !/(Z|[+-]\d{2}:?\d{2})$/.test(iso)
    ) {
      return iso.slice(11, 16);
    }
    return (
      formatInBranchTz(iso, branchTz) ||
      new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-midnight/80 backdrop-blur-sm animate-fade-in"
      onClick={close}
    >
      <div
        className="card w-full max-w-lg mx-4 shadow-2xl"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        {/* En-tête */}
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-3">
            <CalendarClock size={20} className="text-cyan" />
            <div>
              <h2 className="text-text-primary font-semibold text-lg">
                {t("staffBooking.title")}
              </h2>
              <p className="text-text-secondary text-sm mt-0.5">
                {t("staffBooking.subtitle")}
              </p>
            </div>
          </div>
          <button onClick={close} className="text-text-muted hover:text-text-secondary transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Fil d'Ariane */}
        <div className="flex items-center gap-1 mb-5 text-xs text-text-muted">
          {(["service", "slot", "contact", "confirm"] as Step[]).map((s, i) => (
            <span key={s} className="flex items-center gap-1">
              {i > 0 && <span>›</span>}
              <span className={step === s ? "text-cyan font-medium" : ""}>
                {t(`staffBooking.steps.${s}`)}
              </span>
            </span>
          ))}
        </div>

        {/* Erreur globale */}
        {error && (
          <div className="mb-3 px-3 py-2 rounded-btn bg-rose/10 border border-rose/30 text-rose text-sm">
            {error}
          </div>
        )}

        {/* Étape 1 — Choix du service */}
        {step === "service" && (
          <div className="flex flex-col gap-2 max-h-72 overflow-y-auto">
            {services.filter((s) => s.is_active !== false).map((service) => (
              <button
                key={service.id}
                onClick={() => void handleSelectService(service.id)}
                className="flex items-center justify-between rounded-btn px-4 py-3 border
                  border-border-subtle bg-obsidian hover:border-violet/50 text-left transition-colors"
              >
                <span className="text-text-primary text-sm font-medium">{service.name}</span>
                <span className="text-text-muted font-mono text-xs">{service.code}</span>
              </button>
            ))}
            {services.length === 0 && (
              <p className="text-text-muted text-sm text-center py-6">{t("staffBooking.noService")}</p>
            )}
          </div>
        )}

        {/* Étape 2 — Choix du créneau */}
        {step === "slot" && (
          <div>
            <button
              onClick={() => setStep("service")}
              className="flex items-center gap-1 text-xs text-text-muted hover:text-cyan mb-3 transition-colors"
            >
              <ChevronLeft size={13} /> {t("staffBooking.back")}
            </button>
            <p className="text-text-secondary text-sm mb-3">
              {t("staffBooking.pickSlot", { service: selectedService?.name ?? "" })}
            </p>
            {slotsLoading ? (
              <div className="flex justify-center py-6">
                <Loader2 size={22} className="text-violet animate-spin" />
              </div>
            ) : slots.length === 0 ? (
              <p className="text-text-muted text-sm text-center py-6">{t("staffBooking.noSlot")}</p>
            ) : (
              <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
                {slots.map((slot) => (
                  <button
                    key={slot.id}
                    onClick={() => handleSelectSlot(slot)}
                    disabled={!slot.available}
                    className={`flex items-center justify-between rounded-btn px-4 py-3 border text-left transition-colors
                      ${slot.available
                        ? "border-border-subtle bg-obsidian hover:border-violet/50"
                        : "border-border-subtle bg-obsidian/40 opacity-50 cursor-not-allowed"
                      }`}
                  >
                    <span className="text-text-primary text-sm font-mono">
                      {formatSlotTime(slot.start)} – {formatSlotTime(slot.end)}
                    </span>
                    <span className={`text-xs font-medium ${slot.available ? "text-cyan" : "text-rose"}`}>
                      {slot.available
                        ? t("staffBooking.placesLeft", { count: slot.remaining })
                        : t("staffBooking.slotFull")}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Étape 3 — Formulaire contact */}
        {step === "contact" && (
          <form onSubmit={handleSubmit(handleContactSubmit)} className="flex flex-col gap-4">
            <button
              type="button"
              onClick={() => setStep("slot")}
              className="flex items-center gap-1 text-xs text-text-muted hover:text-cyan transition-colors self-start"
            >
              <ChevronLeft size={13} /> {t("staffBooking.back")}
            </button>
            <p className="text-text-secondary text-sm -mt-1">
              {t("staffBooking.contactHint")}
            </p>

            <div className="flex flex-col gap-1.5">
              <label className="text-text-secondary text-sm flex items-center gap-1">
                <User size={12} /> {t("staffBooking.contact.name")} *
              </label>
              <input
                {...register("name")}
                className="bg-obsidian border border-border-subtle rounded-btn px-4 py-2.5
                  text-text-primary text-sm placeholder-text-muted focus:outline-none
                  focus:border-violet transition-colors"
                placeholder={t("staffBooking.contact.namePlaceholder")}
                autoFocus
              />
              {errors.name && <p className="text-rose text-xs">{errors.name.message}</p>}
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-text-secondary text-sm">{t("staffBooking.contact.phone")}</label>
              <input
                {...register("phone")}
                type="tel"
                className="bg-obsidian border border-border-subtle rounded-btn px-4 py-2.5
                  text-text-primary text-sm placeholder-text-muted focus:outline-none
                  focus:border-violet transition-colors"
                placeholder="+257 79 000 000"
              />
              {errors.phone && <p className="text-rose text-xs">{errors.phone.message}</p>}
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-text-secondary text-sm">{t("staffBooking.contact.email")}</label>
              <input
                {...register("email")}
                type="email"
                className="bg-obsidian border border-border-subtle rounded-btn px-4 py-2.5
                  text-text-primary text-sm placeholder-text-muted focus:outline-none
                  focus:border-violet transition-colors"
                placeholder="visiteur@exemple.com"
              />
              {errors.email && <p className="text-rose text-xs">{errors.email.message}</p>}
            </div>

            <div className="flex gap-2 mt-1">
              <button type="submit" className="btn-primary flex-1">
                {t("staffBooking.next")}
              </button>
            </div>
          </form>
        )}

        {/* Étape 4 — Confirmation / Résultat */}
        {step === "confirm" && (
          <div className="flex flex-col gap-4">
            {confirmedBookingId ? (
              /* Succès */
              <div className="text-center py-4">
                <div className="w-12 h-12 rounded-full bg-cyan/15 border border-cyan/40
                  flex items-center justify-center mx-auto mb-3">
                  <CalendarClock size={22} className="text-cyan" />
                </div>
                <p className="text-text-primary font-semibold text-base">
                  {t("staffBooking.success")}
                </p>
                <p className="text-text-secondary text-sm mt-1">
                  {selectedService?.name}
                  {selectedSlot
                    ? ` · ${formatSlotTime(selectedSlot.start)} – ${formatSlotTime(selectedSlot.end)}`
                    : ""}
                </p>
                <p className="text-text-muted text-xs mt-2 font-mono">{confirmedBookingId}</p>
                <div className="flex gap-2 mt-5 justify-center">
                  <button onClick={handleReset} className="btn-ghost border border-border-subtle">
                    {t("staffBooking.newBooking")}
                  </button>
                  <button onClick={close} className="btn-primary">
                    {t("common.close")}
                  </button>
                </div>
              </div>
            ) : (
              /* Récapitulatif avant envoi */
              <div>
                <button
                  onClick={() => setStep("contact")}
                  className="flex items-center gap-1 text-xs text-text-muted hover:text-cyan mb-3 transition-colors"
                >
                  <ChevronLeft size={13} /> {t("staffBooking.back")}
                </button>
                <div className="rounded-card border border-border-subtle bg-obsidian p-4 flex flex-col gap-2 text-sm mb-4">
                  <div className="flex justify-between">
                    <span className="text-text-secondary">{t("staffBooking.recap.service")}</span>
                    <span className="text-text-primary font-medium">{selectedService?.name}</span>
                  </div>
                  {selectedSlot && (
                    <div className="flex justify-between">
                      <span className="text-text-secondary">{t("staffBooking.recap.slot")}</span>
                      <span className="text-text-primary font-mono text-xs">
                        {formatSlotTime(selectedSlot.start)} – {formatSlotTime(selectedSlot.end)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-text-secondary">{t("staffBooking.recap.origin")}</span>
                    <span className="text-cyan text-xs font-medium">staff_created</span>
                  </div>
                </div>
                <button
                  onClick={() => void handleConfirm()}
                  disabled={submitting}
                  className="btn-primary w-full flex items-center justify-center gap-2"
                >
                  {submitting && <Loader2 size={16} className="animate-spin" />}
                  {t("staffBooking.confirm")}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Pied de dialogue */}
        {step !== "confirm" && (
          <div className="mt-5 flex justify-end">
            <button onClick={close} className="btn-ghost text-sm">
              {t("common.cancel")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
