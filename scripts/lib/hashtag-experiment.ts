/**
 * Which hashtags a TikTok post carries, as an experiment: 25 tags in five groups of five,
 * one tag from each group on every post (TikTok keeps five, MAX_HASHTAGS). The rotation is
 * an orthogonal array: across one round of 25 posts every tag goes out 5 times and every
 * pair of tags from two different groups exactly once, so each tag's effect on views is read
 * on its own (its posts' mean against the round's), not tangled with the tags it sat beside.
 * It also makes every post's set unique within a round, which is how the views reader tells
 * TikTok's videos apart (their captions never name the word).
 *
 * Facebook, Instagram and YouTube run the same design from post PLATFORM_ROTATION_FIRST_POST
 * (platformTags), each with its own pool (PLATFORM_HASHTAG_GROUPS: four shared groups, one of
 * the platform's own discovery tags) and its own place in the round, so one word goes out
 * under three different sets and every post's chance of being found differs. Threads takes
 * one topic per post instead (tiktok-calendar THREADS_TOPICS). Views are compared at one age
 * (VIEWS_AGE_DAYS), the first snapshot that old, since a younger video has simply had less
 * time; tagReport reads any platform's snapshots.
 *
 * Exports: HASHTAG_GROUPS, EXPERIMENT_FIRST_POST, ROUND_POSTS, VIEWS_AGE_DAYS, experimentTags, rotationTags,
 *   withExperimentTags, withTagLine, PLATFORM_HASHTAG_GROUPS, PLATFORM_ROTATION_FIRST_POST,
 *   RotatedPlatform, platformTags, ViewSnapshot, parseAgeDays, parseViews, matchSnapshot,
 *   TagEffect, hashtagReport, tagReport
 * Depends on: nothing (pure)
 */

/** The pool, by group: a post takes the tag at its rotation slot from each, in this order. */
export const HASHTAG_GROUPS: ReadonlyArray<{ name: string; tags: readonly string[] }> = [
  {
    name: "learn English (broad)",
    tags: ["#hoctienganh", "#tienganh", "#tienganhgiaotiep", "#tienganhcoban", "#hoctienganhonline"],
  },
  {
    name: "vocabulary",
    tags: ["#tuvungtienganh", "#tuvung", "#tienganhmoingay", "#englishvocabulary", "#vocabulary"],
  },
  { name: "exams", tags: ["#ielts", "#toeic", "#ieltsvocabulary", "#tuvungielts", "#thptquocgia"] },
  { name: "quiz", tags: ["#doantu", "#englishquiz", "#quiz", "#guesstheword", "#thuthachtienganh"] },
  { name: "discovery", tags: ["#hoccungtiktok", "#learnontiktok", "#xuhuong", "#fyp", "#edutok"] },
];

/** The first post drafted with experiment tags (2026-11-22's 19:00 post). */
export const EXPERIMENT_FIRST_POST = 22;

/** Posts in one full round: every tag 5 times, every cross-group pair once. */
export const ROUND_POSTS = 25;

/** The age views are compared at: the first snapshot at least this old. */
export const VIEWS_AGE_DAYS = 3;

/**
 * The tags a post carries, or null for a post before the experiment.
 * Post i of a round, i = 5c + r, takes tag (r + s·c) mod 5 of group s. For two groups s < t
 * the pair (a, b) needs (t − s)·c ≡ b − a (mod 5), one c since 5 is prime, then one r.
 * @param post - the calendar post number
 * @pure true
 */
export function experimentTags(post: number): string[] | null {
  if (post < EXPERIMENT_FIRST_POST) return null;
  return rotationTags(post - EXPERIMENT_FIRST_POST);
}

/**
 * The tags at position i of the rotation (any i; it repeats every ROUND_POSTS). The retag
 * test (tiktok.ts retag) gives already-posted videos positions from the round's far end.
 * @pure true
 */
export function rotationTags(i: number): string[] {
  return rotationIn(HASHTAG_GROUPS, i);
}

/**
 * Position i of the 25-post orthogonal rotation over up to six groups of five. Groups 0–4
 * take tag (r + s·c) mod 5; a sixth takes tag c, which is orthogonal to each of them too
 * (for a pair (c, r + s·c) = (a, b) there is one r), so every pair still meets once a round.
 * @pure true
 */
function rotationIn(groups: ReadonlyArray<{ tags: readonly string[] }>, i: number): string[] {
  const at = ((i % ROUND_POSTS) + ROUND_POSTS) % ROUND_POSTS;
  const c = Math.floor(at / 5);
  const r = at % 5;
  return groups.map((group, s) => group.tags[s === 5 ? c : (r + s * c) % 5]!);
}

