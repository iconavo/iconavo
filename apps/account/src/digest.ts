// Письмо раз в неделю (шаг 3 фазы 5, PR 5в; ADR-0055; решения владельца 30 ноября 2026): по понедельникам в
// 07:00 UTC — новые выпуски подписанных наборов тем, у кого включено письмо («Updates from families you
// follow», по умолчанию да) и подтверждена почта. Нет выпусков — нет письма.
//
// Выпуск идёт в письмо той недели, когда сервис впервые увидел его в журнале edge API (таблица
// digest_releases), а не по дате выпуска: робот обновления ставит дату при первой сборке, а его PR может ждать
// одобрения дольше понедельника — по дате такой выпуск не попал бы ни в одно письмо. Первый запуск записывает
// историю по датам, как раньше, — она не заваливает первое письмо. Выпуск, который сервис увидел, когда письмо
// этой недели уже кому-то ушло (повторы в 08:00–10:00), идёт в письмо следующей недели — всем, а не части людей.
//
// Неделя ставится человеку до отправки: больше одного письма в неделю не уйдёт. Письмо не ушло — отметка
// снимается, и следующий запуск (08:00–10:00) пробует снова; три сбоя подряд — дневной предел почты или сбой
// сервиса — останавливают запуск. Отказ из-за адреса получателя (список подавления Email Service) — неделя
// остаётся отмеченной и в сбои подряд не идёт: такой адрес не задерживает письма остальных. Выпуски и названия
// наборов — у edge API привязкой сервиса API: журнал — 100 последних выпусков всех наборов (как у ленты
// Subscribed). В журнал функции — только числа и коды ошибок (ADR-0028).

import { D1_LIMITS, type D1Like, type D1Statement } from "@iconavo-ui/d1";
import {
  API_ORIGIN,
  DIGEST,
  LOCALES,
  type Locale,
  SERVICE_ORIGIN,
  SITE_ORIGIN,
} from "./config.js";
import { type DigestSet, digestMail } from "./digest-mail.js";
import type { Env, ServiceBinding } from "./env.js";
import { deliverMail, recipientRejected } from "./mail.js";

const DAY = 86_400_000;

export interface Week {
  /** Дата понедельника отправки — отметка у человека и неделя выпуска в digest_releases. */
  id: string;
  /** Неделя выпусков: понедельник 00:00 UTC … следующий понедельник 00:00 UTC. */
  from: number;
  to: number;
}

/** Неделя письма, отправленного в момент at: прошлая календарная неделя UTC. */
export function weekOf(at: number): Week {
  const d = new Date(at);
  const monday = Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate() - ((d.getUTCDay() + 6) % 7),
  );
  return {
    id: new Date(monday).toISOString().slice(0, 10),
    from: monday - 7 * DAY,
    to: monday,
  };
}

/** Письмо, в которое выпуск попадает по своей дате: понедельник после неё (история первого запуска). */
const letterOf = (time: number): string => weekOf(time + 7 * DAY).id;

/** Выпуск журнала — то, что нужно письму. */
export interface Release {
  set: string;
  /** Версия набора (ADR-0018): вместе с набором отличает выпуск в digest_releases. */
  version: string;
  /** Первый выпуск набора — загрузка в каталог, а не обновление: в письмо не идёт. */
  first: boolean;
  time: number;
  /** Новые и вернувшиеся. */
  added: string[];
  changed: string[];
  /** Прежние имена: переименования и новые старые имена автора. */
  renamed: string[];
  removed: string[];
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v) => typeof v === "string") : [];

const keys = (value: unknown): string[] =>
  isObject(value) ? Object.keys(value) : [];

/** Журнал edge API (/changelog): выпуски не по формату пропускаются. */
export function parseReleases(body: unknown): Release[] {
  if (!isObject(body) || !Array.isArray(body.releases)) {
    throw new Error("журнал выпусков не по формату");
  }
  return body.releases.flatMap((r): Release[] => {
    if (!isObject(r) || typeof r.prefix !== "string") return [];
    if (typeof r.version !== "string" || r.version === "") return [];
    const time = typeof r.date === "string" ? Date.parse(r.date) : Number.NaN;
    if (Number.isNaN(time)) return [];
    return [
      {
        set: r.prefix,
        version: r.version,
        first: typeof r.previous !== "string",
        time,
        added: [...strings(r.added), ...strings(r.restored)],
        changed: strings(r.changed),
        renamed: [...new Set([...keys(r.aliases), ...keys(r.renamed)])],
        removed: strings(r.hidden),
      },
    ];
  });
}

/** Названия наборов (/collections): набор → название. */
export function parseNames(body: unknown): Map<string, string> {
  if (!isObject(body)) throw new Error("каталог наборов не по формату");
  return new Map(
    Object.entries(body).flatMap(([id, info]): [string, string][] =>
      isObject(info) && typeof info.name === "string" ? [[id, info.name]] : [],
    ),
  );
}

