import { Icon } from "@iconavo-ui/react";
import {
  getReleases,
  getSets,
  orderSets,
  type PanelSet,
  panelSet,
} from "../../lib/catalog";
import {
  countOf,
  formatDate,
  RELEASE_FORMS,
  SET_FORMS,
} from "../../lib/format";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { loadPageIcons } from "../../lib/icons";
import { PAGE_PANEL_ID } from "../../lib/panel-layout";
import {
  FEED_PAGE,
  newsOf,
  PREVIEW_GUESS_COLUMNS,
  previewFit,
} from "../../lib/updates";
import { Crumbs } from "../Crumbs";
import { NewsFeed } from "../catalog/NewsFeed";
import { PageIcons } from "../PageIcons";
import { PageLink } from "../PageLink";

/**
 * Лента «Что нового» /changelog (ADR-0018, ADR-0037) в стиле сайта (решение владельца 8 декабря 2026): шапка —
 * как у списка наборов (крошки «Icon Sets / What’s new», заголовок, строка сведений — выпусков и наборов в
 * ленте, последний выпуск, лицензии; линия), ниже — серая подпись о том, что имена не пропадают, фильтр по
 * набору чипсами и карточки выпусков раздела Subscribed (NewsFeed). Выпуски — из /changelog edge API, свежие
 * сверху. Смены лицензии в ленте нет (решение владельца 30 октября 2026): её текущий текст — на /licenses.
 * Иконки превью первых FEED_PAGE карточек — ровно те, что карточка показывает до замера ширины
 * (PREVIEW_GUESS_COLUMNS), — в серверном HTML; остальные догружает ядро, когда карточки показаны. Те же
 * данные получает панель иконки (PageIcons, 9 декабря 2026): рисунок, код и толщина линии — сразу, без
 * запроса, как на странице набора; сведения о наборах (panelSet) — тоже от страницы, без /collections.
 * Место панели иконки — как у страницы набора (#page-panel).
 */
export async function Changelog({ lang }: { lang: Lang }) {
  const t = DICTIONARIES[lang];
  const sets = await getSets();
  const releases = await getReleases();
  const updates = newsOf(releases);
  const icons = await loadPageIcons(
    updates
      .slice(0, FEED_PAGE)
      .flatMap((u) =>
        u.added
          .slice(0, previewFit(u.added.length, PREVIEW_GUESS_COLUMNS).shown)
          .map((name) => `${u.set}:${name}`),
      ),
  );
  const ids = orderSets(Object.keys(sets));
  // Сведения о наборах для панели иконки и её прогрева — как у страницы набора: без них панель спросила бы
  // /collections сама (9 декабря 2026).
  const panelSets: Record<string, PanelSet> = Object.fromEntries(
    Object.entries(sets).map(([id, info]) => [id, panelSet(info)]),
  );
  const latest = updates.at(0);
  return (
    <main id="content" className="page news-page">
      <header className="set-head">
        <div className="set-head-title">
          <Crumbs
            lang={lang}
            items={[{ path: "/", label: t.navIconSets }]}
            current={t.newsTitle}
          />
          <PageLink lang={lang} path="/" className="set-back">
            <Icon
              icon="material-symbols:keyboard-arrow-left"
              className="pill-chevron"
              data-live="left"
            />
            {t.navIconSets}
          </PageLink>
          <h1 className="set-title">{t.newsTitle}</h1>
        </div>
        <ul className="set-meta">
          <li>
            <span>{countOf(lang, updates.length, RELEASE_FORMS[lang])}</span>
          </li>
          <li>
            <span>{countOf(lang, ids.length, SET_FORMS[lang])}</span>
          </li>
          {latest === undefined ? null : (
            <li>
              <span className="set-meta-label">{t.setLatest}:</span>
              <time dateTime={latest.date}>
                {formatDate(lang, latest.date)}
              </time>
            </li>
          )}
          <li>
            <PageLink lang={lang} path="/licenses">
              {t.licensesTitle}
            </PageLink>
          </li>
        </ul>
      </header>
      <div className="set-body">
        <p className="page-note">{t.newsLead}</p>
        <PageIcons icons={icons}>
          <NewsFeed
            lang={lang}
            updates={updates}
            sets={ids.map((id) => ({ id, name: sets[id]?.name ?? id }))}
            panelSets={panelSets}
          />
        </PageIcons>
      </div>
      {/* Место панели иконки во всю высоту страницы (lib/panel-layout.ts). */}
      <div id={PAGE_PANEL_ID} className="page-panel" />
    </main>
  );
}
