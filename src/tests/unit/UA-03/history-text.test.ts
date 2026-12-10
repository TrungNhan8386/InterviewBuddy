// UA-03 History – texts of the History page and the bookmark button (lib/history/text.ts, bookmark-text.ts).
import { describe, expect, it } from "vitest";
import { BOOKMARK_TEXT } from "@/lib/history/bookmark-text";
import { HISTORY_TEXT } from "@/lib/history/text";

describe("History texts", () => {
  it("session count: all shown vs filtered (boundary shown = total)", () => {
    expect(HISTORY_TEXT.count(5, 5)).toBe("5 buổi");
    expect(HISTORY_TEXT.count(2, 5)).toBe("2 / 5 buổi");
    expect(HISTORY_TEXT.count(0, 0)).toBe("0 buổi");
  });

  it("score change and bookmark date sentences", () => {
    expect(HISTORY_TEXT.change("+1,5")).toBe("+1,5 so với buổi đầu");
    expect(HISTORY_TEXT.bookmarkedOn("02/12/2026")).toBe("Đánh dấu 02/12/2026");
  });

  it("bookmark button labels exist in both languages with the same keys", () => {
    expect(Object.keys(BOOKMARK_TEXT.en).sort()).toEqual(Object.keys(BOOKMARK_TEXT.vi).sort());
    for (const lang of ["vi", "en"] as const) {
      for (const value of Object.values(BOOKMARK_TEXT[lang])) expect(String(value).trim()).not.toBe("");
    }
  });
});
