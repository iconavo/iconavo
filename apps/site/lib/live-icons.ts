// Живые иконки (ADR-0038, уточнение «движение кнопок», шаг 2): значок в кнопке показывает действие. У значка —
// пометка data-live по смыслу (крестик поворачивается, шестерёнка вращается, стрелка скачивания качается…);
// наведение и состояния рисуют стили (app/globals.css, «Кнопки: живые иконки»). Здесь — разовые движения по
// действию человека: «хлопок» при смене значка (положили в рюкзак — галочка, подписка, выбор плитки) и
// «прыжок» рюкзака. По действию, а не по состоянию: иначе значки «хлопали» бы при загрузке страницы и каждый
// раз, когда кнопки плитки появляются под курсором.

import { reducedMotion } from "./motion";

/** Разовое движение значка: «хлопок» при смене рисунка или «прыжок». */
export type LiveMove = "pop" | "hop";

/** Атрибут разового движения у значка: стили запускают по нему анимацию. */
export const LIVE_PLAY = "data-live-play";

/** Значок — то, чем функция пользуется у него. */
export interface LiveIcon {
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  getBoundingClientRect(): unknown;
  addEventListener(
    type: "animationend",
    listener: (event: Event) => void,
  ): void;
  removeEventListener(
    type: "animationend",
    listener: (event: Event) => void,
  ): void;
}

/** Кнопка или подпись, внутри которой значки. */
export interface LiveScope {
  querySelectorAll(selectors: string): Iterable<unknown>;
}

/**
 * Сыграть движение у значков внутри кнопки — у всех [data-live]: у «Add to backpack» страницы иконки их два,
 * широкий и узкий, а виден один. Повторное нажатие начинает движение заново; по концу анимации пометка
 * снимается. «Уменьшить движение» — ничего.
 */
export function playLive(
  scope: LiveScope | null,
  move: LiveMove,
  quiet: () => boolean = reducedMotion,
): void {
  if (scope === null || quiet()) return;
  for (const found of scope.querySelectorAll("[data-live]")) {
    const icon = found as LiveIcon;
    icon.removeAttribute(LIVE_PLAY);
    // Чтение раскладки между снятием и установкой — анимация начнётся заново, а не продолжится.
    icon.getBoundingClientRect();
    icon.setAttribute(LIVE_PLAY, move);
    const end = (event: Event) => {
      if (event.target !== (icon as unknown)) return;
      icon.removeAttribute(LIVE_PLAY);
      icon.removeEventListener("animationend", end);
    };
    icon.addEventListener("animationend", end);
  }
}
