// Письмо раз в неделю в проверке сайта (шаг 3 фазы 5, PR 5в; ADR-0055): против превью сервиса аккаунтов и
// журнала превью API. Человек подписывается на Lucide, превью шлёт письмо недели с последним выпуском Lucide
// (POST /__preview/digest — расписание функции), проверка читает письмо и его заголовки, открывает ссылку
// отписки и нажимает кнопку — в кабинете письмо выключено; отписка в один щелчок, как её шлёт почта (POST без
// Origin), и переход по ссылке заголовка на страницу сайта; ссылка без ключа и с чужим ключом; русская
// страница; телефон; axe в обеих темах; CSP и консоль. Контрольная поломка: ответ сервиса на отписку подменён
// «успехом» — в кабинете письмо осталось включённым.

import type { Browser, BrowserContext, Page } from "playwright";
import { digestTimeAfter } from "../account/preview.js";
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
  openHome,
  register,
  settle,
} from "./account.js";
import { DESKTOP, PANEL_WAIT_MS, PHONE } from "./config.js";
import { hydrated } from "./panel.js";

const PASS = "digest check 12345";
const WAIT = PANEL_WAIT_MS;

export type DigestCheckOptions = AccountCheckOptions & { api: string };

interface ApiRelease {
  prefix: string;
  date: string;
  previous?: string;
  added?: string[];
  restored?: string[];
}

/** Неделя письма с последним выпуском Lucide и её выпуски Lucide, свежие сверху. */
async function lucideWeek(api: string) {
  const { releases } = (await (await fetch(`${api}/changelog`)).json()) as {
    releases: ApiRelease[];
  };
  const lucide = releases.filter(
    (r) => r.prefix === "lucide" && r.previous !== undefined,
  );
  const at = digestTimeAfter(lucide.map((r) => Date.parse(r.date)));
  const from = at - 7 * 3_600_000 - 7 * 86_400_000;
  const to = from + 7 * 86_400_000;
  const week = lucide
    .filter((r) => Date.parse(r.date) >= from && Date.parse(r.date) < to)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  const added = [
    ...new Set(
      week.flatMap((r) => [...(r.added ?? []), ...(r.restored ?? [])]),
    ),
  ];
  return { at, added };
}

/** Подписка со страницы сайта — запросом с cookie, как кнопка «Subscribe to updates». */
const follow = (page: Page, service: string, set: string) =>
  page.evaluate(
    async ([url, name]) =>
      (
        await fetch(`${url}/api/account/subscriptions`, {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ set: name, on: true }),
        })
      ).status,
    [service, set] as const,
  );

/** Письмо раз в неделю в кабинете: aria-checked переключателя после загрузки кабинета. */
async function digestSwitch(page: Page, base: string): Promise<string | null> {
  await page.goto(`${base}/account`);
  await hydrated(page);
  const toggle = page.locator('.cabinet-toggle[data-field="digest"]');
  await toggle.waitFor({ timeout: WAIT }).catch(() => {});
  return toggle.getAttribute("aria-checked").catch(() => null);
}

/** Страница отписки: нужное состояние (ready, done, unknown, missing). */
async function noteState(page: Page, state: string): Promise<boolean> {
  return page
    .locator(`.unsubscribe-note[data-state="${state}"]`)
    .waitFor({ timeout: WAIT })
    .then(
      () => true,
      () => false,
    );
}

interface Letter {
  text: string;
  subject: string;
  token: string;
  oneClick: string;
  post: string | undefined;
}

/**
 * Человек подписан на Lucide, превью шлёт письмо недели — письмо этому человеку и его ключ отписки. Общая с
 * контрольным запуском.
 */
async function letterFor(
  page: Page,
  o: DigestCheckOptions,
  email: string,
): Promise<{ letter?: Letter; problems: string[] }> {
  const account = o.account;
  if (account === undefined) return { problems: ["нет превью сервиса"] };
  const problems: string[] = [];
  await openHome(page, o.base);
  await register(page, o, email, PASS);
  const status = await follow(page, account.origin, "lucide");
  if (status !== 200) problems.push(`подписка на Lucide ответила ${status}`);
  const { at } = await lucideWeek(o.api);
  const run = await fetch(`${account.origin}/__preview/digest?at=${at}`, {
    method: "POST",
  });
  if (!run.ok) problems.push(`письмо недели: превью ответило ${run.status}`);
  const sent = account
    .mail()
    .filter((m) => m.to === email && m.headers?.["List-Unsubscribe"]);
  const m = sent[0];
  if (m === undefined || sent.length !== 1) {
    problems.push(`писем недели человеку: ${sent.length}`);
    return { problems };
  }
  const token = /#t=([A-Za-z0-9_-]{32})$/m.exec(m.text)?.[1] ?? "";
  const header = m.headers?.["List-Unsubscribe"] ?? "";
  return {
    problems,
    letter: {
      text: m.text,
      subject: m.subject,
      token,
      oneClick: header.replace(/^<|>$/g, ""),
      post: m.headers?.["List-Unsubscribe-Post"],
    },
  };
}

