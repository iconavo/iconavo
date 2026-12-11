"use client";

import { useEffect, useId, useRef } from "react";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { useDialogDismiss } from "../../lib/mobile-sheet";
import { clearSheetDrag } from "../../lib/panel-store";

/** Родное вложенное окно возвращает фокус к форме, когда пользователь выбирает «Остаться». */
export function useSheetDiscard(
  lang: Lang,
  open: boolean,
  dirty: boolean,
  close: () => void,
) {
  const t = DICTIONARIES[lang];
  const dialog = useRef<HTMLDialogElement>(null);
  const stay = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const textId = useId();
  const dismiss = useDialogDismiss(() => dialog.current?.close());

  useEffect(() => {
    if (!open) dialog.current?.close();
  }, [open]);

  return {
    requestClose() {
      if (!dirty) {
        close();
        return;
      }
      if (dialog.current?.open === false) {
        const sheet = dialog.current.closest<HTMLElement>(".mobile-sheet");
        if (sheet !== null) clearSheetDrag(sheet);
        dialog.current.showModal();
        stay.current?.focus({ preventScroll: true });
      }
    },
    prompt: (
      <dialog
        ref={dialog}
        className="sheet-discard"
        role="alertdialog"
        aria-labelledby={titleId}
        aria-describedby={textId}
        onClose={(event) => event.stopPropagation()}
        {...dismiss}
      >
        <div className="sheet-discard-card">
          <h2 id={titleId} className="sheet-discard-title">
            {t.sheetDiscardTitle}
          </h2>
          <p id={textId} className="sheet-discard-text">
            {t.sheetDiscardText}
          </p>
          <div className="sheet-discard-actions">
            <button
              type="button"
              ref={stay}
              className="cabinet-secondary sheet-discard-stay"
              onClick={() => dialog.current?.close()}
            >
              {t.sheetStay}
            </button>
            <button
              type="button"
              className="cabinet-secondary"
              onClick={() => {
                dialog.current?.close();
                close();
              }}
            >
              {t.sheetDiscard}
            </button>
          </div>
        </div>
      </dialog>
    ),
  };
}
