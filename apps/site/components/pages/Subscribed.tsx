import { Icon } from "@iconavo-ui/react";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { PAGE_PANEL_ID } from "../../lib/panel-layout";
import { Crumbs } from "../Crumbs";
import { PageLink } from "../PageLink";
import { SubscribedFeed } from "../subscribed/SubscribedFeed";

/**
 * Раздел Subscribed (шаг 3 фазы 5, PR 5б; ADR-0055; макет «Подписки (Subscribed)»): лента выпусков наборов,
 * на которые подписан человек. Страница статическая и всегда скрыта от поисковиков; подписки и выпуски
 * приходят в браузере (SubscribedFeed). Панель иконки — во всю высоту страницы, как у страницы набора.
 */
export function SubscribedPage({ lang }: { lang: Lang }) {
  const t = DICTIONARIES[lang];
  return (
    <main id="content" className="page subscribed-page">
      <header className="set-head">
        <div className="set-head-title">
          <Crumbs
            lang={lang}
            items={[{ path: "/", label: t.navIconSets }]}
            current={t.subscribedTitle}
          />
          <PageLink lang={lang} path="/" className="set-back">
            <Icon
              icon="material-symbols:keyboard-arrow-left"
              className="pill-chevron"
              data-live="left"
            />
            {t.navIconSets}
          </PageLink>
          <h1 className="set-title">{t.subscribedTitle}</h1>
        </div>
      </header>
      <div className="set-body subscribed-body">
        <p className="page-note">{t.subscribedLead}</p>
        <SubscribedFeed lang={lang} />
      </div>
      {/* Место панели иконки во всю высоту страницы (lib/panel-layout.ts). */}
      <div id={PAGE_PANEL_ID} className="page-panel" />
    </main>
  );
}
