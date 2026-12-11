// Сценарии боковой панели и страницы иконки проверки сайта (шаг 4 фазы 4, ADR-0041; редизайн — панель во
// всю высоту страницы): панель мышью и с клавиатуры, сетка не прыгает при открытии и закрытии, каталог и
// поиск при открытой панели, раскладка на разной ширине окна, страница иконки и шторка на телефоне. Ошибки
// сценария — список «не так»; контрольный запуск подкладывает поломки скриптом до страницы и ждёт, что
// список не пуст.

import type { Browser, Page, Request } from "playwright";
import { type AxeViolation, axe, axeVerdict, runAxe } from "../sandbox/axe.js";
import {
  allViolations,
  fail,
  pass,
  recordViolations,
  shot,
  type Verdict,
  watch,
} from "../sandbox/verdict.js";
import {
  CATALOG_SET,
  CRAWL_ICON_NAMES,
  DESKTOP,
  PANEL_WAIT_MS,
  PHONE,
  STYLES_SET,
} from "./config.js";
import { type CrawledPage, iconPagesProblems } from "./crawl.js";

export interface PanelCheckOptions {
  base: string;
  pages: CrawledPage[];
}

/** Панель в своём месте справа от страницы (#page-panel); уходящая копия — не она. */
const PANEL = "#page-panel > aside.icon-panel";

/** Что видно в панели и вокруг неё. Выполняется в браузере. */
function panelFacts() {
  const panel = document.querySelector("#page-panel > aside.icon-panel");
  const active = document.activeElement as HTMLElement | null;
  const box = panel?.getBoundingClientRect();
  const state = history.state as { iconavoPanel?: unknown } | null;
  const root = document.documentElement;
  return {
    open: panel !== null,
    icon: panel?.getAttribute("data-panel-icon") ?? "",
    focusInPanel: panel?.contains(active) === true,
    focusTitle: active?.id === "icon-panel-title",
    focusIcon: active?.getAttribute("data-icon") ?? "",
    search: decodeURIComponent(location.search),
    history: history.length,
    marker: typeof state?.iconavoPanel === "string",
    /** Сколько превью нарисовано (светлое и тёмное). */
    drawn: [...(panel?.querySelectorAll(".panel-preview svg") ?? [])].filter(
      (svg) => svg.childNodes.length > 0,
    ).length,
    color: panel?.querySelector('input[type="color"]') != null,
    stroke: panel?.querySelector('input[type="range"]') != null,
    position: panel ? getComputedStyle(panel).position : "",
    left: box?.left ?? 0,
    top: box?.top ?? 0,
    right: box?.right ?? 0,
    bottom: box?.bottom ?? 0,
    width: innerWidth,
    /** Правый край затемнения шторки: оно, как и шторка, закреплено во весь экран — по нему её ширина. */
    backdrop:
      document
        .querySelector("#page-panel > .panel-backdrop")
        ?.getBoundingClientRect().right ?? 0,
    height: root.clientHeight,
    wide: root.scrollWidth > root.clientWidth,
  };
}

type Facts = ReturnType<typeof panelFacts>;
const facts = (page: Page): Promise<Facts> => page.evaluate(panelFacts);

/** Гидратация закончилась — у main есть данные React. */
export async function hydrated(page: Page) {
  await page.waitForFunction(
    () => {
      const main = document.querySelector("main");
      return (
        main !== null &&
        Object.keys(main).some((key) => key.startsWith("__reactFiber$"))
      );
    },
    null,
    { timeout: 60_000 },
  );
}

/**
 * Страница успокоилась: прошло несколько кадров (высоту панели по прокрутке пересчитывает кадр после события
 * прокрутки, lib/panel-fit.ts) и закончились движения — переезд карточек, появление и уход панели
 * (бесконечные анимации не в счёт).
 */
async function settled(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        let left = 3;
        const tick = () => {
          left -= 1;
          if (left === 0) done();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
  await page
    .waitForFunction(
      () =>
        document
          .getAnimations()
          .every(
            (a) =>
              a.playState !== "running" ||
              !Number.isFinite(Number(a.effect?.getComputedTiming().endTime)),
          ),
      null,
      { timeout: 5_000 },
    )
    .catch(() => {});
}

/** Панель открыта с этой иконкой, оба превью нарисованы, движения закончились. */
async function shown(page: Page, icon: string): Promise<Facts> {
  await page
    .waitForFunction(
      ([selector, name]) => {
        const panel = document.querySelector(selector as string);
        return (
          panel !== null &&
          panel.getAttribute("data-panel-icon") === name &&
          [...panel.querySelectorAll(".panel-preview svg")].filter(
            (svg) => svg.childNodes.length > 0,
          ).length === 2
        );
      },
      [PANEL, icon],
      { timeout: PANEL_WAIT_MS },
    )
    .catch(() => {});
  await settled(page);
  return facts(page);
}

async function closed(page: Page): Promise<Facts> {
  await page
    .waitForFunction(
      () =>
        !document.querySelector("#page-panel > aside.icon-panel") &&
        !document.querySelector(".panel-leaving"),
      null,
      { timeout: PANEL_WAIT_MS },
    )
    .catch(() => {});
  await settled(page);
  return facts(page);
}

/**
 * Следить покадрово, пока панель открывается: не стала ли страница шире окна и не прокрутилась ли вбок
 * (18 ноября 2026: место панели с полем в колонке нулевой ширины давало 28 px лишней ширины, а фокус на
 * заголовке панели прокручивал к нему страницу). Выполняется в браузере.
 */
function watchSideways() {
  const seen = { x: 0, wide: 0 };
  (window as unknown as { __sideways?: typeof seen }).__sideways = seen;
  let left = 120;
  const tick = () => {
    const root = document.documentElement;
    seen.x = Math.max(seen.x, Math.abs(Math.round(window.scrollX)));
    seen.wide = Math.max(seen.wide, root.scrollWidth - root.clientWidth);
    left -= 1;
    if (left > 0) requestAnimationFrame(tick);
  };
  tick();
}

/** Что насмотрел watchSideways. */
const sideways = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { __sideways?: { x: number; wide: number } })
        .__sideways ?? { x: 0, wide: 0 },
  );

/** Метки анимаций перехода панели на сайте (apps/site/components/panel/PanelLayout.tsx). */
const MOTION_IDS = ["iconavo-flip", "iconavo-panel-slide"];

/**
 * Останавливать анимации перехода панели в самом их начале: тогда видно, с какого вида движение
 * начинается, — и проверка не зависит от скорости машины. Выполняется в браузере.
 */
function holdMotion(ids: string[]) {
  const held: Animation[] = [];
  const w = window as unknown as {
    __held?: Animation[];
    __animate?: typeof Element.prototype.animate;
  };
  w.__held = held;
  const animate = Element.prototype.animate;
  w.__animate = animate;
  Element.prototype.animate = function (frames, options) {
    const animation = animate.call(this, frames, options);
    if (
      typeof options === "object" &&
      options !== null &&
      ids.includes(String(options.id))
    ) {
      animation.pause();
      animation.currentTime = 0;
      held.push(animation);
    }
    return animation;
  };
}

/**
 * Доиграть остановленные анимации разом и вернуть Element.prototype.animate: дальше сценарий в этом же
 * документе (закрытие панели) идёт с настоящими анимациями. Ответ — сколько их было. В браузере.
 */
function releaseMotion() {
  const w = window as unknown as {
    __held?: Animation[];
    __animate?: typeof Element.prototype.animate;
  };
  const held = w.__held ?? [];
  for (const animation of held) animation.finish();
  if (w.__animate !== undefined) Element.prototype.animate = w.__animate;
  return held.length;
}

/** Места того, что переезжает, когда открывается панель. Выполняется в браузере. */
function motionFacts(icon: string) {
  const rect = (element: Element | null | undefined) => {
    const r = element?.getBoundingClientRect();
    return r === undefined
      ? undefined
      : { left: r.left, top: r.top, width: r.width, height: r.height };
  };
  let link: HTMLElement | undefined;
  for (const a of document.querySelectorAll<HTMLElement>("a.icon-card-link")) {
    if (a.dataset.icon === icon) link = a;
  }
  return {
    card: rect(link?.parentElement),
    cardIcon: rect(link?.querySelector("svg")),
    cardName: rect(link?.querySelector(".icon-cell-name")),
    first: rect(document.querySelector(".icon-grid > li")),
    subscribe: rect(document.querySelector(".subscribe")),
    field: rect(document.querySelector(".grid-field")),
    fieldIcon: rect(document.querySelector(".grid-field .hero-field-icon")),
    pages: rect(document.querySelector(".grid-bar .pagination")),
    panel: rect(document.querySelector("#page-panel > aside.icon-panel")),
    /**
     * Ширина колонки под панель по стилям: 0 — колонки нет. С открытой панелью <main> — подсетка (subgrid), и
     * колонки задаёт .app-column: панель отодвигает подвал (23 ноября 2026).
     */
    column: (() => {
      const main = document.querySelector("main") as Element;
      const own = getComputedStyle(main).gridTemplateColumns;
      const tracks = own.startsWith("subgrid")
        ? getComputedStyle(main.parentElement as Element).gridTemplateColumns
        : own;
      return Number.parseFloat(tracks.split(" ").at(-1) ?? "0");
    })(),
    /** Переходы ширины колонок в стилях: с ними страница раскладывается заново в каждом кадре. */
    transitions: document
      .getAnimations()
      .filter(
        (a) =>
          (a as CSSTransition).transitionProperty === "grid-template-columns",
      ).length,
  };
}

type MotionRect = NonNullable<ReturnType<typeof motionFacts>["card"]>;

