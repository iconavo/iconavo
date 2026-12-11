"use client";

import {
  type MouseEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  iconOpened,
  resultOpened,
  type SearchView,
  searchLeft,
  searchShown,
  styleChanged,
} from "../../lib/analytics";
import { API } from "../../lib/api";
import { type PanelSet, pageSizeFor } from "../../lib/catalog";
import type { SidebarGroup } from "../../lib/catalog-view";
import { filterSheetStore } from "../../lib/filter-sheet";
import { countOf, ICON_FORMS } from "../../lib/format";
import { useGridColumns } from "../../lib/grid-columns";
import { useKeptPage, usePerPage } from "../../lib/grid-settings";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { PAGE_PANEL_ID } from "../../lib/panel-layout";
import { RECENT_SETTLE_MS, recentSearches } from "../../lib/recent-searches";
import { revealCards } from "../../lib/reveal";
import {
  activeFilters,
  addedByMeaning,
  filtersOf,
  hasFilters,
  knownPages,
  pageWindow,
  parseSearchAnswer,
  REPEAT_DELAYS_MS,
  readSearchState,
  retryAfterSeconds,
  SEARCH_FIELD_STATUS_ID,
  SEARCH_PAGE_COUNT_ID,
  SEARCH_PAGE_SIZE,
  type SearchAnswer,
  type SearchCard,
  type SearchTopic,
  searchApiUrl,
  searchStatus,
  withFilters,
} from "../../lib/search";
import { useStableCallback } from "../../lib/stable-callback";
import { queryText, useUrlQuery, withParams } from "../../lib/url-query";
import { plainClick } from "../catalog/Chips";
import { GridBar } from "../catalog/GridBar";
import { Pagination } from "../catalog/Pagination";
import { SelectionBar, useSelection } from "../catalog/Selection";
import { IconPanel } from "../icon/IconPanel";
import { PanelWarmup } from "../icon/PanelWarmup";
import { usePanel } from "../icon/usePanel";
import { PanelLayout } from "../panel/PanelLayout";
import { SEARCH_INPUT_ID } from "../shell/HotKey";
import { Button } from "../ui/button";
import { FilterSheet } from "./FilterSheet";
import { ResultGrid } from "./ResultGrid";
import { SearchIdle } from "./SearchIdle";
import { SearchStatus } from "./SearchStatus";

/** Полные ответы этой вкладки: «назад» и смена страниц — без новых запросов и без лимита. */
const MEMORY_LIMIT = 50;
const memory = new Map<string, SearchAnswer>();

function remember(key: string, answer: SearchAnswer) {
  memory.delete(key);
  memory.set(key, answer);
  if (memory.size > MEMORY_LIMIT) {
    const oldest = memory.keys().next().value;
    if (oldest !== undefined) memory.delete(oldest);
  }
}

/** Рядов в блоке «без фильтров», когда с фильтрами пусто. */
const UNFILTERED_ROWS = 3;

/** Метки «готово» после ожидания поиска по смыслу: видны 2 с и гаснут за 0,5 с (app/globals.css). */
const REFINED_MS = 2500;

type Phase =
  | { kind: "idle" }
  | { kind: "loading" }
  /** repeating — выдача по словам, полная досчитывается; slow — повторы кончились, а полной нет. */
  | { kind: "answer"; answer: SearchAnswer; repeating: boolean; slow: boolean }
  | { kind: "limited"; until: number }
  | { kind: "failed" };

/** Что видно на странице: для data-search и проверки сайта. */
const phaseName = (p: Phase) =>
  p.kind === "answer" ? (p.repeating ? "partial" : "final") : p.kind;

export interface SearchSet {
  id: string;
  title: string;
}