/**
 * Ссылка отписки из письма → кнопка → «Done», в кабинете письмо выключено. Общая с контрольным запуском:
 * подменённый «успех» сервиса страница покажет как «Done», а кабинет — нет.
 */
export async function unsubscribeProblems(
  page: Page,
  o: DigestCheckOptions,
  email: string,
): Promise<string[]> {
  const { letter, problems } = await letterFor(page, o, email);
  if (letter === undefined) return problems;
  await page.goto(`${o.base}/unsubscribe#t=${letter.token}`);
  await hydrated(page);
  if (!(await noteState(page, "ready"))) {
    return [...problems, "ссылка из письма не открыла кнопку «Unsubscribe»"];
  }
  await page.locator(".unsubscribe-note button").click();
  if (!(await noteState(page, "done"))) {
    problems.push("после кнопки нет «Done»");
  }
  const on = await digestSwitch(page, o.base);
  if (on !== "false") {
    problems.push(`после отписки письмо в кабинете: aria-checked=${on}`);
  }
  return problems;
}

/** Строка «Письмо недели». */
export async function checkDigest(
  browser: Browser,
  name: string,
  o: DigestCheckOptions,
): Promise<Verdict> {
  const account = o.account;
  if (account === undefined) {
    return fail("у проверки нет превью сервиса аккаунтов");
  }
  const problems: string[] = [];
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
    await recordViolations(page);
    return { context, page, seen };
  };
  const email = `${name}-digest@example.com`;
  let token = "";
  try {
    const a = await open();
    await run("письмо", async () => {
      const found = await letterFor(a.page, o, email);
      const letter = found.letter;
      if (letter === undefined) return found.problems;
      token = letter.token;
      const { added } = await lucideWeek(o.api);
      const out = [...found.problems];
      const want = (ok: boolean, message: string) => {
        if (!ok) out.push(message);
      };
      want(
        letter.subject.includes("Lucide"),
        `тема письма: «${letter.subject}»`,
      );
      want(
        added.length === 0 ||
          (letter.text.includes(`New icons (${added.length}): `) &&
            letter.text.includes(added[0] ?? "")),
        `в письме не те новые иконки Lucide: ждали ${added.length}, первая ${added[0]}`,
      );
      want(
        letter.text.includes(`${o.base}/subscribed?set=lucide`),
        "в письме нет ссылки на вкладку Lucide раздела Subscribed",
      );
      want(token.length === 32, "в письме нет ссылки отписки с ключом");
      want(
        letter.oneClick ===
          `${account.origin}/api/account/unsubscribe?token=${token}&lang=en`,
        `List-Unsubscribe: ${letter.oneClick}`,
      );
      want(
        letter.post === "List-Unsubscribe=One-Click",
        `List-Unsubscribe-Post: ${letter.post}`,
      );
      // Ссылка из письма → кнопка → «Done», фокус — на итоге; в кабинете письмо выключено.
      await a.page.goto(`${o.base}/unsubscribe#t=${token}`);
      await hydrated(a.page);
      want(await noteState(a.page, "ready"), "ссылка не открыла кнопку");
      const label = await a.page
        .locator(".unsubscribe-note button")
        .textContent();
      want(label === "Unsubscribe", `кнопка: «${label}»`);
      await a.page.locator(".unsubscribe-note button").click();
      want(await noteState(a.page, "done"), "после кнопки нет «Done»");
      want(
        await a.page.evaluate(
          () =>
            document.activeElement?.classList.contains("unsubscribe-note") ??
            false,
        ),
        "после кнопки фокус не на итоге",
      );
      want(
        (await digestSwitch(a.page, o.base)) === "false",
        "после отписки письмо в кабинете включено",
      );
      return out;
    });
    await run("в один щелчок", async () => {
      if (token === "") return ["нет ключа из письма"];
      const out: string[] = [];
      // Снова включить письмо — как переключатель кабинета, затем кнопка почты: POST без Origin.
      const on = await a.page.evaluate(
        async (url) =>
          (
            await fetch(`${url}/api/account/profile`, {
              method: "POST",
              credentials: "include",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ digest: true }),
            })
          ).status,
        account.origin,
      );
      if (on !== 200) out.push(`включить письмо: ${on}`);
      const oneClick = `${account.origin}/api/account/unsubscribe?token=${token}&lang=en`;
      const post = await fetch(oneClick, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: "List-Unsubscribe=One-Click",
      });
      if (post.status !== 200) out.push(`кнопка почты: ${post.status}`);
      if ((await digestSwitch(a.page, o.base)) !== "false") {
        out.push("кнопка почты не выключила письмо");
      }
      const opened = await fetch(oneClick.replace("lang=en", "lang=ru"), {
        redirect: "manual",
      });
      const where = opened.headers.get("location");
      if (
        opened.status !== 303 ||
        where !== `${o.base}/ru/unsubscribe#t=${token}`
      ) {
        out.push(`ссылка заголовка открыта: ${opened.status} → ${where}`);
      }
      return out;
    });
    await run("неверные ссылки", async () => {
      const out: string[] = [];
      await a.page.goto(`${o.base}/unsubscribe`);
      await hydrated(a.page);
      if (!(await noteState(a.page, "missing"))) {
        out.push("без ключа нет «This link is incomplete»");
      }
      if (
        (await a.page
          .locator('.unsubscribe-note a[href="/account"]')
          .count()) !== 1
      ) {
        out.push("без ключа нет ссылки на настройки писем");
      }
      await a.page.goto(`${o.base}/unsubscribe#t=${"x".repeat(32)}`);
      await hydrated(a.page);
      await noteState(a.page, "ready");
      await a.page.locator(".unsubscribe-note button").click();
      if (!(await noteState(a.page, "unknown"))) {
        out.push("чужой ключ — нет «This link no longer works»");
      }
      // Русская страница: та же кнопка по-русски.
      await a.page.goto(`${o.base}/ru/unsubscribe#t=${token}`);
      await hydrated(a.page);
      await noteState(a.page, "ready");
      const label = await a.page
        .locator(".unsubscribe-note button")
        .textContent();
      if (label !== "Отписаться") out.push(`русская кнопка: «${label}»`);
      return out;
    });
    problems.push(
      ...(await allViolations(a.page)).map((x) => `CSP: ${x}`),
      ...[...new Set(a.seen.errors)].map((x) => `ошибка: ${x}`),
    );
    await run("телефон", async () => {
      const p = await open(PHONE);
      await p.page.goto(`${o.base}/unsubscribe#t=${token}`);
      await hydrated(p.page);
      await noteState(p.page, "ready");
      const wide = await p.page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      );
      return wide ? ["на 375 px страница отписки шире окна"] : [];
    });
    await run("axe", async () => {
      const pages: { path: string; violations: AxeViolation[] }[] = [];
      for (const scheme of ["light", "dark"] as const) {
        const x = await open(DESKTOP, scheme);
        await x.page.goto(`${o.base}/unsubscribe#t=${token}`);
        await hydrated(x.page);
        await noteState(x.page, "ready");
        await settle(x.page);
        await runAxe(x.page, await axe(), `отписка, ${scheme}`, pages);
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
        "письмо недели с последним выпуском Lucide: тема, новые иконки, ссылки, List-Unsubscribe и List-Unsubscribe-Post; ссылка отписки → кнопка → «Done», фокус на итоге, в кабинете письмо выключено; кнопка почты — POST без Origin выключает письмо, ссылка заголовка ведёт на страницу сайта; без ключа и с чужим ключом — свои сообщения; русская страница; телефон; axe; CSP",
      )
    : fail(problems.slice(0, 5).join("; "));
}

/**
 * Контрольная поломка: ответ сервиса на отписку подменён «успехом», а сама отписка до сервиса не доходит —
 * страница покажет «Done», строка обязана заметить, что письмо в кабинете осталось включённым.
 */
export async function spoilUnsubscribe(
  context: BrowserContext,
  origin: string,
  site: string,
): Promise<void> {
  await context.route(`${origin}/api/account/unsubscribe*`, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: { "access-control-allow-origin": site },
          body: JSON.stringify({ ok: true }),
        })
      : route.continue(),
  );
}
