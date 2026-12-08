"use client";

import { Icon } from "@iconavo-ui/react";
import { useAccountsEnabled } from "../../lib/account";
import { DICTIONARIES, href, type Lang } from "../../lib/i18n";
import { usePagePath } from "../../lib/page-path";
import { PageLink } from "../PageLink";
import { Soon } from "./Soon";

/** Разделы, где «Icon Sets» не текущий: документация, лента, лицензии, подписки, кабинет, условия. */
const OTHER_SECTIONS = [
  "/docs",
  "/changelog",
  "/licenses",
  "/subscribed",
  "/account",
  "/unsubscribe",
  "/privacy",
  "/terms",
];

/**
 * Разделы боковой панели по макету: Icon Sets, Subscribed, Docs, Tools, Github. Subscribed — раздел
 * подписок (PR 5б), пока аккаунты в закрытом режиме — «Soon», как инструменты. Текущий раздел — по адресу
 * страницы: клиентский компонент, потому что общая раскладка при переходах не пересобирается.
 */
export function SidebarNav({ lang }: { lang: Lang }) {
  const t = DICTIONARIES[lang];
  const pathname = usePagePath();
  const inSection = (path: string) => {
    const base = href(lang, path);
    return pathname === base || pathname.startsWith(`${base}/`);
  };
  const docs = pathname === "/docs" || pathname.startsWith("/docs/");
  const iconSets = !docs && !OTHER_SECTIONS.some(inSection);
  const accounts = useAccountsEnabled();
  return (
    <nav aria-label={t.mainNav} className="sidebar-nav">
      <ul>
        <li>
          <PageLink
            lang={lang}
            path="/"
            className="sidebar-item"
            aria-current={iconSets ? "page" : undefined}
          >
            <Icon
              icon="material-symbols:home"
              className="sidebar-item-icon"
              data-live="grow"
            />
            <span className="sidebar-label">{t.navIconSets}</span>
          </PageLink>
        </li>
        <li>
          {accounts ? (
            <PageLink
              lang={lang}
              path="/subscribed"
              className="sidebar-item"
              aria-current={inSection("/subscribed") ? "page" : undefined}
            >
              <Icon
                icon="site:add-alert-light"
                className="sidebar-item-icon"
                data-live="grow"
              />
              <span className="sidebar-label">{t.navSubscribed}</span>
            </PageLink>
          ) : (
            <Soon lang={lang} className="sidebar-item">
              <Icon icon="site:add-alert-light" className="sidebar-item-icon" />
              <span className="sidebar-label">{t.navSubscribed}</span>
            </Soon>
          )}
        </li>
        <li>
          <PageLink
            lang={lang}
            path="/docs"
            className="sidebar-item"
            aria-current={docs ? "page" : undefined}
          >
            <Icon
              icon="material-symbols:auto-stories"
              className="sidebar-item-icon"
              data-live="grow"
            />
            <span className="sidebar-label">{t.docs}</span>
          </PageLink>
        </li>
        <li>
          <Soon lang={lang} className="sidebar-item">
            <Icon
              icon="material-symbols:handyman"
              className="sidebar-item-icon"
            />
            <span className="sidebar-label">{t.navTools}</span>
          </Soon>
        </li>
        <li>
          {/* Сторонний сайт — в новой вкладке, значок справа это и говорит (решение владельца 8 декабря 2026). */}
          <a
            href="https://github.com/iconavo/iconavo"
            className="sidebar-item"
            target="_blank"
            rel="noopener"
          >
            <Icon
              icon="site:github"
              className="sidebar-item-icon"
              data-live="grow"
            />
            <span className="sidebar-label">
              GitHub<span className="sr-only">{t.menuNewTab}</span>
            </span>
            <Icon
              icon="material-symbols:open-in-new"
              className="sidebar-external"
              data-live="out"
            />
          </a>
        </li>
      </ul>
    </nav>
  );
}
