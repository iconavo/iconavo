// Better Auth сервиса аккаунтов (шаг 3 фазы 5, ADR-0055): пароли, коды на почту, вход через Google,
// сеансы. Экземпляр собирается на каждый запрос: в workerd запрос не может ждать работу другого запроса
// (ADR-0024), а общих обещаний между запросами так нет совсем.
//
// - База — привязка D1: Better Auth узнаёт её по виду (prepare, batch, exec) и идёт своим путём для D1,
//   без транзакций; драйвер не нужен. В тестах и превью — подделка `@iconavo-ui/d1/sqlite` с пределами D1.
// - Регистрация — только кодом: «пароль сразу» (/sign-up/email) выключен, человек вводит почту, код из
//   письма (вход кодом создаёт аккаунт с подтверждённой почтой), затем пароль (account.ts).
// - Cookie — только у account.iconavo.dev: без Domain, HttpOnly, Secure, SameSite=Lax, имя `__Host-…`.
// - Встроенный лимит частоты Better Auth выключен: он считает в памяти одной копии функции; лимиты —
//   привязки Workers (api.ts). Телеметрия выключена. В журнал — без почт и ключей (redact).
// - Google (ревизия 6в): почта, которую Google не подтвердил, не создаёт аккаунт и не привязывается к
//   чужому; язык нового аккаунта — по странице, с которой начали вход; сбой состояния OAuth возвращает на
//   сайт (?account=google-error), а не на служебную страницу сервиса.

import { betterAuth } from "better-auth";
import { APIError, getOAuthState } from "better-auth/api";
import { emailOTP } from "better-auth/plugins/email-otp";
import {
  AUTH_PATH,
  CODE,
  LOCALE_HEADER,
  LOCALES,
  type Locale,
  PASSWORD,
  SERVICE_ORIGIN,
  SESSION,
  SITE_ORIGIN,
} from "./config.js";
import type { Env } from "./env.js";
import { codeMail, sendMail } from "./mail.js";
import { copyGooglePhoto } from "./photos.js";

export interface AuthOptions {
  waitUntil: (promise: Promise<unknown>) => void;
  log: (line: string) => void;
  /** Запросы наружу — фото из Google при первом входе (PR 4а); по умолчанию — fetch платформы. */
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
}

/** Язык из заголовка страницы; другой или нет — английский. */
export const localeOf = (value: string | null | undefined): Locale =>
  (LOCALES as readonly string[]).includes(value ?? "")
    ? (value as Locale)
    : "en";

