// Поиск на сайте (шаг 3 фазы 4, ADR-0040): чистые части — состояние страницы из адреса и обратно, адрес
// edge API, разбор ответа, номера страниц, ожидание после 429. Ищет браузер, а не сервер сайта: страница
// поиска статическая, и лимит 60 поисков в минуту считается по адресу человека (ADR-0049). Проверяются
// тестами без сети; состояние и запросы — в components/search/SearchResults.tsx.

import { isStyle, STYLES, type Style } from "@iconavo-ui/search";
import type { Dictionary } from "./i18n";

export { isStyle, STYLES, type Style };

/**
 * Карточек на странице по умолчанию (ADR-0040). На сайте страница — целые ряды сетки, ближе всего к 96
 * (pageSizeFor, редизайн страницы поиска): размер приходит от числа колонок. Всего — не дальше 1000-й
 * карточки: так отвечает API (ADR-0049).
 */
export const SEARCH_PAGE_SIZE = 96;
export const SEARCH_MAX_RESULTS = 1000;

/** Последняя страница при этом размере: дальше 1000-й карточки API не отдаёт. */
export const maxPage = (size = SEARCH_PAGE_SIZE) =>
  Math.ceil(SEARCH_MAX_RESULTS / size);

/**
 * Самая мелкая страница выдачи целыми рядами: 48 на странице (меньшее из настроек сетки, ADR-0054) при
 * 20 колонках — 40 карточек; сверяет lib/search.test.ts по лестнице колонок.
 */
export const SEARCH_MIN_PAGE_SIZE = 40;

/**
 * Номер страницы из адреса принимается до этого: у самой мелкой страницы последняя — 25-я (раньше — 12-я,
 * и при 48 на странице страницы после 12-й открывали первую; ревизия фазы 5, С-8). Дальше нужного размера
 * окно пустое, и выдача скажет «больше нет».
 */
export const SEARCH_MAX_PAGE = maxPage(SEARCH_MIN_PAGE_SIZE);

/** Пауза в наборе перед запросом (ADR-0040). */
export const TYPING_PAUSE_MS = 150;

/** Место временных индикаторов в поле поиска общей раскладки. */
export const SEARCH_FIELD_STATUS_ID = "search-field-status";

/** Место счётчика карточек в мобильной строке фильтров и настроек. */
export const SEARCH_PAGE_COUNT_ID = "search-page-count";

/**
 * Повторы неполной выдачи (semantic: pending): полная досчитывается в фоне за 1–2 с и ложится в кэш
 * дата-центра. Повторов не больше трёх: каждый, пока полной нет, считается в лимит 60 в минуту.
 */
export const REPEAT_DELAYS_MS = [1200, 1500, 2500] as const;

/** Ожидание после 429, если API не назвал своё (Retry-After), и его пределы. */
export const RETRY_AFTER_DEFAULT_S = 60;
const RETRY_AFTER_MAX_S = 600;

/** Длина запроса — как у API (QUERY_MAX_LENGTH). */
export const QUERY_MAX_LENGTH = 100;

/**
 * Примеры запросов до ввода (чипсы «Try» пустой страницы поиска, решение владельца 9 декабря 2026): имена и
 * фразы — поиск понимает и то и другое; на языке страницы, без упоминания других языков.
 */
export const SEARCH_EXAMPLES: Record<"en" | "ru", string[]> = {
  en: [
    "house",
    "arrow right",
    "save changes",
    "dark mode",
    "send a message",
    "delivery",
  ],
  ru: [
    "дом",
    "стрелка вправо",
    "сохранить изменения",
    "ночной режим",
    "отправить сообщение",
    "доставка",
  ],
};

/** Тема пустой страницы поиска: название и запрос на языках сайта, витрина 3 × 3 — полные имена иконок. */
export interface SearchTopic {
  id: string;
  title: Record<"en" | "ru", string>;
  query: Record<"en" | "ru", string>;
  icons: readonly string[];
}

/**
 * Темы пустой страницы поиска (вариант «Темы», решение владельца 9 декабря 2026): карточки как у наборов на
 * главной — название и запрос слева, витрина 3 × 3 справа; щелчок — поиск по запросу темы во всех наборах.
 * Витрины — Lucide, у эмодзи — цветные Fluent Emoji Flat; иконки — в серверном HTML (SearchPage), имена
 * проверяет тест: все есть в data/.
 */
