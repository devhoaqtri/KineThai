import { describe, expect, it } from "vitest";
import { assignVideos, type VideoCandidate } from "../../../../../scripts/lib/hashtag-experiment";

const C1 = ["#hoctienganh", "#tuvungtienganh", "#tienganhmoingay", "#englishvocabulary", "#c1"];
const B2 = ["#hoctienganh", "#tuvungtienganh", "#tienganhmoingay", "#englishvocabulary", "#b2"];
const ROT = ["#tienganh", "#vocabulary", "#ielts", "#quiz", "#fyp"];

const post = (n: number, tags: string[], live: boolean): VideoCandidate => ({ post: n, tags, live });

describe("assignVideos", () => {
  it("pairs a shared tag set's videos with its posts oldest first (2026-11-27: 25 was filed under 13)", () => {
    // Newest first, as the profile lists them: discourse (25) went up last.
    const videos = [{ tags: C1 }, { tags: B2 }, { tags: C1 }, { tags: C1 }];
    const candidates = [post(9, C1, true), post(13, C1, true), post(25, C1, false), post(7, B2, true)];
    const { posts, duplicates, undecided } = assignVideos(videos, candidates, true);
    expect(posts.get(0)).toBe(25);
    expect(posts.get(2)).toBe(13);
    expect(posts.get(3)).toBe(9);
    expect(posts.get(1)).toBe(7);
    expect(duplicates).toEqual([]);
    expect(undecided).toEqual([]);
  });

  it("pairs with the posts known live while a drafted one has not gone up", () => {
    const videos = [{ tags: C1 }, { tags: C1 }];
    const candidates = [post(9, C1, true), post(13, C1, true), post(25, C1, false)];
    const { posts } = assignVideos(videos, candidates, true);
    expect([posts.get(0), posts.get(1)]).toEqual([13, 9]);
  });

  it("flags one post's tag set on two videos as that post posted twice", () => {
    const videos = [{ tags: ROT }, { tags: C1 }, { tags: ROT }];
    const candidates = [post(21, ROT, true), post(9, C1, true)];
    const { posts, duplicates } = assignVideos(videos, candidates, true);
    expect(duplicates).toEqual([{ post: 21, videos: [2, 0] }]);
    expect(posts.get(0)).toBe(21);
  });

  it("flags more videos than posts on a shared set without guessing which doubled", () => {
    const videos = [{ tags: C1 }, { tags: C1 }, { tags: C1 }];
    const candidates = [post(9, C1, true), post(13, C1, true)];
    const { posts, duplicates, undecided } = assignVideos(videos, candidates, true);
    expect(posts.size).toBe(0);
    expect(duplicates).toEqual([{ post: null, videos: [2, 1, 0] }]);
    expect(undecided).toEqual([0, 1, 2]);
  });

  it("leaves videos undecided when the counts do not settle it", () => {
    // Two posts, one live, one video, and the live one might be below a cut-short reading.
    const videos = [{ tags: C1 }];
    const candidates = [post(9, C1, false), post(13, C1, false)];
    expect(assignVideos(videos, candidates, true).undecided).toEqual([0]);
  });

  it("pairs the newest videos with the newest live posts when the reading stopped short", () => {
    const videos = [{ tags: C1 }];
    const candidates = [post(9, C1, true), post(13, C1, true), post(25, C1, false)];
    expect(assignVideos(videos, candidates, false).posts.get(0)).toBe(13);
  });
});
