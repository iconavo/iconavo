import { afterEach, describe, expect, it, vi } from "vitest";
import {
  anchorIndex,
  anchorShift,
  keepScrollOnPanelSteps,
} from "./panel-anchor";
import { URL_EVENT } from "./url-query";

describe("опора прокрутки, пока открывается и закрывается панель", () => {
  const cards = [
    { top: -80, bottom: 20 },
    { top: 30, bottom: 130 },
    { top: 450, bottom: 550 },
    { top: 860, bottom: 960 },
  ];

  it("карточка иконки панели в окне — опора она", () => {
    expect(anchorIndex(cards, 2, 900)).toBe(2);
    // Видна хотя бы частью — тоже она.
    expect(anchorIndex(cards, 3, 900)).toBe(3);
  });

  it("её нет в окне или нет на странице — из видных целиком ближайшая к середине окна", () => {
    expect(anchorIndex([{ top: -500, bottom: -400 }, ...cards], 0, 900)).toBe(
      3,
    );
    expect(anchorIndex(cards, -1, 900)).toBe(2);
    // Из равных по расстоянию — первая.
    expect(
      anchorIndex(
        [
          { top: 340, bottom: 360 },
          { top: 540, bottom: 560 },
        ],
        -1,
        900,
      ),
    ).toBe(0);
  });

  it("без высоты (скрытые: свёрнутый список имён) — не опора, и иконка панели тоже (8 декабря 2026)", () => {
    const lines = [
      { top: 0, bottom: 0 },
      { top: 300, bottom: 340 },
    ];
    expect(anchorIndex(lines, -1, 900)).toBe(1);
    expect(anchorIndex(lines, 0, 900)).toBe(1);
  });

  it("ни одной карточки целиком — без опоры", () => {
    expect(anchorIndex([{ top: -80, bottom: 20 }], -1, 900)).toBe(-1);
    expect(anchorIndex([], -1, 900)).toBe(-1);
  });

  it("сдвиг страницы — на сколько уехала опора; меньше полупикселя — нисколько", () => {
    expect(anchorShift(450, 508)).toBe(58);
    expect(anchorShift(450, 342)).toBe(-108);
    expect(anchorShift(450, 450.4)).toBe(0);
  });
});

/**
 * Окно без DOM: адрес, режим восстановления прокрутки, прокрутка и кадр — только то, чем пользуется
 * keepScrollOnPanelSteps.
 */
function fakeWindow(address: string) {
  const target = new EventTarget();
  const url = new URL(address, "http://site");
  const scrolls: number[] = [];
  const frames: (() => void)[] = [];
  const win = Object.assign(target, {
    location: {
      get pathname() {
        return url.pathname;
      },
      get search() {
        return url.search;
      },
    },
    history: { scrollRestoration: "auto" },
    scrollY: 700,
    scrollTo: (o: { top: number }) => scrolls.push(o.top),
    setTimeout: () => 1,
    clearTimeout: () => {},
  });
  vi.stubGlobal("window", win);
  vi.stubGlobal("requestAnimationFrame", (cb: () => void) => frames.push(cb));
  vi.stubGlobal("cancelAnimationFrame", () => {});
  return {
    win,
    scrolls,
    /** Сменить адрес, как это делает история. */
    go: (next: string) => {
      const u = new URL(next, "http://site");
      url.pathname = u.pathname;
      url.search = u.search;
    },
    /** Отрисовать следующий кадр. */
    frame: () => {
      for (const cb of frames.splice(0)) cb();
    },
  };
}

describe("«назад» и «вперёд» панели не двигают страницу (9 декабря 2026)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("закрытие панели узнаётся, когда popstate пришёл первым", () => {
    const w = fakeWindow("/material-symbols?icon=material-symbols:123");
    const steps = keepScrollOnPanelSteps();
    w.go("/material-symbols");
    w.win.dispatchEvent(new Event("popstate"));
    w.win.dispatchEvent(new Event(URL_EVENT));
    expect(w.win.history.scrollRestoration).toBe("manual");
    w.frame();
    expect(w.scrolls).toEqual([700]);
    steps.stop();
  });

  it("и когда о новом адресе сайт узнал раньше popstate — переход с главной, React отрисовал его в обработчике Next.js", () => {
    const w = fakeWindow("/material-symbols?icon=material-symbols:123");
    const steps = keepScrollOnPanelSteps();
    w.go("/material-symbols");
    w.win.dispatchEvent(new Event(URL_EVENT));
    w.win.dispatchEvent(new Event("popstate"));
    expect(w.win.history.scrollRestoration).toBe("manual");
    w.frame();
    expect(w.scrolls).toEqual([700]);
    steps.stop();
  });

  it("«назад» на другую страницу сайта — не шаг панели: прокрутку восстанавливает браузер", () => {
    const w = fakeWindow("/material-symbols");
    const steps = keepScrollOnPanelSteps();
    // Открыли панель, потом перешли по ссылке на главную: переход по сайту URL_EVENT не шлёт, о нём
    // сообщает каркас (sync).
    w.go("/material-symbols?icon=material-symbols:123");
    w.win.dispatchEvent(new Event(URL_EVENT));
    w.go("/");
    steps.sync();
    // «Назад» — снова набор с открытой панелью.
    w.go("/material-symbols?icon=material-symbols:123");
    w.win.dispatchEvent(new Event("popstate"));
    expect(w.win.history.scrollRestoration).toBe("auto");
    w.frame();
    expect(w.scrolls).toEqual([]);
    steps.stop();
  });

  it("смена фильтра «назад» — не шаг панели", () => {
    const w = fakeWindow("/material-symbols?style=fill");
    const steps = keepScrollOnPanelSteps();
    w.go("/material-symbols");
    w.win.dispatchEvent(new Event("popstate"));
    expect(w.win.history.scrollRestoration).toBe("auto");
    steps.stop();
  });
});
