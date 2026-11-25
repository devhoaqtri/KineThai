import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ENGAGEMENT_REPORTED_KEY,
  getEngagementDisplay,
  requestEngagementCounts,
  resetEngagementClient,
  startEngagementSync,
  syncEngagementNow,
} from "../engagement-client";
import { flipReaction, REACTIONS_KEY } from "../reactions";

type Sent = { changes: { id: string; kind: string; delta: number }[] };

let data: Record<string, string>;
let sent: Sent[];
let serverCounts: Record<string, { hearts: number; bookmarks: number }>;
let postOk: boolean;

beforeEach(() => {
  vi.useFakeTimers();
  data = {};
  sent = [];
  serverCounts = {};
  postOk = true;
  const ls = {
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
    removeItem: (key: string) => {
      delete data[key];
    },
  };
  const target = new EventTarget();
  vi.stubGlobal("window", {
    localStorage: ls,
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
  });
  vi.stubGlobal("navigator", {});
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        if (!postOk) return new Response("{}", { status: 503 });
        sent.push(JSON.parse(String(init.body)));
        return Response.json({ ok: true });
      }
      const ids = new URL(url, "http://x").searchParams.get("ids")!.split(",");
      const counts = Object.fromEntries(
        ids.map((id) => [id, serverCounts[id] ?? { hearts: 0, bookmarks: 0 }]),
      );
      return Response.json({ counts });
    }),
  );
  resetEngagementClient();
});

afterEach(() => {
  resetEngagementClient();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const flushFetch = async () => {
  await vi.advanceTimersByTimeAsync(100);
};

describe("engagement sync", () => {
  it("reports reactions made before the totals were global, once", async () => {
    data[REACTIONS_KEY] = JSON.stringify({ a: { heart: true }, b: { bookmark: true } });
    startEngagementSync();
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent).toHaveLength(1);
    expect(sent[0].changes).toEqual(
      expect.arrayContaining([
        { id: "a", kind: "heart", delta: 1 },
        { id: "b", kind: "bookmark", delta: 1 },
      ]),
    );
    expect(JSON.parse(data[ENGAGEMENT_REPORTED_KEY])).toEqual({ a: 1, b: 2 });
    await syncEngagementNow();
    expect(sent).toHaveLength(1);
  });

  it("sends nothing for a tap undone before the send", async () => {
    startEngagementSync();
    flipReaction("a", "heart");
    flipReaction("a", "heart");
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent).toHaveLength(0);
  });

  it("resends a failed change later", async () => {
    startEngagementSync();
    postOk = false;
    flipReaction("a", "heart");
    await vi.advanceTimersByTimeAsync(2000);
    expect(sent).toHaveLength(0);
    postOk = true;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sent).toEqual([{ changes: [{ id: "a", kind: "heart", delta: 1 }] }]);
  });

  it("reports an un-tap as a minus one", async () => {
    startEngagementSync();
    flipReaction("a", "bookmark");
    await vi.advanceTimersByTimeAsync(2000);
    flipReaction("a", "bookmark");
    await vi.advanceTimersByTimeAsync(2000);
    expect(sent.map((s) => s.changes[0].delta)).toEqual([1, -1]);
  });
});

describe("engagement display", () => {
  it("shows every reader's totals with this device's tap folded in once", async () => {
    serverCounts.a = { hearts: 10, bookmarks: 3 };
    startEngagementSync();
    expect(getEngagementDisplay("a")).toBeNull();
    requestEngagementCounts("a");
    await flushFetch();
    expect(getEngagementDisplay("a")).toEqual({ hearts: 10, bookmarks: 3 });
    flipReaction("a", "heart");
    expect(getEngagementDisplay("a")).toEqual({ hearts: 11, bookmarks: 3 });
    flipReaction("a", "heart");
    expect(getEngagementDisplay("a")).toEqual({ hearts: 10, bookmarks: 3 });
  });

  it("does not count this device twice when a fresh total already holds its tap", async () => {
    flipReaction("a", "heart");
    serverCounts.a = { hearts: 5, bookmarks: 0 };
    requestEngagementCounts("a");
    await flushFetch();
    expect(getEngagementDisplay("a")).toEqual({ hearts: 5, bookmarks: 0 });
  });

  it("never shows less than this device's own reaction", async () => {
    flipReaction("a", "bookmark");
    requestEngagementCounts("a");
    await flushFetch();
    expect(getEngagementDisplay("a")?.bookmarks).toBe(1);
  });

  it("batches the words it asks about", async () => {
    for (const id of ["a", "b", "c"]) requestEngagementCounts(id);
    await flushFetch();
    const gets = vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method !== "POST");
    expect(gets).toHaveLength(1);
    expect(String(gets[0][0])).toContain("ids=a,b,c");
  });
});