/** Почты закрытого режима. */
export const allowlistOf = (env: Env): Set<string> =>
  new Set(
    (env.ACCOUNT_ALLOWLIST ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter((email) => email !== ""),
  );

/** Можно ли зарегистрировать почту: в закрытом режиме — только из списка (решение 2 владельца). */
export const mayRegister = (env: Env, email: string): boolean =>
  env.ACCOUNT_ACCESS === "open" || allowlistOf(env).has(email.toLowerCase());

const EMAIL = /[^\s@<>"]+@[^\s@<>"]+/g;
const TOKEN = /[A-Za-z0-9_-]{24,}/g;

/** Строка журнала без почт и длинных токенов (ADR-0028). */
export const redact = (text: string): string =>
  text.replace(EMAIL, "<почта>").replace(TOKEN, "<…>").slice(0, 300);

/** Язык по адресу страницы сайта: /ru и /ru/… — русский, другая страница — английский; не адрес — нет. */
export function localeOfPage(page: unknown): Locale | undefined {
  if (typeof page !== "string") return undefined;
  try {
    const path = new URL(page).pathname;
    return path === "/ru" || path.startsWith("/ru/") ? "ru" : "en";
  } catch {
    return undefined;
  }
}

/** Ошибка из аргументов журнала Better Auth — именем и сообщением, без почт и ключей. */
export function errorOf(args: readonly unknown[]): string {
  const e = args.find((a): a is Error => a instanceof Error);
  return e === undefined ? "" : ` (${redact(`${e.name}: ${e.message}`)})`;
}

/** Поля способа входа с ключами доступа провайдера: сервису они не нужны (6в, ADR-0055). */
export const TOKEN_FIELDS = [
  "accessToken",
  "refreshToken",
  "idToken",
  "accessTokenExpiresAt",
  "refreshTokenExpiresAt",
] as const;

/** Способ входа без ключей Google: присланные поля — null, остальные — как есть. */
export function withoutTokens<T extends Record<string, unknown>>(
  account: T,
): T {
  const data: Record<string, unknown> = { ...account };
  for (const field of TOKEN_FIELDS) {
    if (field in data) data[field] = null;
  }
  return data as T;
}

export function createAuth(env: Env, o: AuthOptions) {
  const site = env.SITE_ORIGIN ?? SITE_ORIGIN;
  const host = env.COOKIE_MODE !== "plain";
  const google =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
            prompt: "select_account" as const,
          },
        }
      : {};
  return betterAuth({
    appName: "Iconavo",
    baseURL: env.SERVICE_ORIGIN ?? SERVICE_ORIGIN,
    basePath: AUTH_PATH,
    secret: env.BETTER_AUTH_SECRET,
    // Привязка D1 (или подделка с теми же пределами): тип Better Auth — D1Database из workers-types.
    database: env.DB as unknown as Parameters<typeof betterAuth>[0]["database"],
    trustedOrigins: [site],
    telemetry: { enabled: false },
    rateLimit: { enabled: false },
    logger: {
      level: "error",
      // Сама ошибка — в args (сбой D1, Google): без неё строку журнала не разобрать (ревизия 6в).
      log: (level, message, ...args) =>
        o.log(`аккаунты: ${level}: ${redact(message)}${errorOf(args)}`),
    },
    // Сбой состояния OAuth (повтор возврата от Google, «назад») — на сайт, а не на /api/auth/error сервиса,
    // которого нет в ROUTES (ревизия 6в).
    onAPIError: { errorURL: `${site}/?account=google-error` },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      requireEmailVerification: true,
      minPasswordLength: PASSWORD.min,
      maxPasswordLength: PASSWORD.max,
      revokeSessionsOnPasswordReset: true,
    },
    socialProviders: google,
    account: {
      // Google не «доверенный» (ревизия 6в): Better Auth привязывает вход Google к аккаунту с той же почтой,
      // только если Google сам подтвердил почту. У настоящих аккаунтов Google она подтверждена всегда.
      accountLinking: {
        enabled: true,
        allowUnlinkingAll: false,
      },
      // Ключи Google не храним (6в, ADR-0055): вход — по ответу Google, фото копируется сразу. Новый вход
      // их не переписывает, а запись способа входа их теряет (databaseHooks.account).
      updateAccountOnSignIn: false,
    },
    session: {
      expiresIn: SESSION.expiresInSeconds,
      updateAge: SESSION.updateAgeSeconds,
      cookieCache: { enabled: false },
    },
    user: {
      // Удаление — только своим адресом кабинета (profile.ts): почта и текущий пароль (решение 1 PR 4).
      deleteUser: { enabled: true },
      additionalFields: {
        locale: {
          type: "string",
          required: false,
          defaultValue: "en",
          input: true,
        },
        // Ключ фото (PR 4): в ответе сеанса — чтобы меню и «Your Plan» показали фото без лишнего
        // запроса. Пишет его только сервис (profile.ts, photos.ts), снаружи не задать.
        photo: { type: "string", required: false, input: false },
      },
    },
    advanced: {
      // Имя с приставкой — своё: `__Secure-` Better Auth поставил бы перед `__Host-`.
      useSecureCookies: false,
      cookiePrefix: host ? "__Host-iconavo" : "iconavo",
      defaultCookieAttributes: {
        secure: host,
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      },
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
      backgroundTasks: { handler: o.waitUntil },
      // Проверка схемы на каждом запросе — три лишних обращения к D1 (экземпляр новый на каждый запрос):
      // схему гарантируют миграции и schema.test.ts (ревизия 6в).
      database: { validateSchema: false },
    },
    databaseHooks: {
      // Ключи доступа Google в базу не попадают ни при создании способа входа, ни при его обновлении.
      account: {
        create: {
          before: async (account) => ({ data: withoutTokens(account) }),
        },
        update: {
          before: async (account) => ({ data: withoutTokens(account) }),
        },
      },
      user: {
        create: {
          before: async (user) => {
            if (!mayRegister(env, user.email)) {
              throw new APIError("FORBIDDEN", {
                code: "SIGN_UP_CLOSED",
                message: "Sign-up is not open yet",
              });
            }
            // Вход кодом создаёт человека с подтверждённой почтой; Google с неподтверждённой — отказ
            // (ревизия 6в): иначе чужая почта получила бы аккаунт до её владельца.
            if (!user.emailVerified) {
              throw new APIError("FORBIDDEN", {
                code: "EMAIL_NOT_VERIFIED",
                message: "Your email is not verified",
              });
            }
            // Вход через Google: языка в запросе нет — по странице, с которой начали вход (ADR-0055: язык
            // — страницы, с которой человек зарегистрировался).
            const state = (await getOAuthState().catch(() => null)) as {
              callbackURL?: unknown;
            } | null;
            const fromPage = localeOfPage(state?.callbackURL);
            return {
              data: {
                ...user,
                locale: fromPage ?? localeOf(String(user.locale ?? "")),
              },
            };
          },
          // Фото из Google — копия у себя, один раз, при первом входе (ADR-0055): страницы сайта не
          // грузят картинок с серверов Google. Ссылка на Google в базе не остаётся.
          after: async (user) => {
            const image = (user as { image?: unknown }).image;
            if (typeof image === "string" && image !== "") {
              o.waitUntil(
                copyGooglePhoto(env, user.id, image, {
                  fetch: o.fetch ?? ((input, init) => fetch(input, init)),
                  log: o.log,
                  now: Date.now(),
                }),
              );
            }
          },
        },
      },
    },
    plugins: [
      emailOTP({
        otpLength: CODE.length,
        expiresIn: CODE.ttlSeconds,
        allowedAttempts: CODE.attempts,
        storeOTP: "hashed",
        disableSignUp: false,
        // Смена почты — кодом на новый адрес (кадры C макета); пароль спрашивает кабинет (profile.ts).
        changeEmail: { enabled: true },
        sendVerificationOTP: async ({ email, otp, type }, ctx) => {
          // Запросить код входа снаружи нельзя (api.ts: send-verification-otp закрыт): код «sign-in» — это
          // регистрация, «forget-password» — новый пароль, «change-email» — новая почта (письмо — на неё).
          // Язык — сохранённый у человека, иначе — страницы.
          const kind =
            type === "forget-password"
              ? "reset"
              : type === "change-email"
                ? "email"
                : "sign-up";
          // Новой почты у человека ещё нет — язык того, кто меняет почту (его сеанс).
          const found =
            await ctx?.context.internalAdapter.findUserByEmail(email);
          const own = (
            ctx?.context as { session?: { user?: unknown } } | undefined
          )?.session?.user;
          const stored = (
            (found?.user ?? own) as { locale?: unknown } | undefined
          )?.locale;
          const locale = localeOf(
            typeof stored === "string"
              ? stored
              : (ctx?.headers?.get(LOCALE_HEADER) ?? null),
          );
          await sendMail(env.EMAIL, codeMail(email, otp, kind, locale), o.log);
        },
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
