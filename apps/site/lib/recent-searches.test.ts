import { describe, expect, it } from "vitest";
import { RECENT_MAX, readRecent, withRecent } from "./recent-searches";

describe("недавние запросы страницы поиска (ADR-0040, 9 декабря 2026)", () => {
  it("новый — первым, тот же без учёта регистра не повторяется", () => {
    expect(withRecent(["arrow", "house"], "House")).toEqual(["House", "arrow"]);
    expect(withRecent([], "  dark   mode ")).toEqual(["dark mode"]);
  });

  it("пустой запрос не запоминается", () => {
    expect(withRecent(["arrow"], "   ")).toEqual(["arrow"]);
  });

  it("не больше восьми: старые уходят", () => {
    const list = Array.from({ length: RECENT_MAX }, (_, i) => `q${i}`);
    const next = withRecent(list, "new");
    expect(next).toHaveLength(RECENT_MAX);
    expect(next[0]).toBe("new");
    expect(next).not.toContain(`q${RECENT_MAX - 1}`);
  });

  it("из хранилища — только строки; испорченное — пусто", () => {
    expect(readRecent('["house", 3, " ", "arrow"]')).toEqual([
      "house",
      "arrow",
    ]);
    expect(readRecent("{}")).toEqual([]);
    expect(readRecent("не json")).toEqual([]);
    expect(readRecent(null)).toEqual([]);
  });
});
