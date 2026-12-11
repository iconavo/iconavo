"use client";

import { Icon } from "@iconavo-ui/react";
import { DropdownMenu as Primitive, Slot } from "radix-ui";
import {
  Fragment,
  type ReactElement,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { usePhone } from "../../lib/grid-settings";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { useDialogDismiss, useMobileSheet } from "../../lib/mobile-sheet";
import { closeAnimated } from "../../lib/panel-store";
import { DropdownMenu, DropdownMenuTrigger } from "../ui/dropdown-menu";
import { SheetHeader } from "../ui/MobileSheet";

/** Пункт меню: подпись, отмечен ли галочкой, отделён ли чертой сверху. */
export interface ChoiceItem {
  id: string;
  label: string;
  checked?: boolean;
  separated?: boolean;
}

/**
 * Меню выбора страницы иконки по макету (Copy Menu, «Bottom Sheet — Copy as»): на компьютере —
 * выпадающее меню Radix, всегда немодальное (ADR-0038), на телефоне — шторка снизу: родной <dialog>,
 * строки по 44 px, ✕ и затемнение закрывают; фокус — на самой шторке, дальше Tab. Выбор срабатывает прямо
 * в щелчке — буфер обмена Safari пускает запись только во время него (lib/clipboard.ts). anchor — элемент,
 * от левого края которого открывается меню (у Copy SVG ▾ — вся кнопка, а не стрелка).
 */
export function ChoiceMenu({
  lang,
  title,
  items,
  onChoose,
  anchor,
  children,
}: {
  lang: Lang;
  /** Заголовок шторки и подпись меню для скринридера. */
  title: string;
  items: ChoiceItem[];
  onChoose: (id: string) => void;
  anchor?: RefObject<HTMLElement | null>;
  /** Кнопка, которая открывает меню. */
  children: ReactElement;
}) {
  const t = DICTIONARIES[lang];
  const phone = usePhone();
  const [offset, setOffset] = useState<number | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const close = () => {
    if (sheet.current !== null) closeAnimated(sheet.current);
  };
  const dismiss = useDialogDismiss(close);
  useMobileSheet(sheet, phone);
  const titleId = useId();
  useEffect(() => {
    if (phone) setOffset(null);
  }, [phone]);
  const choose = (id: string) => {
    sheet.current?.close();
    onChoose(id);
  };
  if (!phone) {
    return (
      <DropdownMenu
        open={offset !== null}
        onOpenChange={(next) => {
          if (!next) {
            setOffset(null);
            return;
          }
          const shift =
            anchor?.current && trigger.current
              ? anchor.current.getBoundingClientRect().left -
                trigger.current.getBoundingClientRect().left
              : 0;
          setOffset(shift);
        }}
      >
        <DropdownMenuTrigger asChild ref={trigger}>
          {children}
        </DropdownMenuTrigger>
        <Primitive.Portal>
          <Primitive.Content
            align="start"
            alignOffset={offset ?? 0}
            sideOffset={8}
            className="ip-menu"
            aria-label={title}
          >
            {items.map((item) => (
              <Fragment key={item.id}>
                {item.separated ? (
                  <Primitive.Separator className="ip-menu-separator" />
                ) : null}
                <Primitive.Item
                  className="ip-menu-item"
                  onSelect={() => onChoose(item.id)}
                >
                  <span>{item.label}</span>
                  {item.checked ? (
                    <Icon
                      icon="material-symbols:check"
                      className="ip-menu-check"
                      label={t.ipSelected}
                    />
                  ) : null}
                </Primitive.Item>
              </Fragment>
            ))}
          </Primitive.Content>
        </Primitive.Portal>
      </DropdownMenu>
    );
  }

  const openSheet = () => {
    trigger.current?.focus({ preventScroll: true });
    sheet.current?.showModal();
    heading.current?.focus({ preventScroll: true });
  };
  return (
    <>
      {/* Открываем по завершённому тапу, чтобы его же отпускание не закрыло шторку через затемнение. */}
      <Slot.Root
        ref={trigger}
        aria-haspopup="dialog"
        aria-controls={`${titleId}-sheet`}
        data-dropdown-trigger=""
        onClick={openSheet}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            openSheet();
          }
        }}
      >
        {children}
      </Slot.Root>
      {/* Щелчок мимо шторки попадает в сам <dialog> (его ::backdrop) — закрыть. */}
      <dialog
        id={`${titleId}-sheet`}
        ref={sheet}
        className="mobile-sheet ip-sheet"
        aria-labelledby={titleId}
        {...dismiss}
      >
        <div className="ip-sheet-body">
          <SheetHeader
            lang={lang}
            id={titleId}
            heading={heading}
            title={title}
            onClose={close}
          />
          <ul className="ip-sheet-list sheet-scroll">
            {items.map((item) => (
              <li
                key={item.id}
                className={item.separated ? "ip-sheet-separated" : undefined}
              >
                <button
                  type="button"
                  className="ip-sheet-item"
                  onClick={() => choose(item.id)}
                >
                  <span>{item.label}</span>
                  {item.checked ? (
                    <Icon
                      icon="material-symbols:check"
                      className="ip-menu-check"
                      label={t.ipSelected}
                    />
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </dialog>
    </>
  );
}
