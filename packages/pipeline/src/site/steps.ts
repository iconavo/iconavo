// Шаги проверки сайта в одном запуске (ускорение CI, 9 декабря 2026, ADR-0035): --only= — только эти
// шаги, --skip= — все, кроме этих. В CI задача site идёт с --skip=canary, а задача canary — с
// --only=canary: контрольный запуск — своей машиной, параллельно, и новый шаг попадает в site сам.

import { SITE_STEPS, type SiteStep } from "./check.js";

/** Шаги, которых нет в SITE_STEPS. */
export const unknownSteps = (steps: readonly string[]) =>
  steps.filter((step) => !(SITE_STEPS as readonly string[]).includes(step));

/**
 * Шаги запуска по порядку SITE_STEPS: только `only`, если он задан, и без `skip`. Без обоих —
 * undefined: все шаги.
 */
export function pickSteps(
  only?: readonly string[],
  skip?: readonly string[],
): SiteStep[] | undefined {
  if (only === undefined && skip === undefined) return undefined;
  return SITE_STEPS.filter(
    (step) =>
      (only === undefined || only.includes(step)) &&
      !(skip ?? []).includes(step),
  );
}
