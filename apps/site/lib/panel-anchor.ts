// Сетка не прыгает, когда открывается и закрывается панель иконки во всю высоту (план редизайна, шаг 5).
// Панель сужает левую колонку: шапка набора и строка поиска в ней становятся выше, и карточки ниже
// уезжали вместе с той, по которой щёлкнули. Браузеры держат прокрутку сами по-разному: Chrome не держал
// её, когда строка поиска переходила в два ряда, WebKit — то держал, то нет, а Safari этого не умеет
// вовсе. Поэтому прокрутку держит сайт: опора — карточка, страница докручивается так, чтобы опора
// осталась на месте в окне; браузерное «держание» на это время выключено (data-panel-anchor у <html>,
// app/globals.css). Страница в самом верху — без опоры: шапка видна, и страница растёт вниз, как у
// браузеров.
//
// Место опоры — по раскладке, без сдвигов анимаций (18 ноября 2026): карточки переезжают сдвигом
// (transform, components/panel/PanelLayout.tsx), и место «как на экране» посреди переезда — не то, где
// карточка стоит. Раскладка меняется один раз, сразу, поэтому и опора ставится на место сразу; дальше —
// только страховка от поздних сдвигов: проверка в следующем кадре и в конце. В каждом кадре её нет:
// чтение места заставляло бы браузер пересчитывать стили всех едущих карточек посреди их движения.
//
// Опора — не только карточка сетки (8 декабря 2026). В лентах выпусков («Что нового», Subscribed) карточек
// сетки нет: опоры не было, и при закрытии панели длинные списки имён в широкой колонке становились короче,
// а всё ниже прыгало вверх — до тысячи пикселей. Теперь опора — иконка панели, если она в окне; иначе —
// иконка-ссылка или строка содержимого (элемент списка, заголовок, абзац, шапка карточки), ближайшая к
// середине окна: на неё смотрят, а списки над ней и под ней переносятся по-новому.

import { panelStep, URL_EVENT } from "./url-query";

/** Где элемент в окне по вертикали. */
export interface Span {
  top: number;
  bottom: number;
}

/**
 * Опора: иконка панели, если она видна в окне хотя бы частью; иначе из видных целиком — та, чья середина
 * ближе всего к середине окна (из равных — первая); нет таких — без опоры (-1). Без высоты (скрытые) — не
 * опора. Чистая функция: места кандидатов — по порядку на странице.
 */
export function anchorIndex(
  cards: readonly Span[],
  own: number,
  viewport: number,
): number {
  const ownCard = cards[own];
  if (
    ownCard !== undefined &&
    ownCard.bottom > ownCard.top &&
    ownCard.bottom > 0 &&
    ownCard.top < viewport
  ) {
    return own;
  }
  const middle = viewport / 2;
  let best = -1;
  let distance = Number.POSITIVE_INFINITY;
  cards.forEach((c, i) => {
    if (c.bottom <= c.top || c.top < 0 || c.bottom > viewport) return;
    const d = Math.abs((c.top + c.bottom) / 2 - middle);
    if (d < distance) {
      best = i;
      distance = d;
    }
  });
  return best;
}

/** Какой сдвиг страницы вернёт опору на место; меньше полупикселя — не сдвигать. */
export function anchorShift(was: number, now: number): number {
  const delta = now - was;
  return Math.abs(delta) < 0.5 ? 0 : delta;
}

/** Опора и её место в окне до перемены. */
export interface Anchor {
  element: HTMLElement;
  top: number;
}

/**
 * Верх элемента в окне по раскладке — без сдвигов и сжатий (transform) его и его предков: сумма offsetTop
 * вверх по цепочке минус прокрутка страницы.
 */
export function layoutTop(element: HTMLElement): number {
  let top = 0;
  for (
    let e: HTMLElement | null = element;
    e !== null;
    e = e.offsetParent instanceof HTMLElement ? e.offsetParent : null
  ) {
    top += e.offsetTop;
  }
  return top - window.scrollY;
}

/**
 * Кандидаты в опоры: иконки-ссылки — карточки сеток (a.icon-card-link) и иконки превью выпусков
 * (a.update-icon), у них data-icon, — и строки содержимого колонки.
 */
const CANDIDATES = "a.icon-card-link, a.update-icon, li, h2, h3, p, header";
/**
 * Не опора: строка выбора прилипает к верху окна (position: sticky) — в окне она видна всегда, а её место в
 * раскладке — в конце сетки.
 */
