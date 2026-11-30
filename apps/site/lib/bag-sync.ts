// Рюкзак в аккаунте (шаг 3 фазы 5, PR 5а; ADR-0055, ADR-0042). У вошедшего рюкзак браузера — копия рюкзака
// аккаунта, один на все устройства:
// - при входе они сливаются (mergedAtLogin): сначала иконки аккаунта, за ними новые из браузера, до 500;
// - каждое изменение через 2 секунды затишья уходит в аккаунт — весь рюкзак и версия, от которой браузер
//   считал изменения; в аккаунте уже другая версия (другое устройство успело раньше) — 409: браузер читает
//   рюкзак аккаунта и кладёт свои изменения поверх (mergedChanges);
// - возвращаясь на вкладку, браузер читает рюкзак аккаунта заново — так видно изменения с другого устройства;
// - выход и удаление аккаунта очищают рюкзак браузера: он остаётся в аккаунте (решение владельца 30 ноября
//   2026). Перед выходом несохранённое успевает уйти.
//
// От чего считали изменения (base), лежит в localStorage (iconavo-bag-base): вкладки делят его, а после
// перезагрузки браузер знает, что ещё не ушло. В нём — отпечаток почты: рюкзак другого аккаунта, оставшийся
// в браузере, в этот аккаунт не сливается.

import {
  type AccountUser,
  refreshSession,
  request,
  sessionStore,
  signOutHooks,
} from "./account";
import { bagStore, type Merged, mergedAtLogin, mergedChanges } from "./bag";

export const BAG_BASE_KEY = "iconavo-bag-base";
export const BAG_PATH = "/api/account/bag";
/** Затишье перед отправкой: лимит сервиса — 30 изменений в минуту с адреса. */
export const PUSH_DELAY_MS = 2_000;
/** Сеть или сервис не ответили — повтор. */
export const RETRY_MS = 30_000;
/** Сервис попросил подождать (429) — повтор через минуту. */
export const LIMITED_MS = 60_000;

export interface ServerBag {
  names: readonly string[];
  version: number;
}

export interface Base extends ServerBag {
  /** Отпечаток почты аккаунта. */
  owner: string;
}

/** Ответ сервиса: рюкзак или код (409 — другая версия, 401 — сеанса нет, 0 — сеть). */
export type BagReply =
  | { ok: true; bag: ServerBag }
  | { ok: false; status: number };

export interface BagSyncDeps {
  bag: {
    get(): readonly string[];
    replace(next: readonly string[]): void;
    subscribe(listener: () => void): () => void;
  };
  base: { get(): Base | undefined; set(next: Base | undefined): void };
  api: {
    get(): Promise<BagReply>;
    put(names: readonly string[], version: number): Promise<BagReply>;
  };
  owner(email: string): Promise<string>;
  later(fn: () => void, ms: number): () => void;
  /** Сеанса больше нет (401) — узнать заново, кто вошёл. */
  lostSession(): void;
  /** Не поместилось при слиянии. */
  overflow(count: number): void;
}

const same = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((n, i) => n === b[i]);

/** Синхронизация рюкзака одного браузера с аккаунтом. */
export function createBagSync(deps: BagSyncDeps) {
  let owner: string | undefined;
  let cancelTimer: (() => void) | undefined;
  let unsubscribe: (() => void) | undefined;
  let chain: Promise<void> = Promise.resolve();
  /** Свои записи рюкзака — не повод отправлять. */
  let applying = false;

  const apply = (merged: Merged) => {
    if (!same(merged.bag, deps.bag.get())) {
      applying = true;
      try {
        deps.bag.replace(merged.bag);
      } finally {
        applying = false;
      }
    }
    if (merged.overflow > 0) deps.overflow(merged.overflow);
  };

  /** Дела — по одному: чтение и запись не обгоняют друг друга. */
  const run = (op: () => Promise<void>): Promise<void> => {
    chain = chain.then(op, op).catch(() => {});
    return chain;
  };

  const schedule = (ms: number, op: () => Promise<void>) => {
    cancelTimer?.();
    cancelTimer = deps.later(() => {
      cancelTimer = undefined;
      void run(op);
    }, ms);
  };

  const failed = (status: number, op: () => Promise<void>) => {
    if (status === 401) {
      deps.lostSession();
      return;
    }
    schedule(status === 429 ? LIMITED_MS : RETRY_MS, op);
  };

  /** Слить рюкзак браузера с рюкзаком аккаунта; true — дальше нужна запись. */
  const merge = (server: ServerBag, who: string): boolean => {
    const base = deps.base.get();
    const local = deps.bag.get();
    const merged =
      base === undefined
        ? mergedAtLogin(server.names, local)
        : base.owner !== who
          ? { bag: server.names, overflow: 0 }
          : mergedChanges(base.names, local, server.names);
    deps.base.set({ owner: who, ...server });
    apply(merged);
    return !same(merged.bag, server.names);
  };

  const push = async (): Promise<void> => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const who = owner;
      if (who === undefined) return;
      const base = deps.base.get();
      if (base === undefined || base.owner !== who) return pull();
      const local = deps.bag.get();
      if (same(local, base.names)) return;
      const reply = await deps.api.put(local, base.version);
      if (owner !== who) return;
      if (reply.ok) {
        deps.base.set({ owner: who, ...reply.bag });
        continue;
      }
      if (reply.status !== 409) return failed(reply.status, push);
      const fresh = await deps.api.get();
      if (owner !== who) return;
      if (!fresh.ok) return failed(fresh.status, push);
      merge(fresh.bag, who);
    }
  };

  const pull = async (): Promise<void> => {
    const who = owner;
    if (who === undefined) return;
    const reply = await deps.api.get();
    if (owner !== who) return;
    if (!reply.ok) return failed(reply.status, pull);
    if (merge(reply.bag, who)) await push();
  };

  /** Сеанса больше нет (кончился, вышли в другой вкладке): перестать синхронизировать. */
  const stop = (): void => {
    owner = undefined;
    cancelTimer?.();
    cancelTimer = undefined;
    unsubscribe?.();
    unsubscribe = undefined;
  };

  return {
    /** Вошли: слить рюкзаки и следить за изменениями. */
    async start(user: AccountUser): Promise<void> {
      const who = await deps.owner(user.email);
      owner = who;
      unsubscribe?.();
      unsubscribe = deps.bag.subscribe(() => {
        if (!applying && owner !== undefined) schedule(PUSH_DELAY_MS, push);
      });
      await run(pull);
    },
    /** Вернулись на вкладку: прочитать рюкзак аккаунта заново. */
    refresh(): Promise<void> {
      return owner === undefined ? Promise.resolve() : run(pull);
    },
    /** Перед выходом: отправить несохранённое сразу. */
    flush(): Promise<void> {
      if (owner === undefined) return Promise.resolve();
      cancelTimer?.();
      cancelTimer = undefined;
      return run(push);
    },
    stop,
    /** Вышли или удалили аккаунт: рюкзак остаётся в аккаунте, браузер его забывает. */
    signedOut(): void {
      stop();
      deps.base.set(undefined);
      apply({ bag: [], overflow: 0 });
    },
  };
}

