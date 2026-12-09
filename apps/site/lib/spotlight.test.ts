import { describe, expect, it } from "vitest";
import {
  attachSpotlight,
  attachSpotlightCells,
  POINTER_FOCUS_MS,
  reachFrom,
  SPOT_MARGIN,
  type SpotElement,
  type SpotFrames,
  type SpotTarget,
} from "./spotlight";

// Поддельные поле, клетки и кадры: модуль пользуется у элемента только слушателями, рамкой, размерами,
// contains и style.setProperty.

class FakeTarget implements SpotTarget {
  readonly vars = new Map<string, string>();
  readonly style = {
    setProperty: (name: string, value: string) => {
      this.vars.set(name, value);
    },
  };
  constructor(
    readonly left: number,
    readonly top: number,
  ) {}
  getBoundingClientRect() {
    return { left: this.left, top: this.top };
  }
  px(name: string): number {
    return Number.parseFloat(this.vars.get(name) ?? "NaN");
  }
}

class FakeField extends FakeTarget implements SpotElement {
  readonly offsetWidth = 352;
  readonly offsetHeight = 44;
  readonly listeners = new Map<string, Set<(event: Event) => void>>();
  /** Элементы внутри поля: поле ввода, кнопка «показать пароль». */
  readonly inner = new Set<unknown>(["input", "eye"]);
  /** Сколько раз фокус ставили в поле ввода нажатием на рамку. */
  focusCalls = 0;
  contains(node: Node | null) {
    return node === (this as unknown) || this.inner.has(node);
  }
  querySelector(selectors: string) {
    if (selectors !== "input, textarea") return null;
    return {
      focus: () => {
        this.focusCalls += 1;
      },
    } as unknown as Element;
  }
  /** Нажатие мыши: target — то, во что попали; own — оно внутри поля ввода или кнопки. */
  press(own: boolean) {
    let prevented = false;
    this.fire("mousedown", {
      target: { closest: () => (own ? {} : null) },
      preventDefault: () => {
        prevented = true;
      },
    });
    return prevented;
  }
  addEventListener(type: string, listener: (event: Event) => void) {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }
  removeEventListener(type: string, listener: (event: Event) => void) {
    this.listeners.get(type)?.delete(listener);
  }
  fire(type: string, event: object = {}) {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event as unknown as Event);
    }
  }
  /** Нажатие в точке (x, y) рамки в момент t. */
  down(x: number, y: number, t: number) {
    this.fire("pointerdown", {
      clientX: this.left + x,
      clientY: this.top + y,
      timeStamp: t,
    });
  }
  move(x: number, y: number) {
    this.fire("pointermove", { clientX: this.left + x, clientY: this.top + y });
  }
  focusFrom(relatedTarget: unknown, t: number) {
    this.fire("focusin", { relatedTarget, timeStamp: t });
  }
  get origin() {
    return [this.px("--spot-ox"), this.px("--spot-oy")];
  }
  get point() {
    return [this.px("--spot-x"), this.px("--spot-y")];
  }
  get listenerCount() {
    return [...this.listeners.values()].reduce((n, s) => n + s.size, 0);
  }
}

function fakeFrames() {
  const queue = new Map<number, () => void>();
  let next = 0;
  const frames: SpotFrames = {
    request(callback) {
      next += 1;
      queue.set(next, callback);
      return next;
    },
    cancel(id) {
      queue.delete(id);
    },
  };
  const flush = () => {
    for (const [id, callback] of [...queue]) {
      queue.delete(id);
      callback();
    }
  };
  return { frames, flush, queue };
}

function setup(keyX?: number) {
  const field = new FakeField(100, 200);
  const { frames, flush, queue } = fakeFrames();
  /** Фокус у окна: false — пользователь ушёл в другую вкладку или приложение. */
  const win = { focus: true };
  const detach = attachSpotlight(field, {
    keyX,
    frames,
    hasFocus: () => win.focus,
  });
  return { field, flush, queue, detach, win };
}

describe("дальность света — до самого дальнего угла рамки", () => {
  it("от левого края посередине — до правого угла, с запасом", () => {
    expect(reachFrom(352, 44, 0, 22)).toBe(
      Math.ceil(Math.hypot(352, 22)) + SPOT_MARGIN,
    );
  });
  it("из середины — вдвое ближе, а из любого угла — по диагонали", () => {
    expect(reachFrom(352, 44, 176, 22)).toBe(
      Math.ceil(Math.hypot(176, 22)) + SPOT_MARGIN,
    );
    expect(reachFrom(1136, 54, 1136, 54)).toBe(
      Math.ceil(Math.hypot(1136, 54)) + SPOT_MARGIN,
    );
  });
});

