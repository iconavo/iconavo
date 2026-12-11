"use client";

import { Icon } from "@iconavo-ui/react";
import {
  createContext,
  type PointerEvent,
  type ReactNode,
  type Ref,
  useRef,
} from "react";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { clearSheetDrag } from "../../lib/panel-store";

/** Меню панели иконки остаются внутри её модальной области. */
export const SheetMenuContainer = createContext<HTMLElement | null>(null);

const SWIPE_THRESHOLD = 64;

export function SheetHeader({
  lang,
  id,
  heading,
  title,
  secondary,
  actions,
  onClose,
  onBack,
}: {
  lang: Lang;
  id?: string | undefined;
  heading: Ref<HTMLHeadingElement>;
  title: ReactNode;
  secondary?: ReactNode;
  actions?: ReactNode;
  onClose: () => void;
  onBack?: (() => void) | undefined;
}) {
  const t = DICTIONARIES[lang];
  const gesture = useRef<{
    id: number;
    x: number;
    y: number;
    vertical?: boolean;
  } | null>(null);
  const suppressClick = useRef(false);

  function reset(event: PointerEvent<HTMLButtonElement>) {
    if (gesture.current?.id !== event.pointerId) return;
    gesture.current = null;
    const sheet = event.currentTarget.closest<HTMLElement>(".mobile-sheet");
    if (sheet !== null) clearSheetDrag(sheet);
  }

  function start(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    gesture.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    };
    suppressClick.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const start = gesture.current;
    if (start?.id !== event.pointerId) return;
    const dx = Math.abs(event.clientX - start.x);
    const dy = event.clientY - start.y;
    if (start.vertical === undefined && Math.max(dx, Math.abs(dy)) >= 8) {
      start.vertical = Math.abs(dy) > dx;
      suppressClick.current = true;
    }
    if (!start.vertical) return;
    const sheet = event.currentTarget.closest<HTMLElement>(".mobile-sheet");
    if (sheet === null) return;
    if (dy <= 0 && !sheet.hasAttribute("data-sheet-dragging")) return;
    sheet.dataset.sheetDragging = "";
    sheet.style.setProperty("--sheet-drag", `${Math.max(0, dy)}px`);
  }

  function finish(event: PointerEvent<HTMLButtonElement>) {
    const start = gesture.current;
    if (start?.id !== event.pointerId) return;
    const dy = event.clientY - start.y;
    if (start.vertical && dy >= SWIPE_THRESHOLD) {
      // Анимация ухода или её копия считывает положение, в котором отпустили ручку.
      gesture.current = null;
      onClose();
      return;
    }
    reset(event);
  }

  return (
    <div className="sheet-header">
      <button
        type="button"
        className="sheet-grip"
        aria-label={t.sheetGripClose}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={reset}
        onLostPointerCapture={reset}
        onClick={(event) => {
          if (event.detail !== 0 && suppressClick.current) return;
          onClose();
        }}
      />
      <div className="sheet-title-row">
        {onBack === undefined ? null : (
          <button
            type="button"
            className="sheet-header-button"
            aria-label={t.authBack}
            onClick={onBack}
          >
            <Icon icon="material-symbols:arrow-back" data-live="left" />
          </button>
        )}
        <div className="sheet-heading">
          <h2 id={id} ref={heading} tabIndex={-1} className="sheet-title">
            {title}
          </h2>
          {secondary}
        </div>
        {actions}
        <button
          type="button"
          className="sheet-header-button"
          aria-label={t.panelClose}
          onClick={onClose}
        >
          <Icon icon="material-symbols:close" data-live="turn" />
        </button>
      </div>
    </div>
  );
}
