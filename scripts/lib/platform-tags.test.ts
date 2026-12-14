import { describe, expect, it } from "vitest";
import {
  PLATFORM_HASHTAG_GROUPS,
  PLATFORM_ROTATION_FIRST_POST,
  ROUND_POSTS,
  platformTags,
  type RotatedPlatform,
} from "./hashtag-experiment";

const platforms: RotatedPlatform[] = ["facebook", "instagram", "youtube"];
const round = (platform: RotatedPlatform) =>
  Array.from({ length: ROUND_POSTS }, (_, i) => platformTags(platform, PLATFORM_ROTATION_FIRST_POST + i)!);

describe("platformTags", () => {
  it("gives every post one broad-audience tag, and Instagram no more than five", () => {
    for (const platform of platforms) {
      for (const set of round(platform)) {
        expect(set.filter((tag) => ["#sinhvien", "#hocsinh", "#genz", "#kienthuc", "#xuhuong"].includes(tag))).toHaveLength(1);
      }
    }
    for (const set of round("instagram")) expect(set.length).toBeLessThanOrEqual(5);
  });

  it("leaves posts before the rotation alone", () => {
    for (const platform of platforms) expect(platformTags(platform, PLATFORM_ROTATION_FIRST_POST - 1)).toBeNull();
  });

  it("gives every tag of a platform's pool 5 posts per round, and every cross-group pair one", () => {
    for (const platform of platforms) {
      const sets = round(platform);
      for (const group of PLATFORM_HASHTAG_GROUPS[platform]) {
        for (const tag of group.tags) expect(sets.filter((set) => set.includes(tag))).toHaveLength(5);
      }
      const groups = PLATFORM_HASHTAG_GROUPS[platform].length;
      const pairs = new Set(sets.flatMap((set) => set.flatMap((a, i) => set.slice(i + 1).map((b) => `${a}|${b}`))));
      expect(pairs.size).toBe(25 * ((groups * (groups - 1)) / 2));
    }
  });

  it("puts one post under a different set on each platform", () => {
    for (let post = PLATFORM_ROTATION_FIRST_POST; post < PLATFORM_ROTATION_FIRST_POST + ROUND_POSTS; post += 1) {
      const shared = platforms.map((p) => platformTags(p, post)!.slice(0, 4).join(" "));
      expect(new Set(shared).size).toBe(3);
    }
  });
});