/** Где страница и содержимое панели по вертикали и куда вести мышь. Выполняется в браузере. */
function scrollFacts() {
  const panel = document.querySelector("#page-panel > aside.icon-panel");
  const card = document.querySelector("a.icon-card-link");
  const p = panel?.getBoundingClientRect();
  const c = card?.getBoundingClientRect();
  return {
    page: Math.round(window.scrollY),
    panel: Math.round(panel?.scrollTop ?? 0),
    /** Сколько содержимого панели не помещается в неё. */
    room: panel ? panel.scrollHeight - panel.clientHeight : 0,
    panelX: p ? p.left + p.width / 2 : 0,
    panelY: p ? p.top + p.height / 2 : 0,
    gridX: c ? c.left + c.width / 2 : 0,
    gridY: c ? c.top + c.height / 2 : 0,
  };
}

/** Копия панели для прогрева (apps/site/components/icon/PanelWarmup.tsx): какой она появилась и когда ушла. */
interface WarmupFacts {
  added: number;
  removed?: number;
  inert: boolean;
  hidden: string | null;
  opacity: number;
  asides: number;
  icon: string | null;
  previews: number;
}

/**
 * Следить за копией панели для прогрева с самого начала страницы — скрипт до страницы. Встаёт и у строки
 * «Панель», и у ленты выпусков (feedScrollProblems) — на одной странице наблюдатель один. Выполняется в
 * браузере.
 */
function watchWarmup() {
  const w = window as unknown as { __warmup?: WarmupFacts[] };
  if (w.__warmup !== undefined) return;
  const seen: WarmupFacts[] = [];
  w.__warmup = seen;
  const isWarmup = (n: Node): n is HTMLElement =>
    n instanceof HTMLElement && n.classList.contains("panel-warmup");
  new MutationObserver((list) => {
    for (const m of list) {
      for (const n of m.addedNodes) {
        if (!isWarmup(n)) continue;
        seen.push({
          added: performance.now(),
          inert: n.inert,
          hidden: n.getAttribute("aria-hidden"),
          opacity: Number(getComputedStyle(n).opacity),
          asides: n.querySelectorAll("aside").length,
          icon:
            n
              .querySelector("[data-panel-icon]")
              ?.getAttribute("data-panel-icon") ?? null,
          previews: [...n.querySelectorAll(".panel-preview svg")].filter(
            (svg) => svg.childNodes.length > 0,
          ).length,
        });
      }
      for (const n of m.removedNodes) {
        const last = seen.at(-1);
        if (isWarmup(n) && last !== undefined) last.removed = performance.now();
      }
    }
  }).observe(document, { childList: true, subtree: true });
}

/** Прогрев этой страницы: ждать, пока копия появится и уйдёт, — не дольше WARMUP_WAIT_MS. */
async function warmupFacts(page: Page): Promise<WarmupFacts[]> {
  await page
    .waitForFunction(
      () =>
        (window as unknown as { __warmup?: WarmupFacts[] }).__warmup?.[0]
          ?.removed !== undefined,
      null,
      { timeout: WARMUP_WAIT_MS },
    )
    .catch(() => {});
  return page.evaluate(
    () => (window as unknown as { __warmup?: WarmupFacts[] }).__warmup ?? [],
  );
}

/** Сколько ждать прогрева после загрузки: простой страницы — до 2 с (WARMUP_IDLE_MS), с запасом. */
const WARMUP_WAIT_MS = 8_000;

/**
 * Прогрев (8 декабря 2026, components/icon/PanelWarmup.tsx): пока страница простаивает, копия панели для
 * первой иконки страницы рисуется один раз почти прозрачной вне раскладки и уходит — видеокарта готовит всё,
 * что рисует панель, и первое открытие не стоит. Копия не видна, не фокусируется и не читается (inert,
 * aria-hidden), не aside — aside.icon-panel на странице только настоящая панель; превью в ней нарисованы
 * сразу. first — иконка, с которой ждём копию.
 */
async function warmupProblems(page: Page, first: string): Promise<string[]> {
  const problems: string[] = [];
  const no = (ok: boolean, message: string) => {
    if (!ok) problems.push(message);
  };
  const warmups = await warmupFacts(page);
  const warm = warmups[0];
  no(
    warmups.length === 1,
    `копия панели для прогрева появилась ${warmups.length} раз, а ждали один`,
  );
  if (warm !== undefined) {
    no(
      warm.inert && warm.hidden === "true",
      `копия для прогрева без inert и aria-hidden: inert=${warm.inert}, aria-hidden=${warm.hidden}`,
    );
    no(
      warm.opacity > 0 && warm.opacity < 0.01,
      `прозрачность копии для прогрева — ${warm.opacity}: нужна больше 0 (иначе браузер её не рисует) и меньше 0,01`,
    );
    no(warm.asides === 0, "копия для прогрева — aside, как настоящая панель");
    no(
      warm.icon === first && warm.previews === 2,
      `копия для прогрева — ${warm.icon} с ${warm.previews} превью, а ждали ${first} с двумя`,
    );
    no(
      warm.removed !== undefined && warm.removed - warm.added < 1_000,
      `копия для прогрева не ушла за секунду: ${warm.removed === undefined ? "осталась" : `${Math.round(warm.removed - warm.added)} мс`}`,
    );
  }
  return problems;
}

/** Как GROUP_OPEN_MAX в apps/site/lib/updates.ts: группа Added или Changed длиннее — свёрнута сразу. */
const GROUP_OPEN_MAX = 24;

/**
 * Группы изменений в карточках ленты (решение владельца 9 декабря 2026): короткие Added и Changed раскрыты,
 * длинные — больше GROUP_OPEN_MAX имён — свёрнуты, как Renamed и Removed; у раскрытой виден список, у
 * свёрнутой — нет, имён в списке — сколько в заголовке. Длинная группа раскрывается щелчком по заголовку и
 * сворачивается вторым. Читается сразу после загрузки — до щелчков страницы.
 */
async function groupProblems(page: Page): Promise<string[]> {
  const problems: string[] = [];
  const groups = page.locator(".update-card .update-group");
  const read = () =>
    groups.evaluateAll((els) =>
      els.map((el) => {
        const list = el.querySelector<HTMLElement>(".update-names");
        return {
          kind: el.getAttribute("data-kind") ?? "",
          count: Number(
            (el.querySelector(".update-count")?.textContent ?? "").replace(
              /\D/g,
              "",
            ),
          ),
          names: el.querySelectorAll(".update-name").length,
          expanded:
            el
              .querySelector(".update-group-toggle")
              ?.getAttribute("aria-expanded") === "true",
          visible: list !== null && list.getClientRects().length > 0,
        };
      }),
    );
  const all = await read();
  const opens = (g: { kind: string; count: number }) =>
    (g.kind === "added" || g.kind === "changed") && g.count <= GROUP_OPEN_MAX;
  const wrong = all.filter(
    (g) => g.expanded !== opens(g) || g.visible !== g.expanded,
  );
  if (wrong.length > 0) {
    const seen = wrong.slice(0, 3).map((g) => {
      const state = g.expanded ? "раскрыта" : "свёрнута";
      const list =
        g.visible === g.expanded
          ? ""
          : `, а список ${g.visible ? "виден" : "не виден"}`;
      return `${g.kind} из ${g.count}: ${state}${list}`;
    });
    problems.push(
      `группы ${seen.join(", ")} — а короткие Added и Changed (до ${GROUP_OPEN_MAX}) ждали раскрытыми, остальные — свёрнутыми`,
    );
  }
  const counted = all.filter((g) => g.names !== g.count);
  if (counted.length > 0) {
    problems.push(
      `в списке группы ${counted[0]?.kind} ${counted[0]?.names} имён, а в заголовке ${counted[0]?.count}`,
    );
  }
  const long = all.findIndex(
    (g) => (g.kind === "added" || g.kind === "changed") && !opens(g),
  );
  if (long >= 0) {
    const toggle = groups.nth(long).locator(".update-group-toggle");
    const group = all[long] as (typeof all)[number];
    await toggle.click();
    const opened = (await read())[long];
    if (opened?.expanded !== true || opened.visible !== true) {
      problems.push(
        `длинная группа ${group.kind} из ${group.count} не раскрылась по щелчку`,
      );
    }
    await toggle.click();
    const folded = (await read())[long];
    if (folded?.expanded !== false || folded.visible !== false) {
      problems.push(
        `длинная группа ${group.kind} из ${group.count} не свернулась вторым щелчком`,
      );
    }
  }
  return problems;
}

/**
 * Прокрутка страницы после каждого из n кадров подряд. Чтение — после отрисовки кадра (кадр → задача), а не в
 * его начале: там другие обработчики кадра её ещё не поправили, и число не то, что видно. Выполняется в
 * браузере.
 */
function scrollTrail(n: number) {
  return new Promise<number[]>((done) => {
    const ys: number[] = [];
    const tick = () => {
      setTimeout(() => {
        ys.push(Math.round(window.scrollY));
        if (ys.length >= n) done(ys);
        else requestAnimationFrame(tick);
      }, 0);
    };
    requestAnimationFrame(tick);
  });
}

/** Имя иконки n-й карточки сетки. */
const cardName = (page: Page, n: number) =>
  page.locator("a.icon-card-link").nth(n).getAttribute("data-icon");

/** Верх карточки этой иконки в окне. */
const cardTop = (page: Page, name: string) =>
  page.evaluate((icon) => {
    for (const a of document.querySelectorAll<HTMLElement>(
      "a.icon-card-link",
    )) {
      if (a.dataset.icon === icon)
        return Math.round(a.getBoundingClientRect().top);
    }
    return Number.NaN;
  }, name);

