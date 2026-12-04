// Адреса /api сервиса аккаунтов (шаг 3 фазы 5, ADR-0055) и охрана перед Better Auth. Снаружи открыты только
// адреса из ROUTES — то, что нужно окнам сайта; остальное у Better Auth (регистрация паролем без кода,
// письма с кодом в обход Turnstile, удаление по ссылке) отвечает 404, пока для него нет экрана.
//
// Порядок: CORS → адрес и метод → у POST: страница сайта (Origin), JSON до 8 КБ, только поля адреса →
// лимиты частоты по адресу → таблицы → номер попытки входа → Turnstile → лимит писем на почту (прямо перед
// письмом) → Better Auth или свои адреса (account.ts) → удачный вход обнуляет счёт. Любой сбой — ответ с
// CORS и кодом (ревизия 6в).
// Исключение — отписка из письма (oneClick, PR 5в): её POST шлют и почтовые сервисы, без Origin сайта, ключ
// — в адресе, тело не читается.
// Адрес человека — только ключ лимита (ADR-0028), почта — только отпечатком: в ключе лимита и в счётчике.

import {
  codeLimited,
  emailOf,
  fromApiError,
  handleAccount,
  PASSWORD_PATH,
  SIGN_UP_PATH,
  type SpendCode,
} from "./account.js";
import { createAuth, redact } from "./auth.js";
import { BAG_PATH, handleBag } from "./bag.js";
import {
  AUTH_PATH,
  BAG,
  CAPTCHA_HEADER,
  FEEDBACK,
  LOGIN_FAILURES,
  MAX_BODY_BYTES,
  PHOTO,
  SITE_ORIGIN,
  TURNSTILE_VERIFY_URL,
} from "./config.js";
import type { Env, RateLimiter } from "./env.js";
import { clearFailures, countAttempt } from "./failures.js";
import {
  FEEDBACK_FIELDS,
  FEEDBACK_PATH,
  handleFeedback,
  SCREENSHOT_FIELD,
} from "./feedback.js";
import {
  CAPTCHA_STATE_HEADER,
  corsHeaders,
  decorate,
  failure,
  preflight,
  readCapped,
  readCappedBytes,
} from "./http.js";
import { ensureSchema } from "./migrations.js";
import {
  DELETE_PATH,
  EMAIL_CONFIRM_PATH,
  EMAIL_REQUEST_PATH,
  GOOGLE_DISCONNECT_PATH,
  handleProfile,
  ME_PATH,
  PASSWORD_CHANGE_PATH,
  PHOTO_FILE_PREFIX,
  PHOTO_PATH,
  PHOTO_REMOVE_PATH,
  PHOTO_UNDO_PATH,
  PROFILE_PATH,
  servePhoto,
} from "./profile.js";
import { handleSubscriptions, SUBSCRIPTIONS_PATH } from "./subscriptions.js";
import { verifyTurnstile } from "./turnstile.js";
import { handleUnsubscribe, UNSUBSCRIBE_PATH } from "./unsubscribe.js";

export interface Route {
  methods: readonly ("GET" | "POST")[];
  /** Поля тела, которые уходят дальше; остальные отбрасываются. */
  fields?: readonly string[];
  /** Turnstile: всегда или после трёх неудачных входов. */
  captcha?: "always" | "after-failures";
  /** Адрес отправляет письмо с кодом: лимит на почту и на адрес человека. */
  code?: boolean;
  /** Поле почты, на которую уходит код (по умолчанию email). */
  codeField?: string;
  /** Тело — картинка PNG или JPEG (фото профиля), а не JSON. */
  image?: boolean;
  /** Тело — форма multipart: поля fields строками и файл скриншота (обратная связь, PR 6а). */
  form?: boolean;
  /** Предел тела JSON, если нужен больше MAX_BODY_BYTES (рюкзак — до 500 имён, PR 5а). */
  maxBytes?: number;
  /**
   * Отписка из письма в один щелчок (PR 5в, RFC 8058): POST шлют и почтовые сервисы — без Origin сайта и
   * с телом формы; ключ — в адресе, тело не читается. Лимит частоты — общий.
   */
  oneClick?: boolean;
}

