import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../../lib/i18n";
import { apiService } from "../../services/api/apiService";
import { useAppStore } from "../../store/app.store";
import { useAuthStore } from "../../store/authStore";
import { useQueueStore } from "../../store/queueStore";
import { StaffBookingModal } from "./StaffBookingModal";

const SLOT = {
  id: "slot-1",
  service_id: "svc-1",
  start: "2026-12-29T09:00:00",
  end: "2026-12-29T09:30:00",
  remaining: 3,
  available: true,
};

describe("StaffBookingModal", () => {
  beforeEach(() => {
    useAppStore.setState({ isStaffBookingModalOpen: true });
    useQueueStore.setState({
      services: [
        {
          id: "svc-1",
          name: "Dépôts & Retraits",
          code: "DEP",
          branch_id: "branch-1",
          is_active: true,
        },
      ],
    });
    useAuthStore.setState({
      user: {
        id: "agent-1",
        name: "Agent Guichet",
        email: "agent@banque.bi",
        role: "Agent",
        branch_id: "branch-1",
        branch_name: "Agence Principale",
        token: "token-abc",
        token_expires_at: "2099-01-01T00:00:00Z",
        branch_timezone: "Africa/Bujumbura",
      },
    });
  });

  afterEach(() => {
    useAppStore.setState({ isStaffBookingModalOpen: false });
    vi.restoreAllMocks();
  });

  it("enchaîne service → créneau → contact → confirmation et crée la réservation", async () => {
    const getSlots = vi.spyOn(apiService, "getSlots").mockResolvedValue([SLOT]);
    const createStaffBooking = vi
      .spyOn(apiService, "createStaffBooking")
      .mockResolvedValue({ id: "booking-1", status: "pending" });

    render(<StaffBookingModal />);

    await userEvent.click(screen.getByRole("button", { name: /Dépôts & Retraits/ }));
    expect(getSlots).toHaveBeenCalledWith("svc-1", "branch-1");

    await userEvent.click(await screen.findByRole("button", { name: /09:00/ }));
    await userEvent.type(screen.getByPlaceholderText("Prénom NOM"), "Jean Nkurunziza");
    await userEvent.type(screen.getByPlaceholderText("+257 79 000 000"), "+257 79 000 000");
    await userEvent.click(screen.getByRole("button", { name: "Suivant" }));

    // Récapitulatif : le contact saisi est conservé entre les étapes.
    const confirmButton = screen.getByRole("button", { name: "Confirmer la réservation" });
    expect(confirmButton).toBeInTheDocument();
    await userEvent.click(confirmButton);

    await waitFor(() => expect(createStaffBooking).toHaveBeenCalledTimes(1));
    expect(createStaffBooking).toHaveBeenCalledWith({
      slot_id: "slot-1",
      service_id: "svc-1",
      contact: { name: "Jean Nkurunziza", phone: "+257 79 000 000", email: undefined },
    });
    expect(await screen.findByText("Réservation enregistrée")).toBeInTheDocument();
    expect(screen.getByText("booking-1")).toBeInTheDocument();
  });

  it("affiche l'erreur du serveur et permet de réessayer sans perdre le contact", async () => {
    vi.spyOn(apiService, "getSlots").mockResolvedValue([SLOT]);
    const createStaffBooking = vi
      .spyOn(apiService, "createStaffBooking")
      .mockRejectedValueOnce(new Error("Créneau déjà réservé"))
      .mockResolvedValueOnce({ id: "booking-2", status: "pending" });

    render(<StaffBookingModal />);

    await userEvent.click(screen.getByRole("button", { name: /Dépôts & Retraits/ }));
    await userEvent.click(await screen.findByRole("button", { name: /09:00/ }));
    await userEvent.type(screen.getByPlaceholderText("Prénom NOM"), "Jean Nkurunziza");
    await userEvent.type(screen.getByPlaceholderText("+257 79 000 000"), "+257 79 000 000");
    await userEvent.click(screen.getByRole("button", { name: "Suivant" }));

    await userEvent.click(screen.getByRole("button", { name: "Confirmer la réservation" }));
    expect(await screen.findByText("Créneau déjà réservé")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Confirmer la réservation" }));
    await waitFor(() => expect(createStaffBooking).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Réservation enregistrée")).toBeInTheDocument();
  });
});
