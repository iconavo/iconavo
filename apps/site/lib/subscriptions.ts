// Подписки на наборы на сайте (шаг 3 фазы 5, PR 5б; ADR-0055): список подписок вошедшего — у сервиса
// аккаунтов (/api/account/subscriptions); кнопка «Subscribe to updates» на странице набора и раздел
// Subscribed берут его отсюда. Список загружается, когда он впервые понадобился на странице.
//
// Гость нажал «Subscribe»: набор запоминается в sessionStorage на 10 минут, и после входа подписка
// оформляется сама — с сообщением (startSubscriptions в AccountHost).

import { useEffect, useSyncExternalStore } from "react";
import { refreshSession, request, sessionStore } from "./account";
import type { Subscription } from "./updates";

export const SUBSCRIPTIONS_PATH = "/api/account/subscriptions";
export const INTENT_KEY = "iconavo-subscribe";
/** Сколько ждёт подписка гостя, пока он входит. */
export const INTENT_MS = 10 * 60_000;

export type SubscriptionsState =
  | { status: "unknown" }
  | { status: "loading" }
  | { status: "ready"; sets: readonly Subscription[] }
  | { status: "error" };

const UNKNOWN: SubscriptionsState = { status: "unknown" };
let state: SubscriptionsState = UNKNOWN;
const listeners = new Set<() => void>();

function setState(next: SubscriptionsState): void {
  state = next;
  for (const listener of listeners) listener();
}

export const subscriptionsStore = {
  get: (): SubscriptionsState => state,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** Вышли или сменили аккаунт: список прежнего человека забыт. */
  reset(): void {
    setState(UNKNOWN);
  },
};

/** Ответ сервиса {sets: [{set, since}]}; не по формату — undefined. */
export function parseSubscriptions(data: unknown): Subscription[] | undefined {
  const sets = (data as { sets?: unknown } | null)?.sets;
  if (!Array.isArray(sets)) return undefined;
  const out: Subscription[] = [];
  for (const item of sets) {
    const { set, since } = (item ?? {}) as { set?: unknown; since?: unknown };
    if (typeof set !== "string" || typeof since !== "number") return undefined;
    out.push({ set, since });
  }
  return out;
}

/** Загрузить список подписок вошедшего. */
export async function loadSubscriptions(): Promise<void> {
  setState({ status: "loading" });
  const reply = await request(SUBSCRIPTIONS_PATH);
  if (reply.status === 401) {
    setState(UNKNOWN);
    await refreshSession();
    return;
  }
  const sets = reply.ok ? parseSubscriptions(reply.data) : undefined;
  setState(
    sets === undefined ? { status: "error" } : { status: "ready", sets },
  );
}

/**
 * Подписаться или отписаться. Ответ сервиса — подписки после; "" — вышло, иначе код ошибки
 * (TOO_MANY_SUBSCRIPTIONS, NETWORK…).
 */
export async function setSubscribed(set: string, on: boolean): Promise<string> {
  const reply = await request(SUBSCRIPTIONS_PATH, { body: { set, on } });
  if (reply.status === 401) {
    await refreshSession();
    return "UNAUTHORIZED";
  }
  const sets = reply.ok ? parseSubscriptions(reply.data) : undefined;
  if (sets === undefined) return reply.code === "" ? "NETWORK" : reply.code;
  setState({ status: "ready", sets });
  return "";
}

/**
 * Список подписок для кнопки и раздела: вошли, а списка ещё нет — загрузить. На сервере и при гидратации
 * — «неизвестно».
 */
export function useSubscriptions(): SubscriptionsState {
  const current = useSyncExternalStore(
    subscriptionsStore.subscribe,
    subscriptionsStore.get,
    () => UNKNOWN,
  );
  const signedIn = useSyncExternalStore(
    sessionStore.subscribe,
    () => sessionStore.get().status === "signed-in",
    () => false,
  );
  useEffect(() => {
    if (signedIn && subscriptionsStore.get().status === "unknown") {
      void loadSubscriptions();
    }
  }, [signedIn]);
  return current;
}

interface Intent {
  set: string;
  name: string;
  at: number;
}

/** Гость нажал «Subscribe»: запомнить набор до входа. */
export function rememberIntent(set: string, name: string, now = Date.now()) {
  try {
    sessionStorage.setItem(
      INTENT_KEY,
      JSON.stringify({ set, name, at: now } satisfies Intent),
    );
  } catch {
    // Хранилище закрыто: после входа человек нажмёт «Subscribe» сам.
  }
}

/** Отложенная подписка гостя — одна, не старше INTENT_MS; прочитанная забывается. */
export function takeIntent(now = Date.now()): Intent | undefined {
  try {
    const raw = sessionStorage.getItem(INTENT_KEY);
    sessionStorage.removeItem(INTENT_KEY);
    const intent = JSON.parse(raw ?? "null") as Partial<Intent> | null;
    if (
      typeof intent?.set !== "string" ||
      typeof intent.name !== "string" ||
      typeof intent.at !== "number" ||
      now - intent.at > INTENT_MS
    ) {
      return undefined;
    }
    return { set: intent.set, name: intent.name, at: intent.at };
  } catch {
    return undefined;
  }
}

/**
 * Подписки на странице (AccountHost): вошли — выполнить отложенную подписку гостя и сообщить о ней
 * (done: имя набора и код — "" или ошибка); вышли или сменили аккаунт — забыть список.
 */
export function startSubscriptions(
  done: (name: string, code: string) => void,
): () => void {
  let synced: string | undefined;
  const onSession = () => {
    const session = sessionStore.get();
    if (session.status === "signed-in") {
      if (synced === session.user.email) return;
      if (synced !== undefined) subscriptionsStore.reset();
      synced = session.user.email;
      const intent = takeIntent();
      if (intent !== undefined) {
        void setSubscribed(intent.set, true).then((code) =>
          done(intent.name, code),
        );
      }
    } else if (session.status === "guest" && synced !== undefined) {
      synced = undefined;
      subscriptionsStore.reset();
    }
  };
  const unsubscribe = sessionStore.subscribe(onSession);
  onSession();
  return unsubscribe;
}