export const ROUTES: Readonly<Record<string, Route>> = {
  [`${AUTH_PATH}/get-session`]: { methods: ["GET"] },
  [`${AUTH_PATH}/sign-in/email`]: {
    methods: ["POST"],
    fields: ["email", "password", "rememberMe"],
    captcha: "after-failures",
  },
  [`${AUTH_PATH}/sign-in/email-otp`]: {
    methods: ["POST"],
    fields: ["email", "otp", "locale"],
  },
  [`${AUTH_PATH}/sign-in/social`]: {
    methods: ["POST"],
    fields: [
      "provider",
      "callbackURL",
      "errorCallbackURL",
      "newUserCallbackURL",
    ],
  },
  [`${AUTH_PATH}/callback/google`]: { methods: ["GET"] },
  [`${AUTH_PATH}/sign-out`]: { methods: ["POST"], fields: [] },
  [`${AUTH_PATH}/email-otp/request-password-reset`]: {
    methods: ["POST"],
    fields: ["email"],
    captcha: "always",
    code: true,
  },
  [`${AUTH_PATH}/email-otp/check-verification-otp`]: {
    methods: ["POST"],
    fields: ["email", "type", "otp"],
  },
  [`${AUTH_PATH}/email-otp/reset-password`]: {
    methods: ["POST"],
    fields: ["email", "otp", "password"],
  },
  [SIGN_UP_PATH]: {
    methods: ["POST"],
    fields: ["email", "locale"],
    captcha: "always",
    code: true,
  },
  [PASSWORD_PATH]: { methods: ["POST"], fields: ["newPassword"] },
  // My account (PR 4а): данные кабинета, фото, почта, пароль, Google, удаление.
  [ME_PATH]: { methods: ["GET"] },
  [PROFILE_PATH]: { methods: ["POST"], fields: ["name", "digest", "news"] },
  [PHOTO_PATH]: { methods: ["POST"], image: true },
  [PHOTO_REMOVE_PATH]: { methods: ["POST"], fields: [] },
  [PHOTO_UNDO_PATH]: { methods: ["POST"], fields: [] },
  [EMAIL_REQUEST_PATH]: {
    methods: ["POST"],
    fields: ["newEmail", "password"],
    code: true,
    codeField: "newEmail",
  },
  [EMAIL_CONFIRM_PATH]: { methods: ["POST"], fields: ["newEmail", "otp"] },
  [PASSWORD_CHANGE_PATH]: {
    methods: ["POST"],
    fields: ["currentPassword", "newPassword"],
  },
  [GOOGLE_DISCONNECT_PATH]: { methods: ["POST"], fields: ["password"] },
  [`${AUTH_PATH}/link-social`]: {
    methods: ["POST"],
    fields: ["provider", "callbackURL", "errorCallbackURL"],
  },
  [DELETE_PATH]: { methods: ["POST"], fields: ["email", "password"] },
  // Обратная связь (PR 6а): форма со скриншотом, только вошедшим.
  [FEEDBACK_PATH]: { methods: ["POST"], form: true, fields: FEEDBACK_FIELDS },
  // Рюкзак в аккаунте (PR 5а): прочитать и записать весь рюкзак, только вошедшим.
  [BAG_PATH]: {
    methods: ["GET", "POST"],
    fields: ["names", "version"],
    maxBytes: BAG.maxBodyBytes,
  },
  // Подписки на наборы (PR 5б): список и подписка или отписка от набора, только вошедшим.
  [SUBSCRIPTIONS_PATH]: { methods: ["GET", "POST"], fields: ["set", "on"] },
  // Отписка от письма раз в неделю (PR 5в): ключ в адресе, вход не нужен; GET — переход на страницу сайта.
  [UNSUBSCRIBE_PATH]: { methods: ["GET", "POST"], oneClick: true },
};

/** Свои адреса кабинета — profile.ts. */
const PROFILE_ROUTES = new Set([
  ME_PATH,
  PROFILE_PATH,
  PHOTO_PATH,
  PHOTO_REMOVE_PATH,
  PHOTO_UNDO_PATH,
  EMAIL_REQUEST_PATH,
  EMAIL_CONFIRM_PATH,
  PASSWORD_CHANGE_PATH,
  GOOGLE_DISCONNECT_PATH,
  DELETE_PATH,
]);

/** Типы картинки фото профиля. */
const IMAGE_TYPES = new Set(["image/png", "image/jpeg"]);

/** Проверить код можно только у регистрации и нового пароля. */
const CHECKABLE = new Set(["sign-in", "forget-password"]);

export interface ApiDeps {
  waitUntil(promise: Promise<unknown>): void;
  log(line: string): void;
  /** Запрос к Turnstile. */
  fetch(input: string, init?: RequestInit): Promise<Response>;
  now(): number;
}

