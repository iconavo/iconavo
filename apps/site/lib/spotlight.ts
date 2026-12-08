// Прожектор полей ввода (ADR-0038, уточнение «движение полей ввода», 8 декабря 2026; вариант B прототипа,
// выбор владельца): свет по рамке поля идёт за курсором, а в фокусе растекается по рамке до самого дальнего
// угла — от места щелчка или касания, с клавиатуры — от начала поля (у полей поиска — от лупы). Рисуют свет
// стили .spot в app/globals.css по CSS-переменным, которые ставит этот модуль:
// - --spot-x, --spot-y — курсор, px от левого верхнего угла рамки: за ним идут свет на рамке и свечение
//   внутри поля;
// - --spot-ox, --spot-oy — откуда растекается рамка фокуса, и --spot-reach — от этой точки до самого
//   дальнего угла: свет заливает рамку за одно время у поля любой ширины. Точка фокуса своя, а не курсор:
//   курсор уходит после щелчка, а рамка должна оставаться залитой целиком.
// Переменные ставятся через CSSOM (style.setProperty): политика CSP сайта запрещает атрибуты style в
// разметке, а не свойства из скрипта (так же — lib/grid-settings.ts, components/panel/PanelLayout.tsx).

import { type RefCallback, useCallback } from "react";

/** Запас света за дальним углом, px: край растекания мягкий. */
export const SPOT_MARGIN = 12;

/**
 * Фокус пришёл щелчком или касанием, если нажатие было не раньше чем за столько миллисекунд: на телефоне
 * фокус ставится после того, как палец отпустили, — через сотни миллисекунд после касания.
 */
export const POINTER_FOCUS_MS = 1000;

/**
 * С клавиатуры свет растекается от лупы — от её середины, px от левого края рамки: у поля поиска (.hero-field)
 * — рамка 1 px, поле 15 px и половина лупы 20 px; у «Filter by name» (.sidebar-filter) — поле 12 px и
 * половина лупы 16 px (app/globals.css).
 */
export const SEARCH_KEY_X = 26;
export const FILTER_KEY_X = 20;

/** От точки (x, y) до самого дальнего угла рамки width × height, px, с запасом SPOT_MARGIN. */
export function reachFrom(
  width: number,
  height: number,
  x: number,
  y: number,
): number {
  const far = Math.max(
    Math.hypot(x, y),
    Math.hypot(width - x, y),
    Math.hypot(x, height - y),
    Math.hypot(width - x, height - y),
  );
  return Math.ceil(far) + SPOT_MARGIN;
}

/** Свойства стиля — то, чем модуль пользуется у style. */
interface SpotStyle {
  setProperty(name: string, value: string): void;
}

/** Элемент с переменными света: ячейка кода, поле. */
export interface SpotTarget {
  readonly style: SpotStyle;
  getBoundingClientRect(): { left: number; top: number };
}

/** Слушатели событий — то, чем модуль пользуется у элемента. */
interface SpotEvents {
  addEventListener(type: string, listener: (event: Event) => void): void;
  removeEventListener(type: string, listener: (event: Event) => void): void;
}

/** Поле — то, чем модуль пользуется у него. */
export interface SpotElement extends SpotTarget, SpotEvents {
  readonly offsetWidth: number;
  readonly offsetHeight: number;
  contains(node: Node | null): boolean;
  querySelector(selectors: string): Element | null;
}

/** У этих элементов внутри рамки нажатие своё: поле ввода, кнопка «показать пароль», ссылки. */
const OWN_PRESS = "input, textarea, button, a, select";

/** Кадр отрисовки: свет за курсором ставится не чаще кадра. В тестах — подделка. */
export interface SpotFrames {
  request(callback: () => void): number;
  cancel(id: number): void;
}

/** Кадры браузера — requestAnimationFrame (общие с lib/button-light.ts). */
export const browserFrames: SpotFrames = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (id) => cancelAnimationFrame(id),
};

export interface SpotOptions {
  /**
   * Откуда свет растекается при фокусе с клавиатуры: px от левого края рамки. У полей поиска — середина
   * лупы, у остальных — левый край.
   */
  keyX?: number;
  frames?: SpotFrames;
  /** Есть ли у окна фокус: ушёл он из окна, а не из поля, — поле остаётся «в фокусе». В тестах — подделка. */
  hasFocus?: () => boolean;
}

/** Что модуль берёт из событий указателя, фокуса и нажатия мыши. */
type PointerLike = { clientX: number; clientY: number; timeStamp: number };
type FocusLike = { relatedTarget: unknown; timeStamp: number };
type PressLike = {
  target: { closest?: (selectors: string) => unknown } | null;
  preventDefault(): void;
};

/** Точка события указателя в рамке элемента, px. */
function pointIn(
  target: SpotTarget,
  event: { clientX: number; clientY: number },
): [number, number] {
  const box = target.getBoundingClientRect();
  return [event.clientX - box.left, event.clientY - box.top];
}

function putPoint(target: SpotTarget, x: number, y: number) {
  target.style.setProperty("--spot-x", `${x}px`);
  target.style.setProperty("--spot-y", `${y}px`);
}

/**
 * Свет у поля: следит за курсором и фокусом и ставит переменные. Возвращает отписку.
 * - Курсор над полем — точка света за ним, не чаще кадра.
 * - Нажатие на поле без фокуса — точка фокуса там же; поле уже в фокусе (щелчок, чтобы переставить
 *   каретку) — точка фокуса прежняя: рамка уже залита.
 * - Нажатие на рамку мимо поля ввода (лупа, отступы, Ctrl K) — фокус в поле ввода: свет идёт за курсором по
 *   всей рамке, и щёлкнуть можно в любом её месте.
 * - Фокус пришёл снаружи: нажатием (не раньше POINTER_FOCUS_MS) или при курсоре над полем — от курсора,
 *   иначе — от keyX посередине высоты. Фокус внутри поля (поле → кнопка «показать пароль») — не в счёт.
 * - Окно потеряло фокус и вернуло его (другая вкладка, другое приложение) — поле так и было в фокусе: рамка
 *   залита, точка фокуса прежняя. Иначе свет заливал бы рамку заново от лупы, и дальний край на миг гас.
 */
