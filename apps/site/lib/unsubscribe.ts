// Отписка от письма раз в неделю (шаг 3 фазы 5, PR 5в; ADR-0055): страница /unsubscribe открывается ссылкой из
// письма. Ключ — в части адреса после # («#t=…»): она не уходит ни на один сервер, ни в журналы Vercel. По
// кнопке страница шлёт POST сервису аккаунтов — тот же адрес, что зовёт кнопка почты «Отписаться» (RFC 8058),
// без cookie: вход не нужен. Выключается только письмо, подписки остаются (решение владельца 30 ноября 2026).

/** Адрес отписки у сервиса аккаунтов. */
export const UNSUBSCRIBE_PATH = "/api/account/unsubscribe";

/** Ключ отписки: 24 случайных байта в base64url. */
const TOKEN = /^[A-Za-z0-9_-]{32}$/;

/** Ключ из части адреса после #; нет или не того вида — undefined. */
export function tokenFromHash(hash: string): string | undefined {
  const token = new URLSearchParams(hash.replace(/^#/, "")).get("t") ?? "";
  return TOKEN.test(token) ? token : undefined;
}

/** Итог: готово; ссылка не работает (ключа нет у сервиса); сбой — можно повторить. */
export type UnsubscribeResult = "done" | "unknown" | "error";

/** Выключить письмо раз в неделю по ключу: простой POST без тела и без cookie — без предварительного запроса. */
export async function unsubscribe(
  service: string,
  token: string,
  send: (url: string, init: RequestInit) => Promise<Response> = fetch,
): Promise<UnsubscribeResult> {
  try {
    const res = await send(`${service}${UNSUBSCRIBE_PATH}?token=${token}`, {
      method: "POST",
      credentials: "omit",
    });
    if (res.ok) return "done";
    return res.status === 400 || res.status === 404 ? "unknown" : "error";
  } catch {
    return "error";
  }
}
