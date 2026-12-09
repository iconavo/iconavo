"use client";

import { Icon } from "@iconavo-ui/react";
import type { MouseEvent } from "react";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { recentSearches, useRecentSearches } from "../../lib/recent-searches";
import type { SearchTopic } from "../../lib/search";
import { Chips, plainClick } from "../catalog/Chips";
import { SeeAll } from "../home/HomeGroups";

/**
 * Пустая страница поиска — до первого запроса (ADR-0040; вариант «Темы» из прототипа, решение владельца
 * 9 декабря 2026: дизайн — как во всём продукте, без упоминания языков). Только элементы сайта:
 * - «Recent» — недавние запросы чипсами фильтров и «Clear» (lib/recent-searches.ts: до восьми, только в
 *   этом браузере); нет недавних — нет и блока;
 * - «Try» — примеры запросов теми же чипсами;
 * - «Browse by topic» — темы карточками наборов главной: название и запрос слева, витрина 3 × 3 справа; на
 *   телефоне — ряд с прокруткой и «See all», как группы главной.
 * Всё — ссылки на поиск (?q=…): со скриптом — без перезагрузки, без него — обычный переход.
 */
export function SearchIdle({
  lang,
  examples,
  topics,
  hrefFor,
  onSearch,
}: {
  lang: Lang;
  examples: readonly string[];
  topics: readonly SearchTopic[];
  /** Адрес поиска по запросу — с открытой панелью, если она открыта. */
  hrefFor: (q: string) => string;
  onSearch: (q: string) => void;
}) {
  const t = DICTIONARIES[lang];
  const recent = useRecentSearches();
  const chip = (q: string) => ({
    key: q,
    label: q,
    href: hrefFor(q),
    current: false,
    onSelect: () => onSearch(q),
  });
  const open = (e: MouseEvent<HTMLAnchorElement>, q: string) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    onSearch(q);
  };
  return (
    <div className="search-idle">
      <div className="search-idle-chips">
        {recent.length > 0 ? (
          <Chips
            label={t.searchRecent}
            chips={recent.map(chip)}
            action={
              <button
                type="button"
                className="chips-clear"
                onClick={() => recentSearches.clear()}
              >
                {t.searchRecentClear}
              </button>
            }
          />
        ) : null}
        <Chips label={t.searchTry} chips={examples.map(chip)} />
      </div>
      <section
        className="set-group search-topics"
        aria-labelledby="search-topics"
      >
        <div className="set-group-head">
          <h2 id="search-topics" className="set-group-title">
            {t.searchTopics}
          </h2>
          <SeeAll lang={lang} group="topics" label={t.searchTopicsAll} />
        </div>
        <div id="group-grid-topics" className="set-grid">
          {topics.map((topic) => {
            const q = topic.query[lang];
            return (
              <a
                key={topic.id}
                href={hrefFor(q)}
                className="set-card"
                data-topic={topic.id}
                onClick={(e) => open(e, q)}
              >
                <div className="set-card-info">
                  <h3 className="set-card-title">{topic.title[lang]}</h3>
                  <p className="set-card-meta">
                    {t.searchTopicQuery.replace("{q}", q)}
                  </p>
                </div>
                <div className="set-card-samples" aria-hidden="true">
                  {topic.icons.map((name) => (
                    <Icon key={name} icon={name} className="set-card-icon" />
                  ))}
                </div>
              </a>
            );
          })}
        </div>
      </section>
    </div>
  );
}
