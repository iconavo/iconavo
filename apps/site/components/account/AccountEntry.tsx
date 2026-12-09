"use client";

import { openAuth, useSession, wasSignedIn } from "../../lib/account";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { AccountMenu } from "./AccountMenu";
import { LOG_IN_BUTTON_ID } from "./ids";
import { preloadAuthDialog } from "./load";

/**
 * Аккаунт в верхней полосе (кадры «Log In / Start Point» и «Log In / Logged In»): гостю — «Log In»,
 * вошедшему — аватар с меню. Пока сайт не узнал, кто вошёл (на сервере, при гидратации и до ответа сервиса),
 * разметка одна — пустой круг аватара и «Log In» с пометкой data-pending; стили показывают круг тем, у кого
 * скрипт в <head> поставил отметку «здесь входили», и «Log In» — остальным: у вошедшего она не мелькает.
 */
export function AccountEntry({ lang }: { lang: Lang }) {
  const t = DICTIONARIES[lang];
  const session = useSession();
  if (session.status === "signed-in") {
    return <AccountMenu lang={lang} user={session.user} />;
  }
  const pending = session.status === "unknown";
  return (
    <>
      {pending ? (
        <span className="topbar-account account-pending" aria-hidden="true">
          <span className="top-circle account-avatar" />
        </span>
      ) : null}
      <button
        type="button"
        id={LOG_IN_BUTTON_ID}
        className="account-log-in"
        data-pending={pending ? "session" : undefined}
        aria-haspopup="dialog"
        onPointerEnter={preloadAuthDialog}
        onFocus={preloadAuthDialog}
        onClick={(e) => {
          if (pending && wasSignedIn()) return;
          openAuth("login", { opener: e.currentTarget });
        }}
      >
        {t.topLogIn}
      </button>
    </>
  );
}
