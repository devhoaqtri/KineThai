import { describe, expect, it } from "vitest";
import { THREADS_TOPICS, threadsTopicFor, withoutHashtagLines, type Calendar, type CalendarDay } from "./tiktok-calendar";

const day = (n: number, level: string) => ({ day: n, level }) as unknown as CalendarDay;
const calendar = (days: CalendarDay[]) => ({ days }) as unknown as Calendar;

describe("threadsTopicFor", () => {
  it("steps through a level's topics, one per post of that level", () => {
    const days = [day(1, "B1"), day(2, "B2"), day(3, "B1"), day(4, "B1"), day(5, "C1")];
    const cal = calendar(days);
    expect(threadsTopicFor(cal, days[0]!)).toBe(THREADS_TOPICS.B1![0]);
    expect(threadsTopicFor(cal, days[2]!)).toBe(THREADS_TOPICS.B1![1]);
    expect(threadsTopicFor(cal, days[3]!)).toBe(THREADS_TOPICS.B1![2]);
    expect(threadsTopicFor(cal, days[1]!)).toBe(THREADS_TOPICS.B2![0]);
    expect(threadsTopicFor(cal, days[4]!)).toBe(THREADS_TOPICS.C1![0]);
  });

  it("uses topics Threads accepts: no periods or ampersands, at most 50 characters", () => {
    for (const topic of Object.values(THREADS_TOPICS).flat()) {
      expect(topic).not.toMatch(/[.&]/);
      expect([...topic].length).toBeLessThanOrEqual(50);
    }
  });
});

describe("withoutHashtagLines", () => {
  it("drops the hashtag line and keeps the rest", () => {
    const caption = "Từ gì mà ...\nHọc thêm mỗi ngày tại https://anh.chayla.app\n\n#hoctienganh #tuvungtienganh #b2";
    expect(withoutHashtagLines(caption)).toBe("Từ gì mà ...\nHọc thêm mỗi ngày tại https://anh.chayla.app");
  });

  it("keeps a line that only mentions a hashtag among words", () => {
    expect(withoutHashtagLines("Đoán từ #b1 nhé")).toBe("Đoán từ #b1 nhé");
  });
});
