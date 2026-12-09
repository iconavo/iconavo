"use client";

// Прогрев панели иконки (8 декабря 2026). Первое открытие панели после запуска браузера стояло 0,2–0,35 с:
// видеокарта один раз готовит всё, что рисует панель, — трасса Chrome: занят процесс GPU, а страница
// свободна, — и переезд карточек, который идёт по часам, после паузы почти кончался. Повторные открытия —
// гладкие, и в других вкладках того же браузера тоже: видеокарта одна на весь браузер.
//
// Здесь эта работа делается заранее, пока страница простаивает: копия панели для первой иконки страницы
// рисуется один раз вне раскладки, почти прозрачной (совсем прозрачное браузер не рисует — прогрева не было
// бы), три кадра — и убирается. Копия — div, а не aside, inert и aria-hidden: не фокусируется, не читается,
// проверки доступности её не видят; у неё нет Esc, фокуса и запроса /icon (IconPanel, warmup). Прогрев — один
// на вкладку; панель открыли раньше — он уже не нужен.
//
// Первая иконка — карточка сетки (набор, поиск) или иконка превью выпуска («Что нового», Subscribed; решение
// владельца 9 декабря 2026). Копия ждёт, пока она нарисуется: тогда рисунок уже есть в браузере, и превью
// копии рисуются сразу, без запроса. Выдача поиска и лента Subscribed приходят после загрузки — ожидание
// не дольше WARMUP_SEARCH_MS.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { PanelSet } from "../../lib/catalog";
import type { Lang } from "../../lib/i18n";
import { IconPanel } from "./IconPanel";
import { ICON_LINKS } from "./usePanel";

/** Сколько ждать простоя страницы: дольше — прогрев всё равно идёт. */
export const WARMUP_IDLE_MS = 2000;

/** Без requestIdleCallback (Safari) — пауза после монтирования. */
const WARMUP_FALLBACK_MS = 1000;

/** Сколько ждать первую иконку, пока её нет или она не нарисована: дальше прогрева не будет. */
export const WARMUP_SEARCH_MS = 5000;

/**
 * Пауза перед следующим поиском: пока страница ждёт сеть, простой наступает раз в десятки миллисекунд, и
 * без паузы поиски шли бы впустую один за другим.
 */
const WARMUP_RETRY_MS = 250;

/**
 * Кадров, пока копия на странице: в первом она рисуется, следующие видеокарта отдаёт, только когда всё
 * нарисовала.
 */
const WARMUP_FRAMES = 3;

/** Прогрев уже был в этой вкладке. */
let warmed = false;

const noop = () => {};

function whenIdle(run: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout: WARMUP_IDLE_MS });
    return () => window.cancelIdleCallback(id);
  }
  const timer = window.setTimeout(run, WARMUP_FALLBACK_MS);
  return () => window.clearTimeout(timer);
}

/**
 * Первая иконка-ссылка страницы (карточка сетки или иконка превью выпуска) и нарисована ли она — у её <svg>
 * есть рисунок. Без селекторов-строк, как у usePanel; «+N» превью — кнопка без data-icon, она не в счёт.
 */
function firstIcon(): { name: string; drawn: boolean } | undefined {
  for (const link of ICON_LINKS) {
    for (const el of Array.from(document.getElementsByClassName(link))) {
      if (!(el instanceof HTMLElement) || el.dataset.icon === undefined) {
        continue;
      }
      const svg = el.getElementsByTagName("svg")[0];
      return {
        name: el.dataset.icon,
        drawn: svg !== undefined && svg.childNodes.length > 0,
      };
    }
  }
  return undefined;
}

/**
 * Копия панели для прогрева — у страниц, где иконки открывают панель: сетки набора и поиска, ленты выпусков.
 */
export function PanelWarmup({
  lang,
  sets,
  open,
}: {
  lang: Lang;
  /** Сведения о наборах — те же, что у настоящей панели: без них копия спросила бы каталог. */
  sets?: Readonly<Record<string, PanelSet>> | undefined;
  /** Панель открыта: прогрев уже не нужен. */
  open: boolean;
}) {
  const [icon, setIcon] = useState<string>();

  useEffect(() => {
    if (open) {
      warmed = true;
      return;
    }
    if (warmed) return;
    const until = performance.now() + WARMUP_SEARCH_MS;
    let cancel = noop;
    const start = () => {
      const first = firstIcon();
      if (first?.drawn) {
        warmed = true;
        setIcon(first.name);
        return;
      }
      if (performance.now() > until) return;
      const timer = window.setTimeout(() => {
        cancel = whenIdle(start);
      }, WARMUP_RETRY_MS);
      cancel = () => window.clearTimeout(timer);
    };
    cancel = whenIdle(start);
    return () => cancel();
  }, [open]);

  useEffect(() => {
    if (icon === undefined) return;
    let left = WARMUP_FRAMES;
    let frame = 0;
    const tick = () => {
      left -= 1;
      if (left === 0) setIcon(undefined);
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [icon]);

  if (icon === undefined || open) return null;
  return createPortal(
    <div className="panel-warmup" aria-hidden="true" inert>
      <IconPanel
        lang={lang}
        icon={icon}
        sets={sets}
        focus={0}
        onClose={noop}
        warmup
      />
    </div>,
    document.body,
  );
}
