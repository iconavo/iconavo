import { IconavoProvider } from "@iconavo-ui/react";
import { getSets, orderSets, panelSet } from "../../lib/catalog";
import { sidebarGroups } from "../../lib/catalog-view";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { loadPageIcons } from "../../lib/icons";
import { SEARCH_EXAMPLES, SEARCH_TOPICS } from "../../lib/search";
import { SearchResults } from "../search/SearchResults";

/**
 * Страница поиска /search (шаг 3 фазы 4, ADR-0040): поле — в общей раскладке с главной (SearchHero),
 * фильтры — во вкладках левой панели (SidebarTabs) и в шторке на телефоне, здесь — выдача. Наборы и лицензии для фильтров — из каталога при сборке, сам поиск — в
 * браузере: страница статическая и не индексируется никогда (ADR-0039). До запроса — недавние запросы,
 * примеры и темы (SearchIdle); иконки витрин тем — в серверном HTML.
 */
export async function SearchPage({ lang }: { lang: Lang }) {
  const t = DICTIONARIES[lang];
  const sets = await getSets();
  const ids = orderSets(Object.keys(sets));
  const options = ids.flatMap((id) => {
    const info = sets[id];
    return info === undefined ? [] : [{ id, title: info.name }];
  });
  const licenses = [
    ...new Set(ids.flatMap((id) => sets[id]?.license.spdx ?? [])),
  ].sort((a, b) => a.localeCompare(b, "en"));
  const icons = await loadPageIcons(SEARCH_TOPICS.flatMap((t) => t.icons));
  return (
    <>
      <noscript>
        <p>{t.searchNoScript}</p>
      </noscript>
      <IconavoProvider icons={icons}>
        <SearchResults
          lang={lang}
          sets={options}
          licenses={licenses}
          groups={sidebarGroups(lang, sets)}
          examples={SEARCH_EXAMPLES[lang]}
          topics={SEARCH_TOPICS}
          panelSets={Object.fromEntries(
            ids.flatMap((id) => {
              const info = sets[id];
              return info === undefined ? [] : [[id, panelSet(info)]];
            }),
          )}
        />
      </IconavoProvider>
    </>
  );
}
