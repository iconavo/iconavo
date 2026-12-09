// Свет у кнопок сайта (ADR-0038, уточнение «движение кнопок», 8 декабря 2026; вариант «Свет» прототипа —
// выбор владельца): у кнопок со своей формой — заливкой или рамкой — под курсором мягкий свет, у кнопок с
// обводкой — и по рамке; нажатие — вспышка от места нажатия до дальнего угла. Рисуют свет стили
// (app/globals.css, раздел «Кнопки»: там же — какие кнопки светятся) по переменным, которые этот модуль ставит
// любой кнопке или ссылке под курсором:
// - --btn-x, --btn-y — курсор, px от левого верхнего угла кнопки;
// - --btn-fx, --btn-fy — место нажатия, --btn-fmax — от него до дальнего угла (радиус вспышки);
// - data-flash="1" | "2" — по очереди на каждом нажатии: два одинаковых набора кадров, и вспышка начинается
//   заново, даже если прежняя не кончилась.
// Один слушатель на документ. Переменные — через CSSOM (style.setProperty): политика CSP сайта запрещает
// атрибуты style в разметке, а не свойства из скрипта (как lib/spotlight.ts).

import { browserFrames, reachFrom, type SpotFrames } from "./spotlight";

/** Кому модуль ставит переменные: стили решают, светится ли элемент. */
export const BUTTON_TARGETS = "button, a, label, [role='button']";

/** Кнопка — то, чем модуль пользуется у неё. */
export interface LightTarget {
  readonly style: { setProperty(name: string, value: string): void };
  getBoundingClientRect(): {
    left: number;
    top: number;
    width: number;
    height: number;
  };
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
}

/** Документ — то, чем модуль пользуется у него. */
export interface LightDocument {
  addEventListener(
    type: string,
    listener: (event: Event) => void,
    options?: AddEventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: (event: Event) => void): void;
}

type PointerLike = {
  target: { closest?: (selectors: string) => unknown } | null;
  clientX: number;
  clientY: number;
};

/** Следит за курсором и нажатиями во всём документе. Возвращает отписку. */
export function trackButtonLight(
  doc: LightDocument,
  frames: SpotFrames = browserFrames,
): () => void {
  let pending = 0;
  let target: LightTarget | null = null;
  let x = 0;
  let y = 0;
  const buttonOf = (event: Event): LightTarget | null =>
    ((event as unknown as PointerLike).target?.closest?.(BUTTON_TARGETS) ??
      null) as LightTarget | null;
  const onMove = (event: Event) => {
    const button = buttonOf(event);
    if (button === null) return;
    const { clientX, clientY } = event as unknown as PointerLike;
    const box = button.getBoundingClientRect();
    target = button;
    x = clientX - box.left;
    y = clientY - box.top;
    if (pending === 0) {
      pending = frames.request(() => {
        pending = 0;
        target?.style.setProperty("--btn-x", `${x}px`);
        target?.style.setProperty("--btn-y", `${y}px`);
      });
    }
  };
  const onDown = (event: Event) => {
    const button = buttonOf(event);
    if (button === null) return;
    const { clientX, clientY } = event as unknown as PointerLike;
    const box = button.getBoundingClientRect();
    const fx = clientX - box.left;
    const fy = clientY - box.top;
    // Касание на телефоне — без наведения: точка света тоже здесь.
    button.style.setProperty("--btn-x", `${fx}px`);
    button.style.setProperty("--btn-y", `${fy}px`);
    button.style.setProperty("--btn-fx", `${fx}px`);
    button.style.setProperty("--btn-fy", `${fy}px`);
    button.style.setProperty(
      "--btn-fmax",
      `${reachFrom(box.width, box.height, fx, fy)}px`,
    );
    button.setAttribute(
      "data-flash",
      button.getAttribute("data-flash") === "1" ? "2" : "1",
    );
  };
  doc.addEventListener("pointermove", onMove, { passive: true });
  doc.addEventListener("pointerdown", onDown, { passive: true });
  return () => {
    doc.removeEventListener("pointermove", onMove);
    doc.removeEventListener("pointerdown", onDown);
    if (pending !== 0) frames.cancel(pending);
  };
}
