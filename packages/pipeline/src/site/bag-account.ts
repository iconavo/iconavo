// Рюкзак в аккаунте в проверке сайта (шаг 3 фазы 5, PR 5а; ADR-0055, ADR-0042): против превью сервиса
// аккаунтов, три браузера одного человека.
//
// Сценарий: гость кладёт три иконки → регистрация → рюкзак аккаунта — те же три; второй браузер входит
// тем же аккаунтом → в его рюкзаке те же три; он кладёт иконку кнопкой карточки → она доходит до аккаунта,
// первый браузер видит её после перезагрузки; выход в первом → рюкзак браузера пуст, а в аккаунте — четыре;
// вход снова → четыре. Предел: в аккаунте 499, в третьем браузере — три новые → 500 и «didn’t fit».
// Контрольная поломка: запись рюкзака не доходит до сервиса — строка обязана заметить, что аккаунт пуст.

import type { Browser, BrowserContext, Page } from "playwright";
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
  logOut,
  openHome,
  register,
} from "./account.js";
import { DESKTOP, PANEL_WAIT_MS } from "./config.js";
import { hydrated } from "./panel.js";

const PASS = "bag check 12345";
/** Рюкзак гостя до входа. */
const GUEST = ["lucide:house", "lucide:heart", "lucide:star"];
const BAG_KEY = "iconavo-bag";
const LIMIT = 500;
/** Сколько ждать, пока изменение дойдёт: затишье 2 с и запрос. */
const SYNC_WAIT_MS = 10_000;

const localBag = (page: Page): Promise<string[]> =>
  page.evaluate((key) => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
      return Array.isArray(value) ? value.map(String) : [];
    } catch {
      return [];
    }
  }, BAG_KEY);

async function setLocalBag(page: Page, names: readonly string[]) {
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
    BAG_KEY,
    JSON.stringify(names),
  ] as const);
}

/** Рюкзак аккаунта — запросом со страницы сайта, с cookie; null — сервис не отдал. */
const accountBag = (page: Page, origin: string): Promise<string[] | null> =>
  page.evaluate(async (url) => {
    const res = await fetch(url, { credentials: "include", cache: "no-store" });
    if (!res.ok) return null;
    const body = (await res.json()) as { names?: unknown };
    return Array.isArray(body.names) ? body.names.map(String) : null;
  }, `${origin}/api/account/bag`);

/** Записать рюкзак аккаунта напрямую — от версии, которую сервис отдаёт сейчас. */
const setAccountBag = (
  page: Page,
  origin: string,
  names: readonly string[],
): Promise<number> =>
  page.evaluate(
    async ([url, list]) => {
      const now = (await (
        await fetch(url, { credentials: "include", cache: "no-store" })
      ).json()) as { version: number };
      const res = await fetch(url, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ names: list, version: now.version }),
      });
      return res.status;
    },
    [`${origin}/api/account/bag`, names] as const,
  );

/** Ждать, пока чтение даст нужное; вернуть последнее прочитанное. */
async function until<T>(
  read: () => Promise<T>,
  ok: (value: T) => boolean,
  ms = SYNC_WAIT_MS,
): Promise<T> {
  const end = Date.now() + ms;
  let value = await read();
  while (!ok(value) && Date.now() < end) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    value = await read();
  }
  return value;
}

const sameList = (a: readonly string[] | null, b: readonly string[]) =>
  a !== null && a.length === b.length && a.every((n, i) => n === b[i]);

const shown = (names: readonly string[] | null) =>
  names === null
    ? "не отдан"
    : names.length > 6
      ? `${names.length} имён`
      : `[${names.join(", ")}]`;

/** Гость с тремя иконками регистрируется: рюкзак аккаунта — эти три. Общая с контрольным запуском. */
export async function loginMergeProblems(
  page: Page,
  o: AccountCheckOptions,
  email: string,
): Promise<string[]> {
  const origin = o.account?.origin;
  if (origin === undefined) return ["нет превью сервиса аккаунтов"];
  await openHome(page, o.base);
  await setLocalBag(page, GUEST);
  await register(page, o, email, PASS);
  const account = await until(
    () => accountBag(page, origin),
    (names) => sameList(names, GUEST),
  );
  return sameList(account, GUEST)
    ? []
    : [
        `после входа рюкзак аккаунта ${shown(account)}, а ждали ${shown(GUEST)}`,
      ];
}