/** The platforms whose hashtags rotate besides TikTok. */
export type RotatedPlatform = "facebook" | "instagram" | "youtube";

/**
 * Groups every rotated platform shares. Beginner tags (#tienganhcoban, #tienganhmatgoc) sit
 * in the broad group, students (#sinhvien) with the exams, and riddles (#dovui) with the
 * quiz, since every post is a "Từ gì mà ..." guessing game.
 */
const SHARED_GROUPS: ReadonlyArray<{ name: string; tags: readonly string[] }> = [
  {
    name: "learn English (broad)",
    tags: ["#hoctienganh", "#tienganh", "#tienganhgiaotiep", "#tienganhcoban", "#tienganhmatgoc"],
  },
  {
    name: "vocabulary",
    tags: ["#tuvungtienganh", "#tuvung", "#tienganhmoingay", "#englishvocabulary", "#vocabulary"],
  },
  { name: "exams", tags: ["#ielts", "#toeic", "#ieltsvocabulary", "#thptquocgia", "#luyenthi"] },
  { name: "quiz", tags: ["#doantu", "#englishquiz", "#dovui", "#guesstheword", "#thuthachtienganh"] },
];

/**
 * Tags for people who are not looking for English at all (2026-11-30, the admin's ask):
 * students and pupils, Gen Z, general knowledge, trending. Each post carries one, so the
 * report can tell whether a broad tag brings views or only noise.
 */
const BROAD_AUDIENCE = { name: "broad audience", tags: ["#sinhvien", "#hocsinh", "#genz", "#kienthuc", "#xuhuong"] } as const;

/**
 * Each rotated platform's pool: the shared groups, its own discovery tags, and the broad
 * audience. Instagram enforces five hashtags (since 2025-12), so there the broad group takes
 * the place of the discovery tags.
 */
export const PLATFORM_HASHTAG_GROUPS: Readonly<Record<RotatedPlatform, ReadonlyArray<{ name: string; tags: readonly string[] }>>> = {
  facebook: [
    ...SHARED_GROUPS,
    { name: "discovery (Facebook)", tags: ["#reels", "#learnenglish", "#hoctap", "#giaoduc", "#englishlearning"] },
    BROAD_AUDIENCE,
  ],
  instagram: [...SHARED_GROUPS, BROAD_AUDIENCE],
  youtube: [
    ...SHARED_GROUPS,
    { name: "discovery (YouTube)", tags: ["#learnenglish", "#englishshorts", "#englishlearning", "#hoctap", "#giaoduc"] },
    BROAD_AUDIENCE,
  ],
};

/** The first post whose Facebook, Instagram and YouTube tags rotate (2026-11-30, 18:30). */
export const PLATFORM_ROTATION_FIRST_POST = 40;

/** Where each platform enters the round, so one post carries a different set on each. */
const PLATFORM_OFFSET: Readonly<Record<RotatedPlatform, number>> = { facebook: 0, instagram: 8, youtube: 16 };

/**
 * A post's rotated hashtags on Facebook, Instagram or YouTube, or null before the rotation.
 * @pure true
 */
export function platformTags(platform: RotatedPlatform, post: number): string[] | null {
  if (post < PLATFORM_ROTATION_FIRST_POST) return null;
  return rotationIn(PLATFORM_HASHTAG_GROUPS[platform], post - PLATFORM_ROTATION_FIRST_POST + PLATFORM_OFFSET[platform]);
}