const hex = (bytes: ArrayBuffer): string =>
  [...new Uint8Array(bytes)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

/** Отпечаток для ключа: SHA-256, 32 знака. Почта и адрес в ключи лимитов и в базу так не попадают. */
export const fingerprint = async (text: string): Promise<string> =>
  hex(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
  ).slice(0, 32);

/** Адрес человека для лимита: IPv6 — по сети /64, как у edge API. */
export function ipKey(ip: string | null): string {
  if (!ip) return "unknown";
  if (!ip.includes(":")) return ip;
  if (ip.includes(".")) return ip.slice(ip.lastIndexOf(":") + 1);
  const [head = "", tail] = ip.toLowerCase().split("::");
  const left = head === "" ? [] : head.split(":");
  const right = tail === undefined || tail === "" ? [] : tail.split(":");
  const zeros = Math.max(0, 8 - left.length - right.length);
  const groups = [...left, ...Array<string>(zeros).fill("0"), ...right];
  return groups.slice(0, 4).join(":");
}

/** Лимит частоты; привязка не ответила — пропустить и записать в журнал (как у edge API). */
async function allowed(
  limiter: RateLimiter | undefined,
  key: string,
  log: (line: string) => void,
): Promise<boolean> {
  if (limiter === undefined) return true;
  try {
    return (await limiter.limit({ key })).success;
  } catch (e) {
    log(
      `аккаунты: лимит частоты не ответил: ${(e as Error).message.slice(0, 100)}`,
    );
    return true;
  }
}

const pick = (
  body: Record<string, unknown>,
  fields: readonly string[],
): Record<string, unknown> =>
  Object.fromEntries(fields.filter((f) => f in body).map((f) => [f, body[f]]));

/**
 * Сбой базы, бакета или Better Auth — ответом с CORS и кодом, а не голой ошибкой платформы (ревизия 6в):
 * иначе сайт видит «нет сети» и не узнаёт, что сеанс кончился.
 */
export async function handleApi(
  request: Request,
  env: Env,
  deps: ApiDeps,
): Promise<Response> {
  const site = env.SITE_ORIGIN ?? SITE_ORIGIN;
  const cors = request.headers.get("origin") === site ? corsHeaders(site) : {};
  try {
    return await serve(request, env, deps);
  } catch (e) {
    const known = fromApiError(e);
    if (known === undefined) {
      const error = e as Error;
      deps.log(
        `аккаунты: запрос не прошёл: ${redact(`${error.name}: ${error.message}`)}`,
      );
    }
    return decorate(
      known ?? failure(503, "UNAVAILABLE", "Try again in a minute"),
      cors,
    );
  }
}

async function serve(
  request: Request,
  env: Env,
  deps: ApiDeps,
): Promise<Response> {
  const site = env.SITE_ORIGIN ?? SITE_ORIGIN;
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  const cors = origin === site ? corsHeaders(site) : {};
  if (request.method === "OPTIONS") {
    return origin === site
      ? preflight(site)
      : failure(
          403,
          "FORBIDDEN_ORIGIN",
          `Only ${site} pages may call this service`,
        );
  }
  // Файл фото профиля — GET по своему имени, отдаёт его только хозяину (profile.ts).
  if (
    request.method === "GET" &&
    url.pathname.startsWith(PHOTO_FILE_PREFIX) &&
    ROUTES[url.pathname] === undefined
  ) {
    await ensureSchema(env.DB);
    const auth = createAuth(env, {
      waitUntil: deps.waitUntil,
      log: deps.log,
      fetch: deps.fetch,
    });
    return servePhoto(url.pathname, request, env, auth, deps.now());
  }
  const route = ROUTES[url.pathname];
  if (route === undefined) return failure(404, "NOT_FOUND", "Not found", cors);
  const method = request.method as "GET" | "POST";
  if (!route.methods.includes(method)) {
    return failure(
      405,
      "METHOD_NOT_ALLOWED",
      `Use ${route.methods.join(", ")}`,
      {
        allow: route.methods.join(", "),
        ...cors,
      },
    );
  }
  const ip = request.headers.get("cf-connecting-ip");
  let body: Record<string, unknown> = {};
  let bytes: Uint8Array | undefined;
  if (method === "POST") {
    // Изменения — только со страниц сайта: Better Auth проверяет Origin не у всех адресов. Отписку из
    // письма шлют и почтовые сервисы — её ключ в адресе.
    if (origin !== site && !route.oneClick) {
      return failure(
        403,
        "FORBIDDEN_ORIGIN",
        `Only ${site} pages may call this service`,
      );
    }
    const type = (request.headers.get("content-type") ?? "").toLowerCase();
    if (route.oneClick) {
      // Тело — «List-Unsubscribe=One-Click» или пусто: не нужно.
    } else if (route.image) {
      // Фото профиля — сами байты картинки, до PHOTO.maxBytes.
      if (!IMAGE_TYPES.has(type.split(";")[0]?.trim() ?? "")) {
        return failure(
          415,
          "UNSUPPORTED_MEDIA_TYPE",
          "Send a PNG or JPEG image",
          cors,
        );
      }
      const read = await readCappedBytes(request, PHOTO.maxBytes);
      if (read === null) {
        return failure(
          413,
          "TOO_LARGE",
          `Image is larger than ${PHOTO.maxBytes} bytes`,
          cors,
        );
      }
      bytes = read;
    } else if (route.form) {
      // Обратная связь — форма multipart: поля строками и скриншот до FEEDBACK.maxBytes.
      if (!type.startsWith("multipart/form-data")) {
        return failure(415, "UNSUPPORTED_MEDIA_TYPE", "Send a form", cors);
      }
      const read = await readCappedBytes(request, FEEDBACK.maxFormBytes);
      if (read === null) {
        return failure(
          413,
          "TOO_LARGE",
          `Form is larger than ${FEEDBACK.maxFormBytes} bytes`,
          cors,
        );
      }
      let form: FormData;
      try {
        // Тип — как прислали: граница формы различает регистр букв.
        form = await new Request(url, {
          method: "POST",
          headers: {
            "content-type": request.headers.get("content-type") ?? "",
          },
          body: new Uint8Array(read),
        }).formData();
      } catch {
        return failure(400, "INVALID_FORM", "Body must be a form", cors);
      }
      for (const name of route.fields ?? []) {
        const value = form.get(name);
        if (typeof value === "string") body[name] = value;
      }
      const file = form.get(SCREENSHOT_FIELD);
      if (file !== null && typeof file !== "string") {
        if (file.size > FEEDBACK.maxBytes) {
          return failure(
            413,
            "TOO_LARGE",
            `Screenshot is larger than ${FEEDBACK.maxBytes} bytes`,
            cors,
          );
        }
        bytes = new Uint8Array(await file.arrayBuffer());
      }
    } else {
      if (!type.startsWith("application/json")) {
        return failure(415, "UNSUPPORTED_MEDIA_TYPE", "Send JSON", cors);
      }
      const cap = route.maxBytes ?? MAX_BODY_BYTES;
      const text = await readCapped(request, cap);
      if (text === null) {
        return failure(
          413,
          "TOO_LARGE",
          `Body is larger than ${cap} bytes`,
          cors,
        );
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(text === "" ? "{}" : text);
      } catch {
        parsed = undefined;
      }
      if (
        typeof parsed !== "object" ||
        parsed === null ||
        Array.isArray(parsed)
      ) {
        return failure(400, "INVALID_JSON", "Body must be a JSON object", cors);
      }
      body = pick(parsed as Record<string, unknown>, route.fields ?? []);
    }
    // Отписку в один щелчок шлют почтовые серверы — немногих адресов на всех людей: её лимит — по ключу
    // письма, а не по адресу (ревизия 6в).
    const limitKey = route.oneClick
      ? `unsub:${await fingerprint(url.searchParams.get("token") ?? "")}`
      : `ip:${ipKey(ip)}`;
    if (!(await allowed(env.AUTH_LIMIT, limitKey, deps.log))) {
      return failure(
        429,
        "RATE_LIMITED",
        "Too many requests, retry in a minute",
        {
          "retry-after": "60",
          ...cors,
        },
      );
    }
    // Письма с кодом: здесь — только лимит на адрес человека. Лимит на почту тратится прямо перед письмом
    // (spendCode ниже): отказ Turnstile, неверный пароль или занятая почта его не тратят (ревизия 6в).
    if (
      route.code &&
      !(await allowed(env.CODE_IP_LIMIT, `code-ip:${ipKey(ip)}`, deps.log))
    ) {
      return decorate(codeLimited(), cors);
    }
  }
  const spendCode: SpendCode = async (email) =>
    email === "" ||
    allowed(env.CODE_LIMIT, `code:${await fingerprint(email)}`, deps.log);
  // Вход и подключение Google (PR 4а): только Google и возврат только на страницы сайта.
  if (
    url.pathname === `${AUTH_PATH}/sign-in/social` ||
    url.pathname === `${AUTH_PATH}/link-social`
  ) {
    if (body.provider !== "google") {
      return failure(
        400,
        "PROVIDER_NOT_FOUND",
        "Only Google is available",
        cors,
      );
    }
    // Возврат после Google — только на страницы сайта: Better Auth пускал и чужой адрес.
    const back = ["callbackURL", "errorCallbackURL", "newUserCallbackURL"];
    if (
      back.some((f) => f in body && !String(body[f]).startsWith(`${site}/`))
    ) {
      return failure(
        400,
        "INVALID_CALLBACK_URL",
        `Return only to ${site} pages`,
        cors,
      );
    }
  }
  if (
    url.pathname === `${AUTH_PATH}/email-otp/check-verification-otp` &&
    !CHECKABLE.has(String(body.type))
  ) {
    return failure(
      400,
      "INVALID_OTP_TYPE",
      "This code cannot be checked here",
      cors,
    );
  }
  await ensureSchema(env.DB);
  const now = deps.now();
  const failureKey =
    route.captcha === "after-failures" && emailOf(body.email) !== ""
      ? await fingerprint(emailOf(body.email))
      : undefined;
  // Попытка входа засчитывается до проверки пароля (ревизия 6в): одновременные попытки получают номера по
  // очереди, и четвёртая подряд без удачи требует Turnstile, даже если отправлена вместе с первыми.
  const attempt =
    failureKey === undefined ? 0 : await countAttempt(env.DB, failureKey, now);
  const needCaptcha =
    route.captcha === "always" || attempt > LOGIN_FAILURES.free;
  if (needCaptcha) {
    const passed = await verifyTurnstile({
      token: request.headers.get(CAPTCHA_HEADER) ?? "",
      ip,
      secret: env.TURNSTILE_SECRET_KEY,
      url: env.TURNSTILE_VERIFY_URL ?? TURNSTILE_VERIFY_URL,
      hostname: new URL(site).hostname,
      fetch: deps.fetch,
    });
    if (!passed) {
      return failure(403, "CAPTCHA_REQUIRED", "Confirm you are not a robot", {
        [CAPTCHA_STATE_HEADER]: "required",
        ...cors,
      });
    }
  }
  if (url.pathname === UNSUBSCRIBE_PATH) {
    return decorate(await handleUnsubscribe(request, url, env), cors);
  }
  // Код Better Auth (новый пароль): лимит на почту — после Turnstile.
  if (
    route.code &&
    url.pathname.startsWith(`${AUTH_PATH}/`) &&
    !(await spendCode(emailOf(body[route.codeField ?? "email"])))
  ) {
    return decorate(codeLimited(), cors);
  }
  const auth = createAuth(env, {
    waitUntil: deps.waitUntil,
    log: deps.log,
    fetch: deps.fetch,
  });
  const forwarded = new Request(url, {
    method,
    headers: request.headers,
    ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
  });
  const res = url.pathname.startsWith(`${AUTH_PATH}/`)
    ? await auth.handler(forwarded)
    : PROFILE_ROUTES.has(url.pathname)
      ? await handleProfile(url.pathname, request, body, bytes, env, auth, {
          now,
          waitUntil: deps.waitUntil,
          log: deps.log,
          spendCode,
        })
      : url.pathname === FEEDBACK_PATH
        ? await handleFeedback(request, body, bytes, env, auth, {
            now,
            log: deps.log,
          })
        : url.pathname === BAG_PATH
          ? await handleBag(request, body, env, auth, { now })
          : url.pathname === SUBSCRIPTIONS_PATH
            ? await handleSubscriptions(request, body, env, auth, { now })
            : await handleAccount(
                url.pathname,
                forwarded,
                body,
                env,
                auth,
                now,
                spendCode,
              );
  const extra: Record<string, string> = { ...cors };
  if (failureKey !== undefined) {
    if (res.ok) {
      await clearFailures(env.DB, failureKey);
    } else if (attempt >= LOGIN_FAILURES.free) {
      extra[CAPTCHA_STATE_HEADER] = "required";
    }
  }
  return decorate(res, extra);
}
