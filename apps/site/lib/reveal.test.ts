import { describe, expect, it } from "vitest";
import { REVEAL_STEP_MS, REVEAL_STEPS, revealDelay } from "./reveal";

describe("новые карточки выдачи проявляются лесенкой (ADR-0040, 9 декабря 2026)", () => {
  it("ступень за ступенью, а длинная выдача — вместе после последней ступени", () => {
    expect(revealDelay(0)).toBe(0);
    expect(revealDelay(3)).toBe(3 * REVEAL_STEP_MS);
    expect(revealDelay(REVEAL_STEPS)).toBe(REVEAL_STEPS * REVEAL_STEP_MS);
    expect(revealDelay(200)).toBe(REVEAL_STEPS * REVEAL_STEP_MS);
    // Вся лесенка — меньше полсекунды.
    expect(REVEAL_STEPS * REVEAL_STEP_MS).toBeLessThan(500);
  });
});
