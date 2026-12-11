import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Ticket } from "../types";
import { ApiError, apiService } from "../services/api/apiService";
import { useOfflineStore } from "./offlineStore";
import { useAppStore } from "./app.store";
import { useTicketStore } from "./ticketStore";

vi.mock("../services/database/db", () => ({
  db: {
    upsertTicket: vi.fn().mockResolvedValue(undefined),
    getTicketsByStatus: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock("../utils/sound", () => ({
  playAlertSound: vi.fn(),
  playCallSound: vi.fn(),
}));

vi.mock("../services/api/apiService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/api/apiService")>();
  return {
    ...actual,
    apiService: {
      ...actual.apiService,
      getHeldTickets: vi.fn(),
      getTicket: vi.fn(),
      returnTicketToQueue: vi.fn(),
      getQueues: vi.fn().mockResolvedValue([]),
      getServices: vi.fn().mockResolvedValue([]),
    },
  };
});

const absent: Ticket = {
  id: "ticket-4",
  number: "A-004",
  status: "ABSENT",
  priority: 0,
  service_id: "service-1",
  branch_id: "branch-1",
  created_at: new Date().toISOString(),
  recovery_expires_at: new Date(Date.now() + 20 * 60_000).toISOString(),
  recovery_allowed: true,
};

const heldMock = vi.mocked(apiService.getHeldTickets);
const getTicketMock = vi.mocked(apiService.getTicket);
const returnMock = vi.mocked(apiService.returnTicketToQueue);

function titles(): string[] {
  return useAppStore.getState().notifications.map((n) => n.title);
}

describe("panneau « En suspens » partagé par tous les guichets", () => {
  beforeEach(() => {
    heldMock.mockReset();
    getTicketMock.mockReset();
    returnMock.mockReset();
    useTicketStore.setState({
      currentTicket: null,
      processingStartedAt: null,
      heldTickets: [],
      isLoading: false,
      error: null,
    });
    useOfflineStore.setState({ isOnline: true });
    useAppStore.setState({ notifications: [] });
  });

  it("affiche la liste du serveur, y compris les absents d'un collègue", async () => {
    heldMock.mockResolvedValue([absent]);

    await useTicketStore.getState().loadHeldTickets("branch-1");

    expect(useTicketStore.getState().heldTickets.map((t) => t.number)).toEqual(["A-004"]);
    expect(heldMock).toHaveBeenCalledWith("branch-1");
  });

  it("le client reprend depuis son téléphone : le guichet le voit et est prévenu", async () => {
    useTicketStore.setState({ heldTickets: [absent] });
    heldMock.mockResolvedValue([]);
    getTicketMock.mockResolvedValue({ ...absent, status: "WAITING" });

    useTicketStore.getState().applyCounterEvent({
      reason: "ticket_returned",
      status: "waiting",
      ticket_number: "A-004",
    });
    await useTicketStore.getState().loadHeldTickets("branch-1");

    expect(useTicketStore.getState().heldTickets).toEqual([]);
    expect(titles()).toContain("Le client A-004 a repris sa place");
  });

  it("remettre en file un ticket déjà revenu n'est pas une erreur", async () => {
    useTicketStore.setState({ heldTickets: [absent] });
    returnMock.mockRejectedValue(
      new ApiError("Transition interdite : waiting → waiting", 400, "INVALID_TRANSITION")
    );
    getTicketMock.mockResolvedValue({ ...absent, status: "WAITING" });

    const ok = await useTicketStore.getState().returnToQueue(absent);

    expect(ok).toBe(true);
    expect(useTicketStore.getState().heldTickets).toEqual([]);
    expect(titles()).toContain("Ticket A-004 déjà revenu en file");
    expect(useAppStore.getState().notifications.some((n) => n.type === "error")).toBe(false);
  });

  it("sa propre remise en file n'est pas annoncée comme une reprise du client", async () => {
    useTicketStore.setState({ heldTickets: [absent] });
    returnMock.mockResolvedValue({ position: 3, queue_degraded: false });
    heldMock.mockResolvedValue([]);

    await useTicketStore.getState().returnToQueue(absent);
    useTicketStore.getState().applyCounterEvent({
      reason: "ticket_returned",
      status: "waiting",
      ticket_number: "A-004",
    });
    await useTicketStore.getState().loadHeldTickets("branch-1");

    expect(titles()).toContain("Ticket A-004 remis en file");
    expect(titles()).not.toContain("Le client A-004 a repris sa place");
  });

  it("absence automatique du ticket affiché : il passe dans le panneau", () => {
    useTicketStore.setState({
      currentTicket: { ...absent, status: "CALLED", called_at: new Date().toISOString() },
    });

    useTicketStore.getState().applyCounterEvent({
      reason: "absent",
      status: "absent",
      ticket_number: "A-004",
    });

    const state = useTicketStore.getState();
    expect(state.currentTicket).toBeNull();
    expect(state.heldTickets.map((t) => [t.number, t.status])).toEqual([["A-004", "ABSENT"]]);
    expect(titles()).toContain("Ticket A-004 passé absent");
  });

  it("hors ligne : la dernière liste connue reste affichée", async () => {
    useTicketStore.setState({ heldTickets: [absent] });
    useOfflineStore.setState({ isOnline: false });

    await useTicketStore.getState().loadHeldTickets("branch-1");

    expect(heldMock).not.toHaveBeenCalled();
    expect(useTicketStore.getState().heldTickets).toEqual([absent]);
  });
});
