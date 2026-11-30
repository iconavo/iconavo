// Подписки на наборы (шаг 3 фазы 5, PR 5б; ADR-0055): человек следит за обновлениями наборов — лента
// Subscribed на сайте и сводка раз в неделю (PR 5в). В базе — строка на пару «человек — набор» с датой
// подписки: от неё сайт считает «новое», пока человек ещё ни разу не открывал раздел. Каталога сервис
// не знает: набор — имя по правилу, сайт предлагает только настоящие. Удалён человек — его подписки уходят
// вместе с ним (каскад).

import type { D1Like } from "@iconavo-ui/d1";
import type { Auth } from "./auth.js";
import { ACCOUNT_PATH, SUBSCRIPTIONS } from "./config.js";
import type { Env } from "./env.js";
import { failure, json } from "./http.js";
import { sessionUser, unauthorized } from "./session.js";

export const SUBSCRIPTIONS_PATH = `${ACCOUNT_PATH}/subscriptions`;

/** Префикс набора — правило имён ADR-0001. */
const SET_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export interface Subscription {
  set: string;
  /** Когда подписался, мс. */
  since: number;
}

/** Подписки человека — в порядке подписки. */
export async function readSubscriptions(
  db: D1Like,
  userId: string,
): Promise<Subscription[]> {
  const { results } = await db
    .prepare(
      `select "set", "createdAt" from "subscriptions" where "userId" = ? order by "createdAt", "set"`,
    )
    .bind(userId)
    .all<{ set: string; createdAt: number }>();
  return results.map((r) => ({ set: r.set, since: r.createdAt }));
}

/**
 * Подписать: false — подписок уже предел. Одним запросом: пока строк меньше предела — вставить, уже
 * подписан — ничего.
 */
export async function subscribe(
  db: D1Like,
  userId: string,
  set: string,
  now: number,
): Promise<boolean> {
  const result = await db
    .prepare(
      `insert into "subscriptions" ("userId", "set", "createdAt") select ?, ?, ? where (select count(*) from "subscriptions" where "userId" = ?) < ? on conflict ("userId", "set") do nothing`,
    )
    .bind(userId, set, now, userId, SUBSCRIPTIONS.max)
    .run();
  if (result.meta.changes === 1) return true;
  const had = await db
    .prepare(
      `select 1 as "x" from "subscriptions" where "userId" = ? and "set" = ?`,
    )
    .bind(userId, set)
    .first();
  return had !== null;
}

/** GET — подписки; POST {set, on} — подписаться или отписаться, в ответе — подписки после. */
export async function handleSubscriptions(
  request: Request,
  body: Record<string, unknown>,
  env: Env,
  auth: Auth,
  deps: { now: number },
): Promise<Response> {
  const user = await sessionUser(request, auth);
  if (user === undefined) return unauthorized();
  if (request.method === "GET") {
    return json({ sets: await readSubscriptions(env.DB, user.id) });
  }
  const { set, on } = body;
  if (
    typeof set !== "string" ||
    set.length > SUBSCRIPTIONS.setMax ||
    !SET_ID.test(set)
  ) {
    return failure(400, "INVALID_SET", "Send an icon set id like lucide");
  }
  if (typeof on !== "boolean") {
    return failure(400, "INVALID_ON", "Send on: true or false");
  }
  if (on) {
    if (!(await subscribe(env.DB, user.id, set, deps.now))) {
      return failure(
        400,
        "TOO_MANY_SUBSCRIPTIONS",
        `Follow up to ${SUBSCRIPTIONS.max} icon sets`,
      );
    }
  } else {
    await env.DB.prepare(
      `delete from "subscriptions" where "userId" = ? and "set" = ?`,
    )
      .bind(user.id, set)
      .run();
  }
  return json({ sets: await readSubscriptions(env.DB, user.id) });
}
