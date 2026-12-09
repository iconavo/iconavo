// Проверка сайта (фаза 3, шаг 10; ADR-0050): продакшен-сборка на этом компьютере, хосты иконок — превью
// API. Сначала обход по HTTP — коды, заголовки, языки, ссылки, разделы README, — затем каждая страница в
// Chrome, Firefox и WebKit по очереди: иконки в серверном HTML, консоль и нарушения CSP, заголовки
// страницы, ссылка «к содержимому», axe-core в светлой и тёмной теме, ширина телефона, кнопка темы
// (фаза 4, шаг 1; редизайн), сетка набора и фильтр наборов (фаза 4, шаг 2), поиск (фаза 4, шаг 3, site/search.ts),
// панель и страница иконки, метки кэша для сброса по наборам (фаза 4, шаг 4, site/panel.ts), генератор
// кода и скачивание (фаза 4, шаг 5, site/code.ts). Контрольный запуск подкладывает поломки — каждую
// проверка обязана заметить.

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { D1Like } from "@iconavo-ui/d1";
import { groupCards, isStyle, type Style } from "@iconavo-ui/search";
import type { Browser, BrowserContext, Page } from "playwright";
import type { PreviewMail } from "../account/preview.js";
import { canaryVerdict } from "../example/check.js";
import { type AxeViolation, axe, axeVerdict, runAxe } from "../sandbox/axe.js";
import {
  BROWSER_TITLES,
  type BrowserName,
  launchBrowser,
} from "../sandbox/browser.js";
import {
  allViolations,
  fail,
  pass,
  recordViolations,
  shot,
  type Verdict,
  violations,
  watch,
} from "../sandbox/verdict.js";
import {
  checkAccount,
  register,
  signUpProblems,
  spoilCaptcha,
  spoilRibbon,
  spoilSignedMark,
  spoilSignedMemory,
} from "./account.js";
import { analyticsProblems, checkAnalytics, spoilEvents } from "./analytics.js";
import { BAG_KEY, bagProblems, checkBag, zipProblems } from "./bag.js";
import {
  checkBagSync,
  loginMergeProblems,
  spoilBagSync,
} from "./bag-account.js";
import {
  cabinetCanaryProblems,
  checkCabinet,
  spoilPasswordCookie,
  spoilPhoto,
} from "./cabinet.js";
import {
  checkCode,
  checkFiles,
  codeProblems,
  filesProblems,
  recordTrack,
} from "./code.js";
import {
  CACHE_TAG_PAGES,
  CATALOG_PAGE_SIZE,
  CATALOG_SET,
  CATALOG_TAG,
  CATALOG_WAIT_MS,
  DESKTOP,
  isIconPath,
  MISSING_PATHS,
  PHONE,
  REDIRECT_CODES,
  REDIRECT_STATUS,
  REDIRECTS,
  SHELL_TAG,
  SKIP_TEXT,
  STYLES_SET,
  THEME_TOGGLE_LABEL,
} from "./config.js";
import {
  type CrawledPage,
  headersVerdict,
  htmlPages,
  langVerdict,
  linksVerdict,
  robotsMetaVerdict,
  searchFormVerdict,
  sectionsVerdict,
  statusVerdict,
  switchVerdict,
  versionMetaOf,
} from "./crawl.js";
import {
  checkDigest,
  spoilUnsubscribe,
  unsubscribeProblems,
} from "./digest.js";
import { bugProblems, checkFeedback, spoilFeedback } from "./feedback.js";
import {
  checkIconPage,
  checkLayout,
  checkPanel,
  checkSheet,
  layoutProblems,
  panelProblems,
} from "./panel.js";
import { checkSearchPage, searchCanaryCaught } from "./search.js";
import { checkSettings, GRID_KEY, settingsProblems } from "./settings.js";
import {
  checkSubscriptions,
  intentProblems,
  spoilSubscriptions,
} from "./subscriptions.js";

export const CHECKS = [
  [
    "static",
    "Страницы собраны заранее (статические); страницы иконок — по первому запросу и из кэша",
  ],
  [
    "tags",
    "Метки кэша: общие страницы — catalog, страница набора и страницы его иконок — только set-{набор}",
  ],
  [
    "status",
    "Страницы отвечают 200, несуществующие — 404, /ru/docs… — временный переход на /docs…, старые имена иконок — постоянный на основные",
  ],
  [
    "headers",
    "Заголовки: noindex, защита, метка сборки; CSP — стили только файлами, соединения — только с хостами иконок и сервисом аккаунтов, сторонний скрипт и рамка — только Turnstile",
  ],
  [
    "robots",
    'Метка <meta name="robots" content="noindex, nofollow"> — ровно одна',
  ],
  ["lang", "Язык страницы: <html lang> по адресу — en или ru"],
  ["switch", "Переключатель языка ведёт на ту же страницу на другом языке"],
  ["search", "«Поиск» в верхней полосе ведёт на страницу поиска своего языка"],
  ["sections", "Каждый раздел README — ровно на одной странице"],
  ["links", "Ссылки и якоря ведут на существующие страницы и заголовки"],
  [
    "html",
    "Серверный HTML без JavaScript: иконки нарисованы, атрибутов style нет",
  ],
  [
    "inline",
    "Иконки в строке текста: базовые стили Tailwind не делают их блоками",
  ],
  [
    "console",
    "Консоль и CSP: ни ошибок, ни предупреждений, ни нарушений политики",
  ],
  ["outline", "Один h1, уровни заголовков без пропусков"],
  [
    "skip",
    "Ссылка «к содержимому» — первая по Tab и ведёт к main, на английском и русском",
  ],
  ["axe", "Доступность (axe-core, WCAG 2.2 A и AA): светлая и тёмная тема"],
  ["phone", "Ширина 375 px: без горизонтальной прокрутки"],
  [
    "theme",
    "Кнопка темы с клавиатуры: до нажатия — как в системе, нажатие — другая тема, второе — тема системы; тема — до отрисовки, без <style> и нарушений CSP; меню языка — Enter, Tab на ссылку, Esc и щелчок мимо",
  ],
  ["copy", "Кнопка Copy копирует код"],
  [
    "panel",
    "Панель иконки мышью и с клавиатуры: адрес, фокус, Esc, ✕, «назад» и «вперёд»; прогрев до первого открытия; сетка не прыгает при открытии и закрытии; лента «Что нового» — тоже, и после прокрутки при позднем сдвиге, а ещё прогрев и свёрнутые длинные списки имён; вторая страница сетки и поиск с панелью; толщина и цвет; axe",
  ],
  [
    "layout",
    "Панель во всю высоту: справа от страницы на ширине 1040–2560 px и со свёрнутым сайдбаром, колонки сетки те же, в 24 px под верхней полосой и растянута, прилипает, подвал в левой колонке, короткая страница, окно уже 1024 px и обратно",
  ],
  [
    "iconpage",
    "Страница иконки: серверный HTML — заголовок, иконка, метки, вкладки, «Removed»; размер, цвет и толщина из адреса; авторство во вкладке «Код»; из панели — с настройками в адресе",
  ],
  [
    "sheet",
    "Панель на телефоне: шторка снизу во всю ширину, ручка раскрывает и сворачивает, затемнение и «назад» закрывают",
  ],
  [
    "code",
    "Код: HTML и «Script» из README, React, SVG (как у edge API), CSS и ссылка с настройками; npm, pnpm и yarn; Name с форматами; выбор после перезагрузки; цветной набор и заливка; панель; код тега рисует иконку",
  ],
  [
    "files",
    "Скачивание: «Download ▾» — SVG с комментарием об авторе и лицензии, PNG 1× и 4×; «Copy SVG» и картинка PNG; метки аналитики",
  ],
  [
    "bag",
    "Рюкзак: выделение — «Download N icons» и «Cancel Selection»; «в рюкзак» на карточке, в панели и в поиске, число на «Bag» после перезагрузки; с клавиатуры, «Clear» и «Undo», «Remove», общий цвет; ZIP с текстами лицензий и README; спрайт; Esc; иконка, которой нет, — не в ZIP и названа; полный рюкзак так и говорит; axe, телефон",
  ],
  [
    "settings",
    "Настройки сетки: панель Settings, крупная сетка и список, размер иконки, вид после перезагрузки до гидратации, 192 на странице целыми рядами с первой иконкой на месте, Reset Settings, Esc и щелчок мимо, Esc в открытом меню закрывает только меню, рюкзак и настройки по одной; axe, шторка на телефоне",
  ],
  [
    "catalog",
    "Каталог: сетка набора — страницы, категория, «назад», ссылка на страницу; карточки и стиль; фильтр наборов",
  ],
  [
    "results",
    "Поиск: набор с главной, Ctrl K и «Поиск» в верхней полосе, фильтры и «назад», страницы, ссылка с фильтрами; по словам → полная без сдвигов; пустые ответы и 429",
  ],
  [
    "analytics",
    "Аналитика: поиск, открытие и скачивание доходят до приёма /event превью API — запрос с местом и «скачано», успех поиска; буквы набора — не запрос; с Global Privacy Control — ни одного события",
  ],
  [
    "account",
    "Вход: гость — «Log In» сразу, без запросов; окно, лента в нём едет; регистрация — ссылки на условия, Turnstile и код, неверный код, пароль; аватар, перезагрузка без мелькания «Log In», меню и выход; почта занята; три неверных пароля → Turnstile; восстановление; Google; телефон, axe, CSP",
  ],
  [
    "cabinet",
    "Кабинет: /account — гость без запросов; данные; имя и «Undo»; фото — обрезка, видно в кабинете и в кнопке, «Undo», маленькое — ошибка; письма после перезагрузки; почта — пароль, код вторым шагом, письмо на прежнюю; пароль — вход на месте; Google — отказ; удаление; телефон, axe, CSP",
  ],
  [
    "feedback",
    "Обратная связь: окна из меню аккаунта — ошибка со скриншотом, иконки с набором, функция, отзыв со звёздами; ошибки полей; письмо в поддержку с ответом человеку и вложением; Esc и фокус; телефон, axe, CSP",
  ],
  [
    "bagsync",
    "Рюкзак в аккаунте: вход — рюкзак браузера в аккаунте; второй браузер — тот же рюкзак, его изменение доходит до первого; выход — рюкзак браузера пуст, вход — снова тот же; больше 500 — «didn’t fit»",
  ],
  [
    "subscriptions",
    "Подписки: гость — «Subscribe», вход и подписка сама; раздел Subscribed — вкладки, карточки как в журнале, «New», превью и «+N», панель — и закрытие после прокрутки не сдвигает строку посреди окна, группы, «Show earlier updates»; отписка и «Undo»; пустой экран; телефон, axe, CSP",
  ],
  [
    "digest",
    "Письмо недели: выпуски Lucide за неделю, List-Unsubscribe; ссылка отписки → кнопка → в кабинете письмо выключено; кнопка почты в один щелчок; ссылки без ключа и с чужим ключом; телефон, axe, CSP",
  ],
  ["canary", "Контрольный запуск: каждая подложенная поломка замечена"],
] as const;

