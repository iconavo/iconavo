// Письмо раз в неделю (шаг 3 фазы 5, PR 5в; ADR-0055): только текст со ссылками (решение владельца
// 30 ноября 2026), на языке человека. Внизу — ссылка отписки на страницу сайта (там кнопка: почтовые
// сервисы сами открывают ссылки из писем) и заголовки List-Unsubscribe для кнопки почты «Отписаться» в один
// щелчок (RFC 8058): она выключает только это письмо, подписки на наборы остаются.

import { DIGEST, type Locale, MAIL_FROM } from "./config.js";
import type { MailMessage } from "./env.js";
import { UNSUBSCRIBE_PATH } from "./unsubscribe.js";

/** Набор в письме: его выпуски за неделю одним блоком. */
export interface DigestSet {
  set: string;
  name: string;
  /** Выпусков за неделю. */
  releases: number;
  /** Новые и вернувшиеся иконки: сначала из свежих выпусков, без повторов. */
  added: string[];
  changed: number;
  renamed: number;
  removed: number;
}

export interface DigestInput {
  to: string;
  locale: Locale;
  /** Неделя выпусков: понедельник 00:00 UTC и следующий понедельник. */
  week: { from: number; to: number };
  sets: readonly DigestSet[];
  /** Сайт — ссылки в письме. */
  site: string;
  /** Сервис аккаунтов — адрес отписки в один щелчок. */
  service: string;
  /** Ключ отписки человека. */
  token: string;
}

interface Forms {
  one: string;
  few: string;
  many: string;
}

const RULES: Record<Locale, Intl.PluralRules> = {
  en: new Intl.PluralRules("en"),
  ru: new Intl.PluralRules("ru"),
};

/** Форма слова для числа: «1 update», «2 updates»; «1 обновление», «2 обновления», «5 обновлений». */
const plural = (locale: Locale, n: number, forms: Forms): string => {
  const rule = RULES[locale].select(n);
  return rule === "one" ? forms.one : rule === "few" ? forms.few : forms.many;
};

const MONTHS: Record<Locale, readonly string[]> = {
  en: [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ],
  ru: [
    "января",
    "февраля",
    "марта",
    "апреля",
    "мая",
    "июня",
    "июля",
    "августа",
    "сентября",
    "октября",
    "ноября",
    "декабря",
  ],
};

/** Неделя словами: «23–29 November», «30 November – 6 December»; «23–29 ноября». */
export function weekRange(
  locale: Locale,
  week: { from: number; to: number },
): string {
  const first = new Date(week.from);
  const last = new Date(week.to - 86_400_000);
  const month = (d: Date) => MONTHS[locale][d.getUTCMonth()] ?? "";
  return first.getUTCMonth() === last.getUTCMonth()
    ? `${first.getUTCDate()}–${last.getUTCDate()} ${month(last)}`
    : `${first.getUTCDate()} ${month(first)} – ${last.getUTCDate()} ${month(last)}`;
}

interface Texts {
  newIcons(n: number): string;
  subjectNew(icons: string, sets: string): string;
  subjectUpdates(sets: string): string;
  setsPhrase(names: readonly string[]): string;
  intro(range: string): string;
  updates(n: number): string;
  added(n: number): string;
  more(n: number): string;
  changed: string;
  renamed: string;
  removed: string;
  all: string;
  why: string;
  stop: string;
  settings: string;
}

