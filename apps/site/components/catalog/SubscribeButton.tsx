"use client";

import { Icon } from "@iconavo-ui/react";
import { useState } from "react";
import { openAuth, useAccountsEnabled, useSession } from "../../lib/account";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import {
  rememberIntent,
  setSubscribed,
  useSubscriptions,
} from "../../lib/subscriptions";
import { toastStore } from "../../lib/toast";
import { Soon } from "../shell/Soon";

/**
 * «Subscribe to updates» на странице набора (шаг 3 фазы 5, PR 5б; ADR-0055): гость — окно входа, и после
 * входа подписка оформится сама; вошедший — подписка, после неё «Subscribed» с галочкой; повторный щелчок
 * отписывает — сообщение с «Undo» (решение владельца 30 ноября 2026: состояния нет в макете). В закрытом
 * режиме — «Soon», как раньше.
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
  const enabled = useAccountsEnabled();
  const session = useSession();
  const subscriptions = useSubscriptions();
  const [busy, setBusy] = useState(false);
  if (!enabled) {
    return (
      <Soon lang={lang} className="subscribe">
        <Icon icon="site:add-alert-light" className="pill-icon" />
        <span>{t.setSubscribe}</span>
      </Soon>
    );
  }
  const on =
    session.status === "signed-in" &&
    subscriptions.status === "ready" &&
    subscriptions.sets.some((s) => s.set === set);

  const change = async (next: boolean) => {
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
      type="button"
      className="subscribe"
      aria-pressed={on}
      aria-busy={busy || undefined}
      onClick={(e) => {
        if (busy || session.status === "unknown") return;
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
      />
      <span>{on ? t.setSubscribed : t.setSubscribe}</span>
    </button>
  );
}
