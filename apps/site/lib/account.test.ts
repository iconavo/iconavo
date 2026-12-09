import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ACCOUNT,
  clock,
  digitsOnly,
  googleReturn,
  googleUrls,
  initialOf,
  linkUrls,
  messageOf,
  photoOf,
  photoUrl,
  type Reply,
  request,
  secondsLeft,
  sessionStore,
  signOut,
  userOf,
  validEmail,
  withCaptcha,
  withoutAccountParams,
} from "./account";
import { SIGNED_KEY, SIGNED_SCRIPT } from "./account-config";

/** Подделка fetch: запоминает запросы, отвечает по очереди. */
function fakeFetch(...replies: (Response | Error)[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = replies.shift();
    if (next === undefined) throw new Error("лишний запрос");
    if (next instanceof Error) throw next;
    return next;
  }) as unknown as typeof fetch;
  return { fn, calls };
}

const json = (
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

describe("регистрация открыта всем (9 декабря 2026, ADR-0055)", () => {
  it("сервис по умолчанию — живой", () => {
    expect(ACCOUNT).toBe("https://account.iconavo.dev");
  });

  it("скрипт в <head>: здесь входили — отметка data-signed-in у <html>; нет — нет; хранилище закрыто — тихо", () => {
    const run = (getItem: (key: string) => string | null) => {
      const dataset: Record<string, string> = {};
      runInNewContext(SIGNED_SCRIPT, {
        localStorage: { getItem },
        document: { documentElement: { dataset } },
      });
      return dataset;
    };
    expect(run((key) => (key === SIGNED_KEY ? "1" : null))).toEqual({
      signedIn: "",
    });
    expect(run(() => null)).toEqual({});
    expect(
      run(() => {
        throw new Error("SecurityError");
      }),
    ).toEqual({});
  });
});

describe("выход", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStore.set({ status: "unknown" });
  });

  it("сервис ответил успехом — гость; не ответил или ответил ошибкой — остаёмся: сеанс на сервере мог остаться", async () => {
    const user = { email: "ann@example.com", name: "Ann" };
    const cases: [Response | Error, boolean][] = [
      [json({ success: true }), true],
      [json({ code: "RATE_LIMITED" }, 429), false],
      [new Response("<html>", { status: 503 }), false],
      [new TypeError("Failed to fetch"), false],
    ];
    for (const [reply, out] of cases) {
      sessionStore.set({ status: "signed-in", user });
      vi.stubGlobal("fetch", fakeFetch(reply).fn);
      expect(await signOut()).toBe(out);
      expect(sessionStore.get().status).toBe(out ? "guest" : "signed-in");
    }
  });
});

describe("адрес страницы", () => {
  it("служебные параметры уходят, остальные остаются", () => {
    // ?accounts=on закрытого режима больше ничего не значит — обычный параметр.
    const old = "https://iconavo.dev/lucide?accounts=on&page=2";
    expect(withoutAccountParams(old)).toBe(old);
    expect(
      withoutAccountParams(
        "https://iconavo.dev/ru?account=google-error&error=access_denied&error_description=x",
      ),
    ).toBe("https://iconavo.dev/ru");
    // error без возврата после Google — чужой параметр, его не трогаем.
    const plain = "https://iconavo.dev/search?q=error&error=1";
    expect(withoutAccountParams(plain)).toBe(plain);
  });

  it("возврат после Google: новый аккаунт и ошибка с кодом Better Auth", () => {
    expect(googleReturn("?account=welcome")).toEqual({ kind: "welcome" });
    expect(googleReturn("?account=google-error&error=SIGN_UP_CLOSED")).toEqual({
      kind: "error",
      code: "SIGN_UP_CLOSED",
    });
    expect(googleReturn("?account=google-error")).toEqual({
      kind: "error",
      code: "",
    });
    expect(googleReturn("?account=other")).toBeUndefined();
    // Подключение Google в кабинете (PR 4): исход и код ошибки Better Auth.
    expect(googleReturn("?account=linked")).toEqual({ kind: "linked" });
    expect(
      googleReturn("?account=link-error&error=email_doesn't_match"),
    ).toEqual({ kind: "link-error", code: "email_doesn't_match" });
  });

  it("подключение Google возвращает в кабинет — с отметкой исхода", () => {
    expect(linkUrls("https://iconavo.dev/ru/account?account=linked#x")).toEqual(
      {
        callbackURL: "https://iconavo.dev/ru/account?account=linked",
        errorCallbackURL: "https://iconavo.dev/ru/account?account=link-error",
      },
    );
    expect(
      withoutAccountParams(
        "https://iconavo.dev/account?account=link-error&error=email_doesn%27t_match",
      ),
    ).toBe("https://iconavo.dev/account");
  });

  it("Google возвращает на эту же страницу, без якоря и служебных параметров", () => {
    expect(
      googleUrls(
        "https://iconavo.dev/ru/lucide?icon=lucide:house&account=google-error&error=x#x",
      ),
    ).toEqual({
      callbackURL: "https://iconavo.dev/ru/lucide?icon=lucide%3Ahouse",
      errorCallbackURL:
        "https://iconavo.dev/ru/lucide?icon=lucide%3Ahouse&account=google-error",
      newUserCallbackURL:
        "https://iconavo.dev/ru/lucide?icon=lucide%3Ahouse&account=welcome",
    });
  });
});

