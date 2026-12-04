// Таблицы базы iconavo-account (шаг 3 фазы 5, ADR-0055): нумерованные миграции, которые сервис применяет
// сам при первом запросе копии — без отдельного инструмента и без права D1 у ключа выкладки. Миграция
// с записью о себе — одна пачка D1, то есть одна транзакция: две копии функции не применят одну и ту же
// дважды — номер в iconavo_migrations у второй не запишется, и её пачка откатится целиком.
//
// Таблицы Better Auth — ровно его схема (getMigrations для этих настроек): тест сверяет, что Better Auth
// после всех миграций не просит ни таблицы, ни столбца, ни индекса. Обновление Better Auth с новым
// столбцом — новая миграция здесь.

import type { D1Like } from "@iconavo-ui/d1";

export interface Migration {
  id: number;
  /** Что добавляет — для людей. */
  name: string;
  statements: readonly string[];
}

export const MIGRATIONS: readonly Migration[] = [
  {
    id: 1,
    name: "Better Auth 1.7: user (+ locale), session, account, verification; login_failures",
    statements: [
      `create table "user" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" integer not null, "image" text, "createdAt" date not null, "updatedAt" date not null, "locale" text)`,
      `create table "session" ("id" text not null primary key, "expiresAt" date not null, "token" text not null unique, "createdAt" date not null, "updatedAt" date not null, "ipAddress" text, "userAgent" text, "userId" text not null references "user" ("id") on delete cascade)`,
      `create table "account" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" date, "refreshTokenExpiresAt" date, "scope" text, "password" text, "createdAt" date not null, "updatedAt" date not null)`,
      `create table "verification" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" date not null, "createdAt" date not null, "updatedAt" date not null)`,
      `create index "session_userId_idx" on "session" ("userId")`,
      `create index "account_userId_idx" on "account" ("userId")`,
      `create index "verification_identifier_idx" on "verification" ("identifier")`,
      // Неудачные входы по отпечатку почты: после трёх за 15 минут вход — только с Turnstile.
      `create table "login_failures" ("key" text not null primary key, "count" integer not null, "expires" integer not null)`,
    ],
  },
  {
    id: 2,
    name: "My account: письма (сводка, новости), фото и прежнее фото для «Undo»",
    // Столбцы — наши, пишет и читает их сервис (profile.ts). Better Auth знает только photo (поле с
    // input: false — ключ фото приходит сайту с сеансом, PR 4б), остальные в ответы сеанса не попадают.
    // Сводка подписок — по умолчанию да, новости — только по согласию (ADR-0055).
    statements: [
      `alter table "user" add column "digest" integer not null default 1`,
      `alter table "user" add column "news" integer not null default 0`,
      `alter table "user" add column "photo" text`,
      `alter table "user" add column "photoPrev" text`,
      `alter table "user" add column "photoPrevUntil" integer`,
    ],
  },
  {
    id: 3,
    name: "Обратная связь: ошибки, запросы иконок и функций, отзывы",
    // Поля вида — JSON в body; скриншот — ключ в бакете фото. Удалён человек — его строки уходят вместе с
    // ним (каскад, как у сеансов), а скриншоты удаляет сервис (feedback.ts). Хранится год (cleanup.ts).
    statements: [
      `create table "feedback" ("id" text not null primary key, "userId" text not null references "user" ("id") on delete cascade, "kind" text not null, "body" text not null, "rating" integer, "page" text, "browser" text, "screenshot" text, "createdAt" integer not null)`,
      `create index "feedback_userId_idx" on "feedback" ("userId", "createdAt")`,
      `create index "feedback_createdAt_idx" on "feedback" ("createdAt")`,
    ],
  },
  {
    id: 4,
    name: "Рюкзак в аккаунте: одна строка на человека — имена и версия",
    // Имена — JSON одним полем (до 500, bag.ts); версия растёт с каждой записью: сайт присылает ту, от
    // которой считал, и чужая запись между ними даёт 409. Удалён человек — строка уходит с ним (каскад).
    statements: [
      `create table "bag" ("userId" text not null primary key references "user" ("id") on delete cascade, "names" text not null, "version" integer not null, "updatedAt" integer not null)`,
    ],
  },
  {
    id: 5,
    name: "Подписки на наборы: человек, набор, когда подписался",
    // Строка на пару «человек — набор» (subscriptions.ts), до 100 у человека. Удалён человек — его
    // подписки уходят с ним (каскад).
    statements: [
      `create table "subscriptions" ("userId" text not null references "user" ("id") on delete cascade, "set" text not null, "createdAt" integer not null, primary key ("userId", "set"))`,
    ],
  },
  {
    id: 6,
    name: "Письмо раз в неделю: неделя последнего письма и ключ отписки",
    // Неделя (дата понедельника отправки) ставится до отправки — больше одного письма в неделю не уйдёт
    // (digest.ts). Ключ отписки — случайный, только для ссылки и заголовка List-Unsubscribe; один на все
    // письма человека, удаляется вместе с ним (unsubscribe.ts).
    statements: [
      `alter table "user" add column "digestWeek" text`,
      `alter table "user" add column "digestToken" text`,
      `create unique index "user_digestToken_idx" on "user" ("digestToken")`,
    ],
  },
  {
    id: 7,
    name: "Ключи Google не храним: стереть сохранённые",
    // Ключи доступа, обновления и id-токен Google сервису не нужны (6в, ADR-0055): новые не пишутся
    // (auth.ts, databaseHooks.account), сохранённые раньше — стираются.
    statements: [
      `update "account" set "accessToken" = null, "refreshToken" = null, "idToken" = null, "accessTokenExpiresAt" = null, "refreshTokenExpiresAt" = null where "providerId" <> 'credential'`,
    ],
  },
  {
    id: 8,
    name: "Письмо раз в неделю: выпуски — в письмо недели, когда сервис их увидел",
    // Выпуск (набор и версия) → неделя письма (дата понедельника отправки, как digestWeek). Дата выпуска не
    // годится: робот ставит её при первой сборке, а PR может ждать одобрения дольше понедельника (digest.ts).
    // Строки не удаляются: выпуск, ещё лежащий в журнале edge API, иначе показался бы новым.
    statements: [
      `create table "digest_releases" ("set" text not null, "version" text not null, "week" text not null, primary key ("set", "version"))`,
    ],
  },
];

