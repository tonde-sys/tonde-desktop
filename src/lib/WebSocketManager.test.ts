import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../config/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../config/api")>();
  return { ...actual, IS_MOCK_MODE: false };
});

import { useQueueStore } from "../store/queueStore";
import { useCounterStore } from "../store/counterStore";
import { useTicketStore } from "../store/ticketStore";
import { wsManager } from "./WebSocketManager";

class MockWebSocket {
  static OPEN = 1;
  static CONNECTING = 0;
  static instances: MockWebSocket[] = [];

  readyState = MockWebSocket.CONNECTING;

  constructor() {
    MockWebSocket.instances.push(this);
  }
  onopen: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  send = vi.fn();
  close = vi.fn(() => {
    this.serverClose(1000);
  });

  serverClose(code: number) {
    this.readyState = 3;
    this.onclose?.({ code } as CloseEvent);
  }

  open() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.();
  }

  receive(data: unknown) {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent);
  }
}

describe("WebSocketManager counter queue events", () => {
  let socket: MockWebSocket;
  let loadQueues: ReturnType<typeof vi.spyOn>;
  let loadMyCounter: ReturnType<typeof vi.spyOn>;
  let loadHeldTickets: ReturnType<typeof vi.spyOn>;
  let applyCounterEvent: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    MockWebSocket.instances = [];
    vi.stubGlobal("WebSocket", MockWebSocket);
    loadQueues = vi.spyOn(useQueueStore.getState(), "loadQueues").mockResolvedValue();
    loadMyCounter = vi.spyOn(useCounterStore.getState(), "loadMyCounter").mockResolvedValue();
    loadHeldTickets = vi.spyOn(useTicketStore.getState(), "loadHeldTickets").mockResolvedValue();
    applyCounterEvent = vi
      .spyOn(useTicketStore.getState(), "applyCounterEvent")
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    wsManager.disconnect();
    loadQueues.mockRestore();
    loadMyCounter.mockRestore();
    loadHeldTickets.mockRestore();
    applyCounterEvent.mockRestore();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("refreshes queues when counter_queue_changed arrives", async () => {
    wsManager.connect("counter-1", "token-1", "branch-1");
    socket = MockWebSocket.instances[0];
    socket.open();

    await vi.waitFor(() => expect(loadQueues).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    socket.receive({
      type: "counter_queue_changed",
      agency_id: "branch-1",
      service_id: "service-1",
      reason: "ticket_recalled",
      ticket_number: "A-001",
      status: "CALLED",
      counter_id: "counter-1",
      counter_name: "Guichet 1",
    });

    await vi.waitFor(() => expect(loadQueues).toHaveBeenCalledTimes(2));
    expect(loadQueues).toHaveBeenLastCalledWith("branch-1");
  });

  it("keeps the held tickets panel in sync with the server", async () => {
    // Le client reprend sa place depuis son téléphone : tous les guichets
    // de l'agence doivent le voir quitter le panneau « En suspens ».
    wsManager.connect("counter-1", "token-1", "branch-1");
    socket = MockWebSocket.instances[0];
    socket.open();

    await vi.waitFor(() => expect(loadHeldTickets).toHaveBeenCalledTimes(1));
    socket.receive({
      type: "counter_queue_changed",
      agency_id: "branch-1",
      service_id: "service-1",
      reason: "ticket_returned",
      ticket_number: "A-004",
      status: "waiting",
      counter_id: null,
      counter_name: null,
    });

    await vi.waitFor(() => expect(loadHeldTickets).toHaveBeenCalledTimes(2));
    expect(loadHeldTickets).toHaveBeenLastCalledWith("branch-1");
    expect(applyCounterEvent).toHaveBeenCalledWith(
      expect.objectContaining({ reason: "ticket_returned", ticket_number: "A-004" })
    );
  });

  it("refreshes the local counter when its status changes", async () => {
    wsManager.connect("counter-1", "token-1", "branch-1");
    socket = MockWebSocket.instances[0];
    socket.open();

    await vi.waitFor(() => expect(loadQueues).toHaveBeenCalledTimes(1));
    socket.receive({
      type: "counter_pause",
      agency_id: "branch-1",
      counter_id: "counter-1",
      counter_name: "Guichet 1",
      paused_until: "2026-12-08T22:30:00Z",
    });

    await vi.waitFor(() => expect(loadMyCounter).toHaveBeenCalledWith("counter-1"));
    await vi.waitFor(() => expect(loadQueues).toHaveBeenCalledTimes(2));
  });

  it("reconnects after an unexpected clean server close", async () => {
    vi.useFakeTimers();
    wsManager.connect("counter-1", "token-1", "branch-1");
    socket = MockWebSocket.instances[0];
    socket.open();
    socket.serverClose(1000);

    await vi.advanceTimersByTimeAsync(2500);

    expect(MockWebSocket.instances).toHaveLength(2);
  });
});
