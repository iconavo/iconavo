// Выбор в группах сайта (ADR-0038, уточнение «движение кнопок», шаг 3; прототип «Кнопки» — выбор владельца
// 8 декабря 2026).
// - Вкладки, номера страниц и вид сетки: фон или черта выбранного пункта переезжает к новому пункту. Едет
//   «призрак» — пустой элемент .select-ghost в начале группы; его вид — в стилях (app/globals.css, раздел
//   «Кнопки: выбор»). Пока он едет, у пунктов группы фон и черта меняются сразу, без перехода
//   (data-select="snap"), а у нового выбранного скрыты (data-select="ghost"): в конце «призрак» исчезает ровно
//   там, где появляется фон, без вспышки. Новый щелчок — прежний переезд сразу кончается.
// - Чипсы и таблетки форматов: у них меняется и цвет текста — переезжающий фон под светлым текстом был бы
//   тёмным пятном, — поэтому новый выбор появляется на месте с лёгким «хлопком» (data-select-play="pop").
// Выбор меняет React. Прежний выбранный пункт и его место модуль запоминает в момент щелчка или клавиши —
// слушателем окна на погружении, раньше обработчиков React, — а новый ищет в следующих кадрах, до их
// отрисовки, не дольше SELECT_WAIT_MS. Выбор, сменившийся без щелчка (адрес страницы, настройки, прочитанные
// после загрузки, другая вкладка браузера), не двигается. «Уменьшить движение» — без движения: выбор меняют
// переходы цвета стилей.
// Пометки — атрибутами data-*: React их не знает и не перезаписывает (className он ставит сам). Размер и
// сдвиг «призрака» — через CSSOM и Web Animations: политика CSP сайта запрещает атрибуты style в разметке, а
// не свойства из скрипта (как lib/spotlight.ts).

import { motionMs, reducedMotion } from "./motion";
import { browserFrames, type SpotFrames } from "./spotlight";

/** Как группа показывает новый выбор: «хлопок» на месте, переезд фона или переезд черты. */
export type SelectMode = "pop" | "fill" | "line";

export interface SelectGroup {
  /** Группа выбора: в её начало встаёт «призрак». */
  readonly group: string;
  /** Выбранный пункт группы — так же, как его выделяют стили. */
  readonly selected: string;
  readonly mode: SelectMode;
}

/** Выбранный вид сетки — по data-grid-view у <html> (lib/grid-settings.ts), как в стилях. */
const VIEW_SELECTED = [
  ':root:not([data-grid-view]) .view-item[data-view="grid"]',
  ':root[data-grid-view="large"] .view-item[data-view="large"]',
  ':root[data-grid-view="list"] .view-item[data-view="list"]',
].join(", ");

/** Группы выбора сайта. */
export const SELECT_GROUPS: readonly SelectGroup[] = [
  // Таблетки блока кода (вид кода, менеджер пакетов) и фон превью страницы иконки.
  {
    group: ".pill-row",
    selected: '.pill-option[aria-pressed="true"]',
    mode: "pop",
  },
  {
    group: ".ip-bg",
    selected: '.pill-option[aria-pressed="true"]',
    mode: "pop",
  },
  // Чипсы набора, каталога, ленты и групп главной на телефоне.
  { group: ".chips", selected: '.chip[aria-current="true"]', mode: "pop" },
  {
    group: ".group-chips",
    selected: '.group-chip[aria-pressed="true"]',
    mode: "pop",
  },
  {
    group: ".pagination-list",
    selected: 'a[aria-current="page"]',
    mode: "fill",
  },
  { group: ".view-switch", selected: VIEW_SELECTED, mode: "fill" },
  // Вкладки блока кода, страницы иконки, фильтров поиска и Subscribed.
  {
    group: ".panel-tabs",
    selected: '.panel-tab[aria-pressed="true"]',
    mode: "line",
  },
  {
    group: ".ip-tabs",
    selected: '.ip-tab[aria-selected="true"]',
    mode: "line",
  },
  {
    group: "fieldset.sidebar-tabs",
    selected: '.sidebar-tab[aria-pressed="true"]',
    mode: "line",
  },
  {
    group: ".subscribed-tab-list",
    selected: 'a[aria-current="page"]',
    mode: "line",
  },
];