export type CheckId = (typeof CHECKS)[number][0];

export interface SiteResult {
  browser: BrowserName;
  failure?: string;
  verdicts: Partial<Record<CheckId, Verdict>>;
  shots: { title: string; png: string }[];
}

export interface SiteCheckOptions {
  base: string;
  /** Хосты иконок, к которым страница может обращаться: превью API. */
  hosts: string[];
  /** Превью API: из него — ожидания сценария «Каталог»; его /collection обрывает контрольный запуск. */
  api: string;
  pages: CrawledPage[];
  /** Пути, которые Next.js собрал заранее (prerender-manifest.json). */
  prerendered: string[];
  /**
   * Маршруты, которые Next.js собирает по первому запросу и хранит в кэше (dynamicRoutes с fallback:
   * null) — страницы иконок (шаг 4 фазы 4, ADR-0039).
   */
  onDemand?: string[];
  /** x-nextjs-cache повторного запроса страницы иконки: ждём HIT — она в кэше, а не собрана заново. */
  iconCache?: string;
  /** Метки кэша страниц CACHE_TAG_PAGES из файлов кэша Next.js (readCacheTags); нет файла — undefined. */
  cacheTags?: Record<string, string[] | undefined>;
  /** Разделы README, которые должны быть на сайте. */
  sections: string[];
  /** Корень репозитория: README тега и скрипт тега этой ветки — для строки «Код». */
  root: string;
  browsers: readonly BrowserName[];
  /** Только эти шаги браузерной части (--only=): строки других — «не проверялось». */
  only?: readonly SiteStep[];
  /** База событий превью API (шаг 2 фазы 5): из неё — строка «Аналитика». */
  analytics?: () => D1Like | undefined;
  /** Превью сервиса аккаунтов (шаг 3 фазы 5): адрес и письма — для строк «Вход» и «Кабинет». */
  account?: {
    origin: string;
    mail: () => readonly PreviewMail[];
  };
  log?: (line: string) => void;
}

/**
 * Метки кэша страницы из файла кэша Next.js (заголовок x-next-cache-tags): собранные заранее страницы
 * next build пишет в .next/server/app/{путь}.meta, страницы по первому запросу next start 16.4 — в
 * .next/server/route-cache/APP_PAGE/{хэш}/$/{путь}.meta (их туда уже записал обход). Нет файла — undefined.
 */
export async function readCacheTags(
  siteDir: string,
  path: string,
): Promise<string[] | undefined> {
  const server = join(siteDir, ".next", "server");
  const name = `${path === "/" ? "index" : path.slice(1)}.meta`;
  const routeCache = join(server, "route-cache", "APP_PAGE");
  const hashes = await readdir(routeCache).catch(() => [] as string[]);
  for (const file of [
    join(server, "app", name),
    ...hashes.map((hash) => join(routeCache, hash, "$", name)),
  ]) {
    try {
      const meta = JSON.parse(await readFile(file, "utf8")) as {
        headers?: Record<string, string>;
      };
      return (meta.headers?.["x-next-cache-tags"] ?? "").split(",");
    } catch {
      // Нет здесь — следующее место.
    }
  }
  return undefined;
}

/**
 * Метки кэша (шаг 4 фазы 4, ADR-0039): у общих страниц из CACHE_TAG_PAGES — ровно catalog, у страницы
 * набора и страниц его иконок — ровно set-{набор}. Служебные метки Next.js (_N_T_…) не в счёт.
 */
export function tagsVerdict(
  tags: Record<string, string[] | undefined>,
): Verdict {
  const problems: string[] = [];
  for (const { path, set } of CACHE_TAG_PAGES) {
    const list = tags[path];
    if (list === undefined) {
      problems.push(`${path}: нет файла кэша`);
      continue;
    }
    const ours = [
      ...new Set(
        list.filter(
          (t) => t === CATALOG_TAG || t === SHELL_TAG || t.startsWith("set-"),
        ),
      ),
    ].sort();
    const want = [
      SHELL_TAG,
      set === undefined ? CATALOG_TAG : `set-${set}`,
    ].sort();
    if (ours.join(",") !== want.join(",")) {
      problems.push(
        `${path}: ${ours.join(", ") || "без меток"}, а ждали ${want.join(", ")}`,
      );
    }
  }
  return problems.length === 0
    ? pass(
        `${CACHE_TAG_PAGES.length} страниц: у каждой — ${SHELL_TAG}; общие — ${CATALOG_TAG}, набора и его иконок — set-{набор}`,
      )
    : fail(problems.join("; "));
}

/** Проверки по HTTP — одни на все браузеры. */
export function httpVerdicts(
  o: SiteCheckOptions,
): Partial<Record<CheckId, Verdict>> {
  const html = htmlPages(o.pages);
  const notStatic = html.filter(
    (p) => !o.prerendered.includes(p.path) && !isIconPath(p.path),
  );
  // Страницы иконок — по первому запросу и из кэша: маршруты без «собрать заранее» и повтор — HIT.
  const icons = html.filter((p) => isIconPath(p.path));
  const onDemand = o.onDemand ?? [];
  const iconRoutes = ["/[prefix]/[icon]", "/ru/[prefix]/[icon]"].filter(
    (r) => !onDemand.includes(r),
  );
  if (icons.length > 0 && iconRoutes.length > 0) {
    notStatic.push(
      ...iconRoutes.map((r) => ({
        ...(icons[0] as CrawledPage),
        path: `${r} — не по первому запросу`,
      })),
    );
  }
  if (icons.length > 0 && o.iconCache !== "HIT") {
    notStatic.push({
      ...(icons[0] as CrawledPage),
      path: `${icons[0]?.path} — повтор не из кэша (x-nextjs-cache: ${o.iconCache ?? "нет"})`,
    });
  }
  // У переходов из redirects() в next start нет заголовков сайта — их проверяет statusVerdict.
  const answers = o.pages.filter(
    (p) => p.path !== "/robots.txt" && (p.status < 300 || p.status >= 400),
  );
  const headerProblems = answers.flatMap((p) =>
    headersVerdict(p, {
      production: true,
      hosts: o.hosts,
      ...(o.account === undefined
        ? {}
        : {
            account: {
              service: o.account.origin,
              turnstile: o.account.origin,
            },
          }),
    }).map((x) => `${p.path}: ${x}`),
  );
  const robots = html
    .map((p) => [p.path, robotsMetaVerdict(p.html)] as const)
    .filter(([, v]) => v.ok !== true);
  return {
    static:
      notStatic.length === 0
        ? pass(
            `${html.length - icons.length} страниц — статические${icons.length > 0 ? `, ${icons.length} страниц иконок — по первому запросу и из кэша` : ""}`,
          )
        : fail(
            `собраны по запросу: ${notStatic.map((p) => p.path).join(", ")}`,
          ),
    tags: tagsVerdict(o.cacheTags ?? {}),
    status: statusVerdict(o.pages, {
      missing: MISSING_PATHS,
      redirects: REDIRECTS,
      redirect: REDIRECT_STATUS,
      codes: REDIRECT_CODES,
    }),
    headers:
      headerProblems.length === 0
        ? pass(`у всех ${answers.length} ответов`)
        : fail([...new Set(headerProblems)].slice(0, 5).join("; ")),
    robots:
      robots.length === 0
        ? pass(`на всех ${html.length} страницах`)
        : fail(robots.map(([path, v]) => `${path}: ${v.note}`).join("; ")),
    lang: langVerdict(o.pages),
    switch: switchVerdict(o.pages),
    search: searchFormVerdict(o.pages),
    sections: sectionsVerdict(o.pages, o.sections),
    links: linksVerdict(o.pages, isIconPath),
  };
}

/**
 * Иконки страницы: нарисованы ли и не стали ли блоками. В строке текста — видимая иконка рядом с текстом
 * (у родителя есть свой текст), чей родитель не flex и не grid — их элементы браузер и так делает
 * блоками, так устроен CSS, — и сама она не вынута из потока (absolute, fixed, float). Иконки-кнопки без
 * текста редизайн ставит блоками нарочно. Выполняется в браузере.
 */
function iconFacts() {
  // Похожие иконки других наборов на странице иконки догружает браузер (шаг 4 фазы 4, редизайн): выпуск
  // чужого набора не должен сбрасывать её кэш, а страница в кэше — легче. В серверном HTML вместо них
  // заглушки.
  const svgs = [...document.querySelectorAll("body svg")].filter(
    (svg) => !svg.closest(".ip-similar"),
  );
  const inText = (svg: Element) => {
    const parent = svg.parentElement;
    if (parent === null || svg.getClientRects().length === 0) return false;
    if (/flex|grid/.test(getComputedStyle(parent).display)) return false;
    const own = getComputedStyle(svg);
    if (/absolute|fixed/.test(own.position) || own.float !== "none") {
      return false;
    }
    return [...parent.childNodes].some(
      (n) =>
        n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "",
    );
  };
  return {
    total: svgs.length,
    drawn: svgs.filter(
      (s) => s.hasAttribute("viewBox") && s.childNodes.length > 0,
    ).length,
    blocks: svgs.filter(
      (s) => inText(s) && getComputedStyle(s).display === "block",
    ).length,
    styled: document.querySelectorAll("body [style]").length,
  };
}