/** Как закрывают панель: Esc, ✕ и «назад» браузера. */
const CLOSE_WAYS = ["Esc", "✕", "«назад»"] as const;

async function closePanel(page: Page, how: (typeof CLOSE_WAYS)[number]) {
  if (how === "Esc") await page.keyboard.press("Escape");
  else if (how === "✕")
    await page.getByRole("button", { name: /^(Close|Закрыть)$/ }).click();
  else await page.goBack();
}

/**
 * Иконка превью ленты для проверки: первая в карточке после карточки с самым длинным списком имён — при
 * открытии и закрытии панели над ней больше всего переносов; иначе — в последней карточке с превью.
 * Выполняется в браузере.
 */
function feedIcon(): string | null {
  const cards = [...document.querySelectorAll<HTMLElement>(".update-card")];
  let longest = -1;
  let most = -1;
  cards.forEach((card, i) => {
    const names = card.querySelectorAll("li.update-name").length;
    if (names > most) {
      most = names;
      longest = i;
    }
  });
  const withPreview = (card: HTMLElement) =>
    card.querySelector("a.update-icon") !== null;
  const card =
    cards.slice(longest + 1).find(withPreview) ??
    [...cards].reverse().find(withPreview);
  return (
    card?.querySelector<HTMLElement>("a.update-icon")?.dataset.icon ?? null
  );
}

/** Верх иконки превью ленты в окне; иконка посреди окна, если center. Выполняется в браузере. */
function feedIconTop([icon, center]: [string, boolean]): number {
  for (const a of document.querySelectorAll<HTMLElement>("a.update-icon")) {
    if (a.dataset.icon !== icon) continue;
    if (center)
      scrollBy({
        top: a.getBoundingClientRect().top - 450,
        behavior: "instant",
      });
    return Math.round(a.getBoundingClientRect().top);
  }
  return Number.NaN;
}

/**
 * Строка посреди окна — опора, как у сайта (apps/site/lib/panel-anchor.ts): из видных целиком кандидатов
 * колонки (.with-panel) — ближайший к середине окна. Запоминается до закрытия панели. Через late мс после
 * начала удержания (data-panel-anchor у <html>) содержимое колонки опускается на 100 px — поздний сдвиг,
 * как перестройка превью выпусков на медленном компьютере: сайт обязан держать строку и тогда. Возвращает
 * верх строки и её описание. Выполняется в браузере.
 */
function markFeedAnchor(late: number): { top: number; at: string } | null {
  const viewport = document.documentElement.clientHeight;
  const root = document.querySelector(".with-panel");
  let anchor: Element | undefined;
  let best = Number.POSITIVE_INFINITY;
  for (const e of root?.querySelectorAll(
    "a.icon-card-link, a.update-icon, li, h2, h3, p, header",
  ) ?? []) {
    if (e.closest(".select-bar") !== null) continue;
    const r = e.getBoundingClientRect();
    if (r.height <= 0 || r.top < 0 || r.bottom > viewport) continue;
    const d = Math.abs((r.top + r.bottom) / 2 - viewport / 2);
    if (d < best) {
      best = d;
      anchor = e;
    }
  }
  if (anchor === undefined) return null;
  const html = document.documentElement;
  const shifted = root?.firstElementChild as HTMLElement | null | undefined;
  const watch = new MutationObserver(() => {
    if (!html.hasAttribute("data-panel-anchor")) return;
    watch.disconnect();
    setTimeout(() => shifted?.style.setProperty("margin-top", "100px"), late);
  });
  watch.observe(html, {
    attributes: true,
    attributeFilter: ["data-panel-anchor"],
  });
  (window as unknown as { checkAnchor: Element }).checkAnchor = anchor;
  return {
    top: Math.round(anchor.getBoundingClientRect().top),
    at: `${anchor.tagName.toLowerCase()}.${anchor.className}`,
  };
}

/**
 * Верх запомненной строки после каждого из n кадров подряд — после отрисовки кадра, как scrollTrail; и стоит
 * ли страница у конца (дальше прокрутить нельзя). Выполняется в браузере.
 */
function feedAnchorTrail(n: number) {
  const anchor = (window as unknown as { checkAnchor: Element }).checkAnchor;
  return new Promise<{ tops: number[]; end: boolean }>((done) => {
    const tops: number[] = [];
    const tick = () => {
      setTimeout(() => {
        tops.push(Math.round(anchor.getBoundingClientRect().top));
        if (tops.length < n) {
          requestAnimationFrame(tick);
          return;
        }
        const page = document.scrollingElement ?? document.documentElement;
        done({
          tops,
          end: page.scrollTop >= page.scrollHeight - page.clientHeight - 1,
        });
      }, 0);
    };
    requestAnimationFrame(tick);
  });
}

/**
 * Лента выпусков с панелью иконки («Что нового», Subscribed; 8 декабря 2026): карточек сетки в ней нет, а
 * длинные списки имён в узкой колонке переносятся по-новому, и всё ниже уезжало на сотни пикселей. Опора
 * прокрутки там — иконка превью или строка посреди окна (apps/site/lib/panel-anchor.ts). На 1040 px, где
 * колонка с панелью узкая: открытие не сдвигает иконку; закрытие после прокрутки (Esc, ✕ и «назад») не
 * сдвигает строку посреди окна ни в одном кадре — и когда, пока сайт её держит, содержимое опускается на
 * 100 px (поздний сдвиг). У конца страницы — один шаг без возврата: дальше прокрутить нельзя.
 *
 * До щелчков (9 декабря 2026): прогрев панели — копия для первой иконки превью (warmupProblems), и группы
 * изменений — короткие раскрыты, длинные свёрнуты (groupProblems).
 */
export async function feedScrollProblems(
  page: Page,
  base: string,
  path: string,
  label: string,
): Promise<string[]> {
  const problems: string[] = [];
  const no = (ok: boolean, message: string) => {
    if (!ok) problems.push(`${label}: ${message}`);
  };
  const viewport = page.viewportSize();
  await page.addInitScript(watchWarmup);
  await page.setViewportSize(NARROW);
  await page.goto(`${base}${path}`);
  await hydrated(page);
  const firstIcon = page.locator(".update-card a.update-icon").first();
  await firstIcon.waitFor({ timeout: PANEL_WAIT_MS }).catch(() => {});
  // Прогрев — первым: щелчок по иконке открыл бы панель, и прогрев был бы уже не нужен.
  const first = await firstIcon
    .getAttribute("data-icon", { timeout: 1_000 })
    .catch(() => null);
  if (first !== null) {
    for (const p of await warmupProblems(page, first)) no(false, p);
  }
  for (const p of await groupProblems(page)) no(false, p);
  await settled(page);
  const icon = await page.evaluate(feedIcon);
  if (icon === null) {
    no(false, "в ленте нет иконок превью");
    if (viewport !== null) await page.setViewportSize(viewport);
    return problems;
  }
  for (const how of CLOSE_WAYS) {
    await page.evaluate(feedIconTop, [icon, true] as [string, boolean]);
    await settled(page);
    const before = await page.evaluate(feedIconTop, [icon, false] as [
      string,
      boolean,
    ]);
    const clicked = await page
      .locator(`a.update-icon[data-icon="${icon}"]`)
      .first()
      .click({ timeout: 10_000 })
      .then(() => "")
      .catch(async (e: unknown) => {
        // Что мешает щелчку: сколько таких иконок, где они и что лежит поверх первой.
        const seen = await page.evaluate((name) => {
          const all = [
            ...document.querySelectorAll<HTMLElement>("a.update-icon"),
          ].filter((a) => a.dataset.icon === name);
          const r = all[0]?.getBoundingClientRect();
          const top =
            r === undefined
              ? null
              : document.elementFromPoint(
                  r.left + r.width / 2,
                  r.top + r.height / 2,
                );
          return `${all.length} шт., первая ${r === undefined ? "—" : `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}×${Math.round(r.height)}`}, сверху ${top === null ? "ничего" : `${top.tagName.toLowerCase()}.${top.className}`}`;
        }, icon);
        return `${String(e).split("\n")[0]} (${seen})`;
      });
    if (clicked !== "") {
      no(false, `щелчок по иконке превью ${icon} не прошёл: ${clicked}`);
      break;
    }
    await shown(page, icon);
    const open = await page.evaluate(feedIconTop, [icon, false] as [
      string,
      boolean,
    ]);
    no(
      Math.abs(open - before) <= 2,
      `открытие панели сдвинуло иконку ${icon}: ${before} → ${open} px`,
    );
    await page.evaluate(() => scrollBy({ top: 700, behavior: "instant" }));
    await settled(page);
    const anchor = await page.evaluate(markFeedAnchor, 100);
    no(anchor !== null, "при открытой панели посреди окна нет строки ленты");
    if (anchor === null) {
      await closePanel(page, how);
      await closed(page);
      continue;
    }
    const trail = page.evaluate(feedAnchorTrail, 60);
    await closePanel(page, how);
    const { tops, end } = await trail;
    await closed(page);
    const last = tops.at(-1) ?? anchor.top;
    const off = (top: number) => Math.abs(top - anchor.top) > 2;
    // У конца страницы опора может встать ниже — одним шагом: кадров «не там и не в конце» быть не должно.
    const jumped = end
      ? tops.some((top) => off(top) && Math.abs(top - last) > 2)
      : tops.some(off);
    no(
      !jumped,
      `закрытие (${how}) после прокрутки сдвинуло строку посреди окна (${anchor.at}): ${anchor.top} → ${Math.min(...tops)} … ${Math.max(...tops)} → ${last} px`,
    );
    await page.evaluate(() =>
      (
        document.querySelector(".with-panel")?.firstElementChild as
          | HTMLElement
          | null
          | undefined
      )?.style.removeProperty("margin-top"),
    );
  }
  if (viewport !== null) await page.setViewportSize(viewport);
  return problems;
}

