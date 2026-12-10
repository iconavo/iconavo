"use client";

import { Icon } from "@iconavo-ui/react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "../lib/cn";
import {
  counterpart,
  DICTIONARIES,
  isTranslated,
  LANGUAGE_NAMES,
  type Lang,
  langOf,
} from "../lib/i18n";
import { usePagePath } from "../lib/page-path";
import { queryText, useUrlQuery } from "../lib/url-query";
import { FlagLogo } from "./shell/Logos";

/** Языки списка — по порядку. */
const LANGS: readonly Lang[] = ["en", "ru"];

/**
 * Выбор языка (решение владельца 8 декабря 2026): круглая кнопка с флагом текущего языка — в верхней полосе и
 * подвале — раскрывает список языков: флаг и название, у текущего галочка; в подвале список открывается вверх.
 *
 * Это раскрывающийся список ссылок, а не меню Radix: ссылки на другой язык — в HTML страницы и при закрытом
 * списке (hidden), по ним проверка сайта и поисковики находят пару страницы. Языки — две корневые раскладки
 * Next.js, переход между ними — полная загрузка, поэтому ссылка обычная, не next/link. Адрес без rewrites:
 * usePagePath() на сервере и в браузере одинаков (ADR-0037, ADR-0039). После гидратации к ссылке добавляются
 * параметры адреса — запрос поиска, фильтры, страница (шаг 3 фазы 4); в серверном HTML их нет, как и у самой
 * страницы. Список закрывают щелчок мимо, Esc (фокус — на кнопку; панель иконки этот Esc не получает) и уход
 * фокуса из него.
 */
export function LanguageSwitch({
  className,
  boxClassName,
  above = false,
}: {
  /** Классы кнопки: круг верхней полосы и подвала — top-circle. */
  className?: string;
  /** Классы обёртки с кнопкой и списком: прятать на телефоне надо её — topbar-wide. */
  boxClassName?: string;
  /** Список — над кнопкой (подвал). */
  above?: boolean;
}) {
  const pathname = usePagePath();
  const current = langOf(pathname);
  const other = counterpart(pathname);
  const t = DICTIONARIES[current];
  const currentName = LANGUAGE_NAMES[current];
  const { query, ready } = useUrlQuery();
  // Параметры — как в адресе страницы: двоеточие и запятые без %3A и %2C (ревизия фазы 5, С-17).
  const search = ready && isTranslated(pathname) ? queryText(query) : "";
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    const element = box.current;
    if (!open || element === null) return;
    const onDown = (e: PointerEvent) => {
      if (!element.contains(e.target as Node)) setOpen(false);
    };
    // На погружении и с preventDefault: панель иконки закрывается по Esc, только если его никто не взял.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpen(false);
      button.current?.focus();
    };
    // Фокус ушёл из кнопки и списка (Tab дальше) — список закрывается.
    const onOut = (e: FocusEvent) => {
      if (!element.contains(e.relatedTarget as Node | null)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    element.addEventListener("focusout", onOut);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey, true);
      element.removeEventListener("focusout", onOut);
    };
  }, [open]);

  return (
    <div
      ref={box}
      className={cn("lang-menu", above && "lang-menu-above", boxClassName)}
    >
      <button
        ref={button}
        type="button"
        className={className}
        data-dropdown-trigger=""
        aria-expanded={open}
        aria-controls={id}
        aria-label={`${t.languageMenu}: ${currentName}`}
        onClick={() => setOpen((was) => !was)}
      >
        <FlagLogo lang={current} />
      </button>
      <ul id={id} className="lang-menu-list menu-glass" hidden={!open}>
        {LANGS.map((lang) => (
          <li key={lang}>
            {lang === current ? (
              <span className="lang-menu-item" aria-current="true" lang={lang}>
                <FlagLogo lang={lang} />
                <span className="lang-menu-name">{LANGUAGE_NAMES[lang]}</span>
                <Icon
                  icon="material-symbols:check"
                  className="lang-menu-check"
                />
              </span>
            ) : (
              <a
                className="lang-menu-item"
                href={search === "" ? other.path : `${other.path}?${search}`}
                hrefLang={lang}
                lang={lang}
              >
                <FlagLogo lang={lang} />
                <span className="lang-menu-name">{LANGUAGE_NAMES[lang]}</span>
              </a>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
