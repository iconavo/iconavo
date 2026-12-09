// Подписки в проверке сайта (шаг 3 фазы 5, PR 5б; ADR-0055; макет «Подписки (Subscribed)»): против превью
// сервиса аккаунтов и превью API — журнал выпусков отдаёт превью из data/, по нему и ждётся лента.
//
// Сценарий: гость — «Subscribe» и ссылка «Subscribed», подписки сайт не спрашивает; гость нажимает
// «Subscribe» на /lucide — окно входа; после регистрации подписка оформляется сама («Subscribed to Lucide»),
// после перезагрузки кнопка — «Subscribed»; раздел из левой панели: вкладки, карточки как в журнале, «New»
// от прошлого визита, превью в два ряда с «+N», панель иконки по щелчку, свёрнутый Renamed, Copy (Chrome),
// «Show earlier updates»; вторая подписка — порядок вкладок и фильтр; отписка с «Undo»; без подписок —
// пустой экран; гость — вход; телефон без прокрутки вбок; axe в обеих темах; CSP и консоль. Контрольная
// поломка: ответ сервиса на подписку подменён «успехом» — после перезагрузки подписки нет.

import type { Browser, BrowserContext, Page } from "playwright";
import { type AxeViolation, axe, axeVerdict, runAxe } from "../sandbox/axe.js";
import {
  allViolations,
  fail,
  pass,
  recordViolations,
  type Verdict,
  watch,
} from "../sandbox/verdict.js";
import {
  type AccountCheckOptions,
  logIn,
  openHome,
  register,
  settle,
} from "./account.js";
import { DESKTOP, PANEL_WAIT_MS, PHONE } from "./config.js";
import { feedScrollProblems, hydrated } from "./panel.js";

const PASS = "subs check 12345";
const WAIT = PANEL_WAIT_MS;
const VISIT_KEY = "iconavo-subscribed-visit";
const FEED_PAGE = 10;

export type SubscriptionsCheckOptions = AccountCheckOptions & { api: string };

interface ApiRelease {
  prefix: string;
  date: string;
  revision: string;
  total: number;
  previous?: string;
  added?: string[];
  restored?: string[];
}

/** Выпуски набора в ленте: без первого (загрузка в каталог), свежие сверху — как lib/updates.ts сайта. */
async function releasesOf(api: string, set: string): Promise<ApiRelease[]> {
  const body = (await (
    await fetch(`${api}/changelog?prefix=${set}`)
  ).json()) as { releases: ApiRelease[] };
  return body.releases
    .filter((r) => r.previous !== undefined)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}

const label = (revision: string) =>
  /^[0-9a-f]{40}$/.test(revision) ? revision.slice(0, 7) : revision;

const addedOf = (r: ApiRelease) => [...(r.added ?? []), ...(r.restored ?? [])];

const button = (page: Page) => page.locator(".set-head .subscribe");
const cards = (page: Page) =>
  page.locator(".subscribed-feed .update-card:not(.update-skeleton)");

/** Ждать, пока чтение даст нужное; вернуть последнее прочитанное. */
async function until<T>(
  read: () => Promise<T>,
  ok: (value: T) => boolean,
  ms = WAIT,
): Promise<T> {
  const end = Date.now() + ms;
  let value = await read();
  while (!ok(value) && Date.now() < end) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    value = await read();
  }
  return value;
}

const shown = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .waitFor({ timeout: WAIT })
    .then(
      () => true,
      () => false,
    );

/** Запросы страницы в пути: счёт — с trackRequests при её открытии. */
const inFlight = new WeakMap<Page, { n: number }>();

export function trackRequests(page: Page): void {
  if (inFlight.has(page)) return;
  const count = { n: 0 };
  const done = () => {
    count.n = Math.max(0, count.n - 1);
  };
  page.on("request", () => {
    count.n += 1;
  });
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  inFlight.set(page, count);
}

/**
 * Перед переходом — пока у страницы нет заглушек иконок и запросов в пути: иначе оборвалась бы загрузка
 * иконок превью ленты, и WebKit записал бы отмену ошибкой страницы («… due to access control checks»; так
 * 30 ноября 2026 упала строка в CI PR #223). Счёт — как у рюкзака (bag.ts).
 */
async function quiet(page: Page): Promise<void> {
  await page
    .waitForFunction(
      () => document.querySelector(".iconavo-loading") === null,
      null,
      { timeout: WAIT },
    )
    .catch(() => {});
  const count = inFlight.get(page);
  if (count === undefined) return;
  let calm = 0;
  for (let t = 0; t < WAIT && calm < 300; t += 100) {
    calm = count.n === 0 ? calm + 100 : 0;
    await page.waitForTimeout(100);
  }
}

