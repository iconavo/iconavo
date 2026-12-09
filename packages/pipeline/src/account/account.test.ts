// Сборка, превью и проверка сервиса аккаунтов (шаг 3 фазы 5): бандл собирается один раз, превью — ровно он
// в Node, проверка живого адреса гоняется против превью (без Google и перехода с http — их нет у
// 127.0.0.1).

import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { accountMetadata, buildAccount } from "./build.js";
import {
  accountCheckFailed,
  checkAccount,
  formatAccountCheck,
} from "./check.js";
import { ACCOUNT_DIGEST_CRON, ACCOUNT_SCHEDULES } from "./config.js";
import {
  type AccountPreview,
  digestTimeAfter,
  PREVIEW_CAPTCHA,
  startAccountPreview,
} from "./preview.js";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const SITE = "http://127.0.0.1:4284";

let dir: string;
let preview: AccountPreview;
let api: Server;

/** Выпуски подставного edge API: последний — в среду 25 ноября 2026, письмо недели — 30 ноября. */
const RELEASES = [
  {
    prefix: "lucide",
    version: "l2",
    previous: "l1",
    date: "2026-11-25T03:30:00Z",
    added: ["house-plus", "rocket"],
    changed: ["house"],
  },
  {
    prefix: "ph",
    version: "p2",
    previous: "p1",
    date: "2026-11-24T10:00:00Z",
    added: ["seal-warning"],
  },
];

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "iconavo-account-"));
  // Подставной edge API для письма недели: /changelog и /collections, без сети.
  api = createServer((req, res) => {
    const body =
      req.url === "/changelog"
        ? { releases: RELEASES }
        : req.url === "/collections"
          ? { lucide: { name: "Lucide" }, ph: { name: "Phosphor" } }
          : undefined;
    res.writeHead(body === undefined ? 404 : 200, {
      "content-type": "application/json",
    });
    res.end(JSON.stringify(body ?? {}));
  });
  await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
  preview = await startAccountPreview({
    root: ROOT,
    outDir: dir,
    port: 0,
    siteOrigin: SITE,
    samples: true,
    api: `http://127.0.0.1:${(api.address() as AddressInfo).port}`,
  });
}, 120_000);

afterAll(async () => {
  await preview?.close();
  await new Promise((resolve) => api?.close(resolve));
  await rm(dir, { recursive: true, force: true });
});

describe("сборка сервиса аккаунтов", () => {
  it("metadata: D1 по database_id, бакет фото в ЕС, письма только от support@, три лимита, регистрация открыта, nodejs_compat", () => {
    const m = accountMetadata() as {
      compatibility_flags: string[];
      bindings: { type: string; name: string }[];
      limits: { cpu_ms: number };
      observability: { logs: { invocation_logs: boolean } };
    };
    expect(m.compatibility_flags).toEqual(["nodejs_compat"]);
    expect(m.bindings).toContainEqual({
      type: "d1",
      name: "DB",
      database_id: "e8e0aa82-9874-4bd2-b2f0-b67672c4a95e",
    });
    // Фото — закрытый бакет со строгой привязкой к ЕС (PR 4а).
    expect(m.bindings).toContainEqual({
      type: "r2_bucket",
      name: "FILES",
      bucket_name: "iconavo-account-files",
      jurisdiction: "eu",
    });
    expect(m.bindings).toContainEqual({
      type: "send_email",
      name: "EMAIL",
      allowed_sender_addresses: ["support@iconavo.dev"],
    });
    expect(
      m.bindings.filter((b) => b.type === "ratelimit").map((b) => b.name),
    ).toEqual(["AUTH_LIMIT", "CODE_LIMIT", "CODE_IP_LIMIT"]);
    // Регистрация открыта всем с 9 декабря 2026; «closed» — рубильник (ADR-0055).
    expect(m.bindings).toContainEqual({
      type: "plain_text",
      name: "ACCOUNT_ACCESS",
      text: "open",
    });
    // Письмо раз в неделю (PR 5в): журнал выпусков — у функции edge API привязкой сервиса.
    expect(m.bindings).toContainEqual({
      type: "service",
      name: "API",
      service: "iconavo-api",
    });
    // Секретов в metadata нет: их вписывает выкладка.
    expect(m.bindings.some((b) => b.type === "secret_text")).toBe(false);
    expect(m.observability.logs.invocation_logs).toBe(false);
  });

  it("расписание: уборка и письмо раз в неделю — те же строки, по которым их различает сервис", async () => {
    // День недели письма — именем: у Cloudflare 1 — воскресенье, «* * 1» слало письмо по воскресеньям.
    expect(ACCOUNT_SCHEDULES.map((s) => s.cron)).toEqual([
      "47 3 * * *",
      "0 7-10 * * MON",
    ]);
    const service = await readFile(
      join(ROOT, "apps/account/src/config.ts"),
      "utf8",
    );
    expect(service).toContain(`CLEANUP_CRON = "${ACCOUNT_SCHEDULES[0].cron}"`);
    expect(service).toContain(`cron: "${ACCOUNT_DIGEST_CRON}"`);
  });

  it("повтор без изменений не пишет ни байта и даёт ту же метку", async () => {
    const again = await buildAccount({ root: ROOT, outDir: dir });
    expect(again.written).toEqual([]);
    expect(again.build).toBe(preview.build);
    expect(again.build).toMatch(/^[0-9a-f]{8}$/);
  }, 120_000);
});