const TEXTS: Record<Locale, Texts> = {
  en: {
    newIcons: (n) => `${n} new ${n === 1 ? "icon" : "icons"}`,
    subjectNew: (icons, sets) => `Iconavo: ${icons} in ${sets}`,
    subjectUpdates: (sets) => `Iconavo: updates in ${sets}`,
    setsPhrase: (names) =>
      names.length <= 2
        ? names.join(" and ")
        : `${names[0]}, ${names[1]} and ${names.length - 2} more ${names.length === 3 ? "set" : "sets"}`,
    intro: (range) => `Updates in the icon sets you follow, ${range}.`,
    updates: (n) => `${n} ${n === 1 ? "update" : "updates"}`,
    added: (n) => `New icons (${n})`,
    more: (n) => `and ${n} more`,
    changed: "Changed",
    renamed: "Renamed",
    removed: "Removed",
    all: "All updates",
    why: "You get this email because you follow icon sets on Iconavo.",
    stop: "Stop these weekly emails",
    settings: "Email settings",
  },
  ru: {
    newIcons: (n) =>
      `${n} ${plural("ru", n, { one: "новая иконка", few: "новые иконки", many: "новых иконок" })}`,
    subjectNew: (icons, sets) => `Iconavo: ${icons} в ${sets}`,
    subjectUpdates: (sets) => `Iconavo: обновления в ${sets}`,
    setsPhrase: (names) =>
      names.length <= 2
        ? names.join(" и ")
        : `${names[0]}, ${names[1]} и ещё ${names.length - 2} ${plural("ru", names.length - 2, { one: "набор", few: "набора", many: "наборов" })}`,
    intro: (range) => `Обновления наборов, на которые вы подписаны, ${range}.`,
    updates: (n) =>
      `${n} ${plural("ru", n, { one: "обновление", few: "обновления", many: "обновлений" })}`,
    added: (n) => `Новые иконки (${n})`,
    more: (n) => `и ещё ${n}`,
    changed: "Изменены",
    renamed: "Переименованы",
    removed: "Удалены",
    all: "Все обновления",
    why: "Это письмо приходит, потому что вы подписаны на наборы иконок в Iconavo.",
    stop: "Больше не присылать",
    settings: "Настройки писем",
  },
};

/** Адреса сайта на языке письма. */
const pageOf = (site: string, locale: Locale, path: string): string =>
  `${site}${locale === "ru" ? "/ru" : ""}${path}`;

/** Адрес отписки в один щелчок: его зовёт кнопка почты, а открытый в браузере — ведёт на страницу сайта. */
export const oneClickUrl = (
  service: string,
  token: string,
  locale: Locale,
): string => `${service}${UNSUBSCRIBE_PATH}?token=${token}&lang=${locale}`;

/** Письмо недели: тема, текст, заголовки отписки. */
export function digestMail(input: DigestInput): MailMessage {
  const t = TEXTS[input.locale];
  const page = (path: string) => pageOf(input.site, input.locale, path);
  const total = input.sets.reduce((n, s) => n + s.added.length, 0);
  const phrase = t.setsPhrase(input.sets.map((s) => s.name));
  const lines = [t.intro(weekRange(input.locale, input.week)), ""];
  for (const s of input.sets) {
    lines.push(`${s.name} — ${t.updates(s.releases)}`);
    if (s.added.length > 0) {
      const shown = s.added.slice(0, DIGEST.names);
      const rest = s.added.length - shown.length;
      lines.push(
        `${t.added(s.added.length)}: ${shown.join(", ")}${rest > 0 ? ` ${t.more(rest)}` : ""}`,
      );
    }
    const counts = [
      [t.changed, s.changed],
      [t.renamed, s.renamed],
      [t.removed, s.removed],
    ] as const;
    const stats = counts.filter(([, n]) => n > 0).map(([l, n]) => `${l}: ${n}`);
    if (stats.length > 0) lines.push(stats.join(" · "));
    lines.push(page(`/subscribed?set=${s.set}`), "");
  }
  lines.push(
    `${t.all}: ${page("/subscribed")}`,
    "",
    "—",
    t.why,
    `${t.stop}: ${page(`/unsubscribe#t=${input.token}`)}`,
    `${t.settings}: ${page("/account")}`,
    "",
  );
  return {
    from: { ...MAIL_FROM },
    to: input.to,
    subject:
      total > 0
        ? t.subjectNew(t.newIcons(total), phrase)
        : t.subjectUpdates(phrase),
    text: lines.join("\n"),
    headers: {
      "List-Unsubscribe": `<${oneClickUrl(input.service, input.token, input.locale)}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}