/** Заголовки страницы: один h1, уровни без пропусков. Выполняется в браузере. */
function outlineFacts(): string[] {
  const problems: string[] = [];
  const headings = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")];
  const h1 = headings.filter((h) => h.tagName === "H1").length;
  if (h1 !== 1) problems.push(`h1: ${h1}`);
  let level = 0;
  for (const h of headings) {
    const next = Number(h.tagName[1]);
    if (level > 0 && next > level + 1) {
      problems.push(
        `после h${level} сразу h${next}: «${h.textContent?.trim()}»`,
      );
    }
    level = next;
  }
  return problems;
}

/** Страницы без JavaScript: серверный HTML. */
async function checkServerHtml(
  browser: Browser,
  o: SiteCheckOptions,
  result: SiteResult,
) {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: DESKTOP,
  });
  const page = await context.newPage();
  const problems: string[] = [];
  let icons = 0;
  for (const p of o.pages.filter(
    (p) => p.status === 200 && p.path !== "/robots.txt",
  )) {
    await page.goto(`${o.base}${p.path}`, { waitUntil: "load" });
    const facts = await page.evaluate(iconFacts);
    icons += facts.drawn;
    if (facts.total === 0) problems.push(`${p.path}: иконок нет`);
    if (facts.drawn < facts.total)
      problems.push(`${p.path}: нарисовано ${facts.drawn} из ${facts.total}`);
    if (facts.styled > 0)
      problems.push(`${p.path}: атрибутов style — ${facts.styled}`);
  }
  result.verdicts.html =
    problems.length === 0
      ? pass(`${icons} иконок нарисованы ещё на сервере`)
      : fail(problems.join("; "));
  await context.close();
}

/** Каждая страница в браузере: консоль, CSP, иконки в строке, заголовки, axe, телефон. */
async function checkPages(
  browser: Browser,
  name: BrowserName,
  o: SiteCheckOptions,
  result: SiteResult,
) {
  const v = result.verdicts;
  const paths = o.pages
    .filter((p) => p.status === 200 && p.path !== "/robots.txt")
    .map((p) => p.path);
  const consoleProblems: string[] = [];
  const outline: string[] = [];
  const inline: string[] = [];
  const axePages: { path: string; violations: AxeViolation[] }[] = [];
  const phone: string[] = [];
  const source = await axe();
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({
      viewport: DESKTOP,
      colorScheme: scheme,
    });
    const page = await context.newPage();
    const seen = watch(page);
    await recordViolations(page);
    for (const path of paths) {
      await page.goto(`${o.base}${path}`, { waitUntil: "load" });
      await page.waitForTimeout(300);
      if (scheme === "light") {
        const facts = await page.evaluate(iconFacts);
        if (facts.blocks > 0) inline.push(`${path}: блоком — ${facts.blocks}`);
        outline.push(
          ...(await page.evaluate(outlineFacts)).map((x) => `${path}: ${x}`),
        );
        consoleProblems.push(
          ...(await violations(page)).map((x) => `${path}: CSP ${x}`),
        );
      }
      await runAxe(
        page,
        source,
        `${path} (${scheme === "light" ? "светлая" : "тёмная"})`,
        axePages,
      );
      if (path === "/docs" || path === "/" || path === "/ru") {
        result.shots.push({
          title: `${path} — ${scheme === "light" ? "светлая" : "тёмная"} тема`,
          png: await shot(page, seen),
        });
      }
    }
    consoleProblems.push(
      ...[...new Set(seen.warnings)].map((w) => `предупреждение: ${w}`),
      ...[...new Set(seen.errors)].map((e) => `ошибка: ${e}`),
    );
    await context.close();
  }
  v.inline =
    inline.length === 0
      ? pass("ни одна иконка не стала блоком")
      : fail(inline.join("; "));
  v.outline =
    outline.length === 0
      ? pass(`${paths.length} страниц`)
      : fail(outline.slice(0, 5).join("; "));
  v.console =
    consoleProblems.length === 0
      ? pass("ни ошибок, ни предупреждений, ни нарушений")
      : fail(consoleProblems.slice(0, 5).join("; "));
  v.axe = axeVerdict(axePages);

  const context = await browser.newContext({ viewport: PHONE });
  const page = await context.newPage();
  const seen = watch(page);
  for (const path of paths) {
    await page.goto(`${o.base}${path}`, { waitUntil: "load" });
    const width = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    if (width > PHONE.width) phone.push(`${path}: ${width} px`);
    if (path === "/docs" || path === "/ru") {
      result.shots.push({
        title: `${path} — телефон, 375 px`,
        png: await shot(page, seen),
      });
    }
  }
  v.phone =
    phone.length === 0
      ? pass(`${paths.length} страниц помещаются в 375 px`)
      : fail(phone.join("; "));

  // Ссылка «к содержимому» — первая остановка Tab, ведёт к main#content, на языке страницы. WebKit, как
  // Safari, по Tab ходит только по полям форм, а ссылки — по Option+Tab, которого у Playwright нет: там
  // — первый в порядке фокуса элемент страницы, поэтому ссылка обязана стоять в документе первой.
  const skipProblems: string[] = [];
  for (const [path, lang] of [
    ["/docs", "en"],
    ["/ru", "ru"],
  ] as const) {
    await page.goto(`${o.base}${path}`, { waitUntil: "load" });
    if (name !== "webkit") await page.keyboard.press("Tab");
    const skip = await page.evaluate((byTab) => {
      const first = byTab
        ? document.activeElement
        : document.querySelector(
            "a[href], button, summary, input, select, textarea, [tabindex]:not([tabindex='-1'])",
          );
      return {
        text: first?.textContent?.trim() ?? "",
        href: first?.getAttribute("href") ?? "",
        target: document.querySelector("main#content") !== null,
      };
    }, name !== "webkit");
    if (
      skip.text !== SKIP_TEXT[lang] ||
      skip.href !== "#content" ||
      !skip.target
    ) {
      skipProblems.push(
        `${path}: «${skip.text}» (${skip.href}), main#content ${skip.target ? "есть" : "нет"}`,
      );
    }
  }
  const how =
    name === "webkit"
      ? "первая в порядке фокуса (WebKit по Tab ходит только по полям форм)"
      : "первая по Tab";
  v.skip =
    skipProblems.length === 0
      ? pass(`${how} на /docs и /ru, ведёт к main#content`)
      : fail(`${how} — ${skipProblems.join("; ")}`);
  await context.close();

  if (name === "chrome") {
    const copyContext = await browser.newContext({ viewport: DESKTOP });
    await copyContext.grantPermissions(["clipboard-read", "clipboard-write"], {
      origin: o.base,
    });
    const copyPage = await copyContext.newPage();
    await copyPage.goto(`${o.base}/docs`, { waitUntil: "load" });
    const expected = await copyPage
      .locator(".prose figure.code-block pre")
      .first()
      .innerText();
    await copyPage
      .locator(".prose figure.code-block button.code-copy")
      .first()
      .click();
    await copyPage.waitForTimeout(300);
    // Буфер Windows хранит переводы строк как \r\n.
    const copied = (
      await copyPage.evaluate(() => navigator.clipboard.readText())
    ).replace(/\r\n/g, "\n");
    const label = await copyPage
      .locator(".prose figure.code-block button.code-copy")
      .first()
      .innerText();
    const want = expected.replace(/\r\n/g, "\n");
    v.copy =
      copied === want && label.includes("Copied")
        ? pass("код в буфере, на кнопке — «Copied»")
        : fail(
            `в буфере ${copied === want ? "тот же код" : "другое"}, на кнопке «${label}»`,
          );
    await copyContext.close();
  } else {
    v.copy = { ok: null, note: "только Chrome — доступ к буферу" };
  }
}

/** Чего ждать от каталога: имена набора CATALOG_SET по порядку сетки, его категории, число наборов. */
export interface CatalogExpect {
  names: string[];
  /** Название категории → её имена по порядку сетки. */
  categories: Record<string, string[]>;
  /** Версия данных набора (X-Iconavo-Version) — её показывает метка на странице набора. */
  version: string;
  sets: number;
  /** Наборов с цветными иконками — столько карточек оставляет фильтр «цветные». */
  colorSets: number;
}

const byCode = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Ожидания — из превью API, тем же порядком, что у сетки сайта: без повторов, по кодам символов. */
export function catalogExpectOf(
  sets: Record<string, { palette?: boolean }>,
  collection: {
    categories?: Record<string, string[]>;
    uncategorized?: string[];
  },
  version: string,
): CatalogExpect {
  const categories = collection.categories ?? {};
  return {
    version,
    names: [
      ...new Set([
        ...(collection.uncategorized ?? []),
        ...Object.values(categories).flat(),
      ]),
    ].sort(byCode),
    categories: Object.fromEntries(
      Object.entries(categories).map(([title, names]) => [
        title,
        [...new Set(names)].sort(byCode),
      ]),
    ),
    sets: Object.keys(sets).length,
    colorSets: Object.values(sets).filter((s) => s.palette === true).length,
  };
}

async function catalogExpect(api: string): Promise<CatalogExpect> {
  const get = async (path: string) => {
    const response = await fetch(`${api}${path}`);
    if (!response.ok) {
      throw new Error(`${api}${path} ответил ${response.status}`);
    }
    return {
      data: await response.json(),
      version: response.headers.get("x-iconavo-version") ?? "",
    };
  };
  const collection = await get(`/collection?prefix=${CATALOG_SET}`);
  return catalogExpectOf(
    (await get("/collections")).data,
    collection.data,
    collection.version,
  );
}

