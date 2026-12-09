import { Icon } from "@iconavo-ui/react";
import { getSets } from "../../lib/catalog";
import { countOf, ICON_FORMS, SET_FORMS } from "../../lib/format";
import { DICTIONARIES, type Lang } from "../../lib/i18n";

/**
 * Строка сведений шапки страницы поиска — как у «Наборов» (решение владельца 9 декабря 2026): иконок и
 * наборов в каталоге и как ищет поиск — по имени или по смыслу, без упоминания языков. Серверная разметка:
 * числа — из каталога при сборке; поле поиска (SearchHero) показывает строку только на /search.
 */
export async function SearchMeta({ lang }: { lang: Lang }) {
  const t = DICTIONARIES[lang];
  const sets = Object.values(await getSets());
  const total = sets.reduce((sum, s) => sum + s.total, 0);
  return (
    <ul className="set-meta">
      <li>
        <Icon icon="site:set-count" className="set-meta-icon" />
        <span>{countOf(lang, total, ICON_FORMS[lang])}</span>
      </li>
      <li>
        <span>{countOf(lang, sets.length, SET_FORMS[lang])}</span>
      </li>
      <li>
        <span>{t.searchHow}</span>
      </li>
    </ul>
  );
}