const JOURNAL = `create table if not exists "iconavo_migrations" ("id" integer not null primary key, "name" text not null, "appliedAt" text not null)`;

/**
 * Применить недостающие миграции; номера применённых этим вызовом. Другая копия успела раньше — её
 * номер уже в журнале, и эта пачка откатилась: не ошибка.
 */
export async function migrate(
  db: D1Like,
  now: () => number = Date.now,
): Promise<number[]> {
  await db.prepare(JOURNAL).run();
  const { results } = await db
    .prepare(`select "id" from "iconavo_migrations"`)
    .all<{ id: number }>();
  const done = new Set(results.map((r) => r.id));
  const applied: number[] = [];
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue;
    try {
      await db.batch([
        db
          .prepare(
            `insert into "iconavo_migrations" ("id", "name", "appliedAt") values (?, ?, ?)`,
          )
          .bind(m.id, m.name, new Date(now()).toISOString()),
        ...m.statements.map((sql) => db.prepare(sql)),
      ]);
      applied.push(m.id);
    } catch (e) {
      const again = await db
        .prepare(`select "id" from "iconavo_migrations" where "id" = ?`)
        .bind(m.id)
        .first();
      if (again === null) throw e;
    }
  }
  return applied;
}

/**
 * Базы, где миграции уже проверены этой копией функции. Только отметка, а не общее обещание: в workerd
 * запрос не может ждать работу другого запроса (ADR-0024).
 */
const ready = new WeakSet<D1Like>();

export async function ensureSchema(db: D1Like): Promise<void> {
  if (ready.has(db)) return;
  await migrate(db);
  ready.add(db);
}