const STUCK = ".select-bar";

/** Опора на странице среди кандидатов внутри root — колонки страницы без самой панели. */
export function findAnchor(
  root: ParentNode,
  icon: string | undefined,
): Anchor | undefined {
  if (window.scrollY < 1) return undefined;
  const elements = Array.from(
    root.querySelectorAll<HTMLElement>(CANDIDATES),
  ).filter((element) => element.closest(STUCK) === null);
  const spans = elements.map((element) => element.getBoundingClientRect());
  const own =
    icon === undefined
      ? -1
      : elements.findIndex((element) => element.dataset.icon === icon);
  const index = anchorIndex(spans, own, document.documentElement.clientHeight);
  const element = elements[index];
  return element === undefined
    ? undefined
    : { element, top: layoutTop(element) };
}

/** Удержание, которое идёт сейчас: новое заменяет его. placed — куда оно поставило прокрутку. */
let current: { stop: () => void; placed: number } | undefined;

/**
 * Сколько после начала удержания ловить поздние сдвиги раскладки (8 декабря 2026): превью выпусков
 * пересчитывают колонки по новой ширине уже после перестройки страницы — отдельной отрисовкой React, а на
 * медленном компьютере и в режиме разработки она приходит через полсекунды и позже.
 */
const WATCH_MS = 1500;

/**
 * Держать опору на месте в окне: сразу, в следующем кадре и через ms миллисекунд, а до WATCH_MS — при каждой
 * перемене страницы (<main>). Перемены разметки (новая отрисовка React — превью выпусков пересчитали колонки)
 * ловит MutationObserver: его вызов — сразу после отрисовки React, в той же задаче, и ни один кадр не
 * успевает показать страницу сдвинутой. Перемены размера без перемен разметки ловит ResizeObserver: после
 * раскладки, до отрисовки кадра. Раньше поздний сдвиг ловила только проверка в конце, и страница сначала
 * уезжала, а потом прыгала назад. Колесо, касание и клавиши — прокрутка пользователя: удержание сразу
 * кончается. Страница не там, куда удержание её поставило, — её прокрутил кто-то другой (полоса прокрутки,
 * скрипт): удержание кончается и с ним не спорит. Иначе за 1,5 с наведение на кнопку (свет кнопок меняет её
 * стиль) возвращало страницу, прокрученную полосой, к иконке панели.
 */
export function holdAnchor(anchor: Anchor, ms: number): void {
  current?.stop();
  const root = document.documentElement;
  root.dataset.panelAnchor = "";
  let frame = 0;
  let timer = 0;
  let end = 0;
  const hold = { stop: () => {}, placed: window.scrollY };
  const fix = () => {
    if (!anchor.element.isConnected) return;
    if (Math.abs(window.scrollY - hold.placed) > 1) {
      stop();
      return;
    }
    const shift = anchorShift(anchor.top, layoutTop(anchor.element));
    if (shift !== 0) window.scrollBy({ top: shift, behavior: "instant" });
    hold.placed = window.scrollY;
  };
  const page = anchor.element.closest("main") ?? document.body;
  const changes = new MutationObserver(fix);
  const sizes = new ResizeObserver(fix);
  const stop = () => {
    cancelAnimationFrame(frame);
    window.clearTimeout(timer);
    window.clearTimeout(end);
    changes.disconnect();
    sizes.disconnect();
    delete root.dataset.panelAnchor;
    for (const type of USER) window.removeEventListener(type, stop);
    if (current === hold) current = undefined;
  };
  hold.stop = stop;
  for (const type of USER) {
    window.addEventListener(type, stop, { passive: true });
  }
  current = hold;
  fix();
  frame = requestAnimationFrame(fix);
  changes.observe(page, {
    childList: true,
    subtree: true,
    attributes: true,
    characterData: true,
  });
  sizes.observe(page);
  timer = window.setTimeout(fix, ms);
  end = window.setTimeout(
    () => {
      fix();
      stop();
    },
    Math.max(ms, WATCH_MS),
  );
}

/** Прокрутка пользователя. */
const USER = ["wheel", "touchmove", "keydown"] as const;
/** Щелчок и клавиша — может быть, переход на другую страницу: у записи снова восстановление (keepScrollOnPanelSteps). */
const LEAVE = ["pointerdown", "keydown"] as const;

