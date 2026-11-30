"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ACCOUNT } from "../../lib/account";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { tokenFromHash, unsubscribe } from "../../lib/unsubscribe";
import { PageLink } from "../PageLink";

type State =
  | "reading"
  | "ready"
  | "busy"
  | "done"
  | "unknown"
  | "missing"
  | "error";

/**
 * Отписка от письма раз в неделю (шаг 3 фазы 5, PR 5в): ключ — из адреса после #, отписка — кнопкой, а не
 * сразу: почтовые сервисы сами открывают ссылки из писем. Вход не нужен; закрытый режим аккаунтов страницу
 * не прячет — письма уже приходят. После кнопки фокус — на итоге.
 */
export function UnsubscribeForm({ lang }: { lang: Lang }) {
  const t = DICTIONARIES[lang];
  const [state, setState] = useState<State>("reading");
  const [token, setToken] = useState<string | undefined>();
  const note = useRef<HTMLDivElement>(null);
  // Ключ — при загрузке и при смене части после #: другая ссылка на ту же страницу её не перезагружает.
  useEffect(() => {
    const read = () => {
      const found = tokenFromHash(window.location.hash);
      setToken(found);
      setState(found === undefined ? "missing" : "ready");
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  // Итог — сразу в DOM и сразу в фокус: экранный диктор читает его, а не пустоту после исчезнувшей кнопки.
  const run = async () => {
    if (token === undefined) return;
    setState("busy");
    const result = await unsubscribe(ACCOUNT, token);
    flushSync(() => setState(result));
    note.current?.focus();
  };
  const settings = (
    <PageLink lang={lang} path="/account" className="cabinet-secondary">
      {t.unsubscribeSettings}
    </PageLink>
  );
  if (state === "reading") {
    return <div className="cabinet-note unsubscribe-note" aria-busy="true" />;
  }
  if (state === "ready" || state === "busy") {
    return (
      <div className="cabinet-note unsubscribe-note" data-state={state}>
        <p>{t.unsubscribeAsk}</p>
        <button
          type="button"
          className="auth-primary cabinet-note-button"
          disabled={state === "busy"}
          onClick={() => void run()}
        >
          {state === "busy" ? t.unsubscribeBusy : t.unsubscribeButton}
        </button>
      </div>
    );
  }
  const text =
    state === "done"
      ? t.unsubscribeDone
      : state === "unknown"
        ? t.unsubscribeUnknown
        : state === "missing"
          ? t.unsubscribeMissing
          : t.unsubscribeError;
  return (
    <div
      ref={note}
      tabIndex={-1}
      className="cabinet-note unsubscribe-note"
      data-state={state}
      role={state === "done" ? "status" : "alert"}
    >
      <p>{text}</p>
      {state === "error" ? (
        <button
          type="button"
          className="auth-primary cabinet-note-button"
          onClick={() => void run()}
        >
          {t.accountRetry}
        </button>
      ) : (
        settings
      )}
    </div>
  );
}
