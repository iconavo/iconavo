// Недавние запросы пустой страницы поиска (ADR-0040, решение владельца 9 декабря 2026): до восьми, только в
// этом браузере — в localStorage, на сервер не уходят (страница «Privacy»). Запрос попадает сюда, когда с его
// выдачей что-то сделали или она простояла 2 с — то же правило, что у аналитики: промежуточные буквы набора
// («hou») — не запросы. На сервере и при гидратации — пусто, список — после гидратации; изменение в другой
// вкладке приходит событием storage.

import { useSyncExternalStore } from "react";
import { QUERY_MAX_LENGTH } from "./search";
import { touchesKey } from "./storage-event";

export const RECENT_KEY = "iconavo-recent-searches";
export const RECENT_MAX = 8;
/** Сколько выдача должна простоять, чтобы запрос стал недавним, — как QUERY_SETTLE_MS аналитики. */
export const RECENT_SETTLE_MS = 2000;

const EMPTY: readonly string[] = [];

/** Запрос, как его запоминаем: без пробелов по краям и двойных пробелов, не длиннее запроса API. */
export const recentText = (q: string): string =>
  q.trim().replace(/\s+/g, " ").slice(0, QUERY_MAX_LENGTH);

/** Список после нового запроса: он первым, тот же без учёта регистра не повторяется, не больше RECENT_MAX. */
export function withRecent(list: readonly string[], q: string): string[] {
  const text = recentText(q);
  if (text === "") return [...list];
  const same = text.toLowerCase();
  return [text, ...list.filter((x) => x.toLowerCase() !== same)].slice(
    0,
    RECENT_MAX,
  );
}

/** Список из хранилища: строки, не больше RECENT_MAX; не список — пусто. */
export function readRecent(raw: string | null): string[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(value)) return [];
    return value
      .filter((x): x is string => typeof x === "string")
      .map(recentText)
      .filter((x) => x !== "")
      .slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

const listeners = new Set<() => void>();
let current: readonly string[] | undefined;

function read(): readonly string[] {
  try {
    return readRecent(localStorage.getItem(RECENT_KEY));
  } catch {
    return EMPTY;
  }
}

function write(list: readonly string[]) {
  current = list;
  try {
    if (list.length === 0) localStorage.removeItem(RECENT_KEY);
    else localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    // Хранилище закрыто (приватный режим): список живёт до перезагрузки.
  }
  for (const listener of listeners) listener();
}

const get = (): readonly string[] => {
  current ??= read();
  return current;
};

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (!touchesKey(e.key, RECENT_KEY)) return;
    current = undefined;
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export const recentSearches = {
  get,
  subscribe,
  add(q: string) {
    const list = get();
    const next = withRecent(list, q);
    if (next.length === list.length && next.every((x, i) => x === list[i])) {
      return;
    }
    write(next);
  },
  clear() {
    write(EMPTY);
  },
};

/** Недавние запросы; на сервере и при гидратации — пусто. */
export function useRecentSearches(): readonly string[] {
  return useSyncExternalStore(subscribe, get, () => EMPTY);
}
