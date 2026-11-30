// Отписка от письма раз в неделю (шаг 3 фазы 5, PR 5в; ADR-0055; RFC 8058): ключ — в адресе, вход не нужен.
// - POST выключает только письмо раз в неделю — подписки на наборы остаются (решение владельца 30 ноября
//   2026). Так зовут адрес кнопка почты «Отписаться» (List-Unsubscribe-Post: без Origin и cookie, тело —
//   «List-Unsubscribe=One-Click») и страница сайта /unsubscribe по кнопке; тело не читается.
// - GET ведёт на страницу сайта с кнопкой: почтовые сервисы сами открывают ссылки из писем, и отписка без
//   нажатия выключала бы письмо за человека.

import { ACCOUNT_PATH, SITE_ORIGIN } from "./config.js";
import type { Env } from "./env.js";
import { API_HEADERS, failure, json, SECURITY_HEADERS } from "./http.js";

export const UNSUBSCRIBE_PATH = `${ACCOUNT_PATH}/unsubscribe`;

/** Ключ отписки: 24 случайных байта в base64url. */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/;

export async function handleUnsubscribe(
  request: Request,
  url: URL,
  env: Env,
): Promise<Response> {
  const token = url.searchParams.get("token") ?? "";
  if (request.method === "GET") {
    const site = env.SITE_ORIGIN ?? SITE_ORIGIN;
    const lang = url.searchParams.get("lang") === "ru" ? "/ru" : "";
    const hash = TOKEN_PATTERN.test(token) ? `#t=${token}` : "";
    return new Response(null, {
      status: 303,
      headers: {
        ...SECURITY_HEADERS,
        ...API_HEADERS,
        location: `${site}${lang}/unsubscribe${hash}`,
      },
    });
  }
  if (!TOKEN_PATTERN.test(token)) {
    return failure(400, "INVALID_TOKEN", "This unsubscribe link is broken");
  }
  const off = await env.DB.prepare(
    `update "user" set "digest" = 0 where "digestToken" = ?`,
  )
    .bind(token)
    .run();
  return off.meta.changes === 0
    ? failure(404, "UNKNOWN_TOKEN", "This unsubscribe link no longer works")
    : json({ ok: true });
}