/**
 * Ширина, на которой с открытой панелью левая колонка узкая: шапка набора и строка поиска в ней выше —
 * на ней видно, что сетка не прыгает (план редизайна, шаг 5). В WebKit 1024 px — уже телефон.
 */
const NARROW = { width: 1040, height: 900 };

/**
 * Панель на странице набора мышью и с клавиатуры: адрес, фокус, смена иконки без новой записи истории,
 * Esc, ✕, «назад» и «вперёд», ссылка с ?icon=; сетка не прыгает при открытии и закрытии; другая страница
 * сетки при открытой панели; панель в поиске; цвет и толщина линии — где положено.
 */
export async function panelProblems(
  page: Page,
  base: string,
): Promise<string[]> {
  const problems: string[] = [];
  const no = (ok: boolean, message: string) => {
    if (!ok) problems.push(message);
  };
  await page.addInitScript(watchWarmup);
  await page.setViewportSize(DESKTOP);
  await page.goto(`${base}/${CATALOG_SET}`);
  await hydrated(page);
  const first = (await cardName(page, 0)) ?? "";
  const second = (await cardName(page, 1)) ?? "";

  // Прогрев (warmupProblems): копия панели для первой карточки сетки — один раз и на миг, до первого открытия.
  problems.push(...(await warmupProblems(page, first)));
  const start = await facts(page);

  // Мышью: открыть, сменить, Esc. Пока панель открывается, страница не шире окна и не уезжает вбок.
  await page.evaluate(watchSideways);
  await page.locator("a.icon-card-link").nth(0).click();
  let f = await shown(page, first);
  no(f.open && f.icon === first, `щелчок по ${first} не открыл панель`);
  const side = await sideways(page);
  no(
    side.wide === 0,
    `пока панель открывалась, страница была шире окна на ${side.wide} px`,
  );
  no(
    side.x === 0,
    `пока панель открывалась, страница уезжала вбок на ${side.x} px`,
  );
  no(
    f.search === `?icon=${first}`,
    `адрес после открытия — «${f.search}», а ждали ?icon=${first}`,
  );
  no(f.focusTitle, "фокус после открытия — не на заголовке панели");
  no(f.drawn === 2, "превью в панели не нарисованы");
  no(
    (await page.locator(".panel-warmup").count()) === 0,
    "при открытой панели на странице осталась копия для прогрева",
  );
  no(f.history === start.history + 1, "открытие не добавило запись истории");
  no(f.marker, "у записи открытия нет пометки панели");
  no(f.color, `у ${first} (Lucide) нет выбора цвета`);
  no(f.stroke, `у ${first} (Lucide) нет толщины линии`);
  const opened = f.history;
  await page.locator("a.icon-card-link").nth(1).click();
  f = await shown(page, second);
  no(f.icon === second, "щелчок по второй карточке не сменил иконку панели");
  no(f.history === opened, "смена иконки добавила запись истории");
  no(!f.focusInPanel, "смена иконки щелчком увела фокус в панель");
  await page.evaluate(watchSideways);
  await page.keyboard.press("Escape");
  f = await closed(page);
  no(!f.open, "Esc не закрыл панель");
  const sideClose = await sideways(page);
  no(
    sideClose.wide === 0 && sideClose.x === 0,
    `пока панель закрывалась, страница была шире окна на ${sideClose.wide} px и уезжала вбок на ${sideClose.x} px`,
  );
  no(f.search === "", `после Esc в адресе осталось «${f.search}»`);
  no(f.focusIcon === second, "после закрытия фокус не вернулся к карточке");

  // С клавиатуры: Enter на карточке, Tab — в панели, ✕.
  await page.locator("a.icon-card-link").nth(0).focus();
  await page.keyboard.press("Enter");
  f = await shown(page, first);
  no(f.open && f.focusTitle, "Enter на карточке не открыл панель с фокусом");
  await page.keyboard.press("Tab");
  f = await facts(page);
  no(f.focusInPanel, "Tab с заголовка панели увёл фокус из панели");
  await page.getByRole("button", { name: /^(Close|Закрыть)$/ }).click();
  f = await closed(page);
  no(!f.open, "✕ не закрыл панель");
  no(f.focusIcon === first, "после ✕ фокус не вернулся к карточке");

  // «Назад» закрывает панель целиком, даже после смены иконки; «вперёд» открывает последнюю.
  await page.locator("a.icon-card-link").nth(0).click();
  await shown(page, first);
  await page.locator("a.icon-card-link").nth(1).click();
  await shown(page, second);
  await page.goBack();
  f = await closed(page);
  no(!f.open, "«назад» не закрыл панель");
  await page.goForward();
  f = await shown(page, second);
  no(
    f.open && f.icon === second,
    "«вперёд» не открыл панель с последней иконкой",
  );
  await page.goBack();
  await closed(page);

  // Ссылка с панелью открывает ту же иконку; ✕ убирает icon из адреса, не уходя со страницы.
  await page.goto(`${base}/${CATALOG_SET}?icon=${first}`);
  await hydrated(page);
  f = await shown(page, first);
  no(f.open && f.icon === first, "ссылка с ?icon= не открыла панель");
  const linked = f.history;
  await page.keyboard.press("Escape");
  f = await closed(page);
  no(f.search === "", "закрытие панели из ссылки не убрало icon из адреса");
  no(f.history === linked, "закрытие панели из ссылки добавило запись истории");

  // Другая страница сетки при открытой панели: панель остаётся, ✕ — без «назад».
  await page.locator("a.icon-card-link").nth(0).click();
  await shown(page, first);
  await page.locator(".pagination a", { hasText: /^2$/ }).first().click();
  await page.waitForFunction(() => location.search.includes("page=2"));
  f = await shown(page, first);
  no(
    f.open && f.icon === first,
    "переход на вторую страницу сетки закрыл панель",
  );
  // ✕ — только если панель открыта: иначе ожидание кнопки вместо понятной ошибки.
  if (f.open) {
    await page.getByRole("button", { name: /^(Close|Закрыть)$/ }).click();
    f = await closed(page);
    no(
      f.search === "?page=2",
      `после ✕ адрес — «${f.search}», а ждали ?page=2: «назад» отменил страницу или icon остался`,
    );
  }

  // Колесо над панелью крутит только её (решение владельца 18 ноября 2026): страница стоит и пока панель
  // прокручивается, и когда она дошла до конца; над сеткой колесо крутит страницу. WebKit у Playwright в
  // конце панели передаёт колесо странице (overscroll-behavior там не работает) — конец в нём не проверяется.
  await page.goto(`${base}/${CATALOG_SET}`);
  await hydrated(page);
  await page.locator("a.icon-card-link").nth(0).click();
  f = await shown(page, first);
  if (f.open) {
    const spin = async (times: number) => {
      for (let i = 0; i < times; i++) {
        await page.mouse.wheel(0, 100);
        await page.waitForTimeout(30);
      }
      await page.waitForTimeout(400);
      await settled(page);
    };
    let s = await page.evaluate(scrollFacts);
    no(
      s.room > 400,
      `содержимое панели помещается в окно (запас ${s.room} px) — колесо проверить не на чем`,
    );
    await page.mouse.move(s.panelX, s.panelY);
    await page.waitForTimeout(100);
    await spin(3);
    s = await page.evaluate(scrollFacts);
    no(s.panel > 0, "колесо над панелью не прокрутило её содержимое");
    no(s.page === 0, `колесо над панелью прокрутило страницу на ${s.page} px`);
    if (page.context().browser()?.browserType().name() !== "webkit") {
      await spin(25);
      s = await page.evaluate(scrollFacts);
      no(
        s.panel >= s.room - 1,
        `колесо не докрутило панель до конца: ${s.panel} из ${s.room} px`,
      );
      no(
        s.page === 0,
        `в конце панели колесо прокрутило страницу на ${s.page} px`,
      );
    }
    // Мышь ушла на сетку: пауза — Firefox ещё полторы секунды помнит, что крутило колесо.
    await page.mouse.move(s.gridX, s.gridY);
    await page.waitForTimeout(1600);
    const was = s.page;
    await spin(3);
    s = await page.evaluate(scrollFacts);
    no(s.page > was, "колесо над сеткой не прокрутило страницу");
    await page.keyboard.press("Escape");
    await closed(page);
  }

  // Сетка не прыгает (план редизайна, шаг 5): с панелью шапка набора и строка поиска в узкой колонке выше,
  // и карточки уезжали на высоту разницы — браузеры держали прокрутку по-разному, теперь её держит сайт
  // (apps/site/lib/panel-anchor.ts). И через Esc, и через «назад» браузера.
  await page.setViewportSize(NARROW);
  await page.goto(`${base}/${CATALOG_SET}`);
  await hydrated(page);
  const columns = await page.evaluate(
    () =>
      getComputedStyle(
        document.querySelector(".icon-grid") as Element,
      ).gridTemplateColumns.split(" ").length,
  );
  const n = columns * 4 + 1;
  const card = (await cardName(page, n)) ?? "";
  await page.evaluate((icon) => {
    for (const a of document.querySelectorAll<HTMLElement>(
      "a.icon-card-link",
    )) {
      // Мгновенно: у сайта плавная прокрутка (scroll-behavior: smooth), и замер пришёлся бы на её середину.
      if (a.dataset.icon === icon)
        scrollBy({
          top: a.getBoundingClientRect().top - 450,
          behavior: "instant",
        });
    }
  }, card);
  await settled(page);
  for (const how of ["Esc", "«назад»"] as const) {
    const before = await cardTop(page, card);
    await page.locator("a.icon-card-link").nth(n).click();
    await shown(page, card);
    const open = await cardTop(page, card);
    no(
      Math.abs(open - before) <= 2,
      `открытие панели сдвинуло карточку ${card}: ${before} → ${open} px`,
    );
    if (how === "Esc") await page.keyboard.press("Escape");
    else await page.goBack();
    await closed(page);
    const after = await cardTop(page, card);
    no(
      Math.abs(after - before) <= 2,
      `закрытие панели (${how}) сдвинуло карточку ${card}: ${before} → ${after} px`,
    );
  }

  // Страницу прокрутили при открытой панели — закрытие её не уводит (8 декабря 2026). Закрытие — шаг «назад»
  // по записи панели, и браузер восстанавливал прокрутку, запомненную при открытии, плавно (scroll-behavior:
  // smooth), а сайт держал карточку и в конце возвращал страницу: она уезжала вверх и прыгала вниз. Сдвиг
  // прокрутки при закрытии — не больше одного: им сайт держит карточку, когда шапка в широкой колонке ниже.
  // И через ✕: WebKit восстанавливает прокрутку позже, при первой раскладке после шага, и после щелчка она
  // успевала попасть в кадр.
  for (const how of CLOSE_WAYS) {
    await page.locator("a.icon-card-link").nth(n).click();
    await shown(page, card);
    await page.evaluate(() => scrollBy({ top: 400, behavior: "instant" }));
    await settled(page);
    const trail = page.evaluate(scrollTrail, 60);
    await closePanel(page, how);
    const ys = await trail;
    await closed(page);
    const steps = ys.filter((y, i) => i > 0 && y !== ys[i - 1]).length;
    no(
      steps <= 1,
      `после прокрутки при открытой панели закрытие (${how}) двигало страницу ${steps} кадров: ${ys[0]} → ${Math.min(...ys)} … ${Math.max(...ys)} → ${ys.at(-1)} px`,
    );
  }

  // То же, когда в набор пришли переходом по сайту, а не по адресу, и панель открыли вверху страницы
  // (9 декабря 2026, жалоба владельца). Подписка на «назад» со страницы набора стояла тогда позади
  // обработчика popstate у Next.js: React отрисовывал закрытую панель в нём, шаг панели не узнавался, и
  // браузер плавно уводил страницу к месту открытия — в самый верх. Теперь подписка — в каркасе
  // (components/shell/PanelSteps.tsx).
  await page.goto(`${base}/`);
  await hydrated(page);
  await page.locator(`a[href="/${CATALOG_SET}"]:visible`).first().click();
  await page.waitForURL(`${base}/${CATALOG_SET}`, { timeout: PANEL_WAIT_MS });
  await page.locator("a.icon-card-link").first().waitFor();
  await settled(page);
  const near = (await cardName(page, 0)) ?? "";
  for (const how of CLOSE_WAYS) {
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await settled(page);
    await page.locator("a.icon-card-link").first().click();
    await shown(page, near);
    await page.evaluate(() => scrollBy({ top: 400, behavior: "instant" }));
    await settled(page);
    const trail = page.evaluate(scrollTrail, 60);
    await closePanel(page, how);
    const ys = await trail;
    await closed(page);
    const steps = ys.filter((y, i) => i > 0 && y !== ys[i - 1]).length;
    no(
      steps <= 1,
      `в набор пришли с главной, панель открыли вверху: после прокрутки закрытие (${how}) двигало страницу ${steps} кадров: ${ys[0]} → ${Math.min(...ys)} … ${Math.max(...ys)} → ${ys.at(-1)} px`,
    );
  }

  // Лента выпусков «Что нового» — без карточек сетки (8 декабря 2026). Сведения о наборах для панели и её
  // прогрева страница отдаёт сама, как страница набора (9 декабря 2026): запроса /collections нет ни при
  // загрузке, ни у панели. Оборванный уходом со страницы запрос прогрева WebKit писал в консоль ошибкой.
  const collections: string[] = [];
  const onRequest = (r: Request) => {
    if (new URL(r.url()).pathname === "/collections") collections.push(r.url());
  };
  page.on("request", onRequest);
  problems.push(
    ...(await feedScrollProblems(page, base, "/changelog", "«Что нового»")),
  );
  page.off("request", onRequest);
  no(
    collections.length === 0,
    `«Что нового»: браузер спросил /collections ${collections.length} раз — сведения о наборах для панели страница отдаёт сама`,
  );

  // Движение начинается с прежнего вида (18 ноября 2026): страница перестраивается один раз, а карточки,
  // строка поиска и кнопки доезжают до новых мест сдвигом — в первом кадре они там же, где были, и ничего
  // не перескакивает; панель выезжает из-за края и не лежит на том, что ещё едет. Страница в самом верху и
  // узкая: шапка набора и строка поиска с панелью выше — без движения сетка прыгала бы на их разницу.
  // Анимации останавливаются в начале (holdMotion) — от скорости машины проверка не зависит.
  await page.goto(`${base}/${CATALOG_SET}`);
  await hydrated(page);
  await settled(page);
  const m = columns + 2;
  const moving = (await cardName(page, m)) ?? "";
  const was = await page.evaluate(motionFacts, moving);
  await page.evaluate(holdMotion, MOTION_IDS);
  await page.locator("a.icon-card-link").nth(m).click();
  await shown(page, moving);
  const begun = await page.evaluate(motionFacts, moving);
  const same = (a: MotionRect | undefined, b: MotionRect | undefined) =>
    a !== undefined &&
    b !== undefined &&
    Math.abs(a.left - b.left) <= 1.5 &&
    Math.abs(a.top - b.top) <= 1.5 &&
    Math.abs(a.width - b.width) <= 1.5 &&
    Math.abs(a.height - b.height) <= 1.5;
  const where = (r: MotionRect | undefined) =>
    r === undefined
      ? "нет"
      : `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}×${Math.round(r.height)}`;
  for (const [label, key] of [
    ["карточка иконки", "card"],
    ["иконка в карточке", "cardIcon"],
    ["первая карточка", "first"],
    ["Subscribe", "subscribe"],
    ["поле поиска", "field"],
    ["значок в поле поиска", "fieldIcon"],
    ["номера страниц", "pages"],
  ] as const) {
    no(
      same(begun[key], was[key]),
      `в начале движения ${label} не на прежнем месте: было ${where(was[key])}, стало ${where(begun[key])}`,
    );
  }
  no(
    begun.cardName !== undefined &&
      was.cardName !== undefined &&
      Math.abs(begun.cardName.left - was.cardName.left) <= 1.5 &&
      Math.abs(begun.cardName.top - was.cardName.top) <= 1.5,
    `в начале движения подпись карточки не там, где была: было ${where(was.cardName)}, стало ${where(begun.cardName)}`,
  );
  no(
    begun.column > 300,
    `колонка под панель не сразу своей ширины: ${begun.column} px`,
  );
  no(
    begun.transitions === 0,
    "ширина колонок переходит в стилях — страница раскладывается заново в каждом кадре",
  );
  no(
    begun.panel !== undefined &&
      was.subscribe !== undefined &&
      begun.panel.left >= was.subscribe.left + was.subscribe.width,
    `в начале движения панель лежит на «Subscribe»: панель с ${Math.round(begun.panel?.left ?? 0)} px`,
  );
  const played = await page.evaluate(releaseMotion);
  no(played > 10, `переезд не запущен: анимаций перехода — ${played}`);
  await settled(page);
  const end = await page.evaluate(motionFacts, moving);
  no(
    end.card !== undefined &&
      was.card !== undefined &&
      end.card.width < was.card.width - 10,
    `после движения карточка не уже: было ${where(was.card)}, стало ${where(end.card)}`,
  );
  await page.keyboard.press("Escape");
  await closed(page);
  await page.setViewportSize(DESKTOP);

  // Поиск: та же панель во всю высоту — справа от поля и выдачи.
  await page.goto(`${base}/search?q=house&icon=${CRAWL_ICON_NAMES[0]}`);
  await hydrated(page);
  f = await shown(page, CRAWL_ICON_NAMES[0] as string);
  const hero = await page.evaluate(() => {
    const box = document.querySelector(".hero")?.getBoundingClientRect();
    return { right: box?.right ?? 0, top: box?.top ?? 0 };
  });
  no(f.open, "ссылка с ?icon= на странице поиска не открыла панель");
  no(
    f.left >= hero.right - 1,
    `панель в поиске заходит на поле поиска: панель с ${Math.round(f.left)} px, поле до ${Math.round(hero.right)} px`,
  );
  await page.keyboard.press("Escape");
  f = await closed(page);
  no(!f.open && f.search === "?q=house", `Esc в поиске: адрес «${f.search}»`);

  // Набор со стилями без линий и цветной набор: лишних настроек нет.
  await page.goto(`${base}/${STYLES_SET}?icon=${CRAWL_ICON_NAMES[1]}`);
  await hydrated(page);
  f = await shown(page, CRAWL_ICON_NAMES[1] as string);
  no(f.drawn === 2, `${CRAWL_ICON_NAMES[1]} в панели не нарисована`);
  no(!f.stroke, `у ${CRAWL_ICON_NAMES[1]} (Phosphor) есть толщина линии`);
  no(f.color, `у ${CRAWL_ICON_NAMES[1]} нет выбора цвета`);
  await page.goto(`${base}/fluent-emoji-flat?icon=${CRAWL_ICON_NAMES[4]}`);
  await hydrated(page);
  f = await shown(page, CRAWL_ICON_NAMES[4] as string);
  no(f.drawn === 2, `${CRAWL_ICON_NAMES[4]} в панели не нарисована`);
  no(!f.color && !f.stroke, "у цветной иконки есть выбор цвета или толщины");

  // Ссылка на несуществующую иконку: строка «нет» вместо превью, настроек и кода (решение владельца
  // 13 ноября 2026). Своя вкладка: ядро пишет в консоль о каждой ненайденной иконке, а сторож консоли
  // сценария этого не ждёт.
  const other = await page.context().newPage();
  await other.goto(`${base}/${CATALOG_SET}?icon=${CATALOG_SET}:no-such-icon`);
  await hydrated(other);
  await other
    .waitForSelector(`${PANEL} .panel-missing`, { timeout: PANEL_WAIT_MS })
    .catch(() => {});
  const missing = await other.evaluate(() => {
    const panel = document.querySelector("#page-panel > aside.icon-panel");
    return {
      text: panel?.querySelector(".panel-missing")?.textContent ?? "",
      previews: panel?.querySelectorAll(".panel-preview").length ?? 0,
    };
  });
  no(
    missing.text !== "" && missing.previews === 0,
    `ссылка на несуществующую иконку: строки «такой иконки нет» не видно${missing.previews > 0 ? ", а превью есть" : ""}`,
  );
  await other.close();
  return problems;
}

