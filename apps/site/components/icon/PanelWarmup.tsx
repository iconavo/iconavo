"use client";

// Прогрев панели иконки (8 декабря 2026). Первое открытие панели после запуска браузера стояло 0,2–0,35 с:
// видеокарта один раз готовит всё, что рисует панель, — трасса Chrome: занят процесс GPU, а страница
// свободна, — и переезд карточек, который идёт по часам, после паузы почти кончался. Повторные открытия —
// гладкие, и в других вкладках того же браузера тоже: видеокарта одна на весь браузер.
//
// Здесь эта работа делается заранее, пока страница простаивает: копия панели для первой иконки сетки
// рисуется один раз вне раскладки, почти прозрачной (совсем прозрачное браузер не рисует — прогрева не было
// бы), три кадра — и убирается. Копия — div, а не aside, inert и aria-hidden: не фокусируется, не читается,
// проверки доступности её не видят; у неё нет Esc, фокуса и запроса /icon (IconPanel, warmup). Прогрев — один
// на вкладку; панель открыли раньше — он уже не нужен.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { PanelSet } from "../../lib/catalog";
import type { Lang } from "../../lib/i18n";
import { IconPanel } from "./IconPanel";
import { CARD_LINK } from "./usePanel";

/** Сколько ждать простоя страницы: дольше — прогрев всё равно идёт. */
export const WARMUP_IDLE_MS = 2000;

/** Без requestIdleCallback (Safari) — пауза после монтирования. */
const WARMUP_FALLBACK_MS = 1000;

/** Сколько раз искать карточку, если сетки ещё нет (выдача поиска приходит после загрузки). */
const WARMUP_TRIES = 5;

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

/** Копия панели для прогрева — у сетки, которая открывает панель (набор, поиск). */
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
    let tries = WARMUP_TRIES;
    let cancel = noop;
    const start = () => {
      // Первая карточка сетки — без селекторов-строк, как у usePanel.
      const card = document.getElementsByClassName(CARD_LINK)[0];
      const name = card instanceof HTMLElement ? card.dataset.icon : undefined;
      if (name !== undefined) {
        warmed = true;
        setIcon(name);
        return;
      }
      tries -= 1;
      if (tries > 0) cancel = whenIdle(start);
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
