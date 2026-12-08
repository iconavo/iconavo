"use client";

import { Icon } from "@iconavo-ui/react";
import { useEffect, useState } from "react";
import { bagPanelStore, bagStore, useBag, useBagPanel } from "../../lib/bag";
import { cn } from "../../lib/cn";
import { countOf, ICON_FORMS } from "../../lib/format";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { BAG_PANEL_ID } from "./BagPanel";

/**
 * Кнопка рюкзака (макет: Bag в шапке, Bag Count): открывает и закрывает панель рюкзака. Число — лаймовая
 * таблетка справа от слова, у квадратной кнопки (телефон, подвал) — кружок в углу; появляется после
 * гидратации, шапка не сдвигается.
 */
export function BagButton({
  lang,
  variant,
}: {
  lang: Lang;
  /** «pill» — значок и слово Bag в верхней полосе, «icon» — квадратная кнопка подвала. */
  variant: "pill" | "icon";
}) {
  const t = DICTIONARIES[lang];
  const bag = useBag();
  const open = useBagPanel();
  // Положили в рюкзак — значок подпрыгивает, число подскакивает (ADR-0038, живые иконки): data-bump «1» и
  // «2» по очереди начинают движение заново. По сообщениям хранилища: при загрузке страницы рюкзак читается
  // без них — и ничего не прыгает.
  const [bump, setBump] = useState(0);
  useEffect(() => {
    let last = bagStore.get().length;
    return bagStore.subscribe(() => {
      const size = bagStore.get().length;
      if (size > last) setBump((n) => n + 1);
      last = size;
    });
  }, []);
  return (
    <button
      type="button"
      className={cn("bag-button", variant === "pill" ? "pill" : "bag-square")}
      data-bump={bump === 0 ? undefined : String(2 - (bump % 2))}
      aria-expanded={open}
      aria-controls={BAG_PANEL_ID}
      aria-label={
        bag.length === 0
          ? t.bag
          : t.bagLabel.replace(
              "{count}",
              countOf(lang, bag.length, ICON_FORMS[lang]),
            )
      }
      onClick={(e) => bagPanelStore.set(!open, e.currentTarget)}
    >
      <Icon
        icon="material-symbols:backpack"
        className="pill-chevron"
        data-live="bag"
      />
      {variant === "pill" ? (
        <span className="pill-label" aria-hidden="true">
          {t.bag}
        </span>
      ) : null}
      {/* Пробел между «Bag» и числом: в кнопке-flex он не виден, а видимый текст — «Bag 2», и подпись
          «Bag 2 icons» его содержит (WCAG 2.5.3, axe label-content-name-mismatch, 17 ноября 2026). */}
      {variant === "pill" && bag.length > 0 ? " " : null}
      {bag.length > 0 ? (
        <span className="bag-count" aria-hidden="true">
          {bag.length}
        </span>
      ) : null}
    </button>
  );
}
