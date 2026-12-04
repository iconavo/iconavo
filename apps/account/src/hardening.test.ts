// Ревизия 6в (4 декабря 2026): исправления по находкам ревизии кода аккаунтов. Каждый тест падает на коде до
// исправления. Одновременные запросы — через «медленную» базу: подделка D1 синхронна, и без пауз запросы
// шли бы по очереди.

import type { D1Like } from "@iconavo-ui/d1";
import { afterEach, describe, expect, it, vi } from "vitest";
import { errorOf } from "./auth.js";
import { cleanup } from "./cleanup.js";
import {
  cookieOf,
  counter,
  GOOD_CAPTCHA,
  register,
  SITE,
  type World,
  world,
} from "./fake.testing.js";
import { copyGooglePhoto, photoRow } from "./photos.js";

const ANN = "ann@example.com";
const NEW = "new@example.com";
const PASSWORD = "correct horse 1";

/** PNG: подпись и заголовок IHDR нужного размера. */
function png(width: number, height = width): Uint8Array {
  const b = new Uint8Array(33 + 64);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(b.buffer);
  view.setUint32(8, 13);
  b.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return b;
}

/** База с паузами 1–4 мс перед каждым обращением: одновременные запросы перемешиваются, как на D1. */
function slowDb(db: D1Like): D1Like {
  const pause = () =>
    new Promise((resolve) => setTimeout(resolve, 1 + Math.random() * 3));
  // biome-ignore lint/suspicious/noExplicitAny: обёртка повторяет любой метод выражения D1
  const wrap = (stmt: any): any => ({
    inner: stmt,
    bind: (...values: unknown[]) => wrap(stmt.bind(...values)),
    run: async () => {
      await pause();
      return stmt.run();
    },
    first: async (column?: string) => {
      await pause();
      return stmt.first(column);
    },
    all: async () => {
      await pause();
      return stmt.all();
    },
    raw: async (options?: unknown) => {
      await pause();
      return stmt.raw(options);
    },
  });
  return {
    prepare: (sql: string) => wrap(db.prepare(sql)),
    // biome-ignore lint/suspicious/noExplicitAny: выражения из wrap
    batch: async (statements: any[]) => {
      await pause();
      return db.batch(statements.map((s) => s.inner ?? s));
    },
    exec: async (sql: string) => {
      await pause();
      return db.exec(sql);
    },
  } as unknown as D1Like;
}

/** Аккаунт, у которого есть только Google (пароля нет), — свежий, как после входа через Google. */
async function googleOnly(w: World, email: string): Promise<string> {
  const cookie = await register(w, email);
  const now = new Date().toISOString();
  await w.env.DB.batch([
    w.env.DB.prepare(
      `delete from "account" where "providerId" = 'credential' and "userId" = (select "id" from "user" where "email" = ?)`,
    ).bind(email),
    w.env.DB.prepare(
      `insert into "account" ("id", "accountId", "providerId", "userId", "createdAt", "updatedAt") select 'g-' || "id", 'google-sub', 'google', "id", ?, ? from "user" where "email" = ?`,
    ).bind(now, now, email),
  ]);
  return cookie;
}

const userId = async (w: World, email = ANN): Promise<string> =>
  (
    await w.env.DB.prepare(`select "id" from "user" where "email" = ?`)
      .bind(email)
      .first<{ id: string }>()
  )?.id ?? "";