describe("поля окна", () => {
  it("почта — как её принимает сервис", () => {
    expect(validEmail(" Ann@Example.com ")).toBe(true);
    expect(validEmail("ann@example")).toBe(false);
    expect(validEmail("ann example.com")).toBe(false);
    expect(validEmail(`${"a".repeat(65)}@example.com`)).toBe(false);
  });

  it("код — только цифры, не больше шести", () => {
    expect(digitsOnly("482 913")).toBe("482913");
    expect(digitsOnly("48-29-13-77")).toBe("482913");
    expect(digitsOnly("abc")).toBe("");
  });

  it("повтор письма — через минуту: «Resend in 0:59»", () => {
    expect(secondsLeft(1_000, 1_000)).toBe(60);
    expect(secondsLeft(1_000, 1_500)).toBe(60);
    expect(secondsLeft(1_000, 2_000)).toBe(59);
    expect(secondsLeft(1_000, 61_000)).toBe(0);
    expect(secondsLeft(0, 99_000)).toBe(0);
    expect(clock(59)).toBe("0:59");
    expect(clock(60)).toBe("1:00");
    expect(clock(5)).toBe("0:05");
  });

  it("буква аватара — первая буква имени, иначе почты", () => {
    expect(initialOf({ name: "anna", email: "x@y.z" })).toBe("A");
    expect(initialOf({ name: "", email: "ёж@example.com" })).toBe("Ё");
    expect(initialOf({ name: "🙂 Ann", email: "bob@example.com" })).toBe("B");
    expect(initialOf({ name: "", email: "" })).toBe("?");
  });

  it("из ответа сервиса — только почта и имя", () => {
    expect(
      userOf({
        token: "secret",
        user: { id: "1", email: "ann@example.com", name: null, image: "x" },
      }),
    ).toEqual({ email: "ann@example.com", name: "" });
    expect(userOf(null)).toBeUndefined();
    expect(userOf({ session: {} })).toBeUndefined();
  });

  it("фото из сеанса — адрес файла у сервиса; чужое — буква", () => {
    const name = `${"0123456789abcdef".repeat(2)}.jpg`;
    expect(photoOf(`photos/user-1/${name}`)).toBe(
      `${ACCOUNT}/api/account/photo/${name}`,
    );
    expect(
      userOf({
        user: { email: "a@b.cd", name: "A", photo: `photos/u/${name}` },
      }),
    ).toEqual({
      email: "a@b.cd",
      name: "A",
      photo: `${ACCOUNT}/api/account/photo/${name}`,
    });
    // Не наше имя файла, ссылка на чужой сервер, не строка — без фото.
    expect(photoOf(`photos/u/${"0".repeat(32)}xjpg`)).toBeUndefined();
    expect(
      photoOf("https://lh3.googleusercontent.com/a/x=s96-c"),
    ).toBeUndefined();
    expect(photoOf(null)).toBeUndefined();
    expect(photoUrl(`/api/account/photo/${name}`)).toBe(
      `${ACCOUNT}/api/account/photo/${name}`,
    );
    expect(photoUrl(null)).toBeUndefined();
  });
});