/** Строка «Панель»: сценарий, CSP и консоль, axe с открытой панелью в обеих темах. */
export async function checkPanel(
  browser: Browser,
  o: PanelCheckOptions,
  shots: { title: string; png: string }[],
): Promise<Verdict> {
  const context = await browser.newContext({ viewport: DESKTOP });
  const page = await context.newPage();
  const seen = watch(page);
  await recordViolations(page);
  const problems = await panelProblems(page, o.base);
  shots.push({
    title: "Панель иконки — цветной набор",
    png: await shot(page, seen),
  });
  problems.push(
    ...(await allViolations(page)).map((x) => `CSP: ${x}`),
    ...[...new Set(seen.errors)].map((x) => `ошибка: ${x}`),
  );
  const axePages: { path: string; violations: AxeViolation[] }[] = [];
  for (const scheme of ["light", "dark"] as const) {
    const themed = await browser.newContext({
      viewport: DESKTOP,
      colorScheme: scheme,
    });
    const p = await themed.newPage();
    await p.goto(`${o.base}/${CATALOG_SET}?icon=${CRAWL_ICON_NAMES[0]}`);
    await hydrated(p);
    await shown(p, CRAWL_ICON_NAMES[0] as string);
    await runAxe(p, await axe(), `/${CATALOG_SET}?icon=…, ${scheme}`, axePages);
    await themed.close();
  }
  const access = axeVerdict(axePages);
  if (access.ok === false) problems.push(`axe: ${access.note}`);
  await context.close();
  return problems.length === 0
    ? pass(
        "прогрев: копия панели почти прозрачной вне раскладки, inert и aria-hidden, один раз и на миг; мышью и с клавиатуры: адрес, фокус, Esc, ✕, «назад» и «вперёд», ссылка с ?icon=; при открытии и закрытии страница не шире окна и не уезжает вбок; колесо над панелью крутит только её, над сеткой — страницу; движение начинается с прежнего вида — карточки, поле поиска и кнопки доезжают сдвигом, колонка под панель сразу своей ширины; сетка не прыгает при открытии и закрытии (1040 px), и после прокрутки при открытой панели — через Esc, ✕ и «назад», и когда в набор пришли с главной; лента «Что нового» — прогрев с первой иконкой превью, короткие списки имён раскрыты, длинные свёрнуты и раскрываются щелчком, иконка превью на месте при открытии, строка посреди окна — при закрытии после прокрутки и позднем сдвиге; вторая страница сетки и поиск с панелью; цвет и толщина — где положено; несуществующая иконка — «нет»; axe в обеих темах",
      )
    : fail(problems.slice(0, 4).join("; "));
}

