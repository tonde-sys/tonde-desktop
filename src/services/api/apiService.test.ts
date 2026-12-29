import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { API_BASE_URL, API_PREFIX } from "../../config/api";
import {
  ApiError,
  apiService,
  getApiContext,
  httpClient,
  setApiContext,
} from "./apiService";

function mockResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: vi.fn().mockResolvedValue(payload),
  } as unknown as Response;
}

function lastRequestInit(fetchMock: ReturnType<typeof vi.fn>, index = -1): RequestInit {
  const calls = fetchMock.mock.calls;
  const call = index < 0 ? calls[calls.length + index] : calls[index];
  return call[1] as RequestInit;
}

describe("httpClient", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    httpClient.clearToken();
    httpClient.setRefreshHandler(null);
    httpClient.setUnauthorizedHandler(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("déballe l'enveloppe { success, data }", async () => {
    fetchMock.mockResolvedValue(
      mockResponse({ success: true, data: { id: "ticket-1", status: "WAITING" }, message: null })
    );

    const ticket = await httpClient.get<{ id: string }>("/tickets/ticket-1");

    expect(ticket).toEqual({ id: "ticket-1", status: "WAITING" });
  });

  it("tolère une réponse brute sans enveloppe", async () => {
    fetchMock.mockResolvedValue(mockResponse({ id: "ticket-1" }));

    await expect(httpClient.get("/tickets/ticket-1")).resolves.toEqual({ id: "ticket-1" });
  });

  it("retourne telles quelles les réponses d'auth plates (sans data)", async () => {
    fetchMock.mockResolvedValue(
      mockResponse({
        success: true,
        access_token: "access-abc",
        refresh_token: "refresh-abc",
        token_type: "bearer",
        user: { id: "user-1", role: "agent" },
      })
    );

    const auth = await httpClient.post<{ access_token: string; user: { id: string } }>(
      "/auth/login",
      {}
    );

    expect(auth.access_token).toBe("access-abc");
    expect(auth.user.id).toBe("user-1");
  });

  it("rejette une erreur { success:false, error:{ code, message } }", async () => {
    fetchMock.mockResolvedValue(
      mockResponse(
        {
          success: false,
          error: { code: "QUEUE_EMPTY", message: "Aucun ticket en attente" },
        },
        409
      )
    );

    const error = await httpClient
      .post("/tickets/counter/call-next", {})
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(409);
    expect((error as ApiError).code).toBe("QUEUE_EMPTY");
    expect((error as ApiError).message).toBe("Aucun ticket en attente");
  });

  it("rejette une enveloppe success:false avec code et message", async () => {
    fetchMock.mockResolvedValue(
      mockResponse(
        {
          success: false,
          detail: { code: "TICKET_ALREADY_CALLED", message: "Ce ticket est déjà appelé" },
        },
        409
      )
    );

    const error = await httpClient.post("/tickets/ticket-1/call").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    const apiError = error as ApiError;
    expect(apiError.status).toBe(409);
    expect(apiError.code).toBe("TICKET_ALREADY_CALLED");
    expect(apiError.message).toBe("Ce ticket est déjà appelé");
  });

  it("extrait le message d'erreur FastAPI { detail: string }", async () => {
    fetchMock.mockResolvedValue(mockResponse({ detail: "Guichet fermé" }, 400));

    await expect(httpClient.post("/counters/c1/call-next")).rejects.toMatchObject({
      status: 400,
      message: "Guichet fermé",
    });
  });

  it("transforme une panne réseau en ApiError NETWORK (status 0)", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

    const error = await httpClient.get("/branches/b1/queues").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(0);
    expect((error as ApiError).code).toBe("NETWORK");
  });

  it("construit l'URL avec le préfixe REST et joint le token", async () => {
    fetchMock.mockResolvedValue(mockResponse({ success: true, data: [] }));
    httpClient.setToken("token-abc");

    await httpClient.get("/branches/b1/queues");

    expect(fetchMock).toHaveBeenCalledWith(
      `${API_BASE_URL}${API_PREFIX}/branches/b1/queues`,
      expect.objectContaining({ method: "GET" })
    );
    expect(lastRequestInit(fetchMock).headers).toMatchObject({
      Authorization: "Bearer token-abc",
    });
  });

  it("rafraîchit le token une seule fois sur 401 puis rejoue la requête", async () => {
    fetchMock
      .mockResolvedValueOnce(mockResponse({ detail: "Token expiré" }, 401))
      .mockResolvedValueOnce(mockResponse({ success: true, data: { id: "ticket-1" } }));
    const refreshHandler = vi.fn().mockResolvedValue("new-token");
    httpClient.setRefreshHandler(refreshHandler);
    httpClient.setToken("old-token");

    const result = await httpClient.get<{ id: string }>("/tickets/ticket-1");

    expect(result).toEqual({ id: "ticket-1" });
    expect(refreshHandler).toHaveBeenCalledTimes(1);
    expect(lastRequestInit(fetchMock).headers).toMatchObject({
      Authorization: "Bearer new-token",
    });
  });

  it("ne renouvelle le token qu'une fois pour deux 401 simultanés", async () => {
    fetchMock
      .mockResolvedValueOnce(mockResponse({ detail: "Token expiré" }, 401))
      .mockResolvedValueOnce(mockResponse({ detail: "Token expiré" }, 401))
      .mockResolvedValue(mockResponse({ success: true, data: { id: "ok" } }));
    const refreshHandler = vi.fn().mockResolvedValue("new-token");
    httpClient.setRefreshHandler(refreshHandler);
    httpClient.setToken("old-token");

    const [first, second] = await Promise.all([
      httpClient.get<{ id: string }>("/tickets/ticket-1"),
      httpClient.get<{ id: string }>("/branches/b1/queues"),
    ]);

    expect(first).toEqual({ id: "ok" });
    expect(second).toEqual({ id: "ok" });
    expect(refreshHandler).toHaveBeenCalledTimes(1);
  });

  it("ne tente jamais de refresh sur les routes /auth/*", async () => {
    fetchMock.mockResolvedValue(mockResponse({ detail: "Identifiants invalides" }, 401));
    const refreshHandler = vi.fn();
    httpClient.setRefreshHandler(refreshHandler);

    await expect(httpClient.post("/auth/login", {})).rejects.toMatchObject({
      status: 401,
      message: "Identifiants invalides",
    });
    expect(refreshHandler).not.toHaveBeenCalled();
  });

  it("déconnecte quand le refresh échoue", async () => {
    fetchMock.mockResolvedValue(mockResponse({ detail: "Token expiré" }, 401));
    const unauthorizedHandler = vi.fn();
    httpClient.setRefreshHandler(vi.fn().mockResolvedValue(null));
    httpClient.setUnauthorizedHandler(unauthorizedHandler);

    await expect(httpClient.get("/tickets/ticket-1")).rejects.toBeInstanceOf(ApiError);
    expect(unauthorizedHandler).toHaveBeenCalledTimes(1);
  });
});