export const SEARCH_TOPICS: readonly SearchTopic[] = [
  {
    id: "arrows",
    title: { en: "Arrows", ru: "Стрелки" },
    query: { en: "arrow", ru: "стрелка" },
    icons: [
      "arrow-right",
      "arrow-up-right",
      "chevron-down",
      "corner-down-left",
      "move",
      "navigation",
      "undo-2",
      "refresh-cw",
      "arrow-down-to-line",
    ],
  },
  {
    id: "files",
    title: { en: "Files", ru: "Файлы" },
    query: { en: "file", ru: "файл" },
    icons: [
      "file",
      "file-text",
      "folder",
      "folder-open",
      "clipboard",
      "paperclip",
      "file-image",
      "archive",
      "file-plus",
    ],
  },
  {
    id: "messages",
    title: { en: "Messages", ru: "Сообщения" },
    query: { en: "message", ru: "сообщение" },
    icons: [
      "mail",
      "message-circle",
      "send",
      "phone",
      "bell",
      "at-sign",
      "inbox",
      "message-square-text",
      "megaphone",
    ],
  },
  {
    id: "shopping",
    title: { en: "Shopping", ru: "Покупки" },
    query: { en: "shopping", ru: "покупки" },
    icons: [
      "shopping-cart",
      "shopping-bag",
      "credit-card",
      "wallet",
      "tag",
      "receipt",
      "store",
      "package",
      "truck",
    ],
  },
  {
    id: "weather",
    title: { en: "Weather", ru: "Погода" },
    query: { en: "weather", ru: "погода" },
    icons: [
      "sun",
      "cloud",
      "cloud-rain",
      "snowflake",
      "wind",
      "thermometer",
      "cloud-lightning",
      "umbrella",
      "moon",
    ],
  },
  {
    id: "media",
    title: { en: "Media", ru: "Медиа" },
    query: { en: "media", ru: "медиа" },
    icons: [
      "play",
      "pause",
      "music",
      "camera",
      "image",
      "video",
      "mic",
      "volume-2",
      "headphones",
    ],
  },
  {
    id: "people",
    title: { en: "People", ru: "Люди" },
    query: { en: "person", ru: "человек" },
    icons: [
      "user",
      "users",
      "user-plus",
      "contact",
      "smile",
      "baby",
      "user-check",
      "hand",
      "user-round",
    ],
  },
  {
    id: "emoji",
    title: { en: "Emoji", ru: "Эмодзи" },
    query: { en: "emoji", ru: "эмодзи" },
    icons: [
      "grinning-face",
      "red-heart",
      "party-popper",
      "thumbs-up",
      "fire",
      "rocket",
      "star-struck",
      "clapping-hands",
      "sparkles",
    ],
  },
].map((topic) => ({
  ...topic,
  icons: topic.icons.map(
    (name) =>
      `${topic.id === "emoji" ? "fluent-emoji-flat" : "lucide"}:${name}`,
  ),
}));

/** Лицензии, которые разрешают коммерческое использование: конвейер принимает только их (ADR-0017). */
export const COMMERCIAL_LICENSES = ["Apache-2.0", "ISC", "MIT"];

/**
 * Что выбрано на странице поиска: всё это — в адресе (?q=…&style=…&set=lucide,ph&license=…&page=…).
 * Наборов и лицензий можно несколько — чекбоксы левой панели (редизайн, решение владельца 17 ноября 2026).
 */
export interface SearchState {
  q: string;
  style?: Style;
  /** Наборы — в порядке каталога; пусто — все. */
  sets: string[];
  /** Лицензии — в порядке каталога; пусто — все. */
  licenses: string[];
  /** «Можно в коммерческих проектах» — только если в каталоге есть набор с ограничениями. */
  commercial?: true;
  page: number;
}

/** Что страница знает о каталоге: наборы и лицензии, которые бывают в фильтрах. */
export interface SearchKnown {
  sets: readonly string[];
  licenses: readonly string[];
}

/** Состояние из параметров адреса; незнакомые значения отбрасываются. */
export function readSearchState(
  query: URLSearchParams,
  known: SearchKnown,
): SearchState {
  const q = (query.get("q") ?? "").trim().slice(0, QUERY_MAX_LENGTH);
  const style = query.get("style");
  const page = Number(query.get("page"));
  // Повторы параметра и списки через запятую; порядок и повторы — по каталогу.
  const list = (name: string, allowed: readonly string[]) => {
    const asked = new Set(
      query.getAll(name).flatMap((v) => v.split(",").map((x) => x.trim())),
    );
    return allowed.filter((x) => asked.has(x));
  };
  const state: SearchState = {
    q,
    sets: list("set", known.sets),
    licenses: list("license", known.licenses),
    page:
      Number.isInteger(page) && page >= 1 && page <= SEARCH_MAX_PAGE ? page : 1,
  };
  if (isStyle(style)) state.style = style;
  if (query.get("commercial") === "1" && !allCommercial(known.licenses)) {
    state.commercial = true;
  }
  return state;
}