/** Страница набора с кнопкой подписки после гидратации. */
async function setPage(page: Page, base: string, set: string) {
  await quiet(page);
  await page.goto(`${base}/${set}`);
  await hydrated(page);
  // Пока сайт не узнал, кто вошёл и на что подписан, кнопка пустая и нажатия не принимает (data-pending).
  await page
    .locator(".set-head .subscribe:not([data-pending])")
    .waitFor({ timeout: WAIT });
}

/** Состояния раздела, которых ждёт проверка: лента с вкладками, пустой экран, вход для гостя. */
const FEED_STATES = {
  feed: ".subscribed-tab-list",
  empty: ".subscribed-empty",
  guest: ".cabinet-note .cabinet-note-button",
} as const;

/**
 * Раздел Subscribed в нужном состоянии. Сразу после гидратации сайт ещё не знает, кто вошёл, и раздел на миг
 * пустой; WebKit показывает проверке это мгновение. Не дождались — дальше это заметят сами строки проверки.
 */
async function feedPage(
  page: Page,
  base: string,
  state: keyof typeof FEED_STATES = "feed",
) {
  await quiet(page);
  await page.goto(`${base}/subscribed`);
  await hydrated(page);
  await page
    .locator(FEED_STATES[state])
    .first()
    .waitFor({ timeout: WAIT })
    .catch(() => {});
}

const pressed = (page: Page) =>
  until(
    () => button(page).getAttribute("aria-pressed"),
    (v) => v === "true",
  ).then((v) => v === "true");

/**
 * Гость нажимает «Subscribe» на /lucide — окно входа; после регистрации подписка оформляется сама, и после
 * перезагрузки кнопка — «Subscribed». Общая с контрольным запуском.
 */
export async function intentProblems(
  page: Page,
  o: AccountCheckOptions,
  email: string,
): Promise<string[]> {
  const problems: string[] = [];
  const no = (ok: boolean, message: string) => {
    if (!ok) problems.push(message);
  };
  await openHome(page, o.base);
  await setPage(page, o.base, "lucide");
  await button(page).click();
  no(
    await shown(page, "dialog.auth-dialog[open]"),
    "гостю «Subscribe» не открыл окно входа",
  );
  await page.keyboard.press("Escape");
  // Сообщение приходит посреди регистрации и успевает уйти: его ловит наблюдатель с начала страницы — за
  // самим документом: корневого элемента в этот момент ещё нет.
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { iconavoToasts: string[] }).iconavoToasts = seen;
    new MutationObserver(() => {
      for (const toast of document.querySelectorAll(".toast")) {
        const text = toast.textContent ?? "";
        if (!seen.includes(text)) seen.push(text);
      }
    }).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
  await register(page, o, email, PASS);
  const toasts = await until(
    () =>
      page.evaluate(
        () =>
          (window as unknown as { iconavoToasts?: string[] }).iconavoToasts ??
          [],
      ),
    (seen) => seen.some((t) => t.includes("Subscribed to Lucide")),
  );
  no(
    toasts.some((t) => t.includes("Subscribed to Lucide")),
    `после входа нет сообщения «Subscribed to Lucide»: ${toasts.join(" | ") || "сообщений нет"}`,
  );
  await setPage(page, o.base, "lucide");
  no(
    (await pressed(page)) &&
      ((await button(page).textContent()) ?? "").includes("Subscribed"),
    "после перезагрузки кнопка — не «Subscribed»: подписки нет",
  );
  return problems;
}

