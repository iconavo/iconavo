// Кто вошёл — для своих адресов сервиса (кабинет, обратная связь, рюкзак, подписки): сеанс Better Auth по
// cookie запроса. Без продления (disableRefresh, ревизия 6в): серверный вызов getSession продлил бы сеанс в
// базе, а новую cookie выбросил бы — и браузер забыл бы вход через 30 дней, хотя человек заходит каждый
// день. Продлевает сеанс только сам адрес get-session — его сайт спрашивает при каждой загрузке.

import type { Auth } from "./auth.js";
import { failure } from "./http.js";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  createdAt?: unknown;
  locale?: unknown;
}

/** Сеанс запроса: человек и номер сеанса; не вошёл — undefined. */
export async function sessionOf(
  request: Request,
  auth: Auth,
): Promise<{ user: SessionUser; sessionId: string } | undefined> {
  const session = await auth.api.getSession({
    headers: request.headers,
    query: { disableRefresh: true },
  });
  if (session === null) return undefined;
  return {
    user: session.user as SessionUser,
    sessionId: session.session.id,
  };
}

export async function sessionUser(
  request: Request,
  auth: Auth,
): Promise<SessionUser | undefined> {
  return (await sessionOf(request, auth))?.user;
}

export const unauthorized = () => failure(401, "UNAUTHORIZED", "Sign in first");
