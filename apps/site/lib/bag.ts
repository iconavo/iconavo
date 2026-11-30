// Сумка (шаг 5 фазы 4, ADR-0042; решения владельца 3 ноября 2026): иконки, собранные для ZIP или
// спрайта. Имена — в localStorage браузера (iconavo-bag) в порядке добавления, не больше 500. У гостя они
// на сервер не уходят; у вошедшего рюкзак браузера — копия рюкзака аккаунта (шаг 3 фазы 5, PR 5а,
// lib/bag-sync.ts). Сумка переживает перезагрузку и видна во всех вкладках (событие storage). Чужое или
// неверное имя из хранилища отбрасывается. На сервере и при гидратации сумка пуста — число в шапке
// появляется после гидратации.

import { useSyncExternalStore } from "react";
import { isIconName } from "./icon";
import { createPanelStore, usePanelOpen } from "./panel-store";
import { touchesKey } from "./storage-event";

export const BAG_KEY = "iconavo-bag";
export const BAG_LIMIT = 500;

const EMPTY: readonly string[] = [];

/** Сумка из хранилища: только имена по правилу, без повторов, не больше лимита. */
export function parseBag(raw: string | null): readonly string[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(value)) return EMPTY;
    return [...new Set(value.filter(isIconName))].slice(0, BAG_LIMIT);
  } catch {
    return EMPTY;
  }
}

export type BagChange = "added" | "removed" | "full";

/** Положить или убрать иконку; полная сумка новую не берёт. */
export function toggled(
  bag: readonly string[],
  name: string,
): { bag: readonly string[]; change: BagChange } {
  if (bag.includes(name)) {
    return { bag: bag.filter((n) => n !== name), change: "removed" };
  }
  if (bag.length >= BAG_LIMIT) return { bag, change: "full" };
  return { bag: [...bag, name], change: "added" };
}

/**
 * Вернуть очищенное («Undo» в рюкзаке): прежние имена в прежнем порядке, за ними — то, что успели
 * положить после очистки (в другой вкладке); без повторов, не больше лимита.
 */
export function restored(
  bag: readonly string[],
  previous: readonly string[],
): readonly string[] {
  return [...new Set([...previous, ...bag])].slice(0, BAG_LIMIT);
}

/** Рюкзак после слияния и сколько иконок не поместилось в предел. */
export interface Merged {
  bag: readonly string[];
  overflow: number;
}

const capped = (names: readonly string[]): Merged => {
  const all = [...new Set(names)];
  return {
    bag: all.slice(0, BAG_LIMIT),
    overflow: Math.max(0, all.length - BAG_LIMIT),
  };
};

/**
 * Рюкзак при входе (шаг 3 фазы 5, PR 5а): сначала иконки аккаунта, за ними новые из браузера; всего — не
 * больше предела, остальные не поместились.
 */
export const mergedAtLogin = (
  account: readonly string[],
  browser: readonly string[],
): Merged => capped([...account, ...browser]);

/**
 * Свои изменения поверх чужих (PR 5а): base — рюкзак, от которого браузер считал изменения, mine — рюкзак
 * браузера сейчас, theirs — рюкзак аккаунта сейчас. Убранное здесь убирается и там, положенное здесь
 * встаёт в конец; изменения другого устройства остаются.
 */
export function mergedChanges(
  base: readonly string[],
  mine: readonly string[],
  theirs: readonly string[],
): Merged {
  const before = new Set(base);
  const now = new Set(mine);
  const removed = new Set(base.filter((n) => !now.has(n)));
  const added = mine.filter((n) => !before.has(n));
  return capped([...theirs.filter((n) => !removed.has(n)), ...added]);
}

/** Сколько имён назвать в сообщении о не вошедших в файл; остальные — числом. */
export const MISSING_SHOWN = 5;

/**
 * Сообщение после скачивания ZIP или спрайта (ревизия фазы 5, С-11): всё вошло — сообщения нет; не
 * загрузилось ничего — файла нет, просьба повторить; часть — какие иконки не вошли.
 */
export function missingMessage(
  t: { bagMissing: string; bagMissingMore: string; bagMissingAll: string },
  missing: readonly string[],
  nothing: boolean,
): string | undefined {
  if (missing.length === 0) return undefined;
  if (nothing) return t.bagMissingAll;
  const shown = missing.slice(0, MISSING_SHOWN).join(", ");
  const names =
    missing.length > MISSING_SHOWN
      ? t.bagMissingMore
          .replace("{names}", () => shown)
          .replace("{count}", String(missing.length - MISSING_SHOWN))
      : shown;
  return t.bagMissing.replace("{names}", () => names);
}

let current: readonly string[] | undefined;
const listeners = new Set<() => void>();

function read(): readonly string[] {
  try {
    return parseBag(localStorage.getItem(BAG_KEY));
  } catch {
    return EMPTY;
  }
}

function write(next: readonly string[]) {
  current = next;
  try {
    localStorage.setItem(BAG_KEY, JSON.stringify(next));
  } catch {
    // Хранилище запрещено — сумка держится до перезагрузки.
  }
  for (const listener of listeners) listener();
}

export const bagStore = {
  get(): readonly string[] {
    current ??= read();
    return current;
  },
  toggle(name: string): BagChange {
    const next = toggled(bagStore.get(), name);
    if (next.change !== "full") write(next.bag);
    return next.change;
  },
  remove(name: string) {
    write(bagStore.get().filter((n) => n !== name));
  },
  clear() {
    write(EMPTY);
  },
  restore(previous: readonly string[]) {
    write(restored(bagStore.get(), previous));
  },
  /** Рюкзак целиком — после слияния с аккаунтом и при выходе (PR 5а). */
  replace(next: readonly string[]) {
    write(parseBag(JSON.stringify(next)));
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    const onStorage = (event: StorageEvent) => {
      if (!touchesKey(event.key, BAG_KEY)) return;
      current = read();
      listener();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  },
};

/** Сумка после гидратации; на сервере — пустая. */
export function useBag(): readonly string[] {
  return useSyncExternalStore(bagStore.subscribe, bagStore.get, () => EMPTY);
}

// Панель рюкзака (редизайн, шаг 5; сценарий «Рюкзак» макета): одна на страницу, её открывают кнопки Bag
// в шапке и подвале. Открыта ли — только в памяти вкладки: после перезагрузки панель закрыта. Рядом с
// панелью настроек сетки открытой бывает только одна из них (lib/panel-store.ts).
export const bagPanelStore = createPanelStore();

/** Открыта ли панель рюкзака; на сервере — закрыта. */
export function useBagPanel(): boolean {
  return usePanelOpen(bagPanelStore);
}