/** Адрес страницы — путь с параметрами. */
const address = () => window.location.pathname + window.location.search;

/** Сколько у записи, на которую пришли шагом панели, нет восстановления прокрутки браузером (WebKit). */
const MANUAL_MS = 1000;

/**
 * «Назад» и «вперёд», которые только закрывают или открывают панель (8 декабря 2026). Такой шаг истории — внутри
 * одной страницы, и браузер восстанавливает прокрутку, запомненную у записи: при закрытии — ту, что была при
 * открытии панели. Восстанавливает сразу после popstate (Chrome, Firefox и WebKit) и плавно (scroll-behavior:
 * smooth у <html>), а сайт держит карточку на месте (holdAnchor) и в конце возвращал страницу: прокрученная
 * при открытой панели, она уезжала вверх и прыгала вниз. Здесь прокрутка остаётся где была: в первом кадре
 * после шага — до отрисовки — она ставится заново (или туда, куда её уже поставило удержание опоры), и
 * восстановление браузера обрывается, не сдвинув страницу.
 * Отключить его заранее нельзя: Chrome и Firefox решают о нём ещё до popstate, а
 * history.scrollRestoration = "manual" у записи отняло бы восстановление и у «назад» с другой страницы —
 * Next.js прокрутку не восстанавливает, это делает браузер.
 *
 * WebKit восстанавливает позже (8 декабря 2026, лента «Что нового»): при первой раскладке после popstate — с
 * медленной отрисовкой React через 0,1 с и позже, — и уже отрисованным кадром: страница уходила вверх на
 * кадр и прыгала назад. Режим восстановления он читает в этот момент, поэтому на шаге панели у записи, на
 * которую пришли, ставится "manual", а через MANUAL_MS (или раньше — при щелчке и клавише, до перехода на
 * другую страницу) — снова "auto". Возвращает отписку.
 *
 * Подписка — одна на вкладку, из каркаса (components/shell/PanelSteps.tsx): popstate сайт должен услышать
 * раньше маршрутизатора Next.js (9 декабря 2026). Подписка со страницы после перехода по сайту стояла позади
 * него: React отрисовывал переход прямо в его обработчике popstate, о новом адресе сайт узнавал (URL_EVENT
 * от UrlWatch) раньше своего popstate, и шаг панели не узнавался — страница уезжала к месту открытия
 * панели, вплоть до самого верха. Если так всё же выйдет, «до» — адрес, показанный перед новым (previous).
 * Переход на другую страницу сайта URL_EVENT не шлёт — о нём каркас сообщает через sync.
 */
export function keepScrollOnPanelSteps(): PanelSteps {
  let shown = address();
  /** Адрес, показанный перед shown. */
  let previous = shown;
  let frame = 0;
  let manual = 0;
  const auto = () => {
    if (manual === 0) return;
    window.clearTimeout(manual);
    manual = 0;
    window.history.scrollRestoration = "auto";
    for (const type of LEAVE) window.removeEventListener(type, auto, true);
  };
  const onUrl = () => {
    const now = address();
    if (now === shown) return;
    previous = shown;
    shown = now;
  };
  const onStep = () => {
    const now = address();
    const before = now === shown ? previous : shown;
    previous = before;
    shown = now;
    if (!panelStep(before, now)) return;
    const top = window.scrollY;
    window.clearTimeout(manual);
    window.history.scrollRestoration = "manual";
    manual = window.setTimeout(auto, MANUAL_MS);
    for (const type of LEAVE) {
      window.addEventListener(type, auto, { capture: true, passive: true });
    }
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      frame = 0;
      // Удержание уже поставило страницу (панель закрылась раньше этого кадра) — туда же: восстановление
      // браузера обрывается, а опора остаётся на месте.
      window.scrollTo({ top: current?.placed ?? top, behavior: "instant" });
    });
  };
  window.addEventListener("popstate", onStep);
  window.addEventListener(URL_EVENT, onUrl);
  return {
    stop: () => {
      cancelAnimationFrame(frame);
      auto();
      window.removeEventListener("popstate", onStep);
      window.removeEventListener(URL_EVENT, onUrl);
    },
    sync: onUrl,
  };
}

/** Подписка на шаги панели: отписка и новый адрес после перехода на другую страницу сайта. */
export interface PanelSteps {
  stop: () => void;
  sync: () => void;
}