export function attachSpotlight(
  field: SpotElement,
  options: SpotOptions = {},
): () => void {
  const keyX = options.keyX ?? 0;
  const frames = options.frames ?? browserFrames;
  const hasFocus = options.hasFocus ?? (() => document.hasFocus());
  let pending = 0;
  let x = 0;
  let y = 0;
  let inside = false;
  let focused = false;
  let downAt = Number.NEGATIVE_INFINITY;

  const putOrigin = (ox: number, oy: number) => {
    field.style.setProperty("--spot-ox", `${ox}px`);
    field.style.setProperty("--spot-oy", `${oy}px`);
    field.style.setProperty(
      "--spot-reach",
      `${reachFrom(field.offsetWidth, field.offsetHeight, ox, oy)}px`,
    );
  };
  const fromOutside = (event: Event) =>
    !field.contains(
      (event as unknown as FocusLike).relatedTarget as Node | null,
    );

  const onMove = (event: Event) => {
    [x, y] = pointIn(field, event as unknown as PointerLike);
    if (pending === 0) {
      pending = frames.request(() => {
        pending = 0;
        putPoint(field, x, y);
      });
    }
  };
  const onDown = (event: Event) => {
    const e = event as unknown as PointerLike;
    [x, y] = pointIn(field, e);
    putPoint(field, x, y);
    downAt = e.timeStamp;
    if (!focused) putOrigin(x, y);
  };
  // Фокус ставит нажатие мыши (mousedown): на телефоне оно приходит после касания — в нём фокус открывает
  // клавиатуру.
  const onPress = (event: Event) => {
    const e = event as unknown as PressLike;
    if (e.target?.closest?.(OWN_PRESS)) return;
    const input = field.querySelector("input, textarea");
    if (input === null) return;
    e.preventDefault();
    (input as HTMLElement).focus();
  };
  const onEnter = () => {
    inside = true;
  };
  const onLeave = () => {
    inside = false;
  };
  const onFocusIn = (event: Event) => {
    // Уже в фокусе — окно вернуло фокус полю: рамка и так залита.
    if (!fromOutside(event) || focused) return;
    focused = true;
    const e = event as unknown as FocusLike;
    if (inside || e.timeStamp - downAt <= POINTER_FOCUS_MS) {
      putPoint(field, x, y);
      putOrigin(x, y);
    } else {
      putOrigin(keyX, field.offsetHeight / 2);
    }
  };
  const onFocusOut = (event: Event) => {
    if (!fromOutside(event)) return;
    // Фокус ушёл из окна, а не из поля: оно остаётся активным элементом и получит фокус обратно.
    const toNowhere =
      (event as unknown as FocusLike).relatedTarget === null ||
      (event as unknown as FocusLike).relatedTarget === undefined;
    if (toNowhere && !hasFocus()) return;
    focused = false;
  };

  const listeners: [string, (event: Event) => void][] = [
    ["pointermove", onMove],
    ["pointerdown", onDown],
    ["mousedown", onPress],
    ["pointerenter", onEnter],
    ["pointerleave", onLeave],
    ["focusin", onFocusIn],
    ["focusout", onFocusOut],
  ];
  for (const [type, listener] of listeners) {
    field.addEventListener(type, listener);
  }
  return () => {
    for (const [type, listener] of listeners) {
      field.removeEventListener(type, listener);
    }
    if (pending !== 0) frames.cancel(pending);
  };
}

/**
 * Свет у клеток кода из письма: курсор над рамкой клеток — у каждой клетки своя точка света (клетки не
 * получают событий: поверх них прозрачное поле ввода). Растекания нет: активную клетку показывает её рамка.
 */
export function attachSpotlightCells(
  box: SpotEvents,
  cells: () => Iterable<SpotTarget>,
  frames: SpotFrames = browserFrames,
): () => void {
  let pending = 0;
  let last: { clientX: number; clientY: number } | undefined;
  const onMove = (event: Event) => {
    const { clientX, clientY } = event as unknown as PointerLike;
    last = { clientX, clientY };
    if (pending === 0) {
      pending = frames.request(() => {
        pending = 0;
        if (last === undefined) return;
        for (const cell of cells()) putPoint(cell, ...pointIn(cell, last));
      });
    }
  };
  box.addEventListener("pointermove", onMove);
  return () => {
    box.removeEventListener("pointermove", onMove);
    if (pending !== 0) frames.cancel(pending);
  };
}

/** Свет у поля в React: ref элемента рамки (React 19 снимает слушатели сам, по отписке из ref). */
export function useSpotlight<T extends HTMLElement>(keyX = 0): RefCallback<T> {
  return useCallback(
    (field: T | null) =>
      field === null ? undefined : attachSpotlight(field, { keyX }),
    [keyX],
  );
}

/** Свет у клеток кода в React: ref рамки клеток, клетки — по селектору внутри неё. */
export function useSpotlightCells<T extends HTMLElement>(
  selector: string,
): RefCallback<T> {
  return useCallback(
    (box: T | null) =>
      box === null
        ? undefined
        : attachSpotlightCells(box, () =>
            box.querySelectorAll<HTMLElement>(selector),
          ),
    [selector],
  );
}
