// Рюкзак в аккаунте (шаг 3 фазы 5, PR 5а; ADR-0055, ADR-0042): один на все устройства человека. В базе —
// одна строка на человека: имена одним полем JSON и номер версии (предел D1 на число параметров рюкзака
// не касается). Сайт присылает весь рюкзак и версию, от которой считал свои изменения; в базе уже другая
// версия — 409, сайт читает рюкзак заново и сливает с ним свои изменения (apps/site/lib/bag-sync.ts).
// Так два устройства не затирают изменения друг друга. Удалён человек — его строка уходит вместе с ним
// (каскад, как у сеансов).

import type { D1Like } from "@iconavo-ui/d1";
import type { Auth } from "./auth.js";
import { ACCOUNT_PATH, BAG } from "./config.js";
import type { Env } from "./env.js";
import { failure, json } from "./http.js";
import { sessionUser, unauthorized } from "./session.js";

export const BAG_PATH = `${ACCOUNT_PATH}/bag`;

/** Имя иконки «набор:иконка» — правило имён ADR-0001. */
const ICON_NAME = /^[a-z0-9]+(-[a-z0-9]+)*:[a-z0-9]+(-[a-z0-9]+)*$/;

export interface StoredBag {
  names: string[];
  /** 0 — рюкзака в базе ещё нет. */
  version: number;
}

/** Имена из тела: массив имён по правилу, без повторов, не больше предела; иначе — undefined. */
export function parseNames(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length > BAG.limit) return undefined;
  const seen = new Set<string>();
  for (const name of value) {
    if (
      typeof name !== "string" ||
      name.length > BAG.nameMax ||
      !ICON_NAME.test(name) ||
      seen.has(name)
    ) {
      return undefined;
    }
    seen.add(name);
  }
  return [...seen];
}

/** Рюкзак человека из базы; нет строки — пустой, версия 0. */
export async function readBag(db: D1Like, userId: string): Promise<StoredBag> {
  const row = await db
    .prepare(`select "names", "version" from "bag" where "userId" = ?`)
    .bind(userId)
    .first<{ names: string; version: number }>();
  if (row === null) return { names: [], version: 0 };
  let names: string[] = [];
  try {
    names = parseNames(JSON.parse(row.names)) ?? [];
  } catch {
    names = [];
  }
  return { names, version: row.version };
}

/**
 * Записать рюкзак, если в базе та версия, от которой считал сайт: true — записан (новая версия — на 1
 * больше), false — в базе другая версия.
 */
export async function writeBag(
  db: D1Like,
  userId: string,
  names: readonly string[],
  version: number,
  now: number,
): Promise<boolean> {
  const text = JSON.stringify(names);
  const result =
    version === 0
      ? await db
          .prepare(
            `insert into "bag" ("userId", "names", "version", "updatedAt") values (?, ?, 1, ?) on conflict ("userId") do nothing`,
          )
          .bind(userId, text, now)
          .run()
      : await db
          .prepare(
            `update "bag" set "names" = ?, "version" = "version" + 1, "updatedAt" = ? where "userId" = ? and "version" = ?`,
          )
          .bind(text, now, userId, version)
          .run();
  return result.meta.changes === 1;
}

/** GET — рюкзак; POST {names, version} — записать весь рюкзак. Только вошедшим. */
export async function handleBag(
  request: Request,
  body: Record<string, unknown>,
  env: Env,
  auth: Auth,
  deps: { now: number },
): Promise<Response> {
  const user = await sessionUser(request, auth);
  if (user === undefined) return unauthorized();
  if (request.method === "GET") return json(await readBag(env.DB, user.id));
  const names = parseNames(body.names);
  if (names === undefined) {
    return failure(
      400,
      "INVALID_BAG",
      `Send up to ${BAG.limit} icon names like lucide:house, each once`,
    );
  }
  const version = body.version;
  if (
    typeof version !== "number" ||
    !Number.isSafeInteger(version) ||
    version < 0
  ) {
    return failure(400, "INVALID_VERSION", "Send the version you started from");
  }
  if (!(await writeBag(env.DB, user.id, names, version, deps.now))) {
    return failure(
      409,
      "BAG_CONFLICT",
      "The backpack changed on another device — read it again",
    );
  }
  return json({ names, version: version + 1 });
}