/** Лента против журнала превью: вкладки, карточки, выпуск и Total, «New», превью, панель, группы, Copy. */
async function feedProblems(
  page: Page,
  o: SubscriptionsCheckOptions,
  clipboard: boolean,
): Promise<string[]> {
  const problems: string[] = [];
  const no = (ok: boolean, message: string) => {
    if (!ok) problems.push(message);
  };
  const expected = await releasesOf(o.api, "lucide");
  await page.locator('.sidebar-nav a[href="/subscribed"]').click();
  await page.waitForURL(/\/subscribed/, { timeout: WAIT });
  await shown(page, FEED_STATES.feed);
  const tabs = await page.locator(".subscribed-tab-list a").allTextContents();
  no(tabs.join(", ") === "All updates, Lucide", `вкладки: ${tabs.join(", ")}`);
  const count = await cards(page).count();
  no(
    count === Math.min(FEED_PAGE, expected.length),
    `карточек ${count}, а выпусков в журнале ${expected.length}`,
  );
  const first = expected[0];
  if (first !== undefined) {
    const card = cards(page).first();
    const release = (await card.locator(".update-release").textContent()) ?? "";
    no(
      release.includes(label(first.revision)),
      `в первой карточке выпуск «${release}», а ждали ${label(first.revision)}`,
    );
    const total = (await card.locator(".update-total").textContent()) ?? "";
    no(
      total.replace(/\D/g, "") === String(first.total),
      `в первой карточке Total «${total}», а ждали ${first.total}`,
    );
  }
  no(
    (await page.locator(".update-new").count()) === 0,
    "сразу после подписки «New» у выпусков, вышедших до неё",
  );

  // «New» — от прошлого визита: визит перед вторым по свежести выпуском.
  const second = expected[1];
  if (second !== undefined) {
    const visit = Date.parse(second.date) - 1;
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
      VISIT_KEY,
      String(visit),
    ] as const);
    await feedPage(page, o.base);
    const fresh = expected.filter((r) => Date.parse(r.date) > visit).length;
    const badges = await until(
      () => page.locator(".update-new").count(),
      (n) => n === Math.min(fresh, FEED_PAGE),
      3_000,
    );
    no(
      badges === Math.min(fresh, FEED_PAGE),
      `«New» у ${badges} карточек, а после прошлого визита вышло ${fresh}`,
    );
    await feedPage(page, o.base);
    no(
      (await page.locator(".update-new").count()) === 0,
      "при следующем заходе «New» не исчезли",
    );
  }

  // Превью — два ряда и «+N»; щелчок по иконке — панель, Esc — закрыта.
  const at = expected.findIndex((r) => addedOf(r).length > 0);
  if (at >= 0 && at < FEED_PAGE) {
    const card = cards(page).nth(at);
    const added = addedOf(expected[at] as ApiRelease);
    const width = await card
      .locator(".update-preview")
      .evaluate((el) => el.clientWidth);
    const cells = Math.max(1, Math.floor((width + 4) / 44)) * 2;
    const want = added.length <= cells ? added.length : cells - 1;
    const tiles = await card.locator("a.update-icon").count();
    const more = await card.locator(".update-more").count();
    no(
      tiles === want && more === (added.length > cells ? 1 : 0),
      `превью: ${tiles} иконок и «+N» ${more}, а ждали ${want} и ${added.length > cells ? 1 : 0}`,
    );
    const icon = card.locator("a.update-icon").first();
    const name = (await icon.getAttribute("data-icon")) ?? "";
    await icon.click();
    no(
      await shown(page, "aside.icon-panel"),
      "щелчок по иконке превью не открыл панель",
    );
    no(
      new URL(page.url()).searchParams.get("icon") === name,
      `панель открыта не той иконки: ${page.url()}`,
    );
    await page.keyboard.press("Escape");
    await page
      .locator("aside.icon-panel")
      .waitFor({ state: "detached", timeout: WAIT })
      .catch(() => problems.push("Esc не закрыл панель"));
    if (clipboard) {
      await card
        .locator('.update-group[data-kind="added"] .update-copy')
        .click();
      const text = await until(
        () =>
          page
            .evaluate(() => navigator.clipboard.readText())
            .then((t) => t.replaceAll("\r\n", "\n")),
        (t) => t === added.join("\n"),
        3_000,
      );
      no(text === added.join("\n"), "Copy у Added скопировал не те имена");
    }
  }

  // Renamed и Removed свёрнуты, щелчок раскрывает.
  const folded = page
    .locator(
      '.update-group:is([data-kind="renamed"], [data-kind="removed"]) .update-group-toggle',
    )
    .first();
  if ((await folded.count()) > 0) {
    no(
      (await folded.getAttribute("aria-expanded")) === "false",
      "Renamed или Removed раскрыты сразу",
    );
    await folded.click();
    no(
      (await folded.getAttribute("aria-expanded")) === "true",
      "Renamed или Removed не раскрываются",
    );
  }
  no(
    (await page
      .locator('.update-group[data-kind="added"] .update-group-toggle')
      .first()
      .getAttribute("aria-expanded")) !== "false",
    "Added свёрнут",
  );

  // «Show earlier updates» — ещё порция.
  if (expected.length > FEED_PAGE) {
    await page.locator(".subscribed-earlier").click();
    const more = await until(
      () => cards(page).count(),
      (n) => n > FEED_PAGE,
    );
    no(
      more === Math.min(FEED_PAGE * 2, expected.length),
      `после «Show earlier updates» карточек ${more}`,
    );
  }
  return problems;
}

