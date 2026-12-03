import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadCustomPackFromUrl } from "../custom-pack";

// A shipped pack (/sample-packs, /extra-packs) is fetched with the page's own cookies, so a
// host behind a sign-in (Lovable's preview) does not bounce it to its sign-in page; a link to
// another site carries none of ours.
const PACK = readFileSync(resolve(process.cwd(), "public/sample-packs/nha-bep-b1.json"), "utf8");

afterEach(() => {
  vi.unstubAllGlobals();
});

function stub(origin: string) {
  const fetchMock = vi.fn(async () => new Response(PACK, { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("window", { location: { origin } });
  return fetchMock;
}

describe("loadCustomPackFromUrl", () => {
  it("sends the site's cookies for a pack the site itself ships", async () => {
    const fetchMock = stub("https://anh.chayla.app");
    const pack = await loadCustomPackFromUrl("https://anh.chayla.app/extra-packs/nha-bep-b1.json");
    expect(fetchMock).toHaveBeenCalledWith(expect.any(String), { credentials: "same-origin" });
    expect(pack.catalog.count).toBe(12);
  });

  it("sends nothing of ours to another site", async () => {
    const fetchMock = stub("https://anh.chayla.app");
    await loadCustomPackFromUrl("https://example.com/packs/nha-bep-b1.json");
    expect(fetchMock).toHaveBeenCalledWith(expect.any(String), { credentials: "omit" });
  });
});
