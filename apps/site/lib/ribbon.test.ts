import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { RIBBON_ICONS, RIBBON_PER_ROW, RIBBON_ROWS, ribbonOf } from "./ribbon";

const root = join(import.meta.dirname, "..", "..", "..");

/** Последовательность «случайных» чисел для теста: одна и та же при каждом запуске. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe("лента иконок окна входа", () => {
  it("каждое имя — видимая иконка Lucide в data/, а не алиас", () => {
    const data = JSON.parse(
      readFileSync(join(root, "data", "lucide", "icons.json"), "utf8"),
    ) as { icons: Record<string, { hidden?: boolean }> };
    const missing = RIBBON_ICONS.filter((name) => {
      const icon = data.icons[name.replace(/^lucide:/, "")];
      return icon === undefined || icon.hidden === true;
    });
    expect(missing).toEqual([]);
    expect(new Set(RIBBON_ICONS).size).toBe(RIBBON_ICONS.length);
  });

  it("три ряда по 10 разных иконок, жёлтая — в среднем ряду, места 5–7", () => {
    for (const seed of [1, 2, 3, 42, 2026]) {
      const { rows, accent } = ribbonOf(seeded(seed));
      expect(rows).toHaveLength(RIBBON_ROWS);
      for (const row of rows) expect(row).toHaveLength(RIBBON_PER_ROW);
      const all = rows.flat();
      expect(new Set(all).size).toBe(all.length);
      for (const name of all) expect(RIBBON_ICONS).toContain(name);
      expect(accent).toBeGreaterThanOrEqual(5);
      expect(accent).toBeLessThanOrEqual(7);
    }
  });

  it("при каждом открытии — свой порядок", () => {
    const first = ribbonOf(seeded(1)).rows.flat().join();
    const second = ribbonOf(seeded(2)).rows.flat().join();
    expect(first).not.toBe(second);
  });
});