/** Сетка набора: имена ячеек, нарисованные иконки, сообщение об ошибке, параметры адреса. Выполняется в браузере. */
function gridFacts() {
  const cells = [...document.querySelectorAll(".icon-grid .icon-cell")];
  return {
    names: cells.map(
      (c) => c.querySelector(".icon-cell-name")?.textContent ?? "",
    ),
    drawn: cells.filter((c) => {
      const svg = c.querySelector("svg");
      return svg?.hasAttribute("viewBox") === true && svg.childNodes.length > 0;
    }).length,
    error:
      document.querySelector(".grid-status[role='alert']")?.textContent ?? "",
    search: location.search,
  };
}

/**
 * Ждать, пока адрес — с этими параметрами, а сетка — ровно эти имена с нарисованными иконками; сообщение
 * об ошибке сетки — сразу. Проблема — строкой, всё как надо — undefined.
 */
async function gridShows(
  page: Page,
  step: string,
  names: string[],
  search: string,
): Promise<string | undefined> {
  const shown = await page
    .waitForFunction(
      ([expected, query]) => {
        if (document.querySelector(".grid-status[role='alert']")) return true;
        const cells = [...document.querySelectorAll(".icon-grid .icon-cell")];
        return (
          location.search === query &&
          cells.length === expected.length &&
          cells.every((cell, i) => {
            const svg = cell.querySelector("svg");
            return (
              cell.querySelector(".icon-cell-name")?.textContent ===
                expected[i] &&
              svg !== null &&
              svg.hasAttribute("viewBox") &&
              svg.childNodes.length > 0
            );
          })
        );
      },
      [names, search] as const,
      { timeout: CATALOG_WAIT_MS },
    )
    .then(
      () => true,
      () => false,
    );
  const f = await page.evaluate(gridFacts);
  if (f.error !== "") return `${step}: «${f.error}»`;
  if (shown) return undefined;
  return `${step}: адрес «${f.search}», а ждали «${search}»; ячеек ${f.names.length} из ${names.length}, нарисовано ${f.drawn}, первая — ${f.names[0] ?? "нет"} (ждали ${names[0] ?? "нет"})`;
}

/**
 * Сетка набора CATALOG_SET: первая страница — из серверного HTML, затем страница 2, категория автора,
 * «назад» и ссылка сразу на страницу 3. Имена и порядок — как в /collection, иконки нарисованы. Первая
 * проблема останавливает сценарий: дальше шаги от неё зависят.
 */
async function gridProblems(
  page: Page,
  base: string,
  e: CatalogExpect,
): Promise<string[]> {
  const pageOf = (names: string[], n: number) =>
    names.slice((n - 1) * CATALOG_PAGE_SIZE, n * CATALOG_PAGE_SIZE);
  const path = `${base}/${CATALOG_SET}`;
  await page.goto(path, { waitUntil: "load" });
  await waitForHydration(page);
  let problem = await gridShows(
    page,
    "первая страница",
    pageOf(e.names, 1),
    "",
  );
  if (problem) return [problem];
  await page.locator('.pagination a[href$="?page=2"]').first().click();
  problem = await gridShows(page, "страница 2", pageOf(e.names, 2), "?page=2");
  if (problem) return [problem];
  const chip = page.locator('.chips-nav a.chip[href*="?category="]').first();
  const title = await chip.evaluate((a) => a.firstChild?.textContent ?? "");
  const slug =
    new URL((await chip.getAttribute("href")) ?? "", base).searchParams.get(
      "category",
    ) ?? "";
  const names = e.categories[title];
  if (names === undefined) {
    return [`категория «${title}»: такой нет в /collection набора`];
  }
  await chip.click();
  problem = await gridShows(
    page,
    `категория «${title}»`,
    pageOf(names, 1),
    `?category=${slug}`,
  );
  if (problem) return [problem];
  await page.goBack();
  problem = await gridShows(page, "«назад»", pageOf(e.names, 2), "?page=2");
  if (problem) return [problem];
  // Ссылка сразу на страницу 3: сервер отдаёт первую, браузер после гидратации показывает третью.
  await page.goto(`${path}?page=3`, { waitUntil: "load" });
  problem = await gridShows(
    page,
    "ссылка на страницу 3",
    pageOf(e.names, 3),
    "?page=3",
  );
  if (problem) return [problem];
  // Ссылка на эту же страницу без параметров — набор в левой панели: путь тот же, а номер страницы и
  // фильтры сбрасываются (ревизия фазы 5, С-1; раньше сетка оставалась на третьей).
  await page.locator(`#sidebar a[href="/${CATALOG_SET}"]`).first().click();
  problem = await gridShows(
    page,
    "ссылка на эту же страницу без параметров",
    pageOf(e.names, 1),
    "",
  );
  return problem ? [problem] : [];
}

/** Карточки набора STYLES_SET по стилю: стиль → имена клеток по порядку (ADR-0052). */
export async function styledExpect(
  api: string,
): Promise<{ any: string[]; filled: string[] }> {
  const response = await fetch(`${api}/collection?prefix=${STYLES_SET}`);
  if (!response.ok) {
    throw new Error(
      `${api}/collection?prefix=${STYLES_SET} ответил ${response.status}`,
    );
  }
  const c = (await response.json()) as {
    categories?: Record<string, string[]>;
    uncategorized?: string[];
    aliases?: Record<string, string>;
    suffixes?: Record<string, string>;
    styles?: Record<string, string[]>;
  };
  const dashed = (s: string) => (s === "" ? "" : `-${s}`);
  const styles: Partial<Record<Style, string[]>> = {};
  for (const [style, list] of Object.entries(c.styles ?? {})) {
    if (isStyle(style)) styles[style] = list.map(dashed);
  }
  const { cards } = groupCards({
    names: [
      ...(c.uncategorized ?? []),
      ...Object.values(c.categories ?? {}).flat(),
    ],
    aliases: Object.entries(c.aliases ?? {}),
    suffixes: Object.keys(c.suffixes ?? {}).map(dashed),
    styles,
  });
  return {
    any: cards.map((card) => card.base),
    filled: cards.flatMap((card) =>
      card.styles.filled === undefined ? [] : [card.styles.filled],
    ),
  };
}

/** Карточки и чипсы стиля на странице набора со стилями: «Любой» — базы, «Заливка» — её главные имена. */
async function stylesProblems(
  page: Page,
  base: string,
  e: { any: string[]; filled: string[] },
): Promise<string[]> {
  const first = (names: string[]) => names.slice(0, CATALOG_PAGE_SIZE);
  await page.goto(`${base}/${STYLES_SET}`, { waitUntil: "load" });
  await waitForHydration(page);
  let problem = await gridShows(
    page,
    `/${STYLES_SET}: карточки`,
    first(e.any),
    "",
  );
  if (problem) return [problem];
  await page.locator('.chips-nav a.chip[href$="?style=filled"]').click();
  problem = await gridShows(
    page,
    `/${STYLES_SET}: «Заливка»`,
    first(e.filled),
    "?style=filled",
  );
  return problem ? [problem] : [];
}

/** Фильтр /sets: все наборы карточками, «Цветные» — только наборы с цветными иконками (ADR-0052). */
async function setsProblems(
  page: Page,
  base: string,
  e: CatalogExpect,
): Promise<string[]> {
  await page.goto(`${base}/sets`, { waitUntil: "load" });
  await waitForHydration(page);
  const cards = () => page.locator(".set-card").count();
  const problems: string[] = [];
  const all = await cards();
  if (all !== e.sets) {
    problems.push(`/sets: карточек ${all}, а наборов ${e.sets}`);
  }
  await page.locator('.chips-nav a.chip[href$="?style=color"]').click();
  const shown = await page
    .waitForFunction(
      ([n]) =>
        location.search === "?style=color" &&
        document.querySelectorAll(".set-card").length === n,
      [e.colorSets] as const,
      { timeout: CATALOG_WAIT_MS },
    )
    .then(
      () => true,
      () => false,
    );
  if (!shown) {
    problems.push(
      `/sets, «Цветные»: адрес «${await page.evaluate(() => location.search)}», карточек ${await cards()}, а ждали ${e.colorSets}`,
    );
  }
  return problems;
}

/** Каталог в браузере: сетка набора и фильтр наборов; ошибки страницы и нарушения CSP — тоже проблемы. */
async function checkCatalog(
  browser: Browser,
  o: SiteCheckOptions,
  e: CatalogExpect,
  result: SiteResult,
) {
  const context = await browser.newContext({ viewport: DESKTOP });
  const page = await context.newPage();
  const seen = watch(page);
  await recordViolations(page);
  const problems = await gridProblems(page, o.base, e);
  // Метка версии данных — по ней pnpm site --live видит, что сайт собран со свежими данными.
  const setPage = o.pages.find((p) => p.path === `/${CATALOG_SET}`);
  const meta = setPage && versionMetaOf(setPage.html);
  if (meta !== e.version) {
    problems.push(
      `/${CATALOG_SET}: метка версии ${meta ?? "нет"}, а API отдаёт ${e.version}`,
    );
  }
  result.shots.push({
    title: `/${CATALOG_SET} — сетка набора в конце сценария`,
    png: await shot(page, seen),
  });
  // Нарушения CSP всех переходов сценария: сначала — сетки набора, затем — стилей и /sets.
  const gridCsp = await allViolations(page);
  problems.push(
    ...gridCsp.map((x) => `CSP: ${x}`),
    ...(await stylesProblems(page, o.base, await styledExpect(o.api))),
    ...(await setsProblems(page, o.base, e)),
  );
  problems.push(
    ...(await allViolations(page))
      .slice(gridCsp.length)
      .map((x) => `/sets, CSP: ${x}`),
    ...[...new Set(seen.errors)].map((x) => `ошибка: ${x}`),
  );
  result.verdicts.catalog =
    problems.length === 0
      ? pass(
          `/${CATALOG_SET}: страница 1 с сервера, 2, категория, «назад», ссылка на 3 — имена и иконки как в /collection; /${STYLES_SET}: карточки и «Заливка»; /sets: «Цветные» — ${e.colorSets} из ${e.sets}`,
        )
      : fail(problems.slice(0, 3).join("; "));
  await context.close();
}

