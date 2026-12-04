// Счётчики попыток (шаг 3 фазы 5): вход паролем — по отпечатку почты, текущий пароль в кабинете — по
// человеку. Попытка засчитывается ДО проверки пароля одним запросом «вставить или прибавить» (ревизия 6в):
// одновременные попытки не обходят порог — каждая видит свой номер. Удачная попытка обнуляет счёт, так что
// он равен числу неудач подряд плюс текущей. Окно — 15 минут от последней попытки, таблица login_failures;
// уборка по расписанию удаляет старые строки.

import type { D1Like } from "@iconavo-ui/d1";
import { LOGIN_FAILURES } from "./config.js";

/** Ещё одна попытка; окно — 15 минут от последней. Номер попытки — после записи. */
export async function countAttempt(
  db: D1Like,
  key: string,
  now: number,
): Promise<number> {
  const row = await db
    .prepare(
      `insert into "login_failures" ("key", "count", "expires") values (?, 1, ?)
on conflict ("key") do update set "count" = case when "expires" > ? then "count" + 1 else 1 end, "expires" = excluded."expires"
returning "count"`,
    )
    .bind(key, now + LOGIN_FAILURES.windowMs, now)
    .first<{ count: number }>();
  return row?.count ?? 1;
}

/** Удачно — счёт с нуля. */
export async function clearFailures(db: D1Like, key: string): Promise<void> {
  await db
    .prepare(`delete from "login_failures" where "key" = ?`)
    .bind(key)
    .run();
}
