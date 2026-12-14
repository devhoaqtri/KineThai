import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildStages } from "../stages";
import {
  SHORT_CLUES_KEY,
  filterShortClueStages,
  hasShortCluesSetting,
  readShortClues,
  writeShortClues,
} from "../short-clues";
import { makeWord } from "./helpers";

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("short clues mode", () => {
  it("defaults on for Korean and Chinese, and off elsewhere", () => {
    expect(hasShortCluesSetting("ko")).toBe(true);
    expect(hasShortCluesSetting("zh")).toBe(true);
    expect(hasShortCluesSetting("en")).toBe(false);
    expect(readShortClues("ko")).toBe(true);
    expect(readShortClues("zh")).toBe(true);
    expect(readShortClues("en")).toBe(false);
  });

  it("remembers turning short mode off and back on", () => {
    writeShortClues("ko", false);
    expect(store.get(SHORT_CLUES_KEY)).toBe("0");
    expect(readShortClues("ko")).toBe(false);

    writeShortClues("ko", true);
    expect(readShortClues("ko")).toBe(true);
  });

  it("skips lead and anticipation while keeping the remaining stages in order", () => {
    const word = makeWord({
      word: "준비",
      meaningVi: "chuẩn_bị",
      defVi: "Sắp_xếp sẵn /mọi_thứ/ trước khi bắt_đầu.",
      leadVi: "Sáng sớm, tôi /xếp_gọn/ sách_vở vào cặp.",
      anticipateVi: "Đã /sẵn_sàng/ chưa?",
      usage: [{ en: "_____가 끝났어요.", vi: "Chuẩn bị xong rồi." }],
      ipa: "junbi",
    });
    const full = buildStages(word, "minimal");
    const short = filterShortClueStages(full);
    expect(full.some((s) => s.id.startsWith("lead-"))).toBe(true);
    expect(full.some((s) => s.id.startsWith("anticipation-"))).toBe(true);
    expect(short.map((s) => s.id)).toEqual(["definition-0", "letters-0", "usage-0", "reveal"]);
  });
});
