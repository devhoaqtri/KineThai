import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BlobStore } from "../engagement-ledger";

const files = vi.hoisted(() => new Map<string, string>());

vi.mock("../engagement-blobs.server", () => {
  const store: BlobStore = {
    async read(path) {
      return files.get(path) ?? null;
    },
    async write(path, body) {
      files.set(path, body);
    },
    async list(dir) {
      const prefix = `${dir}/`;
      return [...files.keys()]
        .filter((path) => path.startsWith(prefix))
        .map((path) => path.slice(prefix.length));
    },
    async remove(paths) {
      for (const path of paths) files.delete(path);
    },
  };
  return { engagementBlobStore: () => store };
});

import { catalogFor } from "../../lib/catalog-source";
import {
  engagementGetResponse,
  engagementPostResponse,
  resetEngagementCache,
} from "../engagement.server";

const post = (host: string, body: unknown) =>
  engagementPostResponse(
    new Request("http://localhost/api/public/engagement", {
      method: "POST",
      headers: { host },
      body: JSON.stringify(body),
    }),
  );

const get = (host: string, ids: string[]) =>
  engagementGetResponse(
    new Request(`http://localhost/api/public/engagement?ids=${ids.join(",")}`, {
      headers: { host },
    }),
  );

const enId = catalogFor("en").words[0].id;
const deId = catalogFor("de").words[0].id;

describe("engagement endpoint", () => {
  beforeEach(() => {
    files.clear();
    resetEngagementCache();
  });

  it("shares a tap with every later reader of the deck", async () => {
    const response = await post("localhost:8080", {
      changes: [
        { id: enId, kind: "heart", delta: 1 },
        { id: enId, kind: "bookmark", delta: 1 },
      ],
    });
    expect(await response.json()).toEqual({ ok: true, accepted: 2 });
    // A fresh server (empty cache) reads it from the files.
    resetEngagementCache();
    const body = await (await get("localhost:8080", [enId])).json();
    expect(body.counts[enId]).toEqual({ hearts: 1, bookmarks: 1 });
  });

  it("shows a tap on the server that took it without waiting for a refresh", async () => {
    await get("localhost:8080", [enId]);
    await post("localhost:8080", { changes: [{ id: enId, kind: "heart", delta: 1 }] });
    const body = await (await get("localhost:8080", [enId])).json();
    expect(body.counts[enId].hearts).toBe(1);
  });

  it("files each deck's taps under its own host", async () => {
    await post("duc.localhost:8080", { changes: [{ id: deId, kind: "heart", delta: 1 }] });
    expect(files.size).toBe(1);
    expect([...files.keys()].every((key) => key.startsWith("de/"))).toBe(true);
  });

  it("skips words outside the host's deck but keeps the rest", async () => {
    const response = await post("localhost:8080", {
      changes: [
        { id: "no-such-word-xyz", kind: "heart", delta: 1 },
        { id: enId, kind: "heart", delta: 1 },
      ],
    });
    expect(await response.json()).toEqual({ ok: true, accepted: 1 });
  });

  it("writes nothing for a batch that cancels out", async () => {
    await post("localhost:8080", {
      changes: [
        { id: enId, kind: "heart", delta: 1 },
        { id: enId, kind: "heart", delta: -1 },
      ],
    });
    expect(files.size).toBe(0);
  });

  it("refuses malformed requests", async () => {
    expect((await post("localhost:8080", { id: enId, kind: "heart", action: "add" })).status).toBe(
      400,
    );
    expect(
      (await post("localhost:8080", { changes: [{ id: enId, kind: "heart", delta: 2 }] })).status,
    ).toBe(400);
    expect((await get("localhost:8080", ["bad id!"])).status).toBe(400);
  });
});