/** Параметры адреса страницы в постоянном порядке; пустые — не пишутся, страница 1 — тоже. */
export function stateParams(state: SearchState): URLSearchParams {
  const out = new URLSearchParams();
  if (state.q !== "") out.set("q", state.q);
  if (state.style) out.set("style", state.style);
  if (state.sets.length > 0) out.set("set", state.sets.join(","));
  if (state.licenses.length > 0) out.set("license", state.licenses.join(","));
  if (state.commercial) out.set("commercial", "1");
  if (state.page > 1) out.set("page", String(state.page));
  return out;
}

/** Окно страницы: начало и число карточек; у последней — остаток, чтобы не выйти за 1000. */
export function pageWindow(
  page: number,
  size = SEARCH_PAGE_SIZE,
): { start: number; limit: number } {
  const start = (page - 1) * size;
  return {
    start,
    limit: Math.max(0, Math.min(size, SEARCH_MAX_RESULTS - start)),
  };
}

/** Есть ли фильтры, кроме запроса и страницы. */
export const hasFilters = (state: SearchState) => activeFilters(state) > 0;

/** Сколько выбрано в фильтрах — счётчик на кнопке фильтра телефона (заметка макета). */
export const activeFilters = (state: SearchState) =>
  state.sets.length +
  state.licenses.length +
  (state.style === undefined ? 0 : 1) +
  (state.commercial === true ? 1 : 0);

/**
 * Адрес /search edge API для состояния: окно — от размера страницы; limit — своё число карточек с
 * начала (без фильтров — для «без фильтров нашлось»). Наборы — prefixes списком, лицензии — списком.
 */
export function searchApiUrl(
  api: string,
  state: SearchState,
  size = SEARCH_PAGE_SIZE,
  limit?: number,
): string {
  const window = pageWindow(state.page, size);
  const params = new URLSearchParams({
    query: state.q,
    limit: String(limit ?? window.limit),
  });
  if (window.start > 0 && limit === undefined) {
    params.set("start", String(window.start));
  }
  if (state.sets.length > 0) params.set("prefixes", state.sets.join(","));
  if (state.style) params.set("style", state.style);
  if (state.licenses.length > 0) {
    params.set("license", state.licenses.join(","));
  } else if (state.commercial) {
    params.set("license", COMMERCIAL_LICENSES.join(","));
  }
  return `${api}/search?${params.toString()}`;
}

/** Полнота выдачи: слова и смысл, пока только слова, только слова насовсем. */
export type Semantic = "full" | "pending" | "text";

/** Карточка выдачи. */
export interface SearchCard {
  /** Карточка — базовая иконка `набор:имя`: ключ клетки, замена выдачи переиспользует клетки. */
  card: string;
  /** Что показать: имя в выбранном стиле или само точное имя (icons[] ответа). */
  icon: string;
  set: string;
  /** Имя без набора — подпись клетки. */
  name: string;
  exact: boolean;
}