export type BagSync = ReturnType<typeof createBagSync>;

function readBase(): Base | undefined {
  try {
    const value = JSON.parse(
      localStorage.getItem(BAG_BASE_KEY) ?? "null",
    ) as Partial<Base> | null;
    if (
      typeof value?.owner !== "string" ||
      typeof value.version !== "number" ||
      !Array.isArray(value.names)
    ) {
      return undefined;
    }
    return {
      owner: value.owner,
      version: value.version,
      names: value.names.filter((n): n is string => typeof n === "string"),
    };
  } catch {
    return undefined;
  }
}

function writeBase(next: Base | undefined): void {
  try {
    if (next === undefined) localStorage.removeItem(BAG_BASE_KEY);
    else localStorage.setItem(BAG_BASE_KEY, JSON.stringify(next));
  } catch {
    // Хранилище закрыто: после перезагрузки рюкзаки просто сольются заново.
  }
}

async function call(
  names?: readonly string[],
  version?: number,
): Promise<BagReply> {
  const reply = await request<ServerBag>(
    BAG_PATH,
    names === undefined ? {} : { body: { names, version } },
  );
  const bag = reply.data;
  return reply.ok &&
    bag !== null &&
    Array.isArray(bag.names) &&
    typeof bag.version === "number"
    ? { ok: true, bag: { names: bag.names, version: bag.version } }
    : { ok: false, status: reply.ok ? 0 : reply.status };
}

/** Отпечаток почты: 16 знаков SHA-256 — в хранилище браузера почта не попадает. */
async function ownerOf(email: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(email.trim().toLowerCase()),
  );
  return [...new Uint8Array(digest)]
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Рюкзак в аккаунте на странице: вошли — синхронизация, вышли — рюкзак браузера пуст. Возвращает отписку.
 * overflow — сообщение, если при слиянии что-то не поместилось.
 */
export function startBagSync(overflow: (count: number) => void): () => void {
  const sync = createBagSync({
    bag: bagStore,
    base: { get: readBase, set: writeBase },
    api: { get: () => call(), put: (names, version) => call(names, version) },
    owner: ownerOf,
    later(fn, ms) {
      const id = setTimeout(fn, ms);
      return () => clearTimeout(id);
    },
    lostSession: () => void refreshSession(),
    overflow,
  });
  let synced: string | undefined;
  const onSession = () => {
    const session = sessionStore.get();
    if (session.status === "signed-in") {
      if (synced !== session.user.email) {
        synced = session.user.email;
        void sync.start(session.user);
      }
    } else if (session.status === "guest" && synced !== undefined) {
      synced = undefined;
      sync.stop();
    }
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") void sync.refresh();
  };
  const unsubscribe = sessionStore.subscribe(onSession);
  onSession();
  document.addEventListener("visibilitychange", onVisible);
  const before = () => sync.flush();
  const after = () => {
    synced = undefined;
    sync.signedOut();
  };
  signOutHooks.before.add(before);
  signOutHooks.after.add(after);
  return () => {
    unsubscribe();
    document.removeEventListener("visibilitychange", onVisible);
    signOutHooks.before.delete(before);
    signOutHooks.after.delete(after);
    sync.stop();
  };
}