describe("пароль и попытки", () => {
  it("свежий аккаунт Google не задаёт пароль одним сеансом — только кодом на почту", async () => {
    const w = world();
    const cookie = await googleOnly(w, ANN);
    const set = await w.send("/api/account/password", {
      body: { newPassword: "attacker pass 1" },
      cookie,
    });
    expect([set.status, set.json?.code]).toEqual([403, "PASSWORD_REQUIRED"]);
    const me = await w.send("/api/account/me", { cookie });
    expect(me.json).toMatchObject({ password: { set: false } });
  });

  it("одновременные неверные пароли: пароль проверяется только у первых трёх, остальным — Turnstile", async () => {
    const w = world();
    await register(w, ANN);
    const tries = await Promise.all(
      Array.from({ length: 10 }, () =>
        w.send("/api/auth/sign-in/email", {
          body: { email: ANN, password: "wrong wrong 1" },
        }),
      ),
    );
    const statuses = tries.map((t) => t.status);
    expect(statuses.filter((s) => s === 401)).toHaveLength(3);
    expect(statuses.filter((s) => s === 403)).toHaveLength(7);
    // Удачный вход с Turnstile обнуляет счёт.
    const ok = await w.send("/api/auth/sign-in/email", {
      body: { email: ANN, password: PASSWORD },
      captcha: GOOD_CAPTCHA,
    });
    expect(ok.status).toBe(200);
    const again = await w.send("/api/auth/sign-in/email", {
      body: { email: ANN, password: PASSWORD },
    });
    expect(again.status).toBe(200);
  });

  it("одновременные неверные текущие пароли в кабинете не обходят предел пять за 15 минут", async () => {
    const w = world();
    const cookie = await register(w, ANN);
    w.env.DB = slowDb(w.env.DB);
    const tries = await Promise.all(
      Array.from({ length: 8 }, () =>
        w.send("/api/account/delete", {
          body: { email: ANN, password: "wrong wrong 1" },
          cookie,
        }),
      ),
    );
    const codes = tries.map((t) => t.json?.code);
    expect(codes.filter((c) => c === "INVALID_PASSWORD")).toHaveLength(5);
    expect(codes.filter((c) => c === "TOO_MANY_ATTEMPTS")).toHaveLength(3);
  });
});

describe("лимит писем с кодом — только перед письмом", () => {
  it("неверный пароль при смене почты не тратит лимит новой почты", async () => {
    const w = world({ CODE_LIMIT: counter(1) });
    const cookie = await register(w, ANN);
    const wrong = await w.send("/api/account/email/request", {
      body: { newEmail: NEW, password: "wrong wrong 1" },
      cookie,
    });
    expect([wrong.status, wrong.json?.code]).toEqual([401, "INVALID_PASSWORD"]);
    const right = await w.send("/api/account/email/request", {
      body: { newEmail: NEW, password: PASSWORD },
      cookie,
    });
    expect(right.status).toBe(200);
    expect(w.codeFor(NEW)).toMatch(/^\d{6}$/);
  });

  it("«почта занята» при регистрации не тратит лимит: следом можно восстановить пароль", async () => {
    const w = world();
    await register(w, ANN);
    w.env.CODE_LIMIT = counter(1);
    const taken = await w.send("/api/account/sign-up", {
      body: { email: ANN, locale: "en" },
      captcha: GOOD_CAPTCHA,
    });
    expect([taken.status, taken.json?.code]).toEqual([409, "EMAIL_TAKEN"]);
    const reset = await w.send("/api/auth/email-otp/request-password-reset", {
      body: { email: ANN },
      captcha: GOOD_CAPTCHA,
    });
    expect(reset.status).toBe(200);
  });

  it("отказ Turnstile не тратит лимит: тот же человек с Turnstile получает код", async () => {
    const w = world({ CODE_LIMIT: counter(1) });
    const blocked = await w.send("/api/account/sign-up", {
      body: { email: ANN, locale: "en" },
    });
    expect([blocked.status, blocked.json?.code]).toEqual([
      403,
      "CAPTCHA_REQUIRED",
    ]);
    const ok = await w.send("/api/account/sign-up", {
      body: { email: ANN, locale: "en" },
      captcha: GOOD_CAPTCHA,
    });
    expect(ok.status).toBe(200);
  });
});

