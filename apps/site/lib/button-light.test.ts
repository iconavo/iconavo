import { describe, expect, it } from "vitest";
import {
  BUTTON_TARGETS,
  type LightDocument,
  type LightTarget,
  trackButtonLight,
} from "./button-light";
import { reachFrom, type SpotFrames } from "./spotlight";

// Поддельные документ, кнопка и кадры: модуль пользуется только слушателями документа, closest у цели
// события, рамкой кнопки, её атрибутами и style.setProperty.

class FakeButton implements LightTarget {
  readonly vars = new Map<string, string>();
  readonly attrs = new Map<string, string>();
  readonly style = {
    setProperty: (name: string, value: string) => {
      this.vars.set(name, value);
    },
  };
  getBoundingClientRect() {
    return { left: 100, top: 50, width: 120, height: 42 };
  }
  getAttribute(name: string) {
    return this.attrs.get(name) ?? null;
  }
  setAttribute(name: string, value: string) {
    this.attrs.set(name, value);
  }
  px(name: string) {
    return Number.parseFloat(this.vars.get(name) ?? "NaN");
  }
}

function setup() {
  const listeners = new Map<string, Set<(event: Event) => void>>();
  const options: AddEventListenerOptions[] = [];
  const doc: LightDocument = {
    addEventListener(type, listener, o) {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
      if (o) options.push(o);
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener);
    },
  };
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
  const button = new FakeButton();
  /** Цель события: внутри кнопки (closest находит её) или мимо. */
  const on = (hit: boolean) => ({
    closest: (selectors: string) => {
      expect(selectors).toBe(BUTTON_TARGETS);
      return hit ? button : null;
    },
  });
  const fire = (type: string, event: object) => {
    for (const listener of listeners.get(type) ?? []) {
      listener(event as unknown as Event);
    }
  };
  const detach = trackButtonLight(doc, frames);
  const count = () => [...listeners.values()].reduce((n, s) => n + s.size, 0);
  return { button, fire, on, flush, queue, detach, count, options };
}

describe("свет у кнопок", () => {
  it("курсор над кнопкой — точка света не чаще кадра, от левого верхнего угла кнопки", () => {
    const { button, fire, on, flush, queue } = setup();
    fire("pointermove", { target: on(true), clientX: 110, clientY: 60 });
    fire("pointermove", { target: on(true), clientX: 160, clientY: 71 });
    expect(queue.size).toBe(1);
    expect(button.vars.has("--btn-x")).toBe(false);
    flush();
    expect([button.px("--btn-x"), button.px("--btn-y")]).toEqual([60, 21]);
  });

  it("курсор мимо кнопок — ничего не ставит", () => {
    const { button, fire, on, flush, queue } = setup();
    fire("pointermove", { target: on(false), clientX: 110, clientY: 60 });
    fire("pointermove", { target: null, clientX: 110, clientY: 60 });
    expect(queue.size).toBe(0);
    flush();
    expect(button.vars.size).toBe(0);
  });

  it("нажатие — вспышка от места нажатия до дальнего угла, кадры чередуются", () => {
    const { button, fire, on } = setup();
    fire("pointerdown", { target: on(true), clientX: 130, clientY: 70 });
    expect([button.px("--btn-fx"), button.px("--btn-fy")]).toEqual([30, 20]);
    expect(button.px("--btn-fmax")).toBe(reachFrom(120, 42, 30, 20));
    // Касание без наведения: точка света — там же.
    expect([button.px("--btn-x"), button.px("--btn-y")]).toEqual([30, 20]);
    expect(button.getAttribute("data-flash")).toBe("1");
    fire("pointerdown", { target: on(true), clientX: 130, clientY: 70 });
    expect(button.getAttribute("data-flash")).toBe("2");
    fire("pointerdown", { target: on(true), clientX: 130, clientY: 70 });
    expect(button.getAttribute("data-flash")).toBe("1");
  });

  it("слушатели — пассивные; отписка снимает их и ждущий кадр", () => {
    const { fire, on, queue, detach, count, options } = setup();
    expect(count()).toBe(2);
    expect(options.every((o) => o.passive)).toBe(true);
    fire("pointermove", { target: on(true), clientX: 110, clientY: 60 });
    detach();
    expect(count()).toBe(0);
    expect(queue.size).toBe(0);
  });
});