const TAG_LINE = /^(#[^\s#]+\s*)+$/u;

/**
 * A caption with its hashtag line swapped for the post's experiment tags; unchanged before
 * the experiment. A caption with no tag line gets them on a line of their own.
 * @pure true
 */
export function withExperimentTags(caption: string, post: number): string {
  const tags = experimentTags(post);
  return tags ? withTagLine(caption, tags) : caption;
}

/**
 * A caption with its (last) hashtag line swapped for these tags, or given them on a line of
 * their own when it has none.
 * @pure true
 */
export function withTagLine(caption: string, tags: readonly string[]): string {
  const lines = caption.trimEnd().split("\n");
  let at = -1;
  lines.forEach((line, i) => {
    if (TAG_LINE.test(line.trim())) at = i;
  });
  if (at === -1) return [...lines, "", tags.join(" ")].join("\n");
  lines[at] = tags.join(" ");
  return lines.join("\n");
}

/** One reading of one TikTok video, as the views reader (post-to-tiktok.ts --views) saw it. */
export type ViewSnapshot = {
  /** When it was read, ISO. */
  at: string;
  /** The calendar post it was matched to, or null when none matched. */
  post: number | null;
  views: number;
  /** TikTok's own age label: "5h ago", "2d ago", "11-14". */
  age: string;
  /** Its age in days from that label, or null when the label is a date. */
  ageDays: number | null;
  tags: string[];
  caption: string;
};

/**
 * Days from TikTok's age label ("3m ago", "5h ago", "2d ago", "1w ago"); null for a date
 * ("11-14"), which TikTok shows once a video is older than about a week.
 * @pure true
 */
export function parseAgeDays(label: string): number | null {
  const m = /(\d+)\s*([smhdw])\s*ago/i.exec(label);
  if (!m) return null;
  const n = Number(m[1]);
  const per: Record<string, number> = { s: 1 / 86_400, m: 1 / 1_440, h: 1 / 24, d: 1, w: 7 };
  return n * per[m[2]!.toLowerCase()]!;
}

/** "113", "1,204", "1.2K", "3M" (with or without " views") as a number; null otherwise. @pure true */
export function parseViews(text: string): number | null {
  const m = /^([\d.,]+)\s*([KM])?(\s*views?)?$/i.exec(text.trim());
  if (!m) return null;
  const n = Number(m[1]!.replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  const unit = m[2]?.toUpperCase();
  return Math.round(unit === "K" ? n * 1_000 : unit === "M" ? n * 1_000_000 : n);
}

/**
 * The post a video belongs to: the one whose experiment tag set equals the video's. Captions
 * from before the experiment are matched by the caller (their "Từ số N/365").
 * @param tags - the hashtags read from the video's caption
 * @param posts - the candidate posts, those TikTok has
 * @param tagsOf - a post's tag set on TikTok (default: its rotation tags)
 * @pure true
 */
export function matchSnapshot(
  tags: string[],
  posts: number[],
  tagsOf: (post: number) => string[] | null | undefined = experimentTags,
): number | null {
  const key = (list: string[]) => [...list].map((t) => t.toLowerCase()).sort().join(" ");
  const want = key(tags);
  const hits = posts.filter((p) => {
    const own = tagsOf(p);
    return !!own && key(own) === want;
  });
  // A set comes round again every ROUND_POSTS posts: the newest of those is the one still
  // being read (the caller passes only posts TikTok has).
  return hits.length ? Math.max(...hits) : null;
}

/** One tag's showing: its posts' mean log views against the mean of every measured post. */
export type TagEffect = {
  group: string;
  tag: string;
  /** Posts measured (at VIEWS_AGE_DAYS) that carried it. */
  posts: number;
  /** Their median views. */
  medianViews: number | null;
  /** Mean ln(views + 1) of its posts minus the overall mean: + is better. */
  effect: number | null;
  /** That as a ratio of views: 1.25 is about 25% more. */
  ratio: number | null;
};

/**
 * Each tag's effect, from the first snapshot of each post at VIEWS_AGE_DAYS or older.
 * @param snapshots - every reading, any order
 * @returns The tags by group, best first within a group, plus the posts measured
 * @pure true
 */
export function hashtagReport(snapshots: ViewSnapshot[]): {
  measured: { post: number; views: number; ageDays: number }[];
  effects: TagEffect[];
  best: string[];
} {
  return tagReport(snapshots, HASHTAG_GROUPS, experimentTags);
}

/**
 * hashtagReport for any rotation: each tag's effect from the first snapshot of each post at
 * VIEWS_AGE_DAYS or older.
 * @param snapshots - one platform's readings, any order
 * @param groups - that rotation's pool
 * @param tagsOf - a post's tags under it, or null for a post outside it
 * @pure true
 */
export function tagReport(
  snapshots: Pick<ViewSnapshot, "at" | "post" | "views" | "ageDays">[],
  groups: ReadonlyArray<{ name: string; tags: readonly string[] }>,
  tagsOf: (post: number) => string[] | null,
): {
  measured: { post: number; views: number; ageDays: number }[];
  effects: TagEffect[];
  best: string[];
} {
  const firstAtAge = new Map<number, Pick<ViewSnapshot, "at" | "post" | "views" | "ageDays">>();
  for (const s of [...snapshots].sort((a, b) => a.at.localeCompare(b.at))) {
    if (s.post === null || s.ageDays === null || s.ageDays < VIEWS_AGE_DAYS) continue;
    if (!tagsOf(s.post) || firstAtAge.has(s.post)) continue;
    firstAtAge.set(s.post, s);
  }
  const measured = [...firstAtAge.values()]
    .map((s) => ({ post: s.post!, views: s.views, ageDays: s.ageDays! }))
    .sort((a, b) => a.post - b.post);
  const log = (v: number) => Math.log(v + 1);
  const overall = measured.length ? measured.reduce((sum, m) => sum + log(m.views), 0) / measured.length : 0;
  const effects: TagEffect[] = [];
  const best: string[] = [];
  for (const group of groups) {
    const rows = group.tags.map((tag): TagEffect => {
      const views = measured.filter((m) => tagsOf(m.post)!.includes(tag)).map((m) => m.views);
      if (!views.length) return { group: group.name, tag, posts: 0, medianViews: null, effect: null, ratio: null };
      const effect = views.reduce((sum, v) => sum + log(v), 0) / views.length - overall;
      return { group: group.name, tag, posts: views.length, medianViews: median(views), effect, ratio: Math.exp(effect) };
    });
    rows.sort((a, b) => (b.effect ?? -Infinity) - (a.effect ?? -Infinity));
    effects.push(...rows);
    if (rows[0]?.effect !== null && rows[0]) best.push(rows[0].tag);
  }
  return { measured, effects, best };
}

function median(list: number[]): number {
  const sorted = [...list].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}

/** A post TikTok may show: its number, its hashtag set there, and whether it is known live. */
export type VideoCandidate = { post: number; tags: string[]; live: boolean };

/** What assignVideos made of one reading of the profile. */
export type VideoAssignment = {
  /** Reading index (0 = newest video) → its post. */
  posts: Map<number, number>;
  /**
   * The same word posted twice: a post more than one video belongs to, or (post null) a tag
   * set with more videos than posts, where which post doubled cannot be told.
   */
  duplicates: { post: number | null; videos: number[] }[];
  /** Videos whose tag set fits several posts with no way to tell which, by reading index. */
  undecided: number[];
};

/**
 * Pair the profile's videos with their posts by hashtag set and order.
 *
 * Since 2026-11-21 captions name neither the word nor the count, so the tags are all that
 * tells videos apart, and several posts share a set (a level's default tags; a rotation set
 * coming round again). Picking the newest such post, as matching once did, filed post 25's
 * video ("discourse") under post 13, so 25 stayed "drafted" and was posted a second time.
 *
 * The profile lists videos newest first and posts go out in calendar order, so a set's
 * videos, oldest first, belong to its posts in order. That holds only when the counts agree:
 *   - as many videos as posts: paired in order;
 *   - as many videos as the set's posts known live: paired with those, in order;
 *   - one post and more videos: every video is that post's, a duplicate;
 *   - several posts and more videos: a duplicate among them, the videos undecided;
 *   - anything else: the videos stay undecided, never guessed.
 * @param videos - each read video's tags, newest first (the profile's order)
 * @param candidates - every post TikTok could show, any order
 * @param complete - whether the reading reached the profile's oldest video; when it did not,
 *   older posts may have videos that were not read, so only an exact count is trusted
 * @pure true
 */
export function assignVideos(
  videos: { tags: string[] }[],
  candidates: VideoCandidate[],
  complete: boolean,
): VideoAssignment {
  const key = (list: string[]) => [...list].map((t) => t.toLowerCase()).sort().join(" ");
  const posts = new Map<number, number>();
  const duplicates: VideoAssignment["duplicates"] = [];
  const undecided: number[] = [];
  const groups = new Map<string, number[]>();
  videos.forEach((video, index) => {
    if (!video.tags.length) return;
    const k = key(video.tags);
    groups.set(k, [...(groups.get(k) ?? []), index]);
  });
  for (const [k, indexes] of groups) {
    const oldestFirst = [...indexes].reverse();
    const own = candidates.filter((c) => key(c.tags) === k).sort((a, b) => a.post - b.post);
    const live = own.filter((c) => c.live);
    const pair = (list: VideoCandidate[]) => {
      // When the reading stopped short, the set's oldest posts may sit below it: pair the
      // newest videos with the newest posts.
      const from = list.length - oldestFirst.length;
      oldestFirst.forEach((index, i) => posts.set(index, list[from + i]!.post));
    };
    if (!own.length) {
      undecided.push(...indexes);
    } else if (own.length === 1 && oldestFirst.length > 1) {
      for (const index of indexes) posts.set(index, own[0]!.post);
      duplicates.push({ post: own[0]!.post, videos: oldestFirst });
    } else if (oldestFirst.length === own.length) {
      pair(own);
    } else if (oldestFirst.length === live.length) {
      pair(live);
    } else if (!complete && oldestFirst.length < own.length && live.length >= oldestFirst.length) {
      pair(live);
    } else if (oldestFirst.length > own.length) {
      duplicates.push({ post: null, videos: oldestFirst });
      undecided.push(...indexes);
    } else {
      undecided.push(...indexes);
    }
  }
  return { posts, duplicates, undecided: undecided.sort((a, b) => a - b) };
}