describe("сеансы", () => {
  it("смена почты закрывает вход на других устройствах, свой — остаётся", async () => {
    const w = world();
    const mine = await register(w, ANN);
    const login = await w.send("/api/auth/sign-in/email", {
      body: { email: ANN, password: PASSWORD },
    });
    const other = cookieOf(login.res);
    expect(
      (await w.send("/api/auth/get-session", { cookie: other })).json,
    ).not.toBeNull();
    await w.send("/api/account/email/request", {
      body: { newEmail: NEW, password: PASSWORD },
      cookie: mine,
    });
    const done = await w.send("/api/account/email/confirm", {
      body: { newEmail: NEW, otp: w.codeFor(NEW) },
      cookie: mine,
    });
    expect(done.status).toBe(200);
    expect(
      (await w.send("/api/auth/get-session", { cookie: other })).json,
    ).toBeNull();
    const own = await w.send("/api/auth/get-session", { cookie: mine });
    expect((own.json?.user as { email?: string } | undefined)?.email).toBe(NEW);
  });

  it("свои адреса не продлевают сеанс молча: продлевает get-session и присылает cookie", async () => {
    const w = world();
    const cookie = await register(w, ANN);
    // Сеансу два дня: пора продлевать (раз в сутки).
    await w.env.DB.prepare(`update "session" set "expiresAt" = ?`)
      .bind(new Date(Date.now() + 28 * 86_400_000).toISOString())
      .run();
    const expires = async () =>
      (
        await w.env.DB.prepare(`select "expiresAt" from "session"`).first<{
          expiresAt: string;
        }>()
      )?.expiresAt ?? "";
    const before = await expires();
    expect((await w.send("/api/account/me", { cookie })).status).toBe(200);
    expect((await w.send("/api/account/bag", { cookie })).status).toBe(200);
    expect(await expires()).toBe(before);
    const session = await w.send("/api/auth/get-session", { cookie });
    expect(session.res.headers.get("set-cookie") ?? "").toContain(
      "session_token=",
    );
    expect((await expires()) > before).toBe(true);
  });
});