describe("превью сервиса аккаунтов", () => {
  it("шесть писем для примера: регистрация и восстановление на двух языках и письмо недели на двух языках", () => {
    expect(
      preview.mail().map((m) => [m.to, m.subject.replace(/^\d{6}/, "КОД")]),
    ).toEqual([
      ["en@example.com", "КОД is your Iconavo sign-up code"],
      ["en@example.com", "КОД is your Iconavo password reset code"],
      ["ru@example.com", "КОД — код для регистрации в Iconavo"],
      ["ru@example.com", "КОД — код для нового пароля Iconavo"],
      // Письма недели — в порядке номеров людей в базе, а номера случайные: порядок en и ru любой.
      expect.anything(),
      expect.anything(),
    ]);
    const digest = preview.mail().slice(4);
    expect(
      digest
        .map((m) => [m.to, m.subject])
        .sort(([a], [b]) => a.localeCompare(b)),
    ).toEqual([
      ["en@example.com", "Iconavo: 3 new icons in Lucide and Phosphor"],
      ["ru@example.com", "Iconavo: 3 новые иконки в Lucide и Phosphor"],
    ]);
    const en = digest.find((m) => m.to === "en@example.com");
    const ru = digest.find((m) => m.to === "ru@example.com");
    expect(en?.html).toBeUndefined();
    expect(en?.text).toContain(
      "Updates in the icon sets you follow, 23–29 November.",
    );
    expect(en?.text).toContain(`${SITE}/subscribed?set=lucide`);
    expect(ru?.text).toContain(`${SITE}/ru/unsubscribe#t=`);
    const header = en?.headers?.["List-Unsubscribe"] ?? "";
    expect(
      header.startsWith(`<${preview.origin}/api/account/unsubscribe?token=`),
    ).toBe(true);
    expect(header.endsWith("&lang=en>")).toBe(true);
    expect(en?.headers?.["List-Unsubscribe-Post"]).toBe(
      "List-Unsubscribe=One-Click",
    );
  });

  it("письмо недели сейчас: одно в неделю, неделя без выпусков — без письма; только POST", async () => {
    const at = digestTimeAfter([Date.parse("2026-11-25T03:30:00Z")]);
    expect(new Date(at).toISOString()).toBe("2026-11-30T07:00:00.000Z");
    const run = (when: number) =>
      fetch(`${preview.origin}/__preview/digest?at=${when}`, {
        method: "POST",
      });
    expect(await (await run(at)).json()).toEqual({ sent: 0 });
    expect(await (await run(at + 7 * 86_400_000)).json()).toEqual({ sent: 0 });
    expect((await fetch(`${preview.origin}/__preview/digest`)).status).toBe(
      405,
    );
    // Выпуск в понедельник — в письмо через неделю.
    expect(
      new Date(
        digestTimeAfter([Date.parse("2026-11-30T03:30:00Z")]),
      ).toISOString(),
    ).toBe("2026-12-07T07:00:00.000Z");
  });

  it("страница писем и каждое письмо — с политикой без скриптов", async () => {
    const page = await fetch(`${preview.origin}/__preview/mail`);
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain("Писем: 6.");
    expect(html).toContain("List-Unsubscribe-Post: List-Unsubscribe=One-Click");
    expect(html).toContain("Только текст.");
    // У письма только текстом нет страницы HTML.
    expect(
      (await fetch(`${preview.origin}/__preview/mail/5.html`)).status,
    ).toBe(404);
    const one = await fetch(`${preview.origin}/__preview/mail/1.html`);
    expect(one.headers.get("content-security-policy")).toBe(
      "default-src 'none'; style-src 'unsafe-inline'",
    );
  });

  it("регистрация через HTTP: cookie сеанса доходит отдельной строкой Set-Cookie", async () => {
    const post = (path: string, body: unknown, cookie = "") =>
      fetch(`${preview.origin}${path}`, {
        method: "POST",
        headers: {
          origin: SITE,
          "content-type": "application/json",
          "x-captcha-response": PREVIEW_CAPTCHA,
          ...(cookie ? { cookie } : {}),
        },
        body: JSON.stringify(body),
      });
    const email = "http@example.com";
    expect((await post("/api/account/sign-up", { email })).status).toBe(200);
    const code = /\b\d{6}\b/.exec(preview.mail().at(-1)?.subject ?? "")?.[0];
    const signIn = await post("/api/auth/sign-in/email-otp", {
      email,
      otp: code,
    });
    expect(signIn.status).toBe(200);
    const cookies = signIn.headers.getSetCookie();
    expect(cookies.some((c) => c.startsWith("iconavo.session_token="))).toBe(
      true,
    );
    const cookie = cookies.map((c) => c.split(";")[0]).join("; ");
    const session = await fetch(`${preview.origin}/api/auth/get-session`, {
      headers: { origin: SITE, cookie },
    });
    expect(
      ((await session.json()) as { user: { email: string } }).user.email,
    ).toBe(email);
  });

  it("Host — только 127.0.0.1 этого порта", async () => {
    // fetch заголовок Host не пускает — обычный запрос node:http.
    const status = await new Promise<number | undefined>((resolve, reject) => {
      request(
        {
          host: "127.0.0.1",
          port: preview.port,
          path: "/",
          headers: { host: "evil.example" },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        },
      )
        .on("error", reject)
        .end();
    });
    expect(status).toBe(403);
  });
});