/** Все группы одним селектором: слушатель окна ищет группу у каждого щелчка. */
const ANY_GROUP = SELECT_GROUPS.map((g) => g.group).join(", ");

/** Клавиши, которыми меняют выбор: стрелки вкладок и радиокнопок, Home и End, Enter и пробел. */
export const SELECT_KEYS: ReadonlySet<string> = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "Enter",
  " ",
]);

/** Сколько ждать новый выбор после щелчка: позже перемена уже не от него. */
export const SELECT_WAIT_MS = 1000;

/** Пометка пункта на время переезда: snap — без переходов фона и черты, ghost — ещё и без них самих. */
export const SELECT_MARK = "data-select";

/** Пометка «хлопка» у нового выбора: по ней стили запускают анимацию SELECT_POP. */
export const SELECT_PLAY = "data-select-play";

/** Имя анимации «хлопка» в стилях: конец анимации снимает пометку. */
export const SELECT_POP = "select-pop";

/** Прямоугольник на экране. */
export interface SelectBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Место прежнего выбора в группе: от её левого верхнего угла, с учётом прокрутки самой группы. */
export type SelectSpot = SelectBox;

/** Элемент — то, чем модуль пользуется у групп и пунктов. */
export interface SelectElement {
  readonly isConnected: boolean;
  readonly scrollLeft: number;
  readonly scrollTop: number;
  matches(selectors: string): boolean;
  querySelector(selectors: string): SelectElement | null;
  getBoundingClientRect(): SelectBox;
}

/** Цель события — у неё ищется группа. */
type TargetLike = { closest?: (selectors: string) => unknown } | null;

/** Окно — то, чем модуль пользуется у него. */
export interface SelectWindow {
  addEventListener(
    type: string,
    listener: (event: Event) => void,
    options?: AddEventListenerOptions,
  ): void;
  removeEventListener(
    type: string,
    listener: (event: Event) => void,
    options?: EventListenerOptions,
  ): void;
}

/** Движения: в браузере — slideGhost и popItem (browserMoves), в тестах — подделки. */
export interface SelectMoves {
  /** Переезд фона или черты; возвращает «кончить сразу». */
  slide(
    group: SelectElement,
    from: SelectElement,
    spot: SelectSpot,
    to: SelectElement,
    line: boolean,
  ): () => void;
  pop(item: SelectElement): void;
}

/** Документ — где искать группу, которую React перерисовал заново. */
export interface SelectDocument {
  querySelectorAll(selectors: string): ArrayLike<SelectElement>;
}

export interface SelectOptions {
  doc?: SelectDocument;
  frames?: SpotFrames;
  now?: () => number;
  quiet?: () => boolean;
  moves?: SelectMoves;
}

/** Группа выбора, в которой цель события, и её описание. */
export function groupOf(
  target: TargetLike,
): { element: SelectElement; group: SelectGroup } | null {
  const element = (target?.closest?.(ANY_GROUP) ??
    null) as SelectElement | null;
  if (element === null) return null;
  const group = SELECT_GROUPS.find((g) => element.matches(g.group));
  return group === undefined ? null : { element, group };
}

/** Место пункта в группе — не зависит от прокрутки страницы и самой группы. */
export function spotIn(group: SelectElement, item: SelectElement): SelectSpot {
  const g = group.getBoundingClientRect();
  const r = item.getBoundingClientRect();
  return {
    left: r.left - g.left + group.scrollLeft,
    top: r.top - g.top + group.scrollTop,
    width: r.width,
    height: r.height,
  };
}