describe("запросы к сервису", () => {
  it("фото — байтами картинки, тип — из файла", async () => {
    const f = fakeFetch(json({ photo: "/api/account/photo/x.jpg" }));
    const blob = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], {
      type: "image/jpeg",
    });
    const reply = await request("/api/account/photo", {
      image: blob,
      fetchFn: f.fn,
    });
    expect(reply.ok).toBe(true);
    const init = f.calls[0]?.init ?? {};
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["content-type"]).toBe(
      "image/jpeg",
    );
    expect(init.body).toBe(blob);
  });

  it("POST с cookie, JSON, Turnstile и языком писем", async () => {
    const f = fakeFetch(json({ success: true }));
    const reply = await request("/api/account/sign-up", {
      body: { email: "ann@example.com", locale: "ru" },
      captcha: "token",
      locale: "ru",
      fetchFn: f.fn,
    });
    expect(reply).toEqual({
      ok: true,
      status: 200,
      code: "",
      data: { success: true },
      captcha: false,
    });
    const [call] = f.calls;
    expect(call?.url).toBe("https://account.iconavo.dev/api/account/sign-up");
    expect(call?.init).toMatchObject({
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers: {
        "content-type": "application/json",
        "x-captcha-response": "token",
        "x-iconavo-locale": "ru",
      },
      body: JSON.stringify({ email: "ann@example.com", locale: "ru" }),
    });
  });

  it("GET без тела: сеанс; нет сеанса — null", async () => {
    const f = fakeFetch(new Response("null", { status: 200 }));
    const reply = await request("/api/auth/get-session", { fetchFn: f.fn });
    expect(reply.ok).toBe(true);
    expect(reply.data).toBeNull();
    expect(f.calls[0]?.init.method).toBe("GET");
    expect(f.calls[0]?.init.body).toBeUndefined();
    expect(f.calls[0]?.init.credentials).toBe("include");
  });

  it("ошибки: код сервиса, 429, сбой сети, просьба о Turnstile", async () => {
    const f = fakeFetch(
      json({ code: "INVALID_EMAIL_OR_PASSWORD", message: "x" }, 401, {
        "x-iconavo-captcha": "required",
      }),
      json({ code: "RATE_LIMITED" }, 429),
      new TypeError("Failed to fetch"),
      new Response("<html>", { status: 502 }),
    );
    const send = () => request("/x", { body: {}, fetchFn: f.fn });
    expect(await send()).toEqual({
      ok: false,
      status: 401,
      code: "INVALID_EMAIL_OR_PASSWORD",
      data: null,
      captcha: true,
    });
    expect((await send()).code).toBe("RATE_LIMITED");
    expect(await send()).toEqual({
      ok: false,
      status: 0,
      code: "NETWORK",
      data: null,
      captcha: false,
    });
    expect((await send()).code).toBe("HTTP_502");
  });

  it("429 с долгой паузой сервиса — свой код и текст, а не «через минуту»", async () => {
    const f = fakeFetch(
      json({ code: "TOO_MANY_ATTEMPTS" }, 429, { "retry-after": "900" }),
      json({ code: "TOO_MANY_MESSAGES" }, 429, { "retry-after": "3600" }),
      json({ code: "SOMETHING_ELSE" }, 429),
    );
    const send = () => request("/x", { body: {}, fetchFn: f.fn });
    expect((await send()).code).toBe("TOO_MANY_ATTEMPTS");
    expect((await send()).code).toBe("TOO_MANY_MESSAGES");
    expect((await send()).code).toBe("RATE_LIMITED");
  });
});

describe("Turnstile", () => {
  const reply = (code: string): Reply => ({
    ok: code === "",
    status: code === "" ? 200 : 403,
    code,
    data: null,
    captcha: false,
  });

  it("регистрация: сначала задача, потом запрос с её ответом", async () => {
    const sent: (string | undefined)[] = [];
    let solved = 0;
    const r = await withCaptcha(
      async (captcha) => {
        sent.push(captcha);
        return reply("");
      },
      async () => `t${++solved}`,
      true,
    );
    expect(r.ok).toBe(true);
    expect(sent).toEqual(["t1"]);
  });

  it("вход: без задачи; сервис попросил — решить и повторить один раз", async () => {
    const sent: (string | undefined)[] = [];
    let solved = 0;
    const answers = ["CAPTCHA_REQUIRED", ""];
    const r = await withCaptcha(
      async (captcha) => {
        sent.push(captcha);
        return reply(answers.shift() ?? "");
      },
      async () => `t${++solved}`,
      false,
    );
    expect(r.ok).toBe(true);
    expect(sent).toEqual([undefined, "t1"]);
  });

  it("ответ виджета снова не приняли — ошибка, без бесконечных повторов", async () => {
    const sent: (string | undefined)[] = [];
    let solved = 0;
    const r = await withCaptcha(
      async (captcha) => {
        sent.push(captcha);
        return reply("CAPTCHA_REQUIRED");
      },
      async () => `t${++solved}`,
      true,
    );
    expect(r.code).toBe("CAPTCHA_REQUIRED");
    expect(sent).toEqual(["t1", "t2"]);
    expect(messageOf(r.code)).toBe("authErrorCaptcha");
  });
});

describe("тексты ошибок", () => {
  it("каждый код сервиса — свой текст, незнакомое — «что-то пошло не так»", () => {
    expect(messageOf("INVALID_EMAIL_OR_PASSWORD")).toBe("authErrorCredentials");
    expect(messageOf("EMAIL_TAKEN")).toBe("authErrorEmailTaken");
    expect(messageOf("SIGN_UP_CLOSED")).toBe("authErrorSignUpClosed");
    expect(messageOf("INVALID_OTP")).toBe("authErrorCode");
    expect(messageOf("OTP_EXPIRED")).toBe("authErrorCodeExpired");
    expect(messageOf("TOO_MANY_ATTEMPTS")).toBe("authErrorCodeAttempts");
    expect(messageOf("PASSWORD_TOO_SHORT")).toBe("authErrorPasswordLength");
    expect(messageOf("PASSWORD_WINDOW_CLOSED")).toBe("authErrorPasswordWindow");
    expect(messageOf("RATE_LIMITED")).toBe("authErrorRateLimited");
    expect(messageOf("NETWORK")).toBe("authErrorNetwork");
    expect(messageOf("HTTP_502")).toBe("authErrorNetwork");
  });
});
