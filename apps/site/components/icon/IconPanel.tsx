"use client";

import { getIcon, hasStrokeWidth } from "@iconavo-ui/core/internal";
import { Icon } from "@iconavo-ui/react";
import { useEffect, useRef, useState } from "react";
import type { PanelSet } from "../../lib/catalog";
import { usePhone } from "../../lib/grid-settings";
import { DICTIONARIES, href, type Lang } from "../../lib/i18n";
import { bareName, type IconSetSummary, iconPagePath } from "../../lib/icon";
import {
  iconProps,
  panelPreviewSettings,
  settingsParams,
  useIconSettings,
} from "../../lib/icon-settings";
import { cycleSheetFocus, useMobileSheet } from "../../lib/mobile-sheet";
import { panelSettings } from "../../lib/panel-code";
import { fitPanel } from "../../lib/panel-fit";
import { PanelActions } from "../panel/actions";
import {
  PanelColor,
  PanelName,
  PanelSize,
  PanelStroke,
} from "../panel/controls";
import { PanelCode } from "../panel/PanelCode";
import { PanelCredits } from "../panel/PanelCredits";
import { useSetInfo } from "../panel/useSetInfo";
import { SheetHeader, SheetMenuContainer } from "../ui/MobileSheet";
import { useIconData } from "./useIconData";
import { knownSetCredits, useIconDetails } from "./useIconDetails";

/** Поле ввода вне панели: там Esc остаётся своим — в поле поиска он очищает текст. */
function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLInputElement &&
      !["checkbox", "radio", "range", "color", "button"].includes(target.type))
  );
}

/**
 * Панель иконки по макету «Icon Panel» (Figma «Iconavo — Макеты», 355 px; решения владельца 12 ноября
 * 2026): имя и набор, превью на светлом и тёмном фоне, Size и Color, Copy Icon, Download и сумка, Name и
 * Stroke Width, блок кода, внизу — автор и лицензия. Немодальная: сетку рядом можно листать и щёлкать.
 * На компьютере — колонка справа от сетки; на телефоне — высокая шторка снизу, как у заполненной сумки.
 * Свайп за ручку вниз и тап по затемнению закрывают шторку.
 * - Первое открытие — фокус на заголовок; смена иконки щелчком в сетке фокус не трогает, новое имя
 *   объявляет строка состояния.
 * - ✕ и Esc закрывают; Esc в полях ввода вне панели остаётся их.
 * Данные: рисунок — ядро пакета, набор — каталог наборов; адрес /icon (поиск) нужен только для строки про
 * части набора от других авторов (Feather у Lucide) — без него раздел авторства всё равно есть.
 * Панель рисуется сразу целиком (18 ноября 2026): рисунок — из иконок страницы или хранилища ядра
 * (useIconData), сведения о наборе отдаёт страница (sets), части от других авторов помнятся по набору —
 * разделы не появляются позже остальных и высота панели не скачет.
 */