describe("проверка живого адреса — против превью", () => {
  it("все строки «да» (без Google и перехода с http)", async () => {
    const report = await checkAccount({
      base: preview.origin,
      site: SITE,
      expectBuild: preview.build,
      google: false,
      waitMs: 0,
    });
    expect(
      report.probes.filter((p) => p.problems.length > 0),
      formatAccountCheck(report).join("\n"),
    ).toEqual([]);
    expect(accountCheckFailed(report)).toBe(false);
    expect(report.probes.map((p) => p.name)).toEqual([
      "страница для людей",
      "robots.txt",
      "CORS — сайту",
      "CORS — чужой странице нет",
      "сеанс без cookie",
      "кабинет без входа",
      "фото без входа",
      "обратная связь без входа",
      "рюкзак без входа",
      "подписки без входа",
      "отписка без ключа",
      "отписка с чужим ключом",
      "отписка: ссылка — на страницу сайта",
      "регистрация без Turnstile",
      "восстановление без Turnstile",
      "вход с чужой страницы",
      "регистрация паролем без кода закрыта",
    ]);
  });

  it("чужая сборка — строка «нет»", async () => {
    const report = await checkAccount({
      base: preview.origin,
      site: SITE,
      expectBuild: "00000000",
      google: false,
      waitMs: 0,
    });
    expect(report.probes[0]?.problems).toEqual([
      `отвечает сборка ${preview.build} вместо 00000000`,
    ]);
    expect(formatAccountCheck(report).at(-1)).toBe("Итог: есть проблемы (1).");
  });
});
