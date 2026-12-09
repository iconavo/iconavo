import { describe, expect, it } from "vitest";
import { CHUNK } from "./config.js";
import { parsePart, partLabel, partPages } from "./part.js";

/** Числа имён пяти наборов — порядок величины каталога декабря 2026. */
const SIZES = [2_212, 6_123, 23_640, 9_166, 3_257];

const pagesOf = (sizes: number[]) =>
  sizes.reduce((n, size) => n + Math.ceil(size / CHUNK), 0);

describe("части визуального сравнения", () => {
  it("«i/n» — часть; ноль, i больше n и мусор — нет", () => {
    expect(parsePart("1/2")).toEqual({ index: 1, count: 2 });
    expect(parsePart("2/2")).toEqual({ index: 2, count: 2 });
    expect(parsePart("12/12")).toEqual({ index: 12, count: 12 });
    for (const bad of ["0/2", "3/2", "1/0", "1/", "/2", "1-2", "100/100", ""]) {
      expect(parsePart(bad), bad).toBeUndefined();
    }
  });

  it("без части — все страницы каждого набора", () => {
    expect(partPages([1_200, 400])).toEqual([[0, 500, 1_000], [0]]);
  });

  it.each([2, 3, 4])(
    "%i части вместе — каждая страница ровно раз, поровну (±1)",
    (count) => {
      const parts = Array.from({ length: count }, (_, i) =>
        partPages(SIZES, { index: i + 1, count }),
      );
      for (const [set, size] of SIZES.entries()) {
        const froms = parts.flatMap((p) => p[set] ?? []).sort((a, b) => a - b);
        expect(froms).toEqual(
          Array.from({ length: Math.ceil(size / CHUNK) }, (_, i) => i * CHUNK),
        );
      }
      const counts = parts.map((p) => p.flat().length);
      expect(counts.reduce((a, b) => a + b, 0)).toBe(pagesOf(SIZES));
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    },
  );

  it("набор с одной страницей может целиком уйти в другую часть", () => {
    expect(partPages([400, 400], { index: 1, count: 2 })).toEqual([[0], []]);
    expect(partPages([400, 400], { index: 2, count: 2 })).toEqual([[], [0]]);
  });

  it("подпись: у части — «часть i из n», у всего сравнения — пусто", () => {
    expect(partLabel({ index: 1, count: 2 })).toBe("часть 1 из 2");
    expect(partLabel({ index: 1, count: 1 })).toBe("");
  });
});
