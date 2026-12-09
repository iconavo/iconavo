// Новые карточки выдачи поиска проявляются лесенкой (ADR-0040, решение владельца 9 декабря 2026): полная
// выдача пришла после выдачи по словам, и карточки, которые добавил поиск по смыслу, не появляются рывком.
// Web Animations API, как у остальных переходов сайта (lib/motion.ts): атрибутов style нет, строгая CSP их
// и не пустила бы. При «уменьшить движение» в системе — без анимации.

import { reducedMotion } from "./motion";

/** Длительность появления одной карточки. */
export const REVEAL_MS = 240;
/** Шаг лесенки. */
export const REVEAL_STEP_MS = 20;
/** Ступеней лесенки: дальше карточки появляются вместе — длинная выдача не тянется секундами. */
export const REVEAL_STEPS = 24;

/** Задержка n-й новой карточки (с нуля). */
export const revealDelay = (n: number): number =>
  Math.min(n, REVEAL_STEPS) * REVEAL_STEP_MS;

/**
 * Проявить карточки-ссылки внутри root, которых нет среди old (имена иконок): проявление и подъём на 6 px.
 * Возвращает, сколько карточек анимировано.
 */
export function revealCards(
  root: ParentNode,
  old: ReadonlySet<string>,
): number {
  if (reducedMotion()) return 0;
  let n = 0;
  for (const link of root.querySelectorAll<HTMLElement>("a.icon-card-link")) {
    const icon = link.dataset.icon;
    if (icon === undefined || old.has(icon)) continue;
    (link.closest("li") ?? link).animate(
      [
        { opacity: 0, transform: "translateY(0.375rem) scale(0.98)" },
        { opacity: 1, transform: "none" },
      ],
      {
        duration: REVEAL_MS,
        delay: revealDelay(n),
        easing: "cubic-bezier(0.25, 1, 0.5, 1)",
        fill: "backwards",
      },
    );
    n += 1;
  }
  return n;
}