async function apiJson(api: ServiceBinding, path: string): Promise<unknown> {
  const res = await api.fetch(new Request(`${API_ORIGIN}${path}`));
  if (!res.ok) throw new Error(`edge API ${path} ответил ${res.status}`);
  return res.json();
}

/** Выпуск в digest_releases: набор и версия. */
const keyOf = (r: { set: string; version: string }): string =>
  `${r.set}:${r.version}`;

/**
 * Записаны ли выпуски хоть раз (нет — первый запуск) и отмечена ли неделя письма хоть у кого-то — у тех, кому
 * письмо ушло, и у тех, кому писать было не о чем.
 */
const STATE = `select exists (select 1 from "digest_releases") as "seeded", exists (select 1 from "user" where "digestWeek" = ?) as "started"`;

/** Строк в одном insert: по три параметра, вместе не больше предела D1. */
const ROWS_PER_INSERT = Math.floor(D1_LIMITS.params / 3);

const insertReleases = (rows: number): string =>
  `insert into "digest_releases" ("set", "version", "week") values ${Array.from({ length: rows }, () => "(?, ?, ?)").join(", ")} on conflict do nothing`;

const WEEK_RELEASES = `select "set", "version" from "digest_releases" where "week" = ?`;

/**
 * Записать выпуски журнала, которых сервис ещё не видел, и вернуть выпуски письма недели week. Неделя
 * нового выпуска: в первом запуске — по его дате; дальше — эта, пока её письмо никому не ушло, иначе
 * следующая. Записанный выпуск неделю не меняет: повтор запуска ничего не сдвигает.
 */
async function recordReleases(
  db: D1Like,
  releases: readonly Release[],
  week: Week,
  at: number,
): Promise<Release[]> {
  const fresh = new Map<string, Release>();
  for (const r of releases) {
    if (!r.first && !fresh.has(keyOf(r))) fresh.set(keyOf(r), r);
  }
  const state = await db
    .prepare(STATE)
    .bind(week.id)
    .first<{ seeded: number; started: number }>();
  const seenIn = state?.started ? weekOf(at + 7 * DAY).id : week.id;
  const rows = [...fresh.values()].map((r) => [
    r.set,
    r.version,
    state?.seeded ? seenIn : letterOf(r.time),
  ]);
  const inserts: D1Statement[] = [];
  for (let i = 0; i < rows.length; i += ROWS_PER_INSERT) {
    const chunk = rows.slice(i, i + ROWS_PER_INSERT);
    inserts.push(
      db.prepare(insertReleases(chunk.length)).bind(...chunk.flat()),
    );
  }
  if (inserts.length > 0) await db.batch(inserts);
  const { results } = await db
    .prepare(WEEK_RELEASES)
    .bind(week.id)
    .all<{ set: string; version: string }>();
  const mailed = new Set(results.map(keyOf));
  return [...fresh.values()].filter((r) => mailed.has(keyOf(r)));
}

/** Наборы человека в письме: выпуски недели в его подписках, сначала обновлявшиеся позже; нет выпусков — набора нет. */
export function weekSets(
  sets: readonly string[],
  releases: readonly Release[],
  names: ReadonlyMap<string, string>,
): DigestSet[] {
  const found: { set: DigestSet; last: number }[] = [];
  for (const set of sets) {
    const list = releases
      .filter((r) => r.set === set && !r.first)
      .sort((a, b) => b.time - a.time);
    const last = list[0];
    if (last === undefined) continue;
    const count = (pick: (r: Release) => string[]) =>
      new Set(list.flatMap(pick)).size;
    found.push({
      last: last.time,
      set: {
        set,
        name: names.get(set) ?? set,
        releases: list.length,
        added: [...new Set(list.flatMap((r) => r.added))],
        changed: count((r) => r.changed),
        renamed: count((r) => r.renamed),
        removed: count((r) => r.removed),
      },
    });
  }
  return found
    .sort((a, b) => b.last - a.last || a.set.name.localeCompare(b.set.name))
    .map((f) => f.set);
}

interface Candidate {
  id: string;
  email: string;
  locale: string | null;
  digestWeek: string | null;
  digestToken: string | null;
  sets: string | null;
}

/** Кому письмо этой недели ещё не уходило: письмо включено, почта подтверждена, есть подписки. */
const CANDIDATES = `select u."id", u."email", u."locale", u."digestWeek", u."digestToken", (select group_concat(s."set") from "subscriptions" s where s."userId" = u."id") as "sets" from "user" u where u."digest" = 1 and u."emailVerified" = 1 and (u."digestWeek" is null or u."digestWeek" < ?) and u."id" > ? and exists (select 1 from "subscriptions" s where s."userId" = u."id") order by u."id" limit ?`;

