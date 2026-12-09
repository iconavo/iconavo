// Адреса аккаунтов для сайта (шаг 3 фазы 5, PR 3; ADR-0055) — без импортов: их берут и браузер
// (lib/account.ts), и next.config.ts (CSP, lib/headers.ts). Свои адреса задаёт только проверка сайта и
// pnpm site --account: превью сервиса аккаунтов и подставной Turnstile; иначе — живые.

/** Сервис аккаунтов: вход, регистрация, сеансы. Cookie сеанса — только у него. */
export const DEFAULT_ACCOUNT = "https://account.iconavo.dev";

/** Скрипт Turnstile Cloudflare: виджет рисуется по вызову (render=explicit), только когда он нужен. */
export const DEFAULT_TURNSTILE =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** Ключ сайта Turnstile (виджет iconavo.dev, режим Managed) — не секрет: его видит каждая страница. */
export const TURNSTILE_SITE_KEY = "0x4AAAAAAGViq37MBjv_XEIP";

/** localStorage: в этом браузере входили — после загрузки спросить сервис, кто вошёл (lib/account.ts). */
export const SIGNED_KEY = "iconavo-signed-in";

/**
 * Скрипт в <head> (components/ThemeScript.tsx): здесь входили — у <html> отметка data-signed-in до первой
 * отрисовки. Пока сайт не узнал у сервиса, кто вошёл, на месте «Log In» у такого человека — пустой кружок
 * аватара, а не «Log In» (стили «до проверки сеанса» в app/globals.css): разметка на сервере и при гидратации
 * одна, выбирают стили (регистрация открыта всем с 9 декабря 2026, ADR-0055).
 */
export const SIGNED_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(SIGNED_KEY)})!==null)document.documentElement.dataset.signedIn=""}catch(e){}`;

/** Адрес из окружения сборки, если он задан и это http(s); иначе — по умолчанию. */
export function accountUrl(
  value: string | undefined,
  fallback: string,
): string {
  if (value === undefined || value === "") return fallback;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:"
      ? value
      : fallback;
  } catch {
    return fallback;
  }
}