/** Строка «Подписки». */
export async function checkSubscriptions(
  browser: Browser,
  name: string,
  o: SubscriptionsCheckOptions,
): Promise<Verdict> {
  const origin = o.account?.origin;
  if (origin === undefined) {
    return fail("у проверки нет превью сервиса аккаунтов");
  }
  const problems: string[] = [];
  const no = (ok: boolean, message: string) => {
    if (!ok) problems.push(message);
  };
  const run = async (title: string, scenario: () => Promise<string[]>) =>
    problems.push(
      ...(await scenario().catch((e: Error) => [
        `${title} остановился: ${e.message.split("\n")[0]}`,
      ])),
    );
  const contexts: BrowserContext[] = [];
  const open = async (
    viewport = DESKTOP,
    colorScheme: "light" | "dark" = "light",
  ) => {
    const context = await browser.newContext({ viewport, colorScheme });
    contexts.push(context);
    const page = await context.newPage();
    const seen = watch(page);
    trackRequests(page);
    await recordViolations(page);
    return { context, page, seen };
  };
  const email = `${name}-subs@example.com`;
  try {
    // Гость (регистрация открыта, 9 декабря 2026): «Subscribe» и ссылка «Subscribed», подписки сайт не
    // спрашивает.
    const z = await open();
    const asked: string[] = [];
    z.page.on("request", (r) => {
      if (r.url().includes("/api/account/subscriptions")) asked.push(r.url());
    });
    await setPage(z.page, o.base, "lucide");
    no(
      (await button(z.page).getAttribute("aria-disabled")) === null &&
        ((await button(z.page).textContent()) ?? "").trim() ===
          "Subscribe to updates",
      "у гостя кнопка подписки — не «Subscribe to updates»",
    );
    no(
      (await z.page.locator('.sidebar-nav a[href="/subscribed"]').count()) ===
        1,
      "«Subscribed» в левой панели — не ссылка",
    );
    no(asked.length === 0, "у гостя сайт спрашивает подписки");

    // Гость подписывается через вход, лента, вторая подписка, отписка.
    const a = await open();
    if (name === "chrome") {
      await a.context.grantPermissions(["clipboard-read", "clipboard-write"], {
        origin: o.base,
      });
    }
    await run("подписка гостя", () => intentProblems(a.page, o, email));
    await run("лента", () => feedProblems(a.page, o, name === "chrome"));
    // Закрытие панели после прокрутки не сдвигает строку посреди окна (8 декабря 2026) — как у «Что нового».
    await run("лента не прыгает", () =>
      feedScrollProblems(a.page, o.base, "/subscribed", "Subscribed"),
    );
    await run("вторая подписка и вкладки", async () => {
      const found: string[] = [];
      await setPage(a.page, o.base, "ph");
      await button(a.page).click();
      if (!(await pressed(a.page))) found.push("подписка на ph не оформилась");
      const latest = async (set: string) =>
        Date.parse((await releasesOf(o.api, set))[0]?.date ?? "1970-01-01");
      const order =
        (await latest("ph")) > (await latest("lucide"))
          ? ["All updates", "Phosphor", "Lucide"]
          : ["All updates", "Lucide", "Phosphor"];
      await feedPage(a.page, o.base);
      const tabs = await a.page
        .locator(".subscribed-tab-list a")
        .allTextContents();
      if (tabs.join(", ") !== order.join(", ")) {
        found.push(`вкладки: ${tabs.join(", ")}, а ждали ${order.join(", ")}`);
      }
      await a.page
        .locator(".subscribed-tab-list a", { hasText: "Phosphor" })
        .click();
      await until(
        async () => new URL(a.page.url()).searchParams.get("set"),
        (v) => v === "ph",
      );
      const titles = await cards(a.page)
        .locator(".update-title")
        .allTextContents();
      if (titles.some((t) => !t.startsWith("Phosphor"))) {
        found.push(`во вкладке Phosphor чужие карточки: ${titles.join(", ")}`);
      }
      return found;
    });
    await run("отписка", async () => {
      const found: string[] = [];
      await setPage(a.page, o.base, "lucide");
      await button(a.page).click();
      if (
        !(await shown(a.page, '.toast:has-text("Unsubscribed from Lucide")'))
      ) {
        found.push("нет сообщения «Unsubscribed from Lucide»");
      }
      await a.page.locator(".toast .toast-action", { hasText: "Undo" }).click();
      if (!(await pressed(a.page))) found.push("«Undo» не вернул подписку");
      // Без подписок — пустой экран со ссылкой на наборы.
      await button(a.page).click();
      await until(
        () => button(a.page).getAttribute("aria-pressed"),
        (v) => v === "false",
      );
      await setPage(a.page, o.base, "ph");
      await button(a.page).click();
      await until(
        () => button(a.page).getAttribute("aria-pressed"),
        (v) => v === "false",
      );
      await feedPage(a.page, o.base, "empty");
      const empty =
        (await a.page.locator(".subscribed-empty").textContent()) ?? "";
      if (!empty.includes("No subscriptions yet")) {
        found.push(`без подписок нет «No subscriptions yet»: «${empty}»`);
      }
      const browse = await a.page
        .locator(".subscribed-empty a", { hasText: "Browse icon sets" })
        .getAttribute("href");
      if (browse !== "/") found.push(`«Browse icon sets» ведёт на ${browse}`);
      return found;
    });
    for (const { page, seen } of [z, a]) {
      problems.push(
        ...(await allViolations(page)).map((x) => `CSP: ${x}`),
        ...[...new Set(seen.errors)].map((x) => `ошибка: ${x}`),
      );
    }

    // Гость в разделе — вход.
    await run("гость", async () => {
      const g = await open();
      await openHome(g.page, o.base);
      await feedPage(g.page, o.base, "guest");
      const note = (await g.page.locator(".cabinet-note").textContent()) ?? "";
      return note.includes("Log in to follow icon sets")
        ? []
        : [`гостю в разделе не предложен вход: «${note}»`];
    });

    // Телефон и axe — снова с подпиской на Lucide; телефон — то же окно шириной 375 px.
    await run("телефон", async () => {
      await setPage(a.page, o.base, "lucide");
      await button(a.page).click();
      if (!(await pressed(a.page))) return ["подписка на Lucide не вернулась"];
      await a.page.setViewportSize(PHONE);
      await feedPage(a.page, o.base);
      const wide = await a.page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      );
      const count = await cards(a.page).count();
      await a.page.setViewportSize(DESKTOP);
      return [
        ...(wide ? ["на 375 px раздел шире окна"] : []),
        ...(count === 0 ? ["на 375 px лента пуста"] : []),
      ];
    });
    await run("axe", async () => {
      const pages: { path: string; violations: AxeViolation[] }[] = [];
      for (const scheme of ["light", "dark"] as const) {
        const x = await open(DESKTOP, scheme);
        await openHome(x.page, o.base);
        if (!(await logIn(x.page, email, PASS))) return ["axe: не вошли"];
        await feedPage(x.page, o.base);
        await settle(x.page);
        await runAxe(x.page, await axe(), `подписки, ${scheme}`, pages);
      }
      const verdict = axeVerdict(pages);
      return verdict.ok === false ? [`axe: ${verdict.note}`] : [];
    });
  } catch (e) {
    problems.push(`остановился: ${(e as Error).message.split("\n")[0]}`);
  } finally {
    for (const context of contexts) await context.close();
  }
  return problems.length === 0
    ? pass(
        "гость — «Subscribe» и ссылка «Subscribed» без запросов, окно входа, после входа подписка сама и «Subscribed» после перезагрузки; раздел: вкладки, карточки как в журнале, «New» от прошлого визита, превью в два ряда и «+N», панель, свёрнутые Renamed и Removed, Copy (Chrome), «Show earlier updates»; вторая подписка — порядок вкладок и фильтр; отписка и «Undo»; пустой экран; гость — вход; телефон; axe; CSP",
      )
    : fail(problems.slice(0, 5).join("; "));
}

/**
 * Контрольная поломка: ответ сервиса на подписку подменён «успехом», а сама подписка до сервиса не
 * доходит — строка обязана заметить, что после перезагрузки подписки нет.
 */
export async function spoilSubscriptions(
  context: BrowserContext,
  origin: string,
  site: string,
): Promise<void> {
  await context.route(`${origin}/api/account/subscriptions`, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: {
            "access-control-allow-origin": site,
            "access-control-allow-credentials": "true",
          },
          body: JSON.stringify({
            sets: [{ set: "lucide", since: Date.now() }],
          }),
        })
      : route.continue(),
  );
}