/**
 * Неделя — человеку, до отправки; ключ отписки — если его ещё нет. Другой запуск успел или человек выключил
 * письмо, пока шёл запуск (кнопка отписки, переключатель кабинета), — 0 строк.
 */
const CLAIM = `update "user" set "digestWeek" = ?, "digestToken" = coalesce("digestToken", ?) where "id" = ? and "digest" = 1 and ("digestWeek" is null or "digestWeek" < ?)`;

/** Письмо не ушло — прежняя отметка: следующий запуск попробует снова. */
const UNCLAIM = `update "user" set "digestWeek" = ? where "id" = ? and "digestWeek" = ?`;

/** Ключ отписки: 24 случайных байта в base64url — 32 знака. */
export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(DIGEST.tokenBytes));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export interface DigestReport {
  week: string;
  /** Писем ушло. */
  sent: number;
  /** Подписан, но за неделю в его наборах ничего не вышло — письма нет, неделя отмечена. */
  quiet: number;
  /** Адрес отклонён (список подавления Email Service, не разрешён) — письма нет, неделя отмечена, повтора нет. */
  rejected: number;
  /** Писем не ушло — неделя не отмечена, их отправит следующий запуск. */
  failed: number;
  /** Запуск остановлен: сбои подряд или предел запуска. */
  stopped: boolean;
}

/** Письма недели — тем, кому они ещё не уходили, не больше DIGEST.perRun за запуск. */
export async function sendDigest(
  env: Env,
  at: number,
  log: (line: string) => void,
): Promise<DigestReport> {
  const api = env.API;
  if (api === undefined) throw new Error("нет привязки API");
  const week = weekOf(at);
  const site = env.SITE_ORIGIN ?? SITE_ORIGIN;
  const service = env.SERVICE_ORIGIN ?? SERVICE_ORIGIN;
  const report: DigestReport = {
    week: week.id,
    sent: 0,
    quiet: 0,
    rejected: 0,
    failed: 0,
    stopped: false,
  };
  // Журнал — в каждом запуске, даже когда писать некому: выпуск записывается в неделю, когда сервис его увидел.
  const releases = await recordReleases(
    env.DB,
    parseReleases(await apiJson(api, "/changelog")),
    week,
    at,
  );
  let names: Map<string, string> | undefined;
  let cursor = "";
  let seen = 0;
  let failedInRow = 0;
  run: while (seen < DIGEST.perRun) {
    const limit = Math.min(DIGEST.batch, DIGEST.perRun - seen);
    const { results } = await env.DB.prepare(CANDIDATES)
      .bind(week.id, cursor, limit)
      .all<Candidate>();
    if (results.length === 0) break;
    names ??= parseNames(await apiJson(api, "/collections"));
    for (const person of results) {
      cursor = person.id;
      seen++;
      const sets = weekSets(
        (person.sets ?? "").split(",").filter((s) => s !== ""),
        releases,
        names,
      );
      const token =
        sets.length === 0 ? null : (person.digestToken ?? newToken());
      const claimed = await env.DB.prepare(CLAIM)
        .bind(week.id, token, person.id, week.id)
        .run();
      if (claimed.meta.changes !== 1) continue;
      if (token === null) {
        report.quiet++;
        continue;
      }
      const locale: Locale = LOCALES.includes(person.locale as Locale)
        ? (person.locale as Locale)
        : "en";
      const result = await deliverMail(
        env.EMAIL,
        digestMail({
          to: person.email,
          locale,
          week,
          sets,
          site,
          service,
          token,
        }),
        log,
      );
      if (result.ok) {
        report.sent++;
        failedInRow = 0;
        continue;
      }
      if (recipientRejected(result)) {
        // Повтор этому адресу не поможет, а о почте в целом отказ ничего не говорит: неделя остаётся
        // отмеченной, счёт сбоев подряд — прежним.
        report.rejected++;
        continue;
      }
      await env.DB.prepare(UNCLAIM)
        .bind(person.digestWeek, person.id, week.id)
        .run();
      report.failed++;
      if (++failedInRow >= DIGEST.failuresInRow) {
        report.stopped = true;
        break run;
      }
    }
    if (results.length < limit) break;
  }
  if (seen >= DIGEST.perRun) report.stopped = true;
  if (report.failed > 0 || report.rejected > 0 || report.stopped) {
    log(
      `аккаунты: письмо недели ${week.id}: ушло ${report.sent}, без новостей ${report.quiet}, адрес отклонён ${report.rejected}, не ушло ${report.failed}${report.stopped ? ", запуск остановлен" : ""}`,
    );
  }
  return report;
}