/**
 * Страница иконки (редизайн): серверный HTML страниц выборки (iconPagesProblems); в браузере — размер, цвет
 * и толщина линии из адреса в превью и обратно в адресе; во вкладке «Код» — указание авторства набора (у
 * Lucide — с Feather); из панели — ссылка на страницу с настройками панели в адресе (ADR-0041). Поворота и
 * отражения в редизайне нет: в макете их нет ни в панели, ни на странице.
 */
export async function iconPageProblems(
  page: Page,
  o: PanelCheckOptions,
): Promise<string[]> {
  const problems: string[] = [];
  const no = (ok: boolean, message: string) => {
    if (!ok) problems.push(message);
  };
  // Серверный HTML страниц выборки — тот же разбор, что у pnpm site --live.
  problems.push(...iconPagesProblems(o.pages));

  // Настройки из адреса: в превью — цвет и толщина линии; после гидратации адрес держит те же настройки.
  await page.goto(`${o.base}/lucide/house?size=64&color=e11d48&stroke=1.5`);
  await hydrated(page);
  await page
    .waitForFunction(
      () =>
        document.querySelector(".ip-tile-icon")?.getAttribute("color") ===
        "#e11d48",
      null,
      { timeout: PANEL_WAIT_MS },
    )
    .catch(() => {});
  const tile = await page.evaluate(() => {
    const svg = document.querySelector(".ip-tile-icon");
    return {
      color: svg?.getAttribute("color") ?? "",
      stroke: svg?.innerHTML.includes('stroke-width="1.5"') === true,
    };
  });
  no(tile.color === "#e11d48", `цвет из адреса не применён: «${tile.color}»`);
  no(tile.stroke, "толщина линии из адреса не применена");
  const query = new URL(page.url()).searchParams;
  no(
    query.get("size") === "64" &&
      query.get("color") === "e11d48" &&
      query.get("stroke") === "1.5",
    `настройки не вернулись в адрес: «${new URL(page.url()).search}»`,
  );

  // Вкладка «Код»: последний раздел — автор, лицензия и указание авторства набора; у Lucide — с Feather.
  await page.getByRole("tab", { name: "Code", exact: true }).click();
  await page
    .waitForFunction(
      () =>
        document.querySelector("#ip-tabpanel")?.getAttribute("data-tab") ===
          "code" &&
        document
          .querySelector("#ip-tabpanel")
          ?.textContent?.includes("Feather") === true,
      null,
      { timeout: PANEL_WAIT_MS },
    )
    .catch(() => {});
  const code = await page.evaluate(
    () => document.querySelector("#ip-tabpanel")?.textContent ?? "",
  );
  no(
    code.includes("Feather"),
    "во вкладке «Код» у Lucide нет указания авторства с Feather",
  );

  // Из панели — на страницу с настройками панели в адресе: новая вкладка хранилища этой не видит.
  await page.goto(`${o.base}/${CATALOG_SET}`);
  await hydrated(page);
  const first = (await cardName(page, 0)) ?? "";
  await page.locator("a.icon-card-link").nth(0).click();
  await shown(page, first);
  await page.locator(".icon-panel input.color-hex").fill("E11D48");
  const link = page.getByRole("link", {
    name: /Open icon page|Открыть страницу иконки/,
  });
  await page
    .waitForFunction(
      () =>
        document
          .querySelector('.icon-panel a[target="_blank"]')
          ?.getAttribute("href")
          ?.includes("color=e11d48") === true,
      null,
      { timeout: PANEL_WAIT_MS },
    )
    .catch(() => {});
  const url = new URL((await link.getAttribute("href")) ?? "", o.base);
  no(
    url.pathname === `/${first.replace(":", "/")}` &&
      url.searchParams.get("color") === "e11d48",
    `«Открыть страницу иконки» ведёт на ${url.pathname}${url.search}`,
  );
  return problems;
}

export async function checkIconPage(
  browser: Browser,
  o: PanelCheckOptions,
  shots: { title: string; png: string }[],
): Promise<Verdict> {
  const context = await browser.newContext({ viewport: DESKTOP });
  const page = await context.newPage();
  const seen = watch(page);
  await recordViolations(page);
  const problems = await iconPageProblems(page, o);
  shots.push({ title: "Страница иконки", png: await shot(page, seen) });
  problems.push(
    ...(await allViolations(page)).map((x) => `CSP: ${x}`),
    ...[...new Set(seen.errors)].map((x) => `ошибка: ${x}`),
  );
  await context.close();
  return problems.length === 0
    ? pass(
        `${CRAWL_ICON_NAMES.length * 2} страниц: серверный HTML — заголовок, иконка, метки, вкладки; «Removed»; размер, цвет и толщина из адреса; Feather во вкладке «Код»; из панели — с настройками в адресе`,
      )
    : fail(problems.slice(0, 4).join("; "));
}

/** Раскладка вокруг панели. Выполняется в браузере. */
function layoutFacts() {
  const box = (selector: string) => {
    const r = document.querySelector(selector)?.getBoundingClientRect();
    return r === undefined
      ? undefined
      : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  };
  const grid = document.querySelector(".icon-grid");
  const toolbar = document.querySelector(".grid-toolbar");
  const bar = toolbar?.getBoundingClientRect();
  const panel = document.querySelector("#page-panel > aside.icon-panel");
  const root = document.documentElement;
  return {
    panel: box("#page-panel > aside.icon-panel"),
    position: panel ? getComputedStyle(panel).position : "",
    crumbs: box(".crumbs"),
    topbar: box(".topbar"),
    /** Полоса у низа окна, прикрывающая низ панели (.panel-cover). */
    cover: box(".panel-cover"),
    grid: box(".icon-grid"),
    footer: box(".site-footer"),
    main: box("main"),
    columns: grid
      ? getComputedStyle(grid).gridTemplateColumns.split(" ").length
      : 0,
    card: grid?.firstElementChild?.getBoundingClientRect().width ?? 0,
    /** Части строки поиска, вылезающие за неё. */
    toolbarOut:
      toolbar && bar
        ? [...toolbar.querySelectorAll("*")].filter((e) => {
            const r = e.getBoundingClientRect();
            return (
              r.width > 1 &&
              r.height > 1 &&
              (r.right > bar.right + 1 || r.left < bar.left - 1)
            );
          }).length
        : 0,
    width: innerWidth,
    height: root.clientHeight,
    wide: root.scrollWidth > root.clientWidth,
  };
}