describe("свет у поля", () => {
  it("курсор над полем — точка света не чаще кадра, в рамке поля", () => {
    const { field, flush, queue } = setup();
    field.move(10, 5);
    field.move(40, 12);
    expect(queue.size).toBe(1);
    expect(field.vars.has("--spot-x")).toBe(false);
    flush();
    expect(field.point).toEqual([40, 12]);
  });

  it("щелчок по полю без фокуса — рамка растекается от места щелчка до дальнего угла", () => {
    const { field } = setup();
    field.down(300, 30, 1000);
    expect(field.origin).toEqual([300, 30]);
    field.focusFrom(null, 1004);
    expect(field.origin).toEqual([300, 30]);
    expect(field.px("--spot-reach")).toBe(reachFrom(352, 44, 300, 30));
  });

  it("касание на телефоне: фокус — после того как отпустили палец, всё равно от места касания", () => {
    const { field } = setup(26);
    field.fire("pointerenter");
    field.down(120, 20, 5000);
    field.fire("pointerleave");
    field.focusFrom(null, 5000 + POINTER_FOCUS_MS - 1);
    expect(field.origin).toEqual([120, 20]);
  });

  it("фокус с клавиатуры — от keyX посередине высоты (у поиска — от лупы)", () => {
    const { field } = setup(26);
    field.down(300, 30, 1000);
    field.fire("focusout", { relatedTarget: null });
    field.focusFrom(null, 1000 + POINTER_FOCUS_MS + 1);
    expect(field.origin).toEqual([26, 22]);
    expect(field.px("--spot-reach")).toBe(reachFrom(352, 44, 26, 22));
  });

  it("без keyX — от левого края", () => {
    const { field } = setup();
    field.focusFrom(null, 50);
    expect(field.origin).toEqual([0, 22]);
  });

  it("курсор над полем и Ctrl K — свет растекается от курсора", () => {
    const { field } = setup(26);
    field.fire("pointerenter");
    field.move(200, 10);
    field.focusFrom("body", 90_000);
    expect(field.origin).toEqual([200, 10]);
    expect(field.point).toEqual([200, 10]);
  });

  it("щелчок в поле, которое уже в фокусе, — точка фокуса прежняя, рамка не перезаливается", () => {
    const { field } = setup();
    field.down(176, 22, 1000);
    field.focusFrom(null, 1002);
    const reach = field.px("--spot-reach");
    field.down(10, 22, 3000);
    expect(field.origin).toEqual([176, 22]);
    expect(field.px("--spot-reach")).toBe(reach);
    expect(field.point).toEqual([10, 22]);
  });

  it("фокус внутри поля (поле → кнопка «показать пароль») — не новый фокус", () => {
    const { field } = setup();
    field.down(100, 22, 1000);
    field.focusFrom(null, 1001);
    field.fire("focusout", { relatedTarget: "eye" });
    field.focusFrom("input", 9000);
    expect(field.origin).toEqual([100, 22]);
    // Фокус остался в поле: щелчок не переставляет точку фокуса.
    field.down(300, 22, 9500);
    expect(field.origin).toEqual([100, 22]);
  });

  it("окно потеряло фокус и вернуло его — рамка не перезаливается, точка фокуса прежняя", () => {
    const { field, win } = setup(26);
    field.down(176, 22, 1000);
    field.focusFrom(null, 1002);
    const reach = field.px("--spot-reach");
    // Другая вкладка: фокус уходит из окна «в никуда», а потом возвращается полю.
    win.focus = false;
    field.fire("focusout", { relatedTarget: null });
    win.focus = true;
    field.focusFrom(null, 60_000);
    expect(field.origin).toEqual([176, 22]);
    expect(field.px("--spot-reach")).toBe(reach);
  });

  it("щелчок мимо полей (фокус «в никуда», окно в фокусе) — фокус ушёл, с клавиатуры — снова от лупы", () => {
    const { field } = setup(26);
    field.down(176, 22, 1000);
    field.focusFrom(null, 1002);
    field.fire("focusout", { relatedTarget: null });
    field.focusFrom(null, 60_000);
    expect(field.origin).toEqual([26, 22]);
  });

  it("фокус ушёл из поля — следующий щелчок снова ставит точку фокуса", () => {
    const { field } = setup();
    field.down(100, 22, 1000);
    field.focusFrom(null, 1001);
    field.fire("focusout", { relatedTarget: "elsewhere" });
    field.down(300, 22, 5000);
    expect(field.origin).toEqual([300, 22]);
  });

  it("нажатие на рамку мимо поля ввода (лупа, отступ) — фокус в поле ввода", () => {
    const { field } = setup();
    expect(field.press(false)).toBe(true);
    expect(field.focusCalls).toBe(1);
  });

  it("нажатие на само поле ввода или на кнопку — как обычно, без подмены", () => {
    const { field } = setup();
    expect(field.press(true)).toBe(false);
    expect(field.focusCalls).toBe(0);
  });

  it("отписка снимает слушатели и ждущий кадр", () => {
    const { field, queue, detach } = setup();
    expect(field.listenerCount).toBe(7);
    field.move(5, 5);
    expect(queue.size).toBe(1);
    detach();
    expect(field.listenerCount).toBe(0);
    expect(queue.size).toBe(0);
  });
});

describe("свет у клеток кода", () => {
  it("у каждой клетки — своя точка курсора, не чаще кадра", () => {
    const box = new FakeField(100, 200);
    const cells = [0, 1, 2].map((i) => new FakeTarget(100 + i * 60, 200));
    const { frames, flush, queue } = fakeFrames();
    const detach = attachSpotlightCells(box, () => cells, frames);
    box.fire("pointermove", { clientX: 170, clientY: 228 });
    box.fire("pointermove", { clientX: 190, clientY: 230 });
    expect(queue.size).toBe(1);
    flush();
    expect(cells.map((c) => [c.px("--spot-x"), c.px("--spot-y")])).toEqual([
      [90, 30],
      [30, 30],
      [-30, 30],
    ]);
    detach();
    expect(box.listenerCount).toBe(0);
  });
});
