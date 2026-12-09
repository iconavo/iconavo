// Ленты выпусков из журнала edge API (ADR-0018) — карточка на выпуск, свежие сверху:
// - Subscribed (шаг 3 фазы 5, PR 5б; ADR-0055; макет «Подписки (Subscribed)») — выпуски подписанных наборов;
//   первый выпуск набора (без previous) — его загрузка в каталог, а не обновление: туда он не идёт;
// - «Что нового» /changelog (8 декабря 2026, в стиле сайта) — выпуски всех наборов теми же карточками; первый
//   выпуск — строкой «набор добавлен в каталог», без групп (first).

import type { Release } from "./catalog";

export type GroupKind = "added" | "changed" | "renamed" | "removed";

export interface UpdateGroup {
  kind: GroupKind;
  /** Имена; у переименований — «старое → новое». */
  names: string[];
}

export interface Update {
  set: string;
  /** Версия набора — ключ карточки. */
  version: string;
  date: string;
  /** Выпуск: версия из npm или 7 знаков коммита git. */
  release: string;
  total: number;
  /** Иконки для превью — добавленные в выпуске. */
  added: string[];
  groups: UpdateGroup[];
  /** Вышел после прошлого визита в раздел (или после подписки, если раздел ещё не открывали). */
  fresh: boolean;
  /** Первый выпуск набора — его загрузка в каталог: карточка без превью и групп («Что нового»). */
  first?: boolean;
}

export interface Subscription {
  set: string;
  /** Когда подписался, мс. */
  since: number;
}

/** Карточек в ленте сразу и ещё по столько же — «Show earlier updates». */
export const FEED_PAGE = 10;

/** Выпуск: версия из npm — как есть, коммит git — первые 7 знаков, как в макете. */
export const releaseLabel = (revision: string): string =>
  /^[0-9a-f]{40}$/.test(revision) ? revision.slice(0, 7) : revision;

/**
 * Группы изменений по порядку макета, пустых нет. Added — новые и вернувшиеся; Renamed — переименования
 * и новые старые имена автора (алиасы): «старое → новое»; Removed — скрытые (имена не пропадают, ADR-0018).
 */
export function groupsOf(r: Release): UpdateGroup[] {
  const renamed = { ...(r.aliases ?? {}), ...(r.renamed ?? {}) };
  const groups: UpdateGroup[] = [
    { kind: "added", names: [...(r.added ?? []), ...(r.restored ?? [])] },
    { kind: "changed", names: r.changed ?? [] },
    {
      kind: "renamed",
      names: Object.entries(renamed).map(([from, to]) => `${from} → ${to}`),
    },
    { kind: "removed", names: r.hidden ?? [] },
  ];
  return groups.filter((g) => g.names.length > 0);
}

/**
 * Сколько имён у группы, раскрытой сразу (решение владельца 9 декабря 2026): у Tabler 3.55.0 под превью
 * стояла стена из 317 имён. 24 имени — три-четыре ряда на компьютере.
 */
export const GROUP_OPEN_MAX = 24;

/** Группа раскрыта сразу: Added и Changed — до GROUP_OPEN_MAX имён, длиннее — свёрнуты, как Renamed и Removed. */
export const groupOpen = (group: UpdateGroup): boolean =>
  (group.kind === "added" || group.kind === "changed") &&
  group.names.length <= GROUP_OPEN_MAX;

/** Карточка выпуска; fresh — вышел ли он после этой отметки, мс. */
export function updateOf(
  r: Release,
  freshAfter = Number.POSITIVE_INFINITY,
): Update {
  const first = r.previous === undefined;
  return {
    set: r.prefix,
    version: r.version,
    date: r.date,
    release: releaseLabel(r.revision),
    total: r.total,
    added: first ? [] : [...(r.added ?? []), ...(r.restored ?? [])],
    groups: first ? [] : groupsOf(r),
    fresh: Date.parse(r.date) > freshAfter,
    ...(first ? { first: true } : {}),
  };
}

/** Свежие выпуски — сверху. */
const byDate = (a: Update, b: Update) =>
  Date.parse(b.date) - Date.parse(a.date);

/** Лента «Что нового»: выпуски всех наборов, свежие сверху; «New» там нет. */
export const newsOf = (releases: readonly Release[]): Update[] =>
  releases.map((r) => updateOf(r)).sort(byDate);

/**
 * Лента: выпуски подписанных наборов, свежие сверху. «New» — вышел после прошлого визита в раздел; если
 * раздел ещё не открывали — после подписки на набор (решение владельца 30 ноября 2026).
 */
export function feedOf(
  releases: readonly Release[],
  subscriptions: readonly Subscription[],
  lastVisit: number | undefined,
): Update[] {
  const since = new Map(subscriptions.map((s) => [s.set, s.since]));
  return releases
    .filter((r) => since.has(r.prefix) && r.previous !== undefined)
    .map((r) => updateOf(r, lastVisit ?? since.get(r.prefix) ?? 0))
    .sort(byDate);
}

/**
 * Вкладки наборов после «All updates»: сначала обновлявшиеся недавно (по свежему выпуску), наборы без
 * выпусков — в конце, в порядке подписки.
 */
export function tabsOf(
  feed: readonly Update[],
  subscriptions: readonly Subscription[],
): string[] {
  const latest = new Map<string, number>();
  for (const u of feed) {
    latest.set(u.set, Math.max(latest.get(u.set) ?? 0, Date.parse(u.date)));
  }
  return subscriptions
    .map((s, i) => ({ set: s.set, at: latest.get(s.set) ?? -1, i }))
    .sort((a, b) => b.at - a.at || a.i - b.i)
    .map((s) => s.set);
}

/**
 * Превью — не больше двух рядов: колонок столько, сколько влезает плиток; не влезло — последняя плитка
 * «+N». shown — сколько иконок показать, more — сколько спрятано.
 */
export function previewFit(
  count: number,
  columns: number,
): { shown: number; more: number } {
  const cells = Math.max(1, columns) * 2;
  if (count <= cells) return { shown: count, more: 0 };
  return { shown: cells - 1, more: count - (cells - 1) };
}

/** Колонок превью по ширине: плитка 40 px и промежуток 4 px (макет). */
export const previewColumns = (width: number): number =>
  Math.max(1, Math.floor((width + 4) / 44));

/**
 * Колонок превью до замера ширины: у карточки ленты на экране 1440 px их 24. Сервер и первая отрисовка
 * в браузере показывают previewFit(count, PREVIEW_GUESS_COLUMNS), а CSS до замера держит не больше двух
 * рядов (.update-tiles[data-guess]): после замера высота превью не меняется. Лента «Что нового» загружает
 * на сервере ровно эти иконки — в серверном HTML нет незагруженных.
 */
export const PREVIEW_GUESS_COLUMNS = 24;