/** Неподписанный JWT: Better Auth читает id_token Google после обмена кода, не проверяя подпись. */
const jwt = (payload: Record<string, unknown>): string => {
  const part = (o: unknown) =>
    Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${part({ alg: "none", typ: "JWT" })}.${part(payload)}.`;
};

/** Вход через Google целиком: начало на странице page → ответ «Google» → возврат. Location возврата. */
async function googleFlow(
  w: World,
  o: { email: string; verified: boolean; page: string; cookie?: string },
): Promise<string> {
  const start = await w.send("/api/auth/sign-in/social", {
    body: {
      provider: "google",
      callbackURL: o.page,
      errorCallbackURL: `${o.page}?account=google-error`,
      newUserCallbackURL: `${o.page}?account=welcome`,
    },
    ...(o.cookie === undefined ? {} : { cookie: o.cookie }),
  });
  expect(start.status).toBe(200);
  const state = new URL(String(start.json?.url)).searchParams.get("state");
  const cookies = start.res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith("https://oauth2.googleapis.com/token")) {
      throw new Error(`неожиданный запрос: ${url}`);
    }
    return Response.json({
      access_token: "ya29.test",
      token_type: "Bearer",
      expires_in: 3600,
      scope: "openid email profile",
      id_token: jwt({
        sub: `google-${o.email}`,
        email: o.email,
        email_verified: o.verified,
        name: "Ann",
      }),
    });
  });
  const back = await w.send(
    `/api/auth/callback/google?state=${encodeURIComponent(state ?? "")}&code=test-code`,
    {
      origin: null,
      cookie: [cookies, o.cookie].filter(Boolean).join("; "),
    },
  );
  expect(back.status).toBe(302);
  return back.res.headers.get("location") ?? "";
}

describe("вход через Google", () => {
  const googleWorld = () =>
    world({
      GOOGLE_CLIENT_ID: "test-client",
      GOOGLE_CLIENT_SECRET: "test-secret",
    });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("почта, которую Google не подтвердил, аккаунт не создаёт — возврат на страницу с ошибкой", async () => {
    const w = googleWorld();
    const location = await googleFlow(w, {
      email: ANN,
      verified: false,
      page: `${SITE}/lucide`,
    });
    expect(location.startsWith(`${SITE}/lucide?account=google-error`)).toBe(
      true,
    );
    const users = await w.env.DB.prepare(
      `select count(*) as n from "user"`,
    ).first<{ n: number }>();
    expect(users?.n).toBe(0);
  });

  it("неподтверждённая почта Google не привязывается к чужому аккаунту с той же почтой", async () => {
    const w = googleWorld();
    await register(w, ANN);
    const location = await googleFlow(w, {
      email: ANN,
      verified: false,
      page: `${SITE}/lucide`,
    });
    expect(location).toContain("account=google-error");
    const google = await w.env.DB.prepare(
      `select count(*) as n from "account" where "providerId" = 'google'`,
    ).first<{ n: number }>();
    expect(google?.n).toBe(0);
  });

  it("язык нового аккаунта Google — по странице, с которой начали вход", async () => {
    const w = googleWorld();
    const location = await googleFlow(w, {
      email: ANN,
      verified: true,
      page: `${SITE}/ru/lucide`,
    });
    expect(location).toBe(`${SITE}/ru/lucide?account=welcome`);
    const user = await w.env.DB.prepare(
      `select "locale" from "user" where "email" = ?`,
    )
      .bind(ANN)
      .first<{ locale: string }>();
    expect(user?.locale).toBe("ru");
  });

  it("сбой состояния OAuth возвращает на сайт, а не на служебную страницу сервиса", async () => {
    const w = googleWorld();
    const back = await w.send(
      "/api/auth/callback/google?state=bogus-state&code=test-code",
      { origin: null },
    );
    expect(back.status).toBe(302);
    expect(
      (back.res.headers.get("location") ?? "").startsWith(
        `${SITE}/?account=google-error`,
      ),
    ).toBe(true);
  });

  it("фото Google копируется без redirect: «error» (workerd его не знает), переход 3xx отвергается", async () => {
    const w = world();
    await register(w, ANN);
    const id = await userId(w);
    const image = png(512);
    const google = async (_input: string, init?: RequestInit) => {
      // Как workerd с compatibility_date 2026-10-01: «error» — TypeError.
      if (init?.redirect === "error") {
        throw new TypeError('Invalid redirect value. Use "follow" or "manual"');
      }
      return new Response(image, { headers: { "content-type": "image/png" } });
    };
    const url = "https://lh3.googleusercontent.com/a/photo=s96-c";
    expect(
      await copyGooglePhoto(w.env, id, url, {
        fetch: google,
        log: () => {},
        now: Date.now(),
      }),
    ).toBe(true);
    expect((await photoRow(w.env.DB, id))?.photo).toMatch(/^photos\//);
    const moved = async () =>
      new Response(null, {
        status: 302,
        headers: { location: "https://evil.example/x.png" },
      });
    expect(
      await copyGooglePhoto(w.env, id, url, {
        fetch: moved,
        log: () => {},
        now: Date.now(),
      }),
    ).toBe(false);
  });
});

describe("файлы и удаление", () => {
  it("уборка удаляет файлы аккаунтов без подтверждённой почты, а не только строки", async () => {
    const w = world();
    const old = new Date(Date.now() - 2 * 86_400_000).toISOString();
    await w.send("/api/auth/get-session");
    await w.env.DB.prepare(
      `insert into "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt") values ('u-old', '', 'old@example.com', 0, ?, ?)`,
    )
      .bind(old, old)
      .run();
    await w.files.put("photos/u-old/a.png", png(128));
    await w.files.put("feedback/u-old/b.png", png(128));
    await w.files.put("photos/u-keep/c.png", png(128));
    const result = await cleanup(w.env.DB, Date.now(), w.files);
    expect(result.users).toBe(1);
    expect([...w.files.objects.keys()]).toEqual(["photos/u-keep/c.png"]);
  });

  it("сбой бакета при удалении аккаунта — 503, и не удалено ничего", async () => {
    const w = world();
    const cookie = await register(w, ANN);
    await w.files.put(`photos/${await userId(w)}/a.png`, png(128));
    w.files.delete = async () => {
      throw new Error("R2 10001");
    };
    const gone = await w.send("/api/account/delete", {
      body: { email: ANN, password: PASSWORD },
      cookie,
    });
    expect([gone.status, gone.json?.code]).toEqual([
      503,
      "STORAGE_UNAVAILABLE",
    ]);
    expect((await w.send("/api/account/me", { cookie })).status).toBe(200);
  });

  it("удаление аккаунта удаляет все его файлы — и те, на которые строки уже не ссылаются", async () => {
    const w = world();
    const cookie = await register(w, ANN);
    const id = await userId(w);
    await w.files.put(`photos/${id}/orphan.png`, png(128));
    await w.files.put(`feedback/${id}/orphan.png`, png(128));
    const gone = await w.send("/api/account/delete", {
      body: { email: ANN, password: PASSWORD },
      cookie,
    });
    expect(gone.status).toBe(200);
    expect([...w.files.objects.keys()]).toEqual([]);
  });

  it("одновременные загрузки фото не оставляют файлов без строки", async () => {
    const w = world();
    const cookie = await register(w, ANN);
    const id = await userId(w);
    w.env.DB = slowDb(w.env.DB);
    await Promise.all(
      [256, 300, 400].map((side) =>
        w.send("/api/account/photo", {
          bytes: png(side),
          type: "image/png",
          cookie,
        }),
      ),
    );
    const row = await photoRow(w.env.DB, id);
    const referenced = new Set([row?.photo, row?.photoPrev]);
    for (const key of w.files.objects.keys()) {
      expect(referenced.has(key)).toBe(true);
    }
  });
});

describe("обратная связь", () => {
  it("одновременные отправки не обходят предел пять за 10 минут", async () => {
    const w = world();
    const cookie = await register(w, ANN);
    w.env.DB = slowDb(w.env.DB);
    const sends = await Promise.all(
      Array.from({ length: 10 }, (_, i) => {
        const form = new FormData();
        form.set("kind", "feedback");
        form.set("rating", "5");
        form.set("text", `message ${i}`);
        return w.send("/api/account/feedback", { form, cookie });
      }),
    );
    expect(sends.filter((s) => s.status === 200)).toHaveLength(5);
    expect(sends.filter((s) => s.status === 429)).toHaveLength(5);
    const rows = await w.env.DB.prepare(
      `select count(*) as n from "feedback"`,
    ).first<{ n: number }>();
    expect(rows?.n).toBe(5);
  });
});

describe("ошибки и служебное", () => {
  it("сбой базы — ответ с CORS и кодом, а не голая ошибка платформы", async () => {
    const w = world();
    const cookie = await register(w, ANN);
    const db = w.env.DB as unknown as { prepare: (sql: string) => unknown };
    db.prepare = () => {
      throw new Error("D1_ERROR: network connection lost");
    };
    const res = await w.send("/api/account/bag", { cookie });
    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(res.res.headers.get("access-control-allow-origin")).toBe(SITE);
    expect(typeof res.json?.code).toBe("string");
  });

  it("Better Auth не проверяет схему базы на каждом запросе", async () => {
    const w = world();
    const cookie = await register(w, ANN);
    const seen: string[] = [];
    const db = w.env.DB as unknown as {
      prepare: (sql: string) => unknown;
    };
    const prepare = db.prepare.bind(db);
    db.prepare = (sql: string) => {
      seen.push(sql);
      return prepare(sql);
    };
    expect(
      (await w.send("/api/auth/get-session", { cookie })).json,
    ).not.toBeNull();
    expect(
      seen.filter((s) => /sqlite_master|pragma_table_info|index_list/i.test(s)),
    ).toEqual([]);
  });

  it("отписку в один щелчок считают по ключу письма: почтовый сервер многих людей не упирается в лимит адреса", async () => {
    const w = world({ AUTH_LIMIT: counter(30) });
    const answers = await Promise.all(
      Array.from({ length: 31 }, () =>
        w.send(
          `/api/account/unsubscribe?token=${crypto.randomUUID().replaceAll("-", "")}`,
          {
            method: "POST",
            raw: "List-Unsubscribe=One-Click",
            type: "application/x-www-form-urlencoded",
            origin: null,
          },
        ),
      ),
    );
    expect(answers.filter((a) => a.status === 429)).toEqual([]);
  });

  it("строка журнала Better Auth — с самой ошибкой, без почт", () => {
    expect(
      errorOf(["x", new Error("D1_ERROR: no row for ann@example.com")]),
    ).toBe(" (Error: D1_ERROR: no row for <почта>)");
    expect(errorOf(["x", 42])).toBe("");
  });
});