/** Гидратация закончилась — у main есть данные React. */
async function waitForHydration(page: Page) {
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
 * Скрипт до страницы: какая тема стояла, когда появился <body>. Скрипт темы в <head> обязан успеть
 * раньше — иначе первая отрисовка шла бы в теме системы и мигала. Выполняется в браузере.
 */
function recordThemeAtBody() {
  const observer = new MutationObserver(() => {
    if (!document.body) return;
    (window as unknown as { themeAtBody: string }).themeAtBody =
      document.documentElement.dataset.theme ?? "нет";
    observer.disconnect();
  });
  observer.observe(document, { childList: true, subtree: true });
}

const themeAtBody = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { themeAtBody?: string }).themeAtBody ?? "",
  );

const themeAttr = (page: Page) =>
  page.evaluate(() => document.documentElement.dataset.theme ?? "нет");

const background = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

/**
 * Кнопка темы на главной, только с клавиатуры (редизайн, решение владельца 12 ноября 2026: одна кнопка,
 * до первого нажатия — как в системе). В светлой системе Enter даёт тёмную, в тёмной — светлую; фокус
 * остаётся на кнопке, aria-pressed — у тёмной. После перезагрузки выбранная тема стоит уже при появлении
 * <body>, без мигания; второе нажатие возвращает тему системы. Свой контекст на каждую тему системы: выбор
 * живёт в localStorage и не должен попасть в проверки axe страниц. Смена темы не добавляет элементов
 * <style> (их запрещает CSP).
 */
async function checkTheme(
  browser: Browser,
  o: SiteCheckOptions,
  result: SiteResult,
) {
  const problems: string[] = [];
  for (const [scheme, title, chosen] of [
    ["light", "светлая", "dark"],
    ["dark", "тёмная", "light"],
  ] as const) {
    const context = await browser.newContext({
      viewport: DESKTOP,
      colorScheme: scheme,
    });
    await context.addInitScript(recordThemeAtBody);
    const page = await context.newPage();
    const seen = watch(page);
    await recordViolations(page);
    await page.goto(`${o.base}/`, { waitUntil: "load" });
    await waitForHydration(page);
    const system = await background(page);
    if ((await themeAttr(page)) !== "нет") {
      problems.push(`система ${title}: до нажатия уже выбрана тема`);
    }
    const styles = () =>
      page.evaluate(() => document.querySelectorAll("style").length);
    const before = await styles();
    const toggle = page.getByRole("button", {
      name: THEME_TOGGLE_LABEL.en,
      exact: true,
    });
    // aria-pressed после гидратации: серверный HTML — «не нажата», настоящее значение React ставит
    // следующей отрисовкой, а WebKit делает её позже первого чтения — ждём до 2 с.
    const pressed = async (want: boolean) => {
      for (let i = 0; i < 20; i++) {
        const value = await toggle.getAttribute("aria-pressed");
        if (value === String(want)) return value;
        await page.waitForTimeout(100);
      }
      return toggle.getAttribute("aria-pressed");
    };
    const focused = async () =>
      page
        .waitForFunction(
          (el) => el === document.activeElement,
          await toggle.elementHandle(),
          { timeout: 2000 },
        )
        .then(
          () => true,
          () => false,
        );
    // Смена темы идёт через View Transition: ждём, пока атрибут встанет.
    const settled = (theme: string) =>
      page
        .waitForFunction(
          (want) => document.documentElement.dataset.theme === want,
          theme,
          { timeout: 5000 },
        )
        .catch(() => {});
    const initial = await pressed(scheme === "dark");
    if (initial !== String(scheme === "dark")) {
      problems.push(
        `система ${title}: aria-pressed — ${initial}, а тема на экране — ${title}`,
      );
    }
    await toggle.focus();
    await page.keyboard.press("Enter");
    await settled(chosen);
    const picked = await themeAttr(page);
    if (picked !== chosen) {
      problems.push(
        `система ${title}: после нажатия тема «${picked}», а ждали «${chosen}»`,
      );
    }
    if ((await background(page)) === system) {
      problems.push(`система ${title} → ${chosen}: фон не изменился`);
    }
    const after = await pressed(chosen === "dark");
    if (after !== String(chosen === "dark")) {
      problems.push(`система ${title} → ${chosen}: aria-pressed — ${after}`);
    }
    if (!(await focused())) {
      problems.push(`система ${title}: после нажатия фокус не на кнопке темы`);
    }
    if ((await styles()) > before) {
      problems.push(`система ${title}: смена темы добавила <style>`);
    }
    if (scheme === "light") {
      result.shots.push({
        title: "/ — тёмная тема кнопкой",
        png: await shot(page, seen),
      });
    }

    await page.reload({ waitUntil: "load" });
    const atBody = await themeAtBody(page);
    if (atBody !== chosen) {
      problems.push(
        `система ${title}: после перезагрузки при появлении <body> тема «${atBody}», а ждали «${chosen}»`,
      );
    }
    await waitForHydration(page);
    await toggle.focus();
    await page.keyboard.press("Enter");
    await settled(scheme);
    if ((await themeAttr(page)) !== scheme) {
      problems.push(
        `система ${title}: второе нажатие — тема «${await themeAttr(page)}», а ждали «${scheme}»`,
      );
    }
    if ((await background(page)) !== system) {
      problems.push(`система ${title}: второе нажатие — фон не вернулся`);
    }
    // Меню языка (8 декабря 2026, components/LanguageSwitch.tsx): кнопка с флагом раскрывает список; Enter
    // открывает, Tab — на ссылку другого языка, Esc закрывает и возвращает фокус, щелчок мимо закрывает.
    const lang = page.locator(".topbar .lang-menu");
    const langButton = lang.locator("button");
    const langList = lang.locator(".lang-menu-list");
    await langButton.focus();
    await page.keyboard.press("Enter");
    if (!(await langList.isVisible())) {
      problems.push(`система ${title}: Enter не открыл меню языка`);
    }
    await page.keyboard.press("Tab");
    const onLink = await page.evaluate(() =>
      document.activeElement?.getAttribute("hreflang"),
    );
    if (onLink !== "ru") {
      problems.push(
        `система ${title}: Tab из меню языка — не на ссылку «Русский» (hreflang=${onLink})`,
      );
    }
    await page.keyboard.press("Escape");
    const back = await page.evaluate(
      () =>
        document.activeElement?.closest(".lang-menu") !== null &&
        document.activeElement?.tagName === "BUTTON",
    );
    if (!(await langList.isHidden()) || !back) {
      problems.push(
        `система ${title}: Esc не закрыл меню языка или фокус не на кнопке`,
      );
    }
    await langButton.click();
    await page.mouse.click(2, DESKTOP.height - 2);
    if (!(await langList.isHidden())) {
      problems.push(`система ${title}: щелчок мимо не закрыл меню языка`);
    }
    problems.push(
      ...(await allViolations(page)).map((x) => `CSP: ${x}`),
      ...[...new Set(seen.errors)].map((e) => `ошибка: ${e}`),
      ...[...new Set(seen.warnings)].map((w) => `предупреждение: ${w}`),
    );
    await context.close();
  }
  result.verdicts.theme =
    problems.length === 0
      ? pass(
          "с клавиатуры: до нажатия — как в системе, нажатие — другая тема, фокус на кнопке; тема стоит до <body>; второе нажатие — тема системы; без <style> и нарушений CSP; меню языка — Enter открывает, Tab на «Русский», Esc закрывает с фокусом на кнопке, щелчок мимо закрывает",
        )
      : fail(problems.slice(0, 5).join("; "));
}

/**
 * Контрольный запуск: поломки, которые проверки обязаны заметить, — кнопка без подписи (axe), атрибут
 * style (CSP), слишком широкий блок (телефон), убранная метка robots, битая ссылка, испорченный
 * заголовок до гидратации; с фазы 4 — чужой lang, страница без ссылки на другой язык, переход не туда,
 * страница без скрипта темы и (шаг 2) сетка набора без списка имён; дальше — поиск и панель (шаги 3 и 4),
 * код, скачивание и сумка (шаг 5).
 */
