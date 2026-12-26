// ============================================================
// TONDE DESKTOP — Queue Store (Zustand)
// ============================================================

import { create } from "zustand";
import type { Queue, Ticket, Service, SlotCapacity, SlotClosureReason } from "../types";
import { apiService } from "../services/api/apiService";
import { db } from "../services/database/db";

interface QueueState {
  queues: Queue[];
  services: Service[];
  isLoading: boolean;
  lastUpdated: string | null;
  dataSource: "SERVER" | "CACHE" | "LIVE" | null;
  loadedBranchId: string | null;

  // Actions
  loadQueues: (branchId: string) => Promise<void>;
  updateQueueFromWS: (serviceId: string, tickets: Ticket[], waitingCount: number, slotCapacity?: SlotCapacity | null, isOpen?: boolean, closureReason?: SlotClosureReason | null) => void;
  getQueueByService: (serviceId: string) => Queue | undefined;
  getTotalWaiting: () => number;
  getNextTicket: (serviceIds: string[]) => Ticket | undefined;
  reset: () => void;
}

// Coalesce refreshes per branch without letting one tenant's in-flight request
// suppress or overwrite another branch's data.
const loadPromises = new Map<string, Promise<void>>();
let activeBranchId: string | null = null;

export const useQueueStore = create<QueueState>()((set, get) => ({
  queues: [],
  services: [],
  isLoading: false,
  lastUpdated: null,
  dataSource: null,
  loadedBranchId: null,

  loadQueues: (branchId) => {
    activeBranchId = branchId;
    const pending = loadPromises.get(branchId);
    if (pending) return pending;

    const isCurrentBranch = () => activeBranchId === branchId;
    set((state) => ({
      isLoading: true,
      ...(state.loadedBranchId !== branchId
        ? {
            queues: [],
            services: [],
            lastUpdated: null,
            dataSource: null,
            loadedBranchId: branchId,
          }
        : {}),
    }));

    const loadPromise = Promise.resolve().then(async () => {
      try {
        const [queues, services] = await Promise.all([
          apiService.getQueues(branchId),
          apiService.getServices(branchId),
        ]);
        // Persist to SQLite for offline access
        await Promise.all([
          db.cacheQueues(queues, branchId),
          db.cacheServices(services, branchId),
        ]);
        if (isCurrentBranch()) {
          set({
            queues,
            services,
            isLoading: false,
            lastUpdated: new Date().toISOString(),
            dataSource: "SERVER",
            loadedBranchId: branchId,
          });
        }
      } catch {
        const [cachedQueues, cachedServices, lastUpdated] = await Promise.all([
          db.getCachedQueues(branchId),
          db.getCachedServices(branchId),
          db.getCacheUpdatedAt(branchId),
        ]);
        if (isCurrentBranch()) {
          set({
            queues: cachedQueues,
            services: cachedServices,
            isLoading: false,
            lastUpdated,
            dataSource: "CACHE",
            loadedBranchId: branchId,
          });
        }
      } finally {
        if (isCurrentBranch()) set({ isLoading: false });
        if (loadPromises.get(branchId) === loadPromise) {
          loadPromises.delete(branchId);
        }
      }
    });

    loadPromises.set(branchId, loadPromise);
    return loadPromise;
  },

  updateQueueFromWS: (serviceId, tickets, waitingCount, slotCapacity, isOpen, closureReason) => {
    const { queues, loadedBranchId } = get();
    const updatedQueues = queues.map((q) =>
      q.service_id === serviceId
        ? {
            ...q,
            tickets,
            waiting_count: waitingCount,
            // Capacité pending (Lot B tâche 2) : on écrase seulement si le
            // serveur la fournit ; sinon on conserve la dernière valeur connue.
            ...(slotCapacity !== undefined
              ? { slot_capacity: slotCapacity }
              : {}),
            // Récurrences renforcées (Lot B tâche 3) : idem.
            ...(isOpen !== undefined ? { is_open: isOpen } : {}),
            ...(closureReason !== undefined
              ? { closure_reason: closureReason }
              : {}),
          }
        : q
    );
    set({
      queues: updatedQueues,
      lastUpdated: new Date().toISOString(),
      dataSource: "LIVE",
    });
    if (loadedBranchId) {
      void db.cacheQueues(updatedQueues, loadedBranchId);
    }
  },

  getQueueByService: (serviceId) =>
    get().queues.find((q) => q.service_id === serviceId),

  getTotalWaiting: () =>
    get().queues.reduce((sum, q) => sum + q.waiting_count, 0),

  getNextTicket: (serviceIds) => {
    const { queues } = get();
    const relevant = queues.filter((q) => serviceIds.includes(q.service_id));
    const allWaiting = relevant
      .flatMap((q) => q.tickets)
      .filter((t) => t.status === "WAITING")
      .sort((a, b) => {
        // Priority first (2 = highest), then queue order
        if (b.priority !== a.priority) return b.priority - a.priority;
        // `queue_sequence` est l'ordre de passage calculé par le serveur
        // (migration 013). Il est strictement déterministe, alors que
        // `created_at` ne distingue pas deux tickets créés dans la même
        // milliseconde — le poste pouvait donc annoncer un « prochain » que le
        // serveur n'aurait pas appelé. Repli sur `created_at` si le serveur ne
        // fournit pas encore la séquence.
        if (a.queue_sequence != null && b.queue_sequence != null) {
          return a.queue_sequence - b.queue_sequence;
        }
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      });
    return allWaiting[0];
  },

  reset: () => {
    activeBranchId = null;
    loadPromises.clear();
    set({
      queues: [],
      services: [],
      isLoading: false,
      lastUpdated: null,
      dataSource: null,
      loadedBranchId: null,
    });
  },
}));