type Layout = ReturnType<typeof layoutFacts>;

/** Ширины окна для строки «Раскладка»: от узкой колонки до широкого экрана. */
const WIDTHS = [1040, 1280, 1440, 1920, 2560] as const;

export interface LayoutOptions {
  /** Только эти ширины и без сценариев прокрутки (контрольный запуск). */
  widths?: readonly number[];
  /** Скрипт до страницы — поломка контрольного запуска. */
  init?: () => void;
}

/**
 * Панель во всю высоту страницы (план редизайна; кадр 56:17777 — решение владельца 23 ноября 2026): справа
 * от страницы с отступом края, в 24 px под верхней полосой, растянута — видимый низ в 24 px от низа окна, у
 * края окна её прикрывает полоса .panel-cover; колонки сетки — те же, что без панели (зависят только от
 * ширины окна); строка поиска не вылезает; без прокрутки вбок. На 1440 px — ещё свёрнутый сайдбар,
 * прилипание (24 px сверху и снизу), конец страницы (низ панели — в 24 px от низа страницы, подвал — в левой
 * колонке), короткая страница и смена ширины окна через 1024 px.
 */
export async function layoutProblems(
  browser: Browser,
  base: string,
  o: LayoutOptions = {},
): Promise<string[]> {
  const problems: string[] = [];
  const no = (ok: boolean, message: string) => {
    if (!ok) problems.push(message);
  };
  const r = Math.round;
  /** Панель на месте: справа с отступом края, правее сетки, в окне. */
  const placed = (at: string, l: Layout) => {
    const p = l.panel;
    if (p === undefined) {
      no(false, `${at}: панели нет`);
      return;
    }
    const gutter = l.width - p.right;
    no(
      gutter >= 24 && gutter <= 48,
      `${at}: от панели до края окна ${r(gutter)} px, а ждали отступ страницы`,
    );
    no(
      l.grid === undefined || l.grid.right <= p.left - 16,
      `${at}: сетка заходит под панель (сетка до ${r(l.grid?.right ?? 0)}, панель с ${r(p.left)} px)`,
    );
    // Высота панели постоянная — окно без 24 px сверху и снизу; у самого верха страницы её низ уходит за
    // окно, и его прикрывает полоса .panel-cover у края окна (23 ноября 2026).
    no(
      p.bottom >= l.height - 24 - 1,
      `${at}: низ панели ${r(p.bottom)} px — выше ${l.height - 24} px: панель не растянута`,
    );
    no(
      l.cover !== undefined &&
        Math.abs(l.cover.bottom - l.height) <= 1 &&
        l.cover.left <= p.left + 1 &&
        l.cover.right >= p.right - 1,
      `${at}: у низа окна нет полосы, прикрывающей низ панели`,
    );
    no(!l.wide, `${at}: страница шире окна`);
    no(l.toolbarOut === 0, `${at}: строка поиска вылезает за свою колонку`);
  };
  for (const width of o.widths ?? WIDTHS) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
    });
    if (o.init) await context.addInitScript(o.init);
    const page = await context.newPage();
    await page.goto(`${base}/${CATALOG_SET}`);
    await hydrated(page);
    await settled(page);
    const without = await page.evaluate(layoutFacts);
    const first = (await cardName(page, 0)) ?? "";
    await page.locator("a.icon-card-link").nth(0).click();
    await shown(page, first);
    const l = await page.evaluate(layoutFacts);
    const at = `${width} px`;
    placed(at, l);
    no(
      l.panel === undefined ||
        l.topbar === undefined ||
        Math.abs(l.panel.top - (l.topbar.bottom + 24)) <= 2,
      `${at}: панель начинается на ${r(l.panel?.top ?? 0)} px, а ждали 24 px под верхней полосой — ${r((l.topbar?.bottom ?? 0) + 24)} px`,
    );
    no(
      l.columns === without.columns,
      `${at}: колонок сетки с панелью ${l.columns}, без панели ${without.columns}`,
    );
    no(
      l.card < without.card,
      `${at}: карточки с панелью не уже (${r(l.card)} и ${r(without.card)} px)`,
    );
    if (width === 1440 && o.widths === undefined) {
      // Свёрнутый сайдбар: панель на месте, колонки те же.
      await page.locator(".sidebar-toggle").first().click();
      await settled(page);
      await page.waitForTimeout(300);
      const folded = await page.evaluate(layoutFacts);
      placed(`${at}, сайдбар свёрнут`, folded);
      no(
        folded.columns === without.columns,
        `${at}, сайдбар свёрнут: колонок ${folded.columns}, а ждали ${without.columns}`,
      );
      await page.locator(".sidebar-toggle").first().click();
      await settled(page);
      await page.waitForTimeout(300);

      // Прокрутка: панель прилипает — 24 px сверху и снизу окна; в конце страницы её низ — в 24 px от низа
      // страницы, подвал — в левой колонке. Прокрутка мгновенная: у сайта она плавная.
      await page.evaluate(() => {
        const main = document.querySelector("main")?.getBoundingClientRect();
        scrollTo({
          top: Math.max(200, (main?.bottom ?? 0) + scrollY - innerHeight - 300),
          behavior: "instant",
        });
      });
      await settled(page);
      const middle = await page.evaluate(layoutFacts);
      no(
        middle.panel !== undefined &&
          Math.abs(middle.panel.top - 24) <= 1 &&
          Math.abs(middle.panel.bottom - (middle.height - 24)) <= 1,
        `${at}, прокрутка: панель ${r(middle.panel?.top ?? 0)}–${r(middle.panel?.bottom ?? 0)} px, а ждали 24–${middle.height - 24}`,
      );
      await page.evaluate(() =>
        scrollTo({
          top: document.documentElement.scrollHeight,
          behavior: "instant",
        }),
      );
      await settled(page);
      const end = await page.evaluate(layoutFacts);
      no(
        end.panel !== undefined &&
          Math.abs(end.panel.bottom - (end.height - 24)) <= 2,
        `${at}, конец страницы: низ панели ${r(end.panel?.bottom ?? 0)} px, а ждали 24 px от низа страницы — ${end.height - 24} px`,
      );
      no(
        end.panel !== undefined &&
          end.footer !== undefined &&
          end.footer.right <= end.panel.left + 1,
        `${at}, конец страницы: подвал (до ${r(end.footer?.right ?? 0)} px) заходит под панель (с ${r(end.panel?.left ?? 0)} px) — ждали подвал в левой колонке`,
      );
      // Внизу панель становится ниже, а не уезжает вверх: заголовок и ✕ видны.
      no(
        end.panel !== undefined && end.panel.top >= 15,
        `${at}, конец страницы: панель уехала вверх — начинается на ${r(end.panel?.top ?? 0)} px`,
      );

      // Короткая страница — поиск по набору: страница не короче панели, подвал под ней.
      await page.goto(
        `${base}/${CATALOG_SET}?q=house&icon=${CRAWL_ICON_NAMES[0]}`,
      );
      await hydrated(page);
      await shown(page, CRAWL_ICON_NAMES[0] as string);
      const short = await page.evaluate(layoutFacts);
      placed(`${at}, поиск по набору`, short);
      no(
        short.panel !== undefined &&
          short.footer !== undefined &&
          short.footer.right <= short.panel.left + 1,
        `${at}, поиск по набору: подвал заходит под панель — ждали его в левой колонке`,
      );

      // Окно уже 1024 px — шторка; снова шире — колонка справа.
      await page.setViewportSize({ width: 900, height: 900 });
      await settled(page);
      const phone = await page.evaluate(layoutFacts);
      no(
        phone.position === "fixed" &&
          phone.panel !== undefined &&
          Math.abs(phone.panel.bottom - phone.height) <= 1,
        `окно 900 px: панель — ${phone.position}, низ ${r(phone.panel?.bottom ?? 0)} px, а ждали шторку снизу`,
      );
      no(!phone.wide, "окно 900 px: страница шире окна");
      await page.setViewportSize({ width: 1440, height: 900 });
      await settled(page);
      const back = await page.evaluate(layoutFacts);
      placed(`${at} после 900 px`, back);
      no(
        back.position === "sticky",
        `${at} после 900 px: панель — ${back.position}, а ждали колонку справа`,
      );
    }
    await context.close();
  }
  return problems;
}

/** Строка «Раскладка»: сценарий, CSP и консоль. */
export async function checkLayout(
  browser: Browser,
  o: PanelCheckOptions,
  shots: { title: string; png: string }[],
): Promise<Verdict> {
  const problems = await layoutProblems(browser, o.base);
  const context = await browser.newContext({ viewport: DESKTOP });
  const page = await context.newPage();
  const seen = watch(page);
  await recordViolations(page);
  await page.goto(`${o.base}/${CATALOG_SET}?icon=${CRAWL_ICON_NAMES[0]}`);
  await hydrated(page);
  await shown(page, CRAWL_ICON_NAMES[0] as string);
  shots.push({
    title: `Панель во всю высоту — ${DESKTOP.width} px`,
    png: await shot(page, seen),
  });
  problems.push(
    ...(await allViolations(page)).map((x) => `CSP: ${x}`),
    ...[...new Set(seen.errors)].map((x) => `ошибка: ${x}`),
  );
  await context.close();
  return problems.length === 0
    ? pass(
        `${WIDTHS.join(", ")} px: справа с отступом края, в 24 px под верхней полосой, растянута до низа окна (низ прикрывает полоса), колонки сетки те же, строка поиска не вылезает; свёрнутый сайдбар, прилипание 24 px сверху и снизу, конец страницы (подвал — в левой колонке), короткая страница, окно 900 px и обратно`,
      )
    : fail(problems.slice(0, 4).join("; "));
}