/** Место в группе — снова на экране, по её нынешнему месту и прокрутке. */
export function spotOnScreen(
  group: SelectElement,
  spot: SelectSpot,
): SelectBox {
  const g = group.getBoundingClientRect();
  return {
    left: g.left + spot.left - group.scrollLeft,
    top: g.top + spot.top - group.scrollTop,
    width: spot.width,
    height: spot.height,
  };
}

const px = (n: number) => `${Math.round(n * 100) / 100}px`;
const ratio = (n: number) => `${Math.round(n * 10000) / 10000}`;

/**
 * Путь «призрака» в его собственных координатах — от места, где он стоит без сдвига (origin). Фон — весь
 * пункт, черта — его нижний край толщиной line. Размер — нового пункта, прежний получается сжатием: только
 * transform, и браузер рисует движение отдельно от раскладки страницы.
 */
export function ghostPath(
  from: SelectBox,
  to: SelectBox,
  origin: { left: number; top: number },
  line = 0,
): { width: number; height: number; from: string; to: string } {
  const shape = (b: SelectBox): SelectBox =>
    line > 0
      ? {
          left: b.left,
          top: b.top + b.height - line,
          width: b.width,
          height: line,
        }
      : b;
  const a = shape(from);
  const b = shape(to);
  const sx = b.width > 0 ? a.width / b.width : 1;
  const sy = b.height > 0 ? a.height / b.height : 1;
  return {
    width: b.width,
    height: b.height,
    from: `translate(${px(a.left - origin.left)}, ${px(a.top - origin.top)}) scale(${ratio(sx)}, ${ratio(sy)})`,
    to: `translate(${px(b.left - origin.left)}, ${px(b.top - origin.top)})`,
  };
}

/**
 * Следит за выбором во всём окне. Возвращает отписку. Слушатели — на погружении у окна: они раньше
 * обработчиков React, и прежний выбор ещё на месте.
 */
export function trackSelection(
  win: SelectWindow,
  options: SelectOptions = {},
): () => void {
  const doc = options.doc ?? (document as unknown as SelectDocument);
  const frames = options.frames ?? browserFrames;
  const now = options.now ?? (() => performance.now());
  const quiet = options.quiet ?? reducedMotion;
  const moves = options.moves ?? browserMoves();
  const running = new WeakMap<SelectElement, () => void>();
  let frame = 0;
  const stopWatch = () => {
    if (frame !== 0) frames.cancel(frame);
    frame = 0;
  };

  const start = (event: Event) => {
    const found = groupOf(event.target as TargetLike);
    if (found === null || quiet()) return;
    const { element: clicked, group: kind } = found;
    // Новый щелчок — прежний переезд этой группы кончается сразу.
    running.get(clicked)?.();
    running.delete(clicked);
    const from = clicked.querySelector(kind.selected);
    const spot = from === null ? null : spotIn(clicked, from);
    // Номера выдачи поиска видны только у полной выдачи: на время ответа строка пропадает и встаёт заново
    // новым элементом. Тогда группа ищется по месту среди таких же в документе.
    const index = Array.prototype.indexOf.call(
      doc.querySelectorAll(kind.group),
      clicked,
    );
    let group: SelectElement | null = clicked;
    stopWatch();
    const until = now() + SELECT_WAIT_MS;
    const check = () => {
      frame = 0;
      if (group !== null && !group.isConnected) group = null;
      group ??= doc.querySelectorAll(kind.group)[index] ?? null;
      const to = group?.querySelector(kind.selected) ?? null;
      if (group !== null && to !== null && to !== from) {
        if (kind.mode === "pop") moves.pop(to);
        else if (from !== null && spot !== null) {
          running.set(
            group,
            moves.slide(group, from, spot, to, kind.mode === "line"),
          );
        }
        return;
      }
      if (now() < until) frame = frames.request(check);
    };
    frame = frames.request(check);
  };
  const onKey = (event: Event) => {
    if (SELECT_KEYS.has((event as KeyboardEvent).key)) start(event);
  };
  const capture = { capture: true } as const;
  win.addEventListener("click", start, capture);
  win.addEventListener("keydown", onKey, capture);
  return () => {
    win.removeEventListener("click", start, capture);
    win.removeEventListener("keydown", onKey, capture);
    stopWatch();
  };
}