/**
 * Выдача поиска (шаг 3 фазы 4, ADR-0040; редизайн по макету «Сценарий поиска иконок», 17 ноября 2026):
 * запрос, фильтры и страница — в адресе, их пишут поле поиска (SearchHero), вкладки левой панели
 * (SidebarTabs) и шторка фильтра на телефоне (FilterSheet). Ищет браузер: адрес edge API /search, отмена
 * устаревшего запроса. Страница — целые ряды сетки, как у набора (pageSizeFor): пока браузер не посчитал
 * колонки, запроса нет — на месте выдачи скелетоны; над сеткой и под ней — строки номеров страниц.
 * - Выдача по словам (pending) видна сразу, полная встаёт в те же клетки (решение владельца): повторы
 *   через 1,2, 1,5 и 2,5 с, пока страница добита скелетонами.
 * - 429 — сообщение и отсчёт по Retry-After, затем поиск повторяется сам.
 * - Пусто: по словам ничего — близкие по смыслу с подсказкой (matched); с фильтрами пусто — сброс и то
 *   же без фильтров; только слова — пометка.
 * - ?timing=1 — время первого ответа: проверка цели 0,3 с без DevTools.
 */
export function SearchResults({
  lang,
  sets,
  licenses,
  groups,
  examples,
  topics,
  panelSets,
}: {
  lang: Lang;
  /** Наборы в порядке витрины. */
  sets: SearchSet[];
  /** Сведения о наборах для панели иконки: она рисуется сразу целиком; нет — панель спросит каталог сама. */
  panelSets?: Readonly<Record<string, PanelSet>> | undefined;
  /** SPDX лицензий каталога. */
  licenses: string[];
  /** Наборы по группам с числом иконок — для шторки фильтра. */
  groups: SidebarGroup[];
  /** Примеры запросов до ввода. */
  examples: readonly string[];
  /** Темы пустой страницы: карточки с витриной 3 × 3. */
  topics: readonly SearchTopic[];
}) {
  const t = DICTIONARIES[lang];
  const { query, ready, hrefOf, navigate } = useUrlQuery();
  // Боковая панель иконки (шаг 4 фазы 4): открыта, пока в адресе есть icon.
  const panel = usePanel(query, navigate);
  // Панель — во всю высоту страницы (lib/panel-layout.ts): её место справа от всей страницы поиска.
  const [panelSlot, setPanelSlot] = useState<HTMLElement | null>(null);
  const [fieldStatusSlot, setFieldStatusSlot] = useState<HTMLElement | null>(
    null,
  );
  const [pageCountSlot, setPageCountSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setPanelSlot(document.getElementById(PAGE_PANEL_ID));
    setFieldStatusSlot(document.getElementById(SEARCH_FIELD_STATUS_ID));
    setPageCountSlot(document.getElementById(SEARCH_PAGE_COUNT_ID));
  }, []);
  const selection = useSelection();
  const known = useMemo(
    () => ({ sets: sets.map((s) => s.id), licenses }),
    [sets, licenses],
  );
  const state = readSearchState(query, known);
  // Страница — целые ряды: колонки — только от ширины окна (lib/grid-columns.ts), как у набора.
  const columns = useGridColumns();
  // Иконок на странице — из настроек сетки (ADR-0054), целыми рядами.
  const perPage = usePerPage();
  const size =
    columns === undefined ? undefined : pageSizeFor(columns, perPage);
  // Сменили число на странице — первая иконка страницы остаётся на экране.
  useKeptPage(perPage, size, state.page, (p) =>
    navigate(withParams(query, { page: p === 1 ? undefined : String(p) }), {
      replace: true,
    }),
  );
  const key =
    state.q === "" || size === undefined ? "" : searchApiUrl(API, state, size);
  // Счётчик на кнопке фильтра (телефон) — по фильтрам этой выдачи.
  const selected = activeFilters(state);
  useEffect(() => {
    filterSheetStore.setCount(selected);
  }, [selected]);
  useEffect(() => () => filterSheetStore.setCount(0), []);
  const [view, setView] = useState<{ key: string; phase: Phase }>({
    key: "",
    phase: { kind: "idle" },
  });
  const [attempt, setAttempt] = useState(0);
  const [timing, setTiming] = useState<number>();
  const [, setTick] = useState(0);
  const last = useRef<SearchAnswer>(undefined);
  const top = useRef<HTMLElement>(null);
  // Выдача по словам этого запроса, пока досчитывается полная: что добавил поиск по смыслу — для меток
  // «готово» и появления новых карточек (ADR-0040, 9 декабря 2026).
  const words = useRef<{ key: string; icons: string[] }>(undefined);
  const [refined, setRefined] = useState<{
    key: string;
    words: number;
    added: number;
    old: ReadonlySet<string>;
  }>();

  useEffect(() => {
    void attempt;
    if (!ready) return;
    if (key === "") {
      setView({ key, phase: { kind: "idle" } });
      return;
    }
    const kept = memory.get(key);
    if (kept !== undefined) {
      last.current = kept;
      setView({
        key,
        phase: { kind: "answer", answer: kept, repeating: false, slow: false },
      });
      return;
    }
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let repeats = 0;
    let first = true;
    const started = performance.now();
    setView({ key, phase: { kind: "loading" } });
    const run = async (): Promise<void> => {
      let response: Response;
      try {
        response = await fetch(key, { signal: controller.signal });
      } catch {
        if (!controller.signal.aborted) {
          setView({ key, phase: { kind: "failed" } });
        }
        return;
      }
      if (response.status === 429) {
        const seconds = retryAfterSeconds(response.headers.get("retry-after"));
        setView({
          key,
          phase: { kind: "limited", until: Date.now() + seconds * 1000 },
        });
        timer = setTimeout(() => void run(), seconds * 1000);
        return;
      }
      let answer: SearchAnswer | undefined;
      try {
        answer = response.ok
          ? parseSearchAnswer(await response.json())
          : undefined;
      } catch {
        answer = undefined;
      }
      if (controller.signal.aborted) return;
      if (answer === undefined) {
        setView({ key, phase: { kind: "failed" } });
        return;
      }
      if (first) {
        first = false;
        setTiming(performance.now() - started);
      }
      last.current = answer;
      const delay = REPEAT_DELAYS_MS[repeats];
      if (answer.semantic === "pending" && delay !== undefined) {
        repeats += 1;
        words.current = { key, icons: answer.cards.map((c) => c.icon) };
        setView({
          key,
          phase: { kind: "answer", answer, repeating: true, slow: false },
        });
        timer = setTimeout(() => void run(), delay);
        return;
      }
      // Полная выдача после ожидания: что добавил поиск по смыслу. Сразу полная — без меток.
      const before = words.current?.key === key ? words.current : undefined;
      words.current = undefined;
      if (before !== undefined && answer.semantic === "full") {
        setRefined({
          key,
          words: before.icons.length,
          added: addedByMeaning(
            before.icons,
            answer.cards.map((c) => c.icon),
          ),
          old: new Set(before.icons),
        });
      }
      if (answer.semantic === "full") remember(key, answer);
      setView({
        key,
        phase: {
          kind: "answer",
          answer,
          repeating: false,
          slow: answer.semantic === "pending",
        },
      });
    };
    void run();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [key, ready, attempt]);

  // Метки «готово» гаснут сами (стили), здесь — убрать их из строки статуса и из того, что слышит диктор.
  useEffect(() => {
    if (refined === undefined) return;
    const id = setTimeout(() => setRefined(undefined), REFINED_MS);
    return () => clearTimeout(id);
  }, [refined]);
  // Новые карточки полной выдачи проявляются лесенкой — до отрисовки кадра, без вспышки.
  useLayoutEffect(() => {
    if (refined === undefined || refined.key !== key) return;
    const body = top.current?.querySelector(".search-body");
    if (body) revealCards(body, refined.old);
  }, [refined, key]);
  // «Изменить запрос» — как Ctrl K: курсор в поле поиска, текст выделен.
  const editQuery = () => {
    const input = document.getElementById(SEARCH_INPUT_ID);
    if (input instanceof HTMLInputElement) {
      input.focus();
      input.select();
    }
  };

  // Без запроса — примеры; запрос есть, а колонки ещё не посчитаны или ответа нет — загрузка.
  const phase: Phase =
    state.q === ""
      ? { kind: "idle" }
      : view.key === key && key !== ""
        ? view.phase
        : { kind: "loading" };

  // Аналитика (шаг 2 фазы 5): показанная выдача — запрос, пустое поле — запрос закончен
  // (lib/analytics.ts). Отпечаток выдачи — строкой: эффект идёт, только когда она поменялась.
  const shownKey =
    phase.kind === "answer"
      ? JSON.stringify({
          q: state.q,
          style: state.style,
          sets: state.sets,
          licenses: state.licenses,
          page: state.page,
          results: phase.answer.cards.length,
          semantic: phase.answer.semantic === "full",
        } satisfies SearchView)
      : phase.kind;
  useEffect(() => {
    if (shownKey === "idle") searchLeft();
    else if (shownKey.startsWith("{")) {
      searchShown(JSON.parse(shownKey) as SearchView);
    }
  }, [shownKey]);
  // Ушли со страницы поиска — запрос закончен.
  useEffect(() => () => searchLeft(), []);

  // Недавние запросы пустой страницы (lib/recent-searches.ts): выдача простояла 2 с — запрос запоминается;
  // открыли карточку — сразу (openResult).
  const shownQ =
    phase.kind === "answer" && phase.answer.cards.length > 0 ? state.q : "";
  useEffect(() => {
    if (shownQ === "") return;
    const id = setTimeout(() => recentSearches.add(shownQ), RECENT_SETTLE_MS);
    return () => clearTimeout(id);
  }, [shownQ]);

  // Отсчёт после 429 — раз в секунду, пока ждём.
  useEffect(() => {
    if (phase.kind !== "limited") return;
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [phase.kind]);

  // С фильтрами пусто — то же без фильтров, несколькими рядами. Ответ окончательный — полный или только
  // по словам (semantic: text, смысл недоступен); неполный (pending) досчитывается (ревизия фазы 5, С-13).
  const empty =
    phase.kind === "answer" &&
    !phase.repeating &&
    phase.answer.semantic !== "pending" &&
    phase.answer.cards.length === 0 &&
    state.page === 1 &&
    hasFilters(state);
  const unfilteredKey =
    empty && columns !== undefined
      ? searchApiUrl(
          API,
          { q: state.q, sets: [], licenses: [], page: 1 },
          size,
          columns * UNFILTERED_ROWS,
        )
      : "";
  const [unfiltered, setUnfiltered] = useState<{
    key: string;
    answer: SearchAnswer;
  }>();
  useEffect(() => {
    if (unfilteredKey === "") return;
    const kept = memory.get(unfilteredKey);
    if (kept !== undefined) {
      setUnfiltered({ key: unfilteredKey, answer: kept });
      return;
    }
    const controller = new AbortController();
    fetch(unfilteredKey, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : undefined))
      .then((json: unknown) => {
        const answer = parseSearchAnswer(json);
        if (answer === undefined) return;
        if (answer.semantic === "full") remember(unfilteredKey, answer);
        setUnfiltered({ key: unfilteredKey, answer });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [unfilteredKey]);

  const slot = pageWindow(state.page, size ?? SEARCH_PAGE_SIZE);
  const setTitles = Object.fromEntries(sets.map((s) => [s.id, s.title]));
  const shownCards = phase.kind === "answer" ? phase.answer.cards : undefined;
  const unfilteredCards =
    unfiltered?.key === unfilteredKey ? unfiltered.answer.cards : undefined;
  // Обычный щелчок по карточке открывает панель: событие «открыта из поиска» с местом в выдаче.
  const openResult = useStableCallback(
    (e: MouseEvent<HTMLAnchorElement>, icon: string) => {
      if (plainClick(e)) {
        const at = (cards: readonly SearchCard[] | undefined) =>
          cards?.findIndex((c) => c.icon === icon) ?? -1;
        const shown = at(shownCards);
        const other = shown < 0 ? at(unfilteredCards) : -1;
        if (shown >= 0) resultOpened(icon, slot.start + shown + 1);
        else if (other >= 0) resultOpened(icon, other + 1);
        else iconOpened(icon, "search");
      }
      if (state.q !== "") recentSearches.add(state.q);
      panel.onCardClick(e, icon);
    },
  );
  const goPage = (page: number) => {
    navigate(
      withParams(query, { page: page === 1 ? undefined : String(page) }),
    );
    top.current?.scrollIntoView({ block: "start" });
  };
  const resetHref = hrefOf(
    withParams(new URLSearchParams(), {
      q: state.q || undefined,
      icon: panel.icon,
    }),
  );
  const retry = (
    <Button variant="outline" onClick={() => setAttempt((n) => n + 1)}>
      {t.searchRetry}
    </Button>
  );

  let status: ReactNode = null;
  let body: ReactNode;
  const stale = last.current;
  const shownCount =
    phase.kind === "answer"
      ? phase.answer.cards.length
      : phase.kind !== "idle"
        ? stale?.cards.length
        : undefined;
  switch (phase.kind) {
    case "idle": {
      const searchOf = (q: string) =>
        withParams(new URLSearchParams(), { q, icon: panel.icon });
      body = (
        <SearchIdle
          lang={lang}
          examples={examples}
          topics={topics}
          hrefFor={(q) => hrefOf(searchOf(q))}
          onSearch={(q) => navigate(searchOf(q))}
        />
      );
      break;
    }
    case "loading":
      body =
        stale === undefined ? (
          <ResultGrid
            lang={lang}
            cards={[]}
            skeletons={slot.limit}
            setTitles={setTitles}
            current={panel.icon}
            onOpen={openResult}
            selection={selection}
          />
        ) : (
          <ResultGrid
            lang={lang}
            cards={stale.cards}
            setTitles={setTitles}
            current={panel.icon}
            onOpen={openResult}
            selection={selection}
            busy
          />
        );
      break;
    case "limited": {
      const seconds = Math.max(0, Math.ceil((phase.until - Date.now()) / 1000));
      status = (
        <>
          {t.searchLimited}{" "}
          <span aria-hidden="true">
            {t.searchLimitedIn.replace("{s}", String(seconds))}
          </span>
        </>
      );
      body =
        stale === undefined ? null : (
          <ResultGrid
            lang={lang}
            cards={stale.cards}
            setTitles={setTitles}
            current={panel.icon}
            onOpen={openResult}
            selection={selection}
          />
        );
      break;
    }
    case "failed":
      status = (
        <>
          {t.searchFailed} {retry}
        </>
      );
      body =
        stale === undefined ? null : (
          <ResultGrid
            lang={lang}
            cards={stale.cards}
            setTitles={setTitles}
            current={panel.icon}
            onOpen={openResult}
            selection={selection}
          />
        );
      break;
    case "answer": {
      const { answer } = phase;
      const cards = answer.cards;
      status = (
        <SearchStatus
          lang={lang}
          fieldSlot={fieldStatusSlot}
          status={searchStatus({
            repeating: phase.repeating,
            slow: phase.slow,
            semantic: answer.semantic,
            matched: answer.matched,
            cards: cards.length,
            page: state.page,
            refined: refined?.key === key ? refined : undefined,
          })}
          onRetry={() => setAttempt((n) => n + 1)}
          onEdit={editQuery}
        />
      );
      if (cards.length > 0 || phase.repeating) {
        body = (
          <ResultGrid
            lang={lang}
            cards={cards}
            skeletons={
              phase.repeating ? Math.max(0, slot.limit - cards.length) : 0
            }
            setTitles={setTitles}
            current={panel.icon}
            onOpen={openResult}
            selection={selection}
          />
        );
      } else if (state.page > 1) {
        body = (
          <p>
            {t.searchNoMore}{" "}
            <a
              href={hrefOf(withParams(query, { page: undefined }))}
              onClick={(e) => {
                if (!plainClick(e)) return;
                e.preventDefault();
                goPage(1);
              }}
            >
              {t.searchFirstPage}
            </a>
          </p>
        );
      } else if (hasFilters(state)) {
        const other =
          unfiltered?.key === unfilteredKey ? unfiltered : undefined;
        body = (
          <>
            <p>
              {t.searchNoneFiltered}{" "}
              <a
                href={resetHref}
                onClick={(e) => {
                  if (!plainClick(e)) return;
                  e.preventDefault();
                  navigate(
                    withParams(new URLSearchParams(), {
                      q: state.q || undefined,
                      icon: panel.icon,
                    }),
                  );
                }}
              >
                {t.searchResetFilters}
              </a>
            </p>
            {other !== undefined && other.answer.cards.length > 0 ? (
              <section aria-labelledby="search-unfiltered">
                <h2 id="search-unfiltered" className="search-subtitle">
                  {t.searchUnfiltered}
                </h2>
                <ResultGrid
                  lang={lang}
                  cards={other.answer.cards}
                  setTitles={setTitles}
                  current={panel.icon}
                  onOpen={openResult}
                  selection={selection}
                />
              </section>
            ) : null}
          </>
        );
      } else {
        body = (
          <p>
            {t.searchNothing} {t.searchRephrase}
          </p>
        );
      }
      break;
    }
  }

  const final =
    phase.kind === "answer" && !phase.repeating ? phase.answer : undefined;
  const pages =
    final !== undefined &&
    size !== undefined &&
    (state.page > 1 || final.hasNext)
      ? knownPages(state.page, final.hasNext, size)
      : 0;
  // Строки номеров страниц — над сеткой и под ней, как у набора; номера — когда выдача полная.
  const bar = (above: boolean) =>
    state.q === "" ? null : (
      <GridBar lang={lang} top={above} perPage={size}>
        {pages > 1 ? (
          <Pagination
            lang={lang}
            page={state.page}
            pages={pages}
            hrefOf={(p) =>
              hrefOf(
                withParams(query, { page: p === 1 ? undefined : String(p) }),
              )
            }
            onSelect={goPage}
            {...(above ? { label: t.pagesTop } : {})}
          />
        ) : null}
      </GridBar>
    );
  const panelNode =
    panel.icon === undefined ? null : (
      <IconPanel
        lang={lang}
        icon={panel.icon}
        sets={panelSets}
        focus={panel.focus}
        onClose={panel.close}
        onPick={(name) => panel.open(name)}
      />
    );
  return (
    <>
      <PanelLayout
        open={panel.icon !== undefined}
        slot={panelSlot}
        icon={panel.icon}
      >
        <section
          ref={top}
          className="search-results"
          aria-labelledby="search-results-title"
          data-search={phaseName(phase)}
          // Адрес, по которому нарисована выдача: адрес страницы меняется сразу, а выдача — со следующей
          // отрисовкой; проверка сайта сверяет оба и не принимает прежнюю выдачу за новую.
          data-query={queryText(query)}
          data-semantic={
            phase.kind === "answer" ? phase.answer.semantic : undefined
          }
        >
          <h2 id="search-results-title" className="sr-only">
            {t.searchResults}
          </h2>
          {bar(true)}
          {/* Над выдачей — сообщения и действия. Временные индикаторы видны в поле поиска (ADR-0040). */}
          <p className="search-status" role="status">
            {status}
            {query.get("timing") === "1" && timing !== undefined ? (
              <span className="search-timing">
                {t.searchTiming.replace("{ms}", String(Math.round(timing)))}
              </span>
            ) : null}
          </p>
          <SelectionBar lang={lang} selection={selection} />
          {/* search-body — место выдачи: по нему её находит проверка сайта (pnpm site --check). */}
          <div ref={selection.anchor} className="search-body">
            {body}
          </div>
          {bar(false)}
        </section>
        {panelSlot === null ? panelNode : null}
      </PanelLayout>
      {panelSlot !== null && panelNode !== null
        ? createPortal(panelNode, panelSlot)
        : null}
      {pageCountSlot !== null && shownCount !== undefined
        ? createPortal(
            countOf(lang, shownCount, ICON_FORMS[lang]),
            pageCountSlot,
          )
        : null}
      <PanelWarmup
        lang={lang}
        sets={panelSets}
        open={panel.icon !== undefined}
      />
      <FilterSheet
        lang={lang}
        groups={groups}
        licenses={licenses}
        value={filtersOf(state)}
        onApply={(filters) => {
          if (filters.style !== undefined && filters.style !== state.style) {
            styleChanged(filters.style, "filter");
          }
          navigate(withFilters(query, filters));
        }}
      />
    </>
  );
}