describe("apiService — contexte staff & cycle de vie ticket", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    setApiContext(null);
    httpClient.clearToken();
  });

  afterEach(() => {
    setApiContext(null);
    vi.unstubAllGlobals();
  });

  it("déduit automatiquement orgId, branchId et counter_id depuis user.memberships au login", async () => {
    fetchMock.mockResolvedValueOnce(
      mockResponse({
        success: true,
        access_token: "access-token",
        refresh_token: "refresh-token",
        user: {
          id: "u-agent-1",
          name: "Agent Guichet",
          email: "agent@banque.bi",
          role: "agent",
          language: "fr",
          is_verified: true,
          org_id: "org-123",
          memberships: [
            {
              employee_id: "emp-1",
              org_id: "org-123",
              branch_id: "branch-456",
              counter_id: "counter-789",
              role: "agent",
              status: "active",
            },
          ],
        },
      })
    );

    const user = await apiService.login({
      email: "agent@banque.bi",
      password: "secret",
    });

    expect(getApiContext()).toEqual({
      orgId: "org-123",
      branchId: "branch-456",
    });
    expect(user.branch_id).toBe("branch-456");
    expect(user.counter_id).toBe("counter-789");
  });

  it("mappe séparément called_at, served_at et closed_at depuis GET /tickets/{id}", async () => {
    fetchMock.mockResolvedValueOnce(
      mockResponse({
        success: true,
        data: {
          id: "t-1",
          number: "A-042",
          status: "serving",
          priority: "priority",
          requested_priority: "vip",
          agency_id: "branch-456",
          service_id: "svc-1",
          created_at: "2026-11-15T08:00:00Z",
          called_at: "2026-11-15T08:05:00Z",
          served_at: "2026-11-15T08:06:15Z",
          done_at: null,
          counter_name: "Guichet 1",
        },
      })
    );

    const ticket = await apiService.getTicket("t-1");

    expect(ticket).toMatchObject({
      id: "t-1",
      number: "A-042",
      status: "PROCESSING",
      priority: 1,
      requested_priority: 2,
      called_at: "2026-11-15T08:05:00Z",
      served_at: "2026-11-15T08:06:15Z",
      closed_at: undefined,
    });
  });

  it("recallTicket poste sur le endpoint de relance et retourne recalls_left", async () => {
    fetchMock.mockResolvedValue(
      mockResponse({ success: true, data: { recalls_left: 1 } })
    );

    await expect(apiService.recallTicket("t-1", "counter-1")).resolves.toEqual({
      recalls_left: 1,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_BASE_URL}${API_PREFIX}/tickets/t-1/recall`,
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "Content-Type": "application/json" }),
      })
    );
  });

  it("startServingTicket appelle POST /tickets/{id}/serving et tolère INVALID_TRANSITION en rejeu", async () => {
    fetchMock
      .mockResolvedValueOnce(mockResponse({ success: true, ticket_id: "t-1" }))
      .mockResolvedValueOnce(
        mockResponse(
          {
            detail: {
              code: "INVALID_TRANSITION",
              message: "Déjà en service",
            },
          },
          400
        )
      );

    await expect(
      apiService.startServingTicket("t-1", "counter-1")
    ).resolves.toBeUndefined();
    await expect(
      apiService.startServingTicket("t-1", "counter-1")
    ).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("couvre markTicketIncomplete, requeueTicket, returnTicketToQueue, closeTicket et decideTicketPriority", async () => {
    fetchMock
      .mockResolvedValueOnce(mockResponse({ success: true, ticket_id: "t-1" }))
      .mockResolvedValueOnce(
        mockResponse({ success: true, ticket_id: "t-1", position: 1 })
      )
      .mockResolvedValueOnce(
        mockResponse({ success: true, ticket_id: "t-2", position: 2 })
      )
      .mockResolvedValueOnce(mockResponse({ success: true, ticket_id: "t-3" }))
      .mockResolvedValueOnce(
        mockResponse({
          success: true,
          ticket_id: "t-4",
          priority: "vip",
          position: 1,
        })
      );

    await expect(
      apiService.markTicketIncomplete("t-1", "counter-1", "Pièce manquante")
    ).resolves.toBeUndefined();
    await expect(apiService.requeueTicket("t-1")).resolves.toBeUndefined();
    // `returnTicketToQueue` renvoie désormais la réponse du serveur : position
    // réelle et `queue_degraded`. C'est ce qui permet d'avertir l'agent quand le
    // ticket est revenu en base mais pas encore dans la file Redis.
    await expect(apiService.returnTicketToQueue("t-2")).resolves.toEqual({
      success: true,
      ticket_id: "t-2",
      position: 2,
    });
    await expect(
      apiService.closeTicket("t-3", "Abandon")
    ).resolves.toBeUndefined();
    await expect(
      apiService.decideTicketPriority("t-4", {
        approve: true,
        priority: "vip",
      })
    ).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("lookupTicket résout un QR token staff vers le détail complet du ticket", async () => {
    fetchMock
      .mockResolvedValueOnce(
        mockResponse({
          success: true,
          data: {
            ticket_id: "t-qr-1",
            number: "B-007",
            status: "incomplete",
            priority: "standard",
            requested_priority: "priority",
            agency_id: "branch-456",
            service_id: "svc-2",
            created_at: "2026-11-15T09:00:00Z",
          },
        })
      )
      .mockResolvedValueOnce(
        mockResponse({
          success: true,
          data: {
            id: "t-qr-1",
            number: "B-007",
            status: "incomplete",
            priority: "standard",
            requested_priority: "priority",
            agency_id: "branch-456",
            service_id: "svc-2",
            created_at: "2026-11-15T09:00:00Z",
            counter_name: null,
          },
        })
      );

    const ticket = await apiService.lookupTicket("qr-uuid-token");

    expect(ticket).toMatchObject({
      id: "t-qr-1",
      number: "B-007",
      status: "INCOMPLETE",
      priority: 0,
      requested_priority: 1,
    });
  });

  it("callNextTicket laisse le serveur arbitrer : aucun service_id dans le corps", async () => {
    setApiContext({ orgId: "org-1", branchId: "branch-1" });
    httpClient.setToken("token-abc");
    fetchMock
      .mockResolvedValueOnce(
        mockResponse({
          success: true,
          ticket_id: "t-9",
          ticket_number: "A-009",
          counter_name: "Guichet 1",
          service_id: "svc-2",
        })
      )
      .mockResolvedValueOnce(
        mockResponse({
          success: true,
          data: {
            id: "t-9",
            number: "A-009",
            status: "called",
            priority: "standard",
            agency_id: "branch-1",
            service_id: "svc-2",
            created_at: "2026-12-14T08:00:00Z",
            called_at: "2026-12-14T08:05:00Z",
            counter_name: "Guichet 1",
          },
        })
      );

    const ticket = await apiService.callNextTicket("counter-1", []);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${API_BASE_URL}${API_PREFIX}/tickets/counter/call-next`);
    const body = JSON.parse(String(init.body));
    expect(body).toEqual({
      agency_id: "branch-1",
      counter_id: "counter-1",
    });
    expect(body.service_id).toBeUndefined();
    expect(ticket.id).toBe("t-9");
    expect(ticket.service_id).toBe("svc-2");
  });

  it("callNextTicket retombe sur l'ancien choix si le backend exige service_id (422)", async () => {
    setApiContext({ orgId: "org-1", branchId: "branch-1" });
    httpClient.setToken("token-abc");
    fetchMock
      // 1. Appel sans service_id : refusé par un backend antérieur à D1.
      .mockResolvedValueOnce(
        mockResponse(
          {
            detail: [
              {
                type: "missing",
                loc: ["body", "service_id"],
                msg: "Field required",
              },
            ],
          },
          422
        )
      )
      // 2. Repli : le poste relit l'affichage de l'agence.
      .mockResolvedValueOnce(
        mockResponse({
          success: true,
          data: {
            branch: { id: "branch-1", name: "Agence", is_open: true },
            counters: [],
            services: [
              {
                id: "svc-1",
                name: "Dépôts",
                ticket_prefix: "A",
                waiting: 2,
                estimated_wait_minutes: 5,
                last_called_number: null,
              },
              {
                id: "svc-2",
                name: "Crédits",
                ticket_prefix: "B",
                waiting: 7,
                estimated_wait_minutes: 10,
                last_called_number: null,
              },
            ],
            generated_at: "2026-12-14T08:00:00Z",
          },
        })
      )
      // 3. Ancien contrat : service_id du service le plus chargé.
      .mockResolvedValueOnce(
        mockResponse({
          success: true,
          ticket_id: "t-10",
          ticket_number: "B-001",
          counter_name: "Guichet 1",
        })
      )
      // 4. Détail du ticket attribué.
      .mockResolvedValueOnce(
        mockResponse({
          success: true,
          data: {
            id: "t-10",
            number: "B-001",
            status: "called",
            priority: "standard",
            agency_id: "branch-1",
            service_id: "svc-2",
            created_at: "2026-12-14T08:00:00Z",
            called_at: "2026-12-14T08:05:00Z",
            counter_name: "Guichet 1",
          },
        })
      );

    const ticket = await apiService.callNextTicket("counter-1", []);

    expect(fetchMock).toHaveBeenCalledTimes(4);
    const [, retryInit] = fetchMock.mock.calls[2] as [string, RequestInit];
    expect(JSON.parse(String(retryInit.body))).toEqual({
      agency_id: "branch-1",
      counter_id: "counter-1",
      service_id: "svc-2",
    });
    expect(ticket.id).toBe("t-10");
  });
});