/** Кривая переезда — из стилей (--motion-ease-out), читается один раз. */
let easing: string | undefined;
const easeOut = (): string => {
  easing ??=
    getComputedStyle(document.documentElement)
      .getPropertyValue("--motion-ease-out")
      .trim() || "ease-out";
  return easing;
};

/** Движения в браузере: «призрак» переезда и «хлопок». */
export function browserMoves(): SelectMoves {
  return {
    slide: (group, from, spot, to, line) =>
      slideGhost(
        group as unknown as HTMLElement,
        from as unknown as HTMLElement,
        spot,
        to as unknown as HTMLElement,
        line,
      ),
    pop: (item) => popItem(item as unknown as HTMLElement),
  };
}

/**
 * Переезд: «призрак» встаёт в начало группы (в списке — <li>), едет с прежнего места на новое и исчезает,
 * когда у нового пункта появляется свой фон или черта. Возвращает «кончить сразу».
 */
function slideGhost(
  group: HTMLElement,
  from: HTMLElement,
  spot: SelectSpot,
  to: HTMLElement,
  line: boolean,
): () => void {
  // Пометки — до первого замера: замер пересчитывает стили, и с ними пункты сразу без перехода.
  from.setAttribute(SELECT_MARK, "snap");
  to.setAttribute(SELECT_MARK, "ghost");
  const list = group.tagName === "UL" || group.tagName === "OL";
  const ghost = group.ownerDocument.createElement(list ? "li" : "span");
  ghost.className = "select-ghost";
  ghost.setAttribute("aria-hidden", "true");
  group.prepend(ghost);
  const origin = ghost.getBoundingClientRect();
  const thickness = line
    ? Number.parseFloat(getComputedStyle(to).borderBottomWidth) || 1
    : 0;
  const path = ghostPath(
    spotOnScreen(group, spot),
    to.getBoundingClientRect(),
    origin,
    thickness,
  );
  ghost.style.setProperty("width", px(path.width));
  ghost.style.setProperty("height", px(path.height));
  ghost.style.setProperty("transform", path.to);
  const run = ghost.animate(
    [{ transform: path.from }, { transform: path.to }],
    {
      duration: motionMs("--motion-select", 260),
      easing: easeOut(),
    },
  );
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    run.cancel();
    ghost.remove();
    // Свой фон или черта нового пункта — сразу, пока переходы выключены: стили пересчитываются здесь же.
    // Потом пометки снимаются, и перехода нет — значение уже на месте. Сними их без пересчёта, переход
    // фона пошёл бы от прозрачного, и выбор мигнул бы.
    if (to.getAttribute(SELECT_MARK) === "ghost")
      to.setAttribute(SELECT_MARK, "snap");
    getComputedStyle(to).getPropertyValue("background-color");
    getComputedStyle(from).getPropertyValue("background-color");
    for (const item of [from, to]) {
      if (item.getAttribute(SELECT_MARK) === "snap")
        item.removeAttribute(SELECT_MARK);
    }
  };
  run.addEventListener("finish", finish);
  return finish;
}

/** «Хлопок» нового выбора; повтор начинает его заново, конец анимации снимает пометку. */
function popItem(item: HTMLElement) {
  item.removeAttribute(SELECT_PLAY);
  // Чтение раскладки между снятием и установкой — анимация начнётся заново, а не продолжится.
  item.getBoundingClientRect();
  item.setAttribute(SELECT_PLAY, "pop");
  const end = (event: Event) => {
    if ((event as AnimationEvent).animationName !== SELECT_POP) return;
    item.removeAttribute(SELECT_PLAY);
    item.removeEventListener("animationend", end);
  };
  item.addEventListener("animationend", end);
}
