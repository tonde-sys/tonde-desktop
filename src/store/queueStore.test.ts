import { afterEach, describe, expect, it, vi } from "vitest";
import type { Queue } from "../types";
import { apiService } from "../services/api/apiService";
import { db } from "../services/database/db";
import { useQueueStore } from "./queueStore";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function queue(serviceId: string): Queue {
  return {
    service_id: serviceId,
    service_name: serviceId,
    waiting_count: 0,
    called_count: 0,
    tickets: [],
  };
}

describe("queue cache", () => {
  afterEach(() => {
    useQueueStore.getState().reset();
    vi.restoreAllMocks();
  });

  it("does not let a late response from another branch replace the active branch", async () => {
    const branchA = deferred<Queue[]>();
    const branchB = deferred<Queue[]>();
    vi.spyOn(apiService, "getQueues").mockImplementation((branchId) =>
      branchId === "branch-a" ? branchA.promise : branchB.promise
    );
    vi.spyOn(apiService, "getServices").mockResolvedValue([]);

    const loadingA = useQueueStore.getState().loadQueues("branch-a");
    const loadingB = useQueueStore.getState().loadQueues("branch-b");

    branchB.resolve([queue("service-b")]);
    await loadingB;
    branchA.resolve([queue("service-a")]);
    await loadingA;

    expect(useQueueStore.getState()).toMatchObject({
      loadedBranchId: "branch-b",
      queues: [queue("service-b")],
      dataSource: "SERVER",
    });
  });

  it("labels fallback data with its persisted cache timestamp", async () => {
    const cachedAt = "2026-03-16T10:30:00.000Z";
    vi.spyOn(apiService, "getQueues").mockRejectedValue(new Error("offline"));
    vi.spyOn(apiService, "getServices").mockResolvedValue([]);
    vi.spyOn(db, "getCachedQueues").mockResolvedValue([queue("service-a")]);
    vi.spyOn(db, "getCachedServices").mockResolvedValue([]);
    vi.spyOn(db, "getCacheUpdatedAt").mockResolvedValue(cachedAt);

    await useQueueStore.getState().loadQueues("branch-a");

    expect(useQueueStore.getState()).toMatchObject({
      queues: [queue("service-a")],
      lastUpdated: cachedAt,
      dataSource: "CACHE",
    });
  });
});
