"use client";

import { Icon } from "@iconavo-ui/react";
import { openAuth, useSession, wasSignedIn } from "../../lib/account";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { MENU_BUTTON_ID, menuStore } from "../../lib/menu";
import { PageLink } from "../PageLink";
import { Avatar } from "./AccountMenu";
import { preloadAuthDialog } from "./load";

/**
 * Блок «Account» внизу боковой панели (компонент Plan Summary макета). Гостю — «Log In to Your Account»:
 * открывает окно входа. Вошедшему — ссылка в кабинет с аватаром и именем или почтой, без «Manage»: тарифов до фазы 8
 * нет (решение владельца 27 ноября 2026). Пока сайт не узнал, кто вошёл, — разметка гостя с пометкой
 * data-pending: у того, кто здесь входил, стили прячут «Log In…» и значок (остаётся пустой круг). Разметка —
 * та же, что у тарифа: сворачивание панели оставляет только значок.
 */
export function PlanBlock({ lang }: { lang: Lang }) {
  const t = DICTIONARIES[lang];
  const session = useSession();
  if (session.status === "signed-in") {
    const { user } = session;
    const name = user.name || user.email;
    return (
      <PageLink
        lang={lang}
        path="/account"
        className="sidebar-plan-button account-plan"
        aria-label={`${t.menuMyAccount}. ${t.planLoggedInAs} ${name}`}
      >
        <span className="sidebar-plan-info">
          <span className="sidebar-plan-label">{t.planLoggedInAs}</span>
          <span className="sidebar-plan-tier">
            <Avatar user={user} className="account-plan-avatar" />
            <span className="sidebar-label account-plan-name">{name}</span>
          </span>
        </span>
      </PageLink>
    );
  }
  const pending = session.status === "unknown";
  return (
    <button
      type="button"
      className="sidebar-plan-button account-plan"
      data-pending={pending ? "session" : undefined}
      aria-haspopup="dialog"
      onPointerEnter={preloadAuthDialog}
      onFocus={preloadAuthDialog}
      onClick={(e) => {
        if (pending && wasSignedIn()) return;
        const opener = menuStore.get()
          ? (document.getElementById(MENU_BUTTON_ID) ?? e.currentTarget)
          : e.currentTarget;
        openAuth("login", { opener });
      }}
    >
      <span className="sidebar-plan-info">
        <span className="sidebar-plan-label">{t.planLabel}</span>
        <span className="sidebar-plan-tier">
          <span className="account-plan-avatar">
            <Icon icon="material-symbols:account-circle" />
          </span>
          <span className="sidebar-label">{t.planLogIn}</span>
        </span>
      </span>
    </button>
  );
}