/** Высокая шторка иконки: положение, прокрутка, свайп, затемнение и история. */
export async function sheetProblems(
  page: Page,
  base: string,
): Promise<string[]> {
  const problems: string[] = [];
  const no = (ok: boolean, message: string) => {
    if (!ok) problems.push(message);
  };
  await page.goto(`${base}/${CATALOG_SET}`);
  await hydrated(page);
  const first = (await cardName(page, 0)) ?? "";
  await page.locator("a.icon-card-link").nth(0).click();
  let f = await shown(page, first);
  no(f.position === "fixed", `шторка — position: ${f.position}, а ждали fixed`);
  no(
    Math.abs(f.bottom - f.height) <= 1 &&
      f.left <= 0 &&
      f.right >= f.backdrop - 1,
    `шторка не во всю ширину снизу: ${Math.round(f.left)}–${Math.round(f.right)} × ${Math.round(f.top)}–${Math.round(f.bottom)} px`,
  );
  no(!f.wide, "с открытой шторкой страница шире экрана");
  const backdropY = Math.max(1, Math.floor(f.top / 2));
  const beforeWheel = await page.evaluate(() => window.scrollY);
  await page.mouse.move(20, backdropY);
  await page.mouse.wheel(0, 300);
  await settled(page);
  no(
    (await page.evaluate(() => window.scrollY)) === beforeWheel,
    "колесо прокручивает страницу за шторкой",
  );
  const handle = page.locator(`${PANEL} .sheet-grip`);
  const start = await handle.boundingBox();
  if (start !== null) {
    const x = start.x + start.width / 2;
    const y = start.y + start.height / 2;
    for (const dy of [-32, 32]) {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + dy, { steps: 4 });
      await page.mouse.up();
      const top = await page.locator(PANEL).evaluate(async (el) => {
        await new Promise<void>((done) => requestAnimationFrame(() => done()));
        return el.getBoundingClientRect().top;
      });
      no(
        top >= f.top - 2 && top <= f.top + Math.max(0, dy) + 2,
        `шторка перескочила с ${Math.round(f.top)} на ${Math.round(top)} px после жеста на ${dy} px`,
      );
      await settled(page);
      no(
        Math.abs((await facts(page)).top - f.top) <= 1,
        `шторка не вернулась на место после жеста на ${dy} px`,
      );
    }
  }
  await page
    .locator("#page-panel > .panel-backdrop")
    .click({ position: { x: 20, y: backdropY } });
  f = await closed(page);
  no(!f.open, "затемнение над шторкой не закрыло её");
  no(f.search === "", `после затемнения в адресе осталось «${f.search}»`);
  await page.locator("a.icon-card-link").nth(0).click();
  await shown(page, first);
  const content = page.locator(`${PANEL} .sheet-scroll`);
  for (const viewport of [PHONE, { width: 834, height: 1194 }]) {
    await page.setViewportSize(viewport);
    await settled(page);
    const layout = await page.locator(PANEL).evaluate((panel) => {
      const { top, bottom, left, right } = panel.getBoundingClientRect();
      const rem = Number.parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      );
      const previews = panel
        .querySelector(".panel-previews")
        ?.getBoundingClientRect();
      const title = panel.querySelector(".sheet-title-row");
      const titleStyle = title ? getComputedStyle(title) : null;
      return {
        top,
        bottom,
        expectedTop: 2.75 * rem,
        start: previews ? previews.left - left : null,
        end: previews ? right - previews.right : null,
        titleAligned:
          titleStyle !== null &&
          titleStyle.paddingLeft === titleStyle.paddingRight,
      };
    });
    no(
      Math.abs(layout.top - layout.expectedTop) <= 1 &&
        Math.abs(layout.bottom - viewport.height) <= 1,
      `${viewport.width} px: края шторки ${Math.round(layout.top)}–${Math.round(layout.bottom)} px, как у заполненной сумки должно быть ${layout.expectedTop}–${viewport.height} px`,
    );
    no(
      layout.titleAligned &&
        layout.start !== null &&
        layout.end !== null &&
        Math.abs(layout.start - layout.end) <= 1,
      `${viewport.width} px: боковые отступы содержимого ${layout.start} и ${layout.end} px, отступы заголовка ${layout.titleAligned ? "равны" : "различаются"}`,
    );
  }
  await page.setViewportSize({ width: 320, height: 568 });
  const fits = await content.evaluate((el) => {
    const root = document.documentElement;
    root.style.fontSize = "24px";
    const fits = el.scrollWidth <= el.clientWidth + 1;
    root.style.removeProperty("font-size");
    return fits;
  });
  no(fits, "панель иконки прокручивается вбок на 320 px с увеличенным текстом");
  await page.setViewportSize(PHONE);
  await settled(page);
  await content.evaluate((el) => {
    el.scrollTop = 160;
  });
  // Пока «назад» ждёт обработки, даже открывающаяся панель должна держать
  // верхний край там, где пользователь её отпустил.
  await page.locator(PANEL).evaluate((el: HTMLElement) => {
    el.style.setProperty("--motion-sheet-in", "1400ms");
    el.style.animationPlayState = "paused";
    const opening = el
      .getAnimations()
      .find(
        (animation) =>
          animation instanceof CSSAnimation &&
          animation.animationName === "sheet-in",
      );
    if (opening !== undefined) opening.currentTime = 350;
  });
  const grip = await handle.boundingBox();
  if (grip !== null) {
    const x = grip.x + grip.width / 2;
    const y = grip.y + grip.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 100, { steps: 6 });
    await page.locator(PANEL).evaluate((el: HTMLElement) => {
      el.style.removeProperty("animation-play-state");
    });
    const released = await page.locator(PANEL).boundingBox();
    const releasedOffset = await content.evaluate((el) => {
      const scroller = el.getBoundingClientRect();
      const first = el.firstElementChild?.getBoundingClientRect();
      return {
        top: (first?.top ?? 0) - scroller.top,
        left: (first?.left ?? 0) - scroller.left,
      };
    });
    await page.evaluate(() => {
      const back = window.history.back;
      window.history.back = () => {
        window.history.back = back;
        window.setTimeout(() => back.call(window.history), 120);
      };
    });
    await page.mouse.up();
    const leaving = await page
      .waitForFunction(
        () => {
          const copy = document.querySelector("aside.icon-panel.panel-leaving");
          const scroller = copy?.querySelector(".sheet-scroll");
          const first = scroller?.firstElementChild;
          return copy === null || scroller == null || first == null
            ? null
            : {
                top: copy.getBoundingClientRect().top,
                offsetTop:
                  first.getBoundingClientRect().top -
                  scroller.getBoundingClientRect().top,
                offsetLeft:
                  first.getBoundingClientRect().left -
                  scroller.getBoundingClientRect().left,
              };
        },
        undefined,
        { timeout: 1_000 },
      )
      .then((handle) => handle.jsonValue())
      .catch(() => null);
    no(
      leaving !== null &&
        released !== null &&
        leaving.top >= released.y - 2 &&
        releasedOffset.top < -100 &&
        Math.abs(leaving.offsetTop - releasedOffset.top) <= 1 &&
        Math.abs(leaving.offsetLeft - releasedOffset.left) <= 1,
      `при отпускании ручки: верх ${released?.y} → ${leaving?.top}, положение содержимого (${releasedOffset.left}, ${releasedOffset.top}) → (${leaving?.offsetLeft}, ${leaving?.offsetTop})`,
    );
    await closed(page);
  }
  await page.locator("a.icon-card-link").nth(0).click();
  await shown(page, first);
  const backCalls = await page
    .locator(`${PANEL} .sheet-title-row button:last-child`)
    .evaluate((button: HTMLButtonElement) => {
      const back = window.history.back;
      let calls = 0;
      window.history.back = () => {
        calls += 1;
      };
      try {
        button.click();
        button.click();
      } finally {
        window.history.back = back;
      }
      return calls;
    });
  no(
    backCalls === 1,
    `два нажатия на крестик вызвали «назад» ${backCalls} раз`,
  );
  await page.goBack();
  f = await closed(page);
  no(!f.open, "«назад» не закрыл шторку");
  return problems;
}

export async function checkSheet(
  browser: Browser,
  o: PanelCheckOptions,
  shots: { title: string; png: string }[],
): Promise<Verdict> {
  const context = await browser.newContext({ viewport: PHONE });
  const page = await context.newPage();
  const seen = watch(page);
  await recordViolations(page);
  const problems = await sheetProblems(page, o.base);
  await page.goto(`${o.base}/${CATALOG_SET}?icon=${CRAWL_ICON_NAMES[0]}`);
  await hydrated(page);
  await shown(page, CRAWL_ICON_NAMES[0] as string);
  shots.push({ title: "Шторка на телефоне", png: await shot(page, seen) });
  problems.push(
    ...(await allViolations(page)).map((x) => `CSP: ${x}`),
    ...[...new Set(seen.errors)].map((x) => `ошибка: ${x}`),
  );
  await context.close();
  return problems.length === 0
    ? pass(
        "375 и 834 px: высота как у заполненной сумки и равные боковые отступы; свайп, затемнение и «назад» закрывают; повторный крестик не уводит со страницы",
      )
    : fail(problems.slice(0, 4).join("; "));
}
