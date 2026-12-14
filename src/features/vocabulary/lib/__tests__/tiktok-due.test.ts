import { describe, expect, it } from "vitest";
import {
  TIKTOK_SPACING_MS,
  nextTikTokPost,
  postsDueOnTikTok,
  type Calendar,
  type CalendarDay,
} from "../../../../../scripts/lib/tiktok-calendar";

const day = (n: number, date: string, time: string, status: CalendarDay["status"], postedAt: string | null = null) =>
  ({ day: n, date, time, status, level: "B2", clip: `~/clips/${n}.mp4`, postedAt }) as unknown as CalendarDay;

const calendar = (days: CalendarDay[]) => ({ postTime: "19:00", days }) as unknown as Calendar;
const at = (iso: string) => Date.parse(`${iso}+07:00`);

describe("TikTok posting at post time", () => {
  it("takes rendered and drafted posts whose time has come, oldest first", () => {
    const c = calendar([
      day(3, "2026-11-28", "13:30", "rendered"),
      day(2, "2026-11-27", "18:30", "drafted"),
      day(1, "2026-11-27", "13:30", "posted", "2026-11-27T06:30:00Z"),
      day(4, "2026-11-28", "18:30", "planned"),
    ]);
    expect(postsDueOnTikTok(c, at("2026-11-28T14:00:00")).map((d) => d.day)).toEqual([2, 3]);
    expect(postsDueOnTikTok(c, at("2026-11-27T18:00:00"))).toEqual([]);
  });

  it("keeps 2 hours after the last TikTok post", () => {
    const c = calendar([
      day(1, "2026-11-27", "13:30", "posted", "2026-11-27T06:30:00Z"), // 13:30 Vietnam
      day(2, "2026-11-27", "13:30", "rendered"),
    ]);
    expect(nextTikTokPost(c, at("2026-11-27T15:00:00"))).toBeNull();
    expect(nextTikTokPost(c, at("2026-11-27T13:30:00") + TIKTOK_SPACING_MS)?.day).toBe(2);
  });

  it("posts nothing below B1 and nothing without a clip", () => {
    const low = { ...day(1, "2026-11-27", "13:30", "rendered"), level: "A2" } as CalendarDay;
    const noClip = { ...day(2, "2026-11-27", "13:30", "rendered"), clip: null } as unknown as CalendarDay;
    expect(nextTikTokPost(calendar([low, noClip]), at("2026-11-28T00:00:00"))).toBeNull();
  });
});