/** Строка «Рюкзак в аккаунте». */
export async function checkBagSync(
  browser: Browser,
  name: string,
  o: AccountCheckOptions,
): Promise<Verdict> {
  const origin = o.account?.origin;
  if (origin === undefined) {
    return fail("у проверки нет превью сервиса аккаунтов");
  }
  const problems: string[] = [];
  const no = (ok: boolean, message: string) => {
    if (!ok) problems.push(message);
  };
  const email = `${name}-bag@example.com`;
  const contexts: BrowserContext[] = [];
  const open = async () => {
    const context = await browser.newContext({ viewport: DESKTOP });
    contexts.push(context);
    const page = await context.newPage();
    const seen = watch(page);
    await recordViolations(page);
    return { page, seen };
  };
  try {
    // Первый браузер: гость с тремя иконками регистрируется.
    const a = await open();
    problems.push(...(await loginMergeProblems(a.page, o, email)));

    // Второй браузер входит тем же аккаунтом — в его рюкзаке те же три.
    const b = await open();
    await openHome(b.page, o.base);
    no(await logIn(b.page, email, PASS), "второй браузер не вошёл");
    const second = await until(
      () => localBag(b.page),
      (names) => sameList(names, GUEST),
    );
    no(
      sameList(second, GUEST),
      `во втором браузере после входа рюкзак ${shown(second)}`,
    );

    // Второй кладёт иконку кнопкой карточки — она доходит до аккаунта и до первого браузера.
    await b.page.goto(`${o.base}/lucide`);
    await hydrated(b.page);
    const cells = b.page.locator(".icon-grid > li.icon-cell");
    await cells
      .first()
      .waitFor({ timeout: PANEL_WAIT_MS })
      .catch(() => {});
    let added = "";
    for (let n = 0; n < 8 && added === ""; n++) {
      const icon =
        (await cells
          .nth(n)
          .locator("a.icon-card-link")
          .getAttribute("data-icon")) ?? "";
      if (icon === "" || GUEST.includes(icon)) continue;
      await cells.nth(n).hover();
      await cells.nth(n).locator("button.card-bag").click();
      added = icon;
    }
    no(added !== "", "на странице набора нет карточки, чтобы положить иконку");
    const four = [...GUEST, added];
    const account = await until(
      () => accountBag(b.page, origin),
      (names) => sameList(names, four),
    );
    no(
      sameList(account, four),
      `иконка из второго браузера не дошла до аккаунта: ${shown(account)}`,
    );
    await a.page.reload();
    await hydrated(a.page);
    const first = await until(
      () => localBag(a.page),
      (names) => sameList(names, four),
    );
    no(
      sameList(first, four),
      `первый браузер после перезагрузки: ${shown(first)}, а ждали ${shown(four)}`,
    );

    // Выход: рюкзак браузера пуст, в аккаунте остаётся; вход снова — тот же рюкзак.
    await logOut(a.page);
    const out = await until(
      () => localBag(a.page),
      (names) => names.length === 0,
    );
    no(out.length === 0, `после выхода в браузере осталось ${shown(out)}`);
    no(
      sameList(await accountBag(b.page, origin), four),
      "после выхода в первом браузере рюкзак аккаунта изменился",
    );
    no(await logIn(a.page, email, PASS), "первый браузер не вошёл снова");
    const back = await until(
      () => localBag(a.page),
      (names) => sameList(names, four),
    );
    no(sameList(back, four), `после нового входа рюкзак ${shown(back)}`);

    // Предел: в аккаунте 499, в третьем браузере три новые — 500 и сообщение.
    const full = Array.from({ length: LIMIT - 1 }, (_, i) => `a:i${i}`);
    no(
      (await setAccountBag(b.page, origin, full)) === 200,
      "рюкзак из 499 имён не записался",
    );
    const c = await open();
    await openHome(c.page, o.base);
    await setLocalBag(c.page, ["x:i0", "x:i1", "x:i2"]);
    // Рюкзак страница уже прочитала: свою запись в хранилище она увидит после перезагрузки.
    await openHome(c.page, o.base);
    no(await logIn(c.page, email, PASS), "третий браузер не вошёл");
    const toast = await c.page
      .locator(".toast", { hasText: "2 didn’t fit" })
      .waitFor({ timeout: SYNC_WAIT_MS })
      .then(
        () => true,
        () => false,
      );
    no(toast, "нет сообщения «2 didn’t fit» при переполнении");
    const capped = await until(
      () => localBag(c.page),
      (names) => names.length === LIMIT,
    );
    no(
      capped.length === LIMIT && capped.at(-1) === "x:i0",
      `при переполнении рюкзак ${shown(capped)}, последняя — ${capped.at(-1)}`,
    );

    for (const { page, seen } of [a, b, c]) {
      problems.push(
        ...(await allViolations(page)).map((x) => `CSP: ${x}`),
        ...[...new Set(seen.errors)].map((x) => `ошибка: ${x}`),
      );
    }
  } catch (e) {
    problems.push(`остановился: ${(e as Error).message.split("\n")[0]}`);
  } finally {
    for (const context of contexts) await context.close();
  }
  return problems.length === 0
    ? pass(
        "гость с тремя иконками входит — они в аккаунте; второй браузер видит их и кладёт свою — она в аккаунте и у первого после перезагрузки; выход — рюкзак браузера пуст, в аккаунте остаётся; вход снова — тот же рюкзак; 499 + 3 → 500 и «2 didn’t fit»; CSP и консоль",
      )
    : fail(problems.slice(0, 5).join("; "));
}

/**
 * Контрольная поломка: запись рюкзака в сервис не доходит (обрыв запроса) — строка обязана заметить,
 * что рюкзак аккаунта после входа пуст.
 */
export async function spoilBagSync(
  context: BrowserContext,
  origin: string,
): Promise<void> {
  await context.route(`${origin}/api/account/bag`, (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
}