async function checkCanary(
  browser: Browser,
  o: SiteCheckOptions,
  e: CatalogExpect,
  result: SiteResult,
) {
  const missed: string[] = [];
  // Поломка, которую заметила остановка сценария, а не его строка: в настоящем прогоне такой сценарий
  // тоже красный, но в итоге видно, что именно его остановило (ревизия фазы 5, И-18).
  const stopped: string[] = [];
  const stoppedBy = (title: string) => (e: unknown) => {
    stopped.push(`${title} — ${(e as Error).message.split("\n")[0]}`);
    return ["остановился"];
  };
  const context = await browser.newContext({ viewport: PHONE });
  const page = await context.newPage();
  await recordViolations(page);
  await page.goto(`${o.base}/docs`, { waitUntil: "load" });
  // Поломки — после гидратации: иначе React убрал бы чужие узлы из main раньше, чем их увидит axe (так
  // было на машине CI).
  await waitForHydration(page);
  // И по очереди: нарушение CSP Firefox сообщает и в чужой вызов — во вставку скрипта axe.
  const insert = (html: string) =>
    page.evaluate((h) => {
      document.querySelector("main")?.insertAdjacentHTML("beforeend", h);
    }, html);
  await insert('<button type="button"></button>');
  const axePages: { path: string; violations: AxeViolation[] }[] = [];
  await runAxe(page, await axe(), "/docs", axePages);
  if (axeVerdict(axePages).ok !== false) missed.push("кнопка без подписи");
  await insert('<p style="color: red">styled</p>');
  await page.waitForTimeout(300);
  const blocked = (await violations(page)).some((x) => x.includes("style-src"));
  if (!blocked) missed.push("атрибут style");
  // Нарушение CSP на первой странице сценария, затем переход: сценарий из нескольких страниц обязан его
  // увидеть (ревизия фазы 5, И-6) — раньше переход стирал список.
  {
    const ctx = await browser.newContext({ viewport: DESKTOP });
    const p = await ctx.newPage();
    await recordViolations(p);
    await p.goto(`${o.base}/docs`, { waitUntil: "load" });
    await waitForHydration(p);
    await p.evaluate(() => {
      document
        .querySelector("main")
        ?.insertAdjacentHTML("beforeend", '<p style="color: red">styled</p>');
    });
    await p.waitForTimeout(300);
    await p.goto(`${o.base}/`, { waitUntil: "load" });
    if (!(await allViolations(p)).some((x) => x.includes("style-src"))) {
      missed.push("нарушение CSP до перехода");
    }
    await ctx.close();
  }
  // Широкий блок — строка без пробелов в <pre>, без атрибутов стиля.
  await insert(`<pre>${"x".repeat(400)}</pre>`);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  if (wide <= PHONE.width) missed.push("слишком широкий блок");
  // Иконка в строке текста без inline-block: базовые стили Tailwind делают её блоком.
  const blocksBefore = (await page.evaluate(iconFacts)).blocks;
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<p>Text <svg viewBox="0 0 1 1"><path d="M0 0h1v1H0z"/></svg> text</p>',
      );
  });
  if ((await page.evaluate(iconFacts)).blocks <= blocksBefore) {
    missed.push("иконка-блок в строке");
  }
  const html = await page.content();
  const noRobots = html.replace(/<meta\b[^>]*name="robots"[^>]*>/g, "");
  if (robotsMetaVerdict(noRobots).ok !== false)
    missed.push("убранная метка robots");
  const broken = linksVerdict([
    ...o.pages,
    {
      path: "/__canary__",
      status: 200,
      headers: {},
      html: '<a href="/docs/__canary__">x</a><a href="/docs#__canary__">y</a>',
    },
  ]);
  if (broken.ok !== false) missed.push("битая ссылка");
  // Языки и переходы — те же функции, что у проверок по HTTP.
  const canaryPage = (path: string, html: string): CrawledPage => ({
    path,
    status: 200,
    headers: {},
    html,
  });
  if (
    langVerdict([canaryPage("/ru/__canary__", '<html lang="en">')]).ok !== false
  ) {
    missed.push("чужой lang");
  }
  if (switchVerdict([canaryPage("/__canary__", "<p></p>")]).ok !== false) {
    missed.push("страница без ссылки на другой язык");
  }
  if (
    statusVerdict(
      [
        ...o.pages.filter((p) => p.path !== "/ru/docs"),
        {
          path: "/ru/docs",
          status: 308,
          headers: { location: "/ru" },
          html: "",
        },
      ],
      {
        missing: MISSING_PATHS,
        redirects: REDIRECTS,
        redirect: REDIRECT_STATUS,
        codes: REDIRECT_CODES,
      },
    ).ok !== false
  ) {
    missed.push("переход не туда");
  }
  await context.close();

  // Страница без скрипта темы в <head>: выбранная тёмная тема обязана не успеть к появлению <body>.
  const noScript = await browser.newContext({ viewport: DESKTOP });
  await noScript.addInitScript(() => {
    localStorage.setItem("iconavo-theme", "dark");
  });
  await noScript.addInitScript(recordThemeAtBody);
  const noScriptPage = await noScript.newPage();
  await noScriptPage.route(`${o.base}/`, async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      /<script>try\{var t=localStorage[\s\S]*?<\/script>/,
      "",
    );
    await route.fulfill({ response, body });
  });
  await noScriptPage.goto(`${o.base}/`, { waitUntil: "load" });
  if ((await themeAtBody(noScriptPage)) === "dark") {
    missed.push("страница без скрипта темы");
  }
  await noScript.close();

  const spoiled = await browser.newContext({ viewport: DESKTOP });
  const spoiledPage = await spoiled.newPage();
  const seen = watch(spoiledPage);
  await spoiledPage.addInitScript(() => {
    const observer = new MutationObserver(() => {
      const h1 = document.querySelector("h1");
      if (h1?.textContent && !h1.textContent.endsWith(" (spoiled)")) {
        h1.textContent = `${h1.textContent} (spoiled)`;
        observer.disconnect();
      }
    });
    observer.observe(document, { subtree: true, childList: true });
  });
  await spoiledPage.goto(`${o.base}/docs`, { waitUntil: "load" });
  await spoiledPage.waitForTimeout(3000);
  if (canaryVerdict([...seen.errors, ...seen.warnings]).ok !== true) {
    missed.push("испорченный заголовок до гидратации");
  }
  await spoiled.close();

  // Браузер не получает список имён набора (/collection у превью API обрывается): сценарий «Каталог»
  // обязан это заметить.
  const blind = await browser.newContext({ viewport: DESKTOP });
  const blindPage = await blind.newPage();
  const api = new URL(o.api);
  await blindPage.route(
    (url) => url.origin === api.origin && url.pathname === "/collection",
    (route) => route.abort(),
  );
  if ((await gridProblems(blindPage, o.base, e)).length === 0) {
    missed.push("сетка набора без списка имён");
  }
  await blind.close();
  // Выдача поиска навсегда неполная (каждый ответ — pending): сценарий «Поиск» обязан это заметить.
  if (!(await searchCanaryCaught(browser, o))) {
    missed.push("поиск без полной выдачи");
  }
  // Панель иконки (шаг 4 фазы 4): поломки — скриптом до страницы; сценарий «Панель» обязан заметить.
  const panelBreaks: [string, () => void][] = [
    [
      "Esc не закрывает панель",
      () => {
        document.addEventListener(
          "keydown",
          (e) => {
            if (e.key === "Escape") e.stopImmediatePropagation();
          },
          true,
        );
      },
    ],
    [
      "фокус не возвращается к карточке",
      () => {
        const focus = HTMLElement.prototype.focus;
        HTMLElement.prototype.focus = function (options) {
          if (this.classList.contains("icon-card-link")) return;
          focus.call(this, options);
        };
      },
    ],
    [
      // Адрес другой страницы без icon получают и Next.js, и строка адреса — как если бы сайт сам его так
      // собрал. Обёртка — снаружи обёртки Next.js (та ставится при гидратации): обёрнутый изнутри, Next.js
      // помнил бы переданный ему адрес, вернул бы его в строку адреса, а UrlWatch — сетке (ревизия фазы 5, С-1).
      "другая страница сетки закрывает панель",
      () => {
        const strip =
          (push: History["pushState"]): History["pushState"] =>
          (state, unused, url) => {
            const next = new URL(String(url ?? location.href), location.href);
            if (next.searchParams.has("page")) next.searchParams.delete("icon");
            push.call(history, state, unused, next);
          };
        let current = strip(history.pushState);
        Object.defineProperty(history, "pushState", {
          configurable: true,
          get: () => current,
          set: (push: History["pushState"]) => {
            current = strip(push);
          },
        });
      },
    ],
    [
      // Панель во всю высоту: сайт не держит карточку, пока колонки переходят (lib/panel-anchor.ts), —
      // сетка прыгает на высоту разницы шапки и строки поиска.
      "сетка прыгает при открытии и закрытии панели",
      () => {
        const by = window.scrollBy.bind(window);
        window.scrollBy = ((...args: Parameters<typeof window.scrollBy>) => {
          if (document.documentElement.hasAttribute("data-panel-anchor"))
            return;
          (by as (...a: unknown[]) => void)(...args);
        }) as typeof window.scrollBy;
      },
    ],
    [
      // Сайт не ставит прокрутку обратно после шага истории панели (keepScrollOnPanelSteps,
      // lib/panel-anchor.ts): браузер восстанавливает запомненную при открытии, и закрытие после прокрутки
      // уводит страницу вверх, а удержание карточки возвращает её прыжком. И режим восстановления у записи
      // не меняется: WebKit, который восстанавливает позже, иначе не восстановил бы вовсе.
      "закрытие панели после прокрутки уводит страницу",
      () => {
        Object.defineProperty(History.prototype, "scrollRestoration", {
          configurable: true,
          get: () => "auto",
          set: () => {},
        });
        let popped = Number.NEGATIVE_INFINITY;
        addEventListener(
          "popstate",
          () => {
            popped = performance.now();
          },
          true,
        );
        const to = window.scrollTo.bind(window);
        window.scrollTo = ((...args: unknown[]) => {
          const options = args[0] as ScrollToOptions | number | undefined;
          if (
            typeof options === "object" &&
            options.behavior === "instant" &&
            performance.now() - popped < 500
          )
            return;
          (to as (...a: unknown[]) => void)(...args);
        }) as typeof window.scrollTo;
      },
    ],
    [
      // Лента «Что нового» без опоры (8 декабря 2026): карточек сетки в ней нет, и сайт не держал прокрутку —
      // длинные списки имён в широкой колонке короче, и при закрытии панели всё ниже прыгало вверх.
      "лента прыгает при закрытии панели",
      () => {
        const by = window.scrollBy.bind(window);
        window.scrollBy = ((...args: Parameters<typeof window.scrollBy>) => {
          if (
            document.documentElement.hasAttribute("data-panel-anchor") &&
            location.pathname.endsWith("/changelog")
          )
            return;
          (by as (...a: unknown[]) => void)(...args);
        }) as typeof window.scrollBy;
      },
    ],
    [
      // Поздние сдвиги без присмотра (8 декабря 2026): пока сайт держит опору, он не следит за переменами
      // страницы (MutationObserver и ResizeObserver удержания, lib/panel-anchor.ts) — превью выпусков,
      // перестроенные после кадра, сдвигали страницу, а удержание возвращало её прыжком.
      "поздние сдвиги не держатся",
      () => {
        for (const Observer of [MutationObserver, ResizeObserver]) {
          const observe = Observer.prototype.observe as (
            this: unknown,
            ...args: unknown[]
          ) => void;
          Observer.prototype.observe = function (
            this: unknown,
            ...args: unknown[]
          ) {
            if (document.documentElement.hasAttribute("data-panel-anchor"))
              return;
            observe.apply(this, args);
          } as typeof Observer.prototype.observe;
        }
      },
    ],
    [
      // Прогрева нет (components/icon/PanelWarmup.tsx): простой страницы не наступает — первое открытие
      // панели после запуска браузера снова стоит, пока видеокарта готовит её рисунок.
      "панель без прогрева",
      () => {
        window.requestIdleCallback = (() =>
          0) as unknown as typeof window.requestIdleCallback;
      },
    ],
    [
      // Панель не прокручивается сама — как до 18 ноября 2026, пока она «дорастала»: колесо над ней
      // крутит страницу.
      "колесо над панелью крутит страницу",
      () => {
        document.addEventListener("DOMContentLoaded", () => {
          const sheet = new CSSStyleSheet();
          sheet.replaceSync(
            ".icon-panel { overflow-y: hidden !important; overscroll-behavior: auto !important }",
          );
          document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
        });
      },
    ],
    [
      // Место панели не обрезает её: панель выезжает из-за правого края, и пока она едет, страница шире
      // окна — внизу мелькает горизонтальная полоса.
      "страница шире окна, пока панель открывается",
      () => {
        document.addEventListener("DOMContentLoaded", () => {
          const sheet = new CSSStyleSheet();
          sheet.replaceSync(".page-panel { overflow-x: visible !important }");
          document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
        });
      },
    ],
    [
      // Переезд карточек выключен: страница перестраивается под панель одним прыжком.
      "карточки перескакивают, а не едут",
      () => {
        const animate = Element.prototype.animate;
        Element.prototype.animate = function (frames, options) {
          const flip =
            typeof options === "object" &&
            options !== null &&
            options.id === "iconavo-flip";
          return animate.call(this, flip ? [] : frames, options);
        };
      },
    ],
  ];
  for (const [title, script] of panelBreaks) {
    const ctx = await browser.newContext({ viewport: DESKTOP });
    await ctx.addInitScript(script);
    const p = await ctx.newPage();
    const caught = await panelProblems(p, o.base).catch(stoppedBy(title));
    if (caught.length === 0) missed.push(title);
    await ctx.close();
  }
  // Панель во всю высоту: у страницы нет колонки под панель — строка «Раскладка» обязана заметить.
  const layoutBreaks: [string, () => void][] = [
    [
      "панель без своей колонки",
      () => {
        document.addEventListener("DOMContentLoaded", () => {
          const sheet = new CSSStyleSheet();
          sheet.replaceSync(
            ".set-page, .set-page:has(> .page-panel > .icon-panel) { grid-template-columns: minmax(0, 1fr) 0px !important }",
          );
          document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
        });
      },
    ],
  ];
  for (const [title, init] of layoutBreaks) {
    const caught = await layoutProblems(browser, o.base, {
      widths: [1440],
      init,
    }).catch(stoppedBy(title));
    if (caught.length === 0) missed.push(title);
  }
  // Код и скачивание (шаг 5 фазы 4): поломки — скриптом до страницы или подменой ответа API; строки «Код»
  // и «Скачивание» обязаны заметить.
  const codeBreaks: [
    string,
    "code" | "files",
    (ctx: BrowserContext) => Promise<unknown>,
  ][] = [
    [
      "менеджер пакетов не запоминается",
      "code",
      (ctx) =>
        ctx.addInitScript(() => {
          const set = Storage.prototype.setItem;
          Storage.prototype.setItem = function (key, value) {
            if (key !== "iconavo-pm") set.call(this, key, value);
          };
        }),
    ],
    [
      "SVG-код не совпадает с адресом",
      "code",
      (ctx) =>
        ctx.route(
          (url) => url.href.startsWith(`${o.api}/lucide.json`),
          async (route) => {
            // Окно контрольного запуска могут закрыть, пока ответ ещё идёт: тогда он не нужен.
            try {
              const response = await route.fetch();
              const body = (await response.text()).replaceAll(
                '"body":"',
                '"body":"<g/>',
              );
              await route.fulfill({ response, body });
            } catch {
              // Окно закрыто.
            }
          },
        ),
    ],
    [
      "PNG пустой",
      "files",
      (ctx) =>
        ctx.addInitScript(() => {
          CanvasRenderingContext2D.prototype.drawImage = () => {};
        }),
    ],
  ];
  const code = { base: o.base, api: o.api, root: o.root, pages: o.pages };
  for (const [title, row, spoil] of codeBreaks) {
    const ctx = await browser.newContext({
      viewport: DESKTOP,
      acceptDownloads: true,
    });
    await recordTrack(ctx);
    await spoil(ctx);
    const p = await ctx.newPage();
    const caught = await (row === "code"
      ? codeProblems(p, code, false)
      : filesProblems(p, code, false)
    ).catch(stoppedBy(title));
    if (caught.length === 0) missed.push(title);
    await ctx.close();
  }
  // Сумка (шаг 5 фазы 4): не сохраняется в хранилище — строка «Сумка» обязана заметить после
  // перезагрузки; ZIP без текстов лицензий — разбор ZIP обязан заметить.
  {
    const ctx = await browser.newContext({
      viewport: DESKTOP,
      acceptDownloads: true,
    });
    await recordTrack(ctx);
    await ctx.addInitScript((key) => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, value) {
        if (k !== key) set.call(this, k, value);
      };
    }, BAG_KEY);
    const p = await ctx.newPage();
    const caught = await bagProblems(p, browser, o).catch(
      stoppedBy("сумка не переживает перезагрузку"),
    );
    if (caught.length === 0) missed.push("сумка не переживает перезагрузку");
    await ctx.close();
  }
  // Настройки сетки не сохраняются — строка «Настройки» обязана заметить после перезагрузки (ADR-0054).
  {
    const ctx = await browser.newContext({ viewport: DESKTOP });
    await ctx.addInitScript((key) => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, value) {
        if (k !== key) set.call(this, k, value);
      };
    }, GRID_KEY);
    const p = await ctx.newPage();
    const caught = await settingsProblems(p, o).catch(
      stoppedBy("настройки не переживают перезагрузку"),
    );
    if (caught.length === 0) {
      missed.push("настройки не переживают перезагрузку");
    }
    await ctx.close();
  }
  // События не по списку (шаг 2 фазы 5): приём превью их отбрасывает — строка «Аналитика» обязана заметить.
  {
    const ctx = await browser.newContext({
      viewport: DESKTOP,
      acceptDownloads: true,
    });
    await spoilEvents(ctx);
    const p = await ctx.newPage();
    const caught = await analyticsProblems(p, o).catch(
      stoppedBy("событие не по списку"),
    );
    if (caught.length === 0) missed.push("событие не по списку");
    await ctx.close();
  }
  // Вход (шаг 3 фазы 5): ответ Turnstile не уходит в сервис — регистрация обязана упасть; браузер не помнит
  // вход — перезагрузка обязана его потерять; отметка «здесь входили» у <html> снята — «Log In» мелькает у
  // вошедшего, и строка обязана это заметить. Почты — свои у каждой поломки: база превью общая.
  if (o.account !== undefined) {
    const accountBreaks: [
      string,
      string,
      (c: BrowserContext) => Promise<void>,
    ][] = [
      ["Turnstile не уходит в сервис", "captcha", spoilCaptcha],
      ["вход не переживает перезагрузку", "memory", spoilSignedMemory],
      ["«Log In» мелькает у вошедшего", "mark", spoilSignedMark],
      ["лента окна входа стоит", "ribbon", spoilRibbon],
    ];
    for (const [title, tag, spoil] of accountBreaks) {
      const ctx = await browser.newContext({ viewport: DESKTOP });
      await spoil(ctx);
      const p = await ctx.newPage();
      const caught = await signUpProblems(
        p,
        o,
        `canary-${tag}-${result.browser}@example.com`,
      ).catch(stoppedBy(title));
      if (caught.length === 0) missed.push(title);
      await ctx.close();
    }
    // Кабинет (PR 4): сервис не отдаёт файл фото; новая cookie после смены пароля не доходит до браузера.
    const cabinetBreaks: [
      string,
      "photo" | "password",
      (c: BrowserContext, origin: string) => Promise<void>,
    ][] = [
      ["фото не показывается", "photo", spoilPhoto],
      ["после смены пароля вход потерян", "password", spoilPasswordCookie],
    ];
    for (const [title, part, spoil] of cabinetBreaks) {
      const ctx = await browser.newContext({ viewport: DESKTOP });
      await spoil(ctx, o.account.origin);
      const p = await ctx.newPage();
      const caught = await cabinetCanaryProblems(
        p,
        o,
        `canary-cab-${part}-${result.browser}@example.com`,
        part,
      ).catch(stoppedBy(title));
      if (caught.length === 0) missed.push(title);
      await ctx.close();
    }
    // Обратная связь (PR 6а): ответ сервиса подменён «успехом» — письма в поддержку нет.
    {
      const title = "обратная связь не доходит до поддержки";
      const ctx = await browser.newContext({ viewport: DESKTOP });
      await spoilFeedback(ctx, o.account.origin, o.base);
      const p = await ctx.newPage();
      const email = `canary-fb-${result.browser}@example.com`;
      const caught = await (async () => {
        await register(p, o, email);
        return bugProblems(p, o, email);
      })().catch(stoppedBy(title));
      if (caught.length === 0) missed.push(title);
      await ctx.close();
    }
    // Рюкзак в аккаунте (PR 5а): запись рюкзака не доходит до сервиса — аккаунт после входа пуст.
    {
      const title = "рюкзак не слился с аккаунтом";
      const ctx = await browser.newContext({ viewport: DESKTOP });
      await spoilBagSync(ctx, o.account.origin);
      const p = await ctx.newPage();
      const caught = await loginMergeProblems(
        p,
        o,
        `canary-bag-${result.browser}@example.com`,
      ).catch(stoppedBy(title));
      if (caught.length === 0) missed.push(title);
      await ctx.close();
    }
    // Подписки (PR 5б): ответ сервиса на подписку подменён «успехом» — после перезагрузки подписки нет.
    {
      const title = "подписка не сохранилась";
      const ctx = await browser.newContext({ viewport: DESKTOP });
      await spoilSubscriptions(ctx, o.account.origin, o.base);
      const p = await ctx.newPage();
      const caught = await intentProblems(
        p,
        o,
        `canary-subs-${result.browser}@example.com`,
      ).catch(stoppedBy(title));
      if (caught.length === 0) missed.push(title);
      await ctx.close();
    }
    // Письмо недели (PR 5в): ответ сервиса на отписку подменён «успехом» — письмо осталось включённым.
    {
      const title = "отписка от письма не дошла";
      const ctx = await browser.newContext({ viewport: DESKTOP });
      await spoilUnsubscribe(ctx, o.account.origin, o.base);
      const p = await ctx.newPage();
      const caught = await unsubscribeProblems(
        p,
        o,
        `canary-digest-${result.browser}@example.com`,
      ).catch(stoppedBy(title));
      if (caught.length === 0) missed.push(title);
      await ctx.close();
    }
  }
  if (
    zipProblems(
      [
        { path: "README.txt", data: Buffer.from("Icons: Lucide by …") },
        { path: "lucide/house.svg", data: Buffer.from("<svg ></svg>") },
      ],
      { icons: ["lucide:house"], licenses: { lucide: "ISC License" } },
    ).length === 0
  ) {
    missed.push("ZIP без текстов лицензий");
  }
  if (
    statusVerdict(
      [
        ...o.pages.filter((p) => p.path !== "/lucide/home"),
        { path: "/lucide/home", status: 200, headers: {}, html: "" },
      ],
      {
        missing: MISSING_PATHS,
        redirects: REDIRECTS,
        redirect: REDIRECT_STATUS,
        codes: REDIRECT_CODES,
      },
    ).ok !== false
  ) {
    missed.push("старое имя иконки без перехода");
  }
  // Страница иконки с меткой catalog — выпуск любого набора сбросил бы её: «Метки кэша» обязана заметить.
  const icon = CACHE_TAG_PAGES.find((p) => isIconPath(p.path));
  if (
    icon === undefined ||
    tagsVerdict({
      ...o.cacheTags,
      [icon.path]: [...(o.cacheTags?.[icon.path] ?? []), CATALOG_TAG],
    }).ok !== false
  ) {
    missed.push("метка catalog у страницы иконки");
  }
  const stoppedNote =
    stopped.length === 0
      ? ""
      : `; замечены остановкой сценария, а не его строкой: ${stopped.join("; ")}`;
  result.verdicts.canary =
    missed.length === 0
      ? pass(
          `замечены все ${o.account === undefined ? "тридцать пять" : "сорок пять"}: кнопка без подписи, style, нарушение CSP до перехода, ширина, иконка-блок, robots, битая ссылка, гидратация, чужой lang, нет ссылки на другой язык, переход не туда, нет скрипта темы, сетка без списка имён, поиск без полной выдачи, Esc не закрывает панель, фокус не возвращается, другая страница сетки закрывает панель, сетка прыгает при открытии и закрытии панели, закрытие панели после прокрутки уводит страницу, лента прыгает при закрытии панели, поздние сдвиги не держатся, панель без прогрева, колесо над панелью крутит страницу, страница шире окна при открытии панели, карточки перескакивают, панель без своей колонки, старое имя без перехода, метка catalog у страницы иконки, менеджер пакетов не запоминается, SVG-код не как у адреса, пустой PNG, сумка не переживает перезагрузку, ZIP без лицензий, настройки не сохраняются, событие не по списку${o.account === undefined ? "" : ", Turnstile не уходит в сервис, вход не переживает перезагрузку, «Log In» мелькает у вошедшего, лента окна входа стоит, фото не показывается, после смены пароля вход потерян, обратная связь не доходит до поддержки, рюкзак не слился с аккаунтом, подписка не сохранилась, отписка от письма не дошла"}${stoppedNote}`,
        )
      : fail(
          `проверка слепая: не замечено — ${missed.join(", ")}${stoppedNote}`,
        );
}