export interface SearchAnswer {
  cards: SearchCard[];
  semantic: Semantic;
  /** Нашлось ли по словам или точному имени (ADR-0040). */
  matched: boolean;
  /** Есть ли следующая страница: страница полная и не последняя из 1000. */
  hasNext: boolean;
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*:[a-z0-9]+(-[a-z0-9]+)*$/;

/** Ответ /search; не по форме — undefined: показываем ошибку, а не пустую выдачу. */
export function parseSearchAnswer(value: unknown): SearchAnswer | undefined {
  if (
    !isObject(value) ||
    !Array.isArray(value.icons) ||
    !Array.isArray(value.results) ||
    value.icons.length !== value.results.length ||
    typeof value.total !== "number" ||
    typeof value.limit !== "number" ||
    typeof value.start !== "number" ||
    (value.semantic !== "full" &&
      value.semantic !== "pending" &&
      value.semantic !== "text")
  ) {
    return undefined;
  }
  const cards: SearchCard[] = [];
  for (const [i, result] of value.results.entries()) {
    const icon = value.icons[i];
    if (
      !isObject(result) ||
      typeof result.icon !== "string" ||
      !NAME.test(result.icon) ||
      typeof icon !== "string" ||
      !NAME.test(icon)
    ) {
      return undefined;
    }
    const colon = icon.indexOf(":");
    cards.push({
      card: result.icon,
      icon,
      set: icon.slice(0, colon),
      name: icon.slice(colon + 1),
      exact: result.exact === true,
    });
  }
  return {
    cards,
    semantic: value.semantic,
    // До шага 3 фазы 4 поля не было: тогда «нашлось» — если выдача не пуста.
    matched:
      typeof value.matched === "boolean" ? value.matched : cards.length > 0,
    hasNext:
      value.total === value.limit &&
      value.start + value.limit < SEARCH_MAX_RESULTS,
  };
}

/** Секунды ожидания после 429 из Retry-After: число секунд, иначе — по умолчанию. */
export function retryAfterSeconds(header: string | null): number {
  const n = Number(header);
  return Number.isInteger(n) && n >= 1
    ? Math.min(n, RETRY_AFTER_MAX_S)
    : RETRY_AFTER_DEFAULT_S;
}

/** Номера страниц выдачи: всего неизвестно, поэтому последняя — следующая, пока страница полная. */
export const knownPages = (
  page: number,
  hasNext: boolean,
  size = SEARCH_PAGE_SIZE,
) => page + (hasNext && page < maxPage(size) ? 1 : 0);

/** Все ли лицензии каталога разрешают коммерческое использование. */
export const allCommercial = (licenses: readonly string[]) =>
  licenses.every((l) => COMMERCIAL_LICENSES.includes(l));

/** Фильтры выдачи — то, что меняют левая панель и шторка фильтра (редизайн, решение владельца 17 ноября 2026). */
export interface FilterState {
  sets: string[];
  licenses: string[];
  style?: Style;
  commercial?: true;
}

/** Фильтры из состояния страницы. */
export const filtersOf = (state: SearchState): FilterState => ({
  sets: state.sets,
  licenses: state.licenses,
  ...(state.style === undefined ? {} : { style: state.style }),
  ...(state.commercial ? { commercial: true as const } : {}),
});

/**
 * Адрес с этими фильтрами: прочие параметры — запрос, иконка панели, timing — как были, страница —
 * первая. Наборы и лицензии — списком через запятую, в порядке каталога.
 */
export function withFilters(
  query: URLSearchParams,
  filters: FilterState,
): URLSearchParams {
  const out = new URLSearchParams(query);
  for (const key of ["style", "set", "license", "commercial", "page"]) {
    out.delete(key);
  }
  if (filters.style) out.set("style", filters.style);
  if (filters.sets.length > 0) out.set("set", filters.sets.join(","));
  if (filters.licenses.length > 0) {
    out.set("license", filters.licenses.join(","));
  }
  if (filters.commercial) out.set("commercial", "1");
  return out;
}

/** Второй шаг поиска — по смыслу: ищем, готово, не успели (повторы кончились), недоступен. */
export type MeaningStep = "pending" | "done" | "slow" | "off";

/**
 * Строка статуса выдачи (ADR-0040; макета нет — варианты прототипом, выбор владельца 9 декабря 2026: «Шаги»
 * и «Пометка ≈»). Два шага поиска — по словам и по смыслу — метками; по словам ничего — лаймовая пометка
 * «≈ По смыслу». Полная выдача сразу, без ожидания, — без меток: шаги, которых человек не ждал, — шум.
 */
export type SearchStatus =
  | { kind: "none" }
  | { kind: "steps"; words: number; meaning: MeaningStep; added: number }
  | { kind: "meaning-only" };

export interface StatusInput {
  /** Выдача по словам, полная досчитывается. */
  repeating: boolean;
  /** Повторы кончились, а полной нет. */
  slow: boolean;
  semantic: Semantic;
  matched: boolean;
  /** Карточек на этой странице. */
  cards: number;
  page: number;
  /**
   * Полная выдача пришла после выдачи по словам этого запроса, и метки «готово» ещё видны: сколько было по
   * словам и сколько добавил поиск по смыслу.
   */
  refined?: { words: number; added: number } | undefined;
}

export function searchStatus(s: StatusInput): SearchStatus {
  if (s.repeating) {
    return { kind: "steps", words: s.cards, meaning: "pending", added: 0 };
  }
  if (s.slow)
    return { kind: "steps", words: s.cards, meaning: "slow", added: 0 };
  if (s.semantic === "text" && s.cards > 0) {
    return { kind: "steps", words: s.cards, meaning: "off", added: 0 };
  }
  if (!s.matched && s.cards > 0 && s.page === 1)
    return { kind: "meaning-only" };
  if (s.refined !== undefined) {
    return {
      kind: "steps",
      words: s.refined.words,
      meaning: "done",
      added: s.refined.added,
    };
  }
  return { kind: "none" };
}

/** Сколько карточек полной выдачи добавил поиск по смыслу: их не было в выдаче по словам. */
export function addedByMeaning(
  words: readonly string[],
  full: readonly string[],
): number {
  const seen = new Set(words);
  return full.filter((icon) => !seen.has(icon)).length;
}

/** Фраза строки статуса для экранного диктора: метки он не читает. Пусто — молчать. */
export function statusSpeech(status: SearchStatus, t: Dictionary): string {
  if (status.kind !== "steps") return "";
  const n = (text: string, value: number) => text.replace("{n}", String(value));
  switch (status.meaning) {
    case "pending":
      return status.words > 0
        ? n(t.searchSaysPending, status.words)
        : t.searchSaysPendingNone;
    case "done":
      return status.added > 0
        ? n(t.searchSaysDone, status.added)
        : t.searchSaysDoneNone;
    case "slow":
      return t.searchSaysSlow;
    case "off":
      return t.searchSaysOff;
  }
}