export function IconPanel({
  lang,
  icon,
  sets,
  focus,
  onClose,
  warmup = false,
}: {
  lang: Lang;
  icon: string;
  /** Сведения о наборах от страницы: набор → название, автор, лицензия; нет набора — спросит каталог. */
  sets?: Readonly<Record<string, PanelSet>> | undefined;
  /** Номер открытия: меняется — фокус на заголовок. */
  focus: number;
  onClose: () => void;
  /** Переход к другой иконке из панели; в панели по макету таких ссылок нет. */
  onPick?: (name: string) => void;
  /**
   * Копия для прогрева (PanelWarmup): рисуется так же, но корень — div, а не aside, без id заголовка, без Esc,
   * без подгонки высоты и без запроса /icon.
   */
  warmup?: boolean;
}) {
  const t = DICTIONARIES[lang];
  const prefix = icon.slice(0, icon.indexOf(":"));
  const s = useIconSettings();
  const settings = panelSettings(s);
  // Настройки переходят на страницу иконки через адрес (решение владельца 2 ноября 2026, ADR-0041): новая
  // вкладка не видит хранилища настроек этой.
  const pageQuery = settingsParams(settings).toString();
  const data = useIconData(icon, true);
  const info = useSetInfo(prefix, sets?.[prefix]);
  const { details, state } = useIconDetails(icon, undefined, !warmup);
  const panel = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const phone = usePhone();
  const backdrop = useRef<HTMLDivElement>(null);
  const [menuContainer, setMenuContainer] = useState<HTMLDivElement | null>(
    null,
  );
  useMobileSheet(panel, !warmup, backdrop);

  // Без прокрутки к заголовку: панель и так в окне, а пока её колонка раздвигалась, браузер прокручивал
  // к нему всю страницу вбок (18 ноября 2026). И в следующем кадре, а не сразу: фокусу нужны свежие стили,
  // и сразу после запуска переезда карточек браузер пересчитывал бы их лишний раз — в задаче щелчка.
  useEffect(() => {
    if (warmup || (focus === 0 && !phone)) return;
    const frame = requestAnimationFrame(() =>
      heading.current?.focus({ preventScroll: true }),
    );
    return () => cancelAnimationFrame(frame);
  }, [focus, phone, warmup]);

  // На компьютере панель всегда помещается в видимую часть окна (lib/panel-fit.ts); высоту первого кадра
  // ставит раскладка панели (PanelLayout) — до того, как запустит переезд карточек.
  useEffect(() => {
    const element = panel.current;
    return element === null || warmup ? undefined : fitPanel(element);
  }, [warmup]);

  useEffect(() => {
    if (warmup) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key !== "Escape" ||
        e.defaultPrevented ||
        document.querySelector("dialog:modal") !== null
      )
        return;
      const inside = panel.current?.contains(e.target as Node) ?? false;
      if (!inside && typing(e.target)) return;
      e.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, warmup]);

  // Иконки с таким именем нет (ссылка с ?icon=): вместо превью, настроек и кода — одна строка
  // (решение владельца 13 ноября 2026).
  const missing = data === null && getIcon(icon) === "missing";
  const palette = info?.palette ?? false;
  const strokes = data ? hasStrokeWidth(data.body) : false;
  const applies = { palette, strokes };
  const credits =
    state === "ready" ? details?.set.credits : knownSetCredits(prefix);
  const set: IconSetSummary | undefined =
    info === undefined
      ? undefined
      : {
          prefix,
          name: info.name,
          author: info.author,
          license: info.license,
          palette,
          ...(credits === undefined ? {} : { credits }),
        };
  const preview = {
    ...iconProps(panelPreviewSettings(settings), { palette, strokes }),
    className: "panel-preview-svg",
  };
  // Копия для прогрева — div: aside.icon-panel на странице — только настоящая панель (по нему её ищут проверки
  // сайта). Свойства корня — общие для всех HTMLElement, поэтому тип — как у aside.
  const Root = (warmup ? "div" : "aside") as "aside";
  const titleId = warmup ? undefined : "icon-panel-title";

  const openPage = missing ? null : (
    <a
      href={`${href(lang, iconPagePath(icon))}${pageQuery === "" ? "" : `?${pageQuery}`}`}
      className="panel-head-button"
      aria-label={t.panelOpenPage}
      target="_blank"
      rel="noopener"
    >
      <Icon icon="material-symbols:open-in-new" data-live="out" />
    </a>
  );
  const topContent = (
    <>
      {missing ? (
        <p className="panel-missing">
          {t.panelMissing.replace("{set}", info?.name ?? prefix)}
        </p>
      ) : (
        <>
          <div className="panel-previews">
            <div className="panel-preview preview-light">
              <Icon icon={icon} {...preview} />
            </div>
            <div className="panel-preview preview-dark">
              <Icon icon={icon} {...preview} />
            </div>
          </div>
          <div className="panel-pair">
            <PanelSize lang={lang} s={s} />
            {palette ? null : <PanelColor lang={lang} s={s} />}
          </div>
          <PanelActions
            lang={lang}
            name={icon}
            s={s}
            applies={applies}
            set={set}
            credits={state === "ready" ? details?.credits : undefined}
          />
        </>
      )}
    </>
  );
  const sections = (
    <>
      {missing ? null : (
        <>
          <div className="panel-section panel-name-section">
            <PanelName lang={lang} name={icon} />
            {strokes ? <PanelStroke lang={lang} s={s} /> : null}
          </div>
          <div className="panel-section panel-code-section">
            <PanelCode
              lang={lang}
              name={icon}
              icon={data}
              s={s}
              applies={applies}
            />
          </div>
          <PanelCredits lang={lang} name={icon} set={set} />
        </>
      )}
    </>
  );
  return (
    <>
      <div
        ref={backdrop}
        className="panel-backdrop"
        aria-hidden="true"
        onClick={onClose}
      />
      <Root
        ref={panel}
        className="mobile-sheet icon-panel"
        role={phone && !warmup ? "dialog" : undefined}
        aria-modal={phone && !warmup ? true : undefined}
        aria-labelledby={titleId}
        data-missing={missing ? "" : undefined}
        data-panel-icon={icon}
        onKeyDown={phone && !warmup ? cycleSheetFocus : undefined}
      >
        {phone ? (
          <SheetMenuContainer.Provider value={menuContainer}>
            <SheetHeader
              lang={lang}
              id={titleId}
              heading={heading}
              title={bareName(icon)}
              secondary={
                <span className="sheet-secondary">{info?.name ?? prefix}</span>
              }
              actions={openPage}
              onClose={onClose}
            />
            <div className="sheet-scroll icon-sheet-scroll">
              <div className="panel-top">{topContent}</div>
              {sections}
            </div>
            <div ref={setMenuContainer} />
          </SheetMenuContainer.Provider>
        ) : (
          <>
            <div className="panel-top">
              <div className="panel-head">
                <h2 id={titleId} ref={heading} tabIndex={-1}>
                  <span className="panel-title">{bareName(icon)}</span>
                  <span className="panel-set">{info?.name ?? prefix}</span>
                </h2>
                <div className="panel-head-actions">
                  {openPage}
                  <button
                    type="button"
                    className="panel-head-button"
                    aria-label={t.panelClose}
                    onClick={onClose}
                  >
                    <Icon icon="material-symbols:close" data-live="turn" />
                  </button>
                </div>
              </div>
              {topContent}
            </div>
            {sections}
          </>
        )}
        <p className="sr-only" role="status">
          {icon}
        </p>
      </Root>
      {/* Видимый низ панели во всю высоту у края окна — полоска, закреплённая на экране (app/globals.css,
          lib/panel-fit.ts): при прокрутке не отстаёт. На телефоне и рядом с сеткой её нет. */}
      <div className="panel-cover" aria-hidden="true" />
    </>
  );
}