/** Шаги браузерной части проверки, по порядку; --only= выбирает часть — для отладки на стенде. */
export const SITE_STEPS = [
  "html",
  "pages",
  "theme",
  "catalog",
  "panel",
  "layout",
  "iconpage",
  "sheet",
  "code",
  "files",
  "bag",
  "settings",
  "results",
  "analytics",
  "account",
  "cabinet",
  "feedback",
  "bagsync",
  "subscriptions",
  "digest",
  "canary",
] as const;
export type SiteStep = (typeof SITE_STEPS)[number];

/** Строки шага: остановился шаг — «нет» у его строк, а следующие шаги идут дальше. */
const STEP_ROWS: Record<SiteStep, readonly CheckId[]> = {
  html: ["html"],
  pages: ["inline", "outline", "console", "axe", "phone", "skip", "copy"],
  theme: ["theme"],
  catalog: ["catalog"],
  panel: ["panel"],
  layout: ["layout"],
  iconpage: ["iconpage"],
  sheet: ["sheet"],
  code: ["code"],
  files: ["files"],
  bag: ["bag"],
  settings: ["settings"],
  results: ["results"],
  analytics: ["analytics"],
  account: ["account"],
  cabinet: ["cabinet"],
  feedback: ["feedback"],
  bagsync: ["bagsync"],
  subscriptions: ["subscriptions"],
  digest: ["digest"],
  canary: ["canary"],
};