describe("apiService — réservations staff (lot B)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    setApiContext({ orgId: "org-1", branchId: "branch-1" });
    httpClient.clearToken();
    httpClient.setToken("token-abc");
  });

  afterEach(() => {
    setApiContext(null);
    httpClient.clearToken();
    vi.unstubAllGlobals();
  });

  it("getSlots appelle l'endpoint slots du backend et mappe capacité/disponibilité", async () => {
    fetchMock.mockResolvedValueOnce(
      mockResponse({
        success: true,
        data: [
          {
            id: "slot-1",
            service_id: "svc-1",
            date: "2026-12-29",
            start_time: "09:00",
            end_time: "09:30",
            capacity: 3,
            booked_count: 1,
            is_active: true,
            status: "available",
          },
          {
            id: "slot-2",
            service_id: "svc-1",
            date: "2026-12-29",
            start_time: "10:00",
            end_time: "10:30",
            capacity: 1,
            booked_count: 1,
            is_active: true,
            status: "booked",
          },
          {
            id: "slot-3",
            service_id: "svc-1",
            date: "2026-12-29",
            start_time: "11:00",
            end_time: "11:30",
            capacity: 2,
            booked_count: 0,
            is_active: true,
            status: "closed",
          },
        ],
      })
    );

    const slots = await apiService.getSlots("svc-1", "branch-1");

    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe(
      `${API_BASE_URL}${API_PREFIX}/organizations/org-1/branches/branch-1/slots?service_id=svc-1&date=${new Date().toISOString().slice(0, 10)}`
    );
    expect(slots).toEqual([
      {
        id: "slot-1",
        service_id: "svc-1",
        start: "2026-12-29T09:00:00",
        end: "2026-12-29T09:30:00",
        remaining: 2,
        available: true,
      },
      {
        id: "slot-2",
        service_id: "svc-1",
        start: "2026-12-29T10:00:00",
        end: "2026-12-29T10:30:00",
        remaining: 0,
        available: false,
      },
      {
        id: "slot-3",
        service_id: "svc-1",
        start: "2026-12-29T11:00:00",
        end: "2026-12-29T11:30:00",
        remaining: 2,
        available: false,
      },
    ]);
  });

  it("createStaffBooking appelle l'endpoint bookings du backend avec le contrat customer_*", async () => {
    fetchMock.mockResolvedValueOnce(
      mockResponse({ success: true, data: { id: "booking-1", status: "pending" } }, 201)
    );

    const booking = await apiService.createStaffBooking({
      slot_id: "slot-1",
      service_id: "svc-1",
      contact: { name: "Jean Nkurunziza", phone: "+257 79 000 000", email: "jean@exemple.bi" },
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `${API_BASE_URL}${API_PREFIX}/organizations/org-1/branches/branch-1/bookings/slots/slot-1/bookings?service_id=svc-1`
    );
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers["Idempotency-Key"]).toBeTruthy();
    expect(JSON.parse(String(init.body))).toEqual({
      customer_name: "Jean Nkurunziza",
      customer_phone: "+257 79 000 000",
      customer_email: "jean@exemple.bi",
      notes: null,
    });
    expect(booking).toEqual({ id: "booking-1", status: "pending" });
  });
});
