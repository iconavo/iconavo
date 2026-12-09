"use client";

import { Icon } from "@iconavo-ui/react";
import { useEffect, useRef, useState } from "react";
import { openAuth, useSession } from "../../lib/account";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { playLive } from "../../lib/live-icons";
import {
  rememberIntent,
  setSubscribed,
  useSubscriptions,
} from "../../lib/subscriptions";
import { toastStore } from "../../lib/toast";

/** Подписка поменялась не позже чем через столько после нажатия — это ответ на нажатие: значок «хлопает». */
const POP_WINDOW_MS = 5000;

/**
 * «Subscribe to updates» на странице набора (шаг 3 фазы 5, PR 5б; ADR-0055): гость — окно входа, и после
 * входа подписка оформится сама; вошедший — подписка, после неё «Subscribed» с галочкой; повторный щелчок
 * отписывает — сообщение с «Undo» (решение владельца 30 ноября 2026: состояния нет в макете). Пока неизвестно,
 * подписан ли человек, — пустая кнопка (data-pending), а не «Subscribe».
 */
export function SubscribeButton({
  lang,
  set,
  name,
}: {
  lang: Lang;
  set: string;
  name: string;
}) {
  const t = DICTIONARIES[lang];
  const session = useSession();
  const subscriptions = useSubscriptions();
  const [busy, setBusy] = useState(false);
  const on =
    session.status === "signed-in" &&
    subscriptions.status === "ready" &&
    subscriptions.sets.some((s) => s.set === set);
  // Пока неизвестно, подписан ли человек, кнопка пустая, а не «Subscribe», которая сменится на «Subscribed»:
  // session — сайт ещё не узнал, кто вошёл (пустая только у того, кто здесь входил, — по отметке у <html>),
  // list — вошёл, список подписок ещё грузится.
  const pending =
    session.status === "unknown"
      ? "session"
      : session.status === "signed-in" &&
          (subscriptions.status === "unknown" ||
            subscriptions.status === "loading")
        ? "list"
        : undefined;
  // Подписка поменялась после нажатия (или «Undo») — колокольчик «хлопает» в галочку и обратно (ADR-0038,
  // живые иконки). Значок меняется по ответу сервиса, а не в самом нажатии; при загрузке и входе — без хлопка.
  const button = useRef<HTMLButtonElement>(null);
  const pressedAt = useRef(Number.NEGATIVE_INFINITY);
  const shown = useRef(on);
  useEffect(() => {
    if (shown.current === on) return;
    shown.current = on;
    if (performance.now() - pressedAt.current < POP_WINDOW_MS) {
      playLive(button.current, "pop");
    }
  }, [on]);
  const change = async (next: boolean) => {
    pressedAt.current = performance.now();
    setBusy(true);
    const code = await setSubscribed(set, next);
    setBusy(false);
    if (code === "UNAUTHORIZED") return;
    if (code !== "") {
      toastStore.show(
        code === "TOO_MANY_SUBSCRIPTIONS"
          ? t.subscribeTooMany
          : t.subscribeError,
      );
      return;
    }
    if (!next) {
      toastStore.show(
        t.unsubscribeToast.replace("{set}", () => name),
        {
          label: t.undo,
          run: () => void change(true),
        },
      );
    }
  };

  return (
    <button
      ref={button}
      type="button"
      className="subscribe"
      data-pending={pending}
      aria-pressed={on}
      aria-busy={busy || undefined}
      onClick={(e) => {
        if (busy || pending !== undefined) return;
        if (session.status !== "signed-in") {
          rememberIntent(set, name);
          openAuth("login", { opener: e.currentTarget });
          return;
        }
        void change(!on);
      }}
    >
      <Icon
        icon={on ? "material-symbols:check" : "site:add-alert-light"}
        className="pill-icon"
        data-live={on ? "done" : "bell"}
      />
      <span>{on ? t.setSubscribed : t.setSubscribe}</span>
    </button>
  );
}