export async function checkSite(o: SiteCheckOptions): Promise<SiteResult[]> {
  const shared = httpVerdicts(o);
  const results: SiteResult[] = [];
  for (const name of o.browsers) {
    const result: SiteResult = {
      browser: name,
      verdicts: { ...shared },
      shots: [],
    };
    const v = result.verdicts;
    let browser: Browser | undefined;
    try {
      const expected = await catalogExpect(o.api);
      const b = await launchBrowser(name, true);
      browser = b;
      const steps: [SiteStep, string, () => Promise<unknown>][] = [
        ["html", "серверный HTML", () => checkServerHtml(b, o, result)],
        [
          "pages",
          "страницы, axe, телефон",
          () => checkPages(b, name, o, result),
        ],
        ["theme", "кнопка темы", () => checkTheme(b, o, result)],
        ["catalog", "каталог", () => checkCatalog(b, o, expected, result)],
        [
          "panel",
          "панель",
          async () => (v.panel = await checkPanel(b, o, result.shots)),
        ],
        [
          "layout",
          "раскладка с панелью",
          async () => (v.layout = await checkLayout(b, o, result.shots)),
        ],
        [
          "iconpage",
          "страница иконки",
          async () => (v.iconpage = await checkIconPage(b, o, result.shots)),
        ],
        [
          "sheet",
          "шторка",
          async () => (v.sheet = await checkSheet(b, o, result.shots)),
        ],
        [
          "code",
          "код",
          async () => (v.code = await checkCode(b, name, o, result.shots)),
        ],
        [
          "files",
          "скачивание",
          async () => (v.files = await checkFiles(b, name, o, result.shots)),
        ],
        [
          "bag",
          "рюкзак",
          async () => (v.bag = await checkBag(b, o, result.shots)),
        ],
        [
          "settings",
          "настройки",
          async () => (v.settings = await checkSettings(b, o, result.shots)),
        ],
        [
          "results",
          "поиск",
          async () => (v.results = await checkSearchPage(b, o, result.shots)),
        ],
        [
          "analytics",
          "аналитика",
          async () => (v.analytics = await checkAnalytics(b, o)),
        ],
        [
          "account",
          "вход",
          async () =>
            (v.account = await checkAccount(b, name, o, result.shots)),
        ],
        [
          "cabinet",
          "кабинет",
          async () =>
            (v.cabinet = await checkCabinet(b, name, o, result.shots)),
        ],
        [
          "feedback",
          "обратная связь",
          async () =>
            (v.feedback = await checkFeedback(b, name, o, result.shots)),
        ],
        [
          "bagsync",
          "рюкзак в аккаунте",
          async () => (v.bagsync = await checkBagSync(b, name, o)),
        ],
        [
          "subscriptions",
          "подписки",
          async () => (v.subscriptions = await checkSubscriptions(b, name, o)),
        ],
        [
          "digest",
          "письмо недели",
          async () => (v.digest = await checkDigest(b, name, o)),
        ],
        [
          "canary",
          "контрольный запуск",
          () => checkCanary(b, o, expected, result),
        ],
      ];
      for (const [step, title, run] of steps) {
        if (o.only !== undefined && !o.only.includes(step)) continue;
        o.log?.(`${BROWSER_TITLES[name]}: ${title}…`);
        // Шаг остановился — «нет» у его строк, у каких ещё нет итога; следующие шаги идут дальше, и CI
        // показывает все находки за один прогон, а не первую.
        await run().catch((e: unknown) => {
          const message = (e as Error).message.split("\n")[0];
          for (const id of STEP_ROWS[step]) {
            v[id] ??= fail(`шаг остановился: ${message}`);
          }
        });
      }
    } catch (e) {
      result.failure = (e as Error).message.split("\n")[0];
    } finally {
      await browser?.close();
    }
    results.push(result);
  }
  return results;
}

/** Провал: браузер не прошёл до конца или хоть одна проверка — «нет». */
export const siteCheckFailed = (results: SiteResult[]) =>
  results.length === 0 ||
  results.some(
    (r) =>
      r.failure !== undefined ||
      Object.values(r.verdicts).some((v) => v.ok === false),
  );
