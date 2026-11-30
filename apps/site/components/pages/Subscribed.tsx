import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { PAGE_PANEL_ID } from "../../lib/panel-layout";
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
      <header className="subscribed-head">
        <h1 className="subscribed-title">{t.subscribedTitle}</h1>
        <p className="subscribed-lead">{t.subscribedLead}</p>
      </header>
      <SubscribedFeed lang={lang} />
      {/* Место панели иконки во всю высоту страницы (lib/panel-layout.ts). */}
      <div id={PAGE_PANEL_ID} className="page-panel" />
    </main>
  );
}
