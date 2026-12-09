// Числа, даты и формы слов на языке страницы. Считаются на сервере при сборке, время — по UTC: вывод
// одинаков на любой машине. В клиентские компоненты попадают готовые строки — браузер с другой версией
// данных Intl не разойдётся с серверным HTML.

import type { Lang } from "./i18n";

const LOCALES: Record<Lang, string> = { en: "en-US", ru: "ru-RU" };

/** 1998 → «1,998» и «1 998». */
export const formatNumber = (lang: Lang, n: number) =>
  new Intl.NumberFormat(LOCALES[lang]).format(n);

/** Дата выпуска: «October 30, 2026», «30 октября 2026 г.». */
export const formatDate = (lang: Lang, iso: string) =>
  new Intl.DateTimeFormat(LOCALES[lang], {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(iso));

/** Формы слова по числу: en — one/other, ru — one/few/many. */
export type Forms = Partial<Record<Intl.LDMLPluralRule, string>> & {
  other: string;
};

/** Число и слово в нужной форме: «1,998 icons», «1 998 иконок». */
export function countOf(lang: Lang, n: number, forms: Forms): string {
  const rule = new Intl.PluralRules(LOCALES[lang]).select(n);
  return `${formatNumber(lang, n)} ${forms[rule] ?? forms.other}`;
}

/** Слово «иконка» по языку. */
export const ICON_FORMS: Record<Lang, Forms> = {
  en: { one: "icon", other: "icons" },
  ru: { one: "иконка", few: "иконки", many: "иконок", other: "иконки" },
};

/** Слово «набор» по языку: «(3 sets)» у группы наборов на главной. */
export const SET_FORMS: Record<Lang, Forms> = {
  en: { one: "set", other: "sets" },
  ru: { one: "набор", few: "набора", many: "наборов", other: "набора" },
};

/** Слово «выпуск» по языку: строка сведений ленты «Что нового». */
export const RELEASE_FORMS: Record<Lang, Forms> = {
  en: { one: "release", other: "releases" },
  ru: { one: "выпуск", few: "выпуска", many: "выпусков", other: "выпуска" },
};

/** «из 5 наборов» — подзаголовок главной: у русского — родительный падеж. */
export const FAMILY_FORMS: Record<Lang, Forms> = {
  en: { one: "open-source family", other: "open-source families" },
  ru: { one: "открытого набора", other: "открытых наборов" },
};

/** «из 36 782 иконок» — у русского после «из» родительный падеж. */
const ICON_GENITIVE: Forms = { one: "иконки", other: "иконок" };

/** До десяти наборов по-русски — словом, как в утверждённом тексте: «пяти открытых наборов». */
const RU_GENITIVE_WORDS = [
  "",
  "одного",
  "двух",
  "трёх",
  "четырёх",
  "пяти",
  "шести",
  "семи",
  "восьми",
  "девяти",
  "десяти",
];

/**
 * Подзаголовок главной (решение владельца 30 ноября 2026, проверка бренда Google): что такое Iconavo — с
 * названием и настоящими числами каталога.
 */
export function homeSubtitle(
  lang: Lang,
  template: string,
  icons: number,
  sets: number,
): string {
  const ruSets = () => {
    const rule = new Intl.PluralRules(LOCALES.ru).select(sets);
    const word = RU_GENITIVE_WORDS[sets] ?? formatNumber("ru", sets);
    return `${word} ${FAMILY_FORMS.ru[rule === "one" ? "one" : "other"]}`;
  };
  const ruIcons = () => {
    const rule = new Intl.PluralRules(LOCALES.ru).select(icons);
    return `${formatNumber("ru", icons)} ${ICON_GENITIVE[rule === "one" ? "one" : "other"]}`;
  };
  return template
    .replace(
      "{icons}",
      lang === "ru" ? ruIcons() : countOf(lang, icons, ICON_FORMS[lang]),
    )
    .replace(
      "{families}",
      lang === "ru" ? ruSets() : countOf(lang, sets, FAMILY_FORMS[lang]),
    );
}
