"use client";

import { Icon } from "@iconavo-ui/react";
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
} from "react";
import { FIRST_FIELD, OPEN_DIALOG } from "../../lib/account";
import { usePhone } from "../../lib/grid-settings";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { useDialogDismiss, useMobileSheet } from "../../lib/mobile-sheet";
import { closeAnimated } from "../../lib/panel-store";
import { SheetHeader } from "../ui/MobileSheet";
import { useSheetDiscard } from "./useSheetDiscard";

/**
 * Окно кабинета (кадры C2, D2, E2, F2 и B2 макета «Личный кабинет»): 440 px посередине на bg/surfaceMuted, «×
 * Close», заголовок 24/28, пояснение, поля, черта и внизу две кнопки — «Cancel» и главная (лимонная или
 * красная у удаления). На телефоне — шторка снизу по высоте содержимого. Родной модальный <dialog>: фокус
 * внутри, Esc и щелчок мимо закрывают, фокус возвращается на кнопку, которая открыла окно.
 */
export function CabinetDialog({
  lang,
  open,
  onClose,
  title,
  description,
  children,
  action,
  danger,
  busy,
  dirty = false,
  onSubmit,
  back,
  name,
  step,
  opener,
}: {
  lang: Lang;
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  /** Главная кнопка. */
  action: string;
  /** Главная кнопка — красная (удаление). */
  danger?: boolean;
  busy?: boolean;
  dirty?: boolean;
  onSubmit: () => void;
  /** «Back» вместо «Cancel» — у второго шага (код). */
  back?: () => void;
  /** Имя окна для проверок: data-dialog. */
  name: string;
  /** Шаг окна (почта → код): сменился — фокус в первое поле нового шага. */
  step?: string;
  /**
   * Кнопка, которая открыла окно: туда вернётся фокус. Нужна явно — Safari и WebKit не ставят фокус на
   * кнопку по щелчку, и document.activeElement у них при открытии — body. Нет — тот, кто в фокусе.
   */
  opener?: { readonly current: HTMLElement | null };
}) {
  const t = DICTIONARIES[lang];
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const returnTo = useRef<Element | null>(null);
  const phone = usePhone();
  // Открыто ли окно по мнению страницы: закрыл браузер (Esc) — сказать странице; закрыла сама страница
  // (окно сменилось другим) — молчать, иначе событие close закрыло бы и новое окно.
  const wanted = useRef(open);
  const titleId = useId();
  const { requestClose, prompt } = useSheetDiscard(
    lang,
    open,
    phone && dirty,
    () => {
      if (phone && dialog.current !== null) closeAnimated(dialog.current);
      else onClose();
    },
  );
  const dismiss = useDialogDismiss(requestClose);
  useMobileSheet(dialog);

  /** Фокус — в первое поле; на телефоне и без полей — на заголовок (клавиатура не закрывает шторку). */
  const focusFirst = () => {
    const field = dialog.current?.querySelector<HTMLInputElement>(FIRST_FIELD);
    if (field == null || phone) {
      heading.current?.focus({ preventScroll: true });
    } else {
      field.focus();
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: окно открывается и закрывается только по open
  useEffect(() => {
    wanted.current = open;
    const el = dialog.current;
    if (el === null) return;
    if (open && !el.open) {
      returnTo.current = opener?.current ?? document.activeElement;
      el.showModal();
      focusFirst();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  // Следующий шаг того же окна (почта → код) — фокус в его первое поле.
  // biome-ignore lint/correctness/useExhaustiveDependencies: только при смене шага
  useEffect(() => {
    if (dialog.current?.open) focusFirst();
  }, [step]);

  // Esc закрывает только окно: панель иконки и меню за ним его не получают.
  useEffect(() => {
    const el = dialog.current;
    if (el === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") e.stopPropagation();
    };
    el.addEventListener("keydown", onKey);
    return () => el.removeEventListener("keydown", onKey);
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!busy) onSubmit();
  };

  return (
    <dialog
      ref={dialog}
      className="mobile-sheet cabinet-dialog"
      aria-labelledby={titleId}
      data-dialog={name}
      onClose={() => {
        if (dialog.current?.open) return;
        if (wanted.current) {
          wanted.current = false;
          onClose();
        }
        // Фокус — на кнопку, которая открыла окно, если его не сменило другое окно.
        const back = returnTo.current;
        if (
          back instanceof HTMLElement &&
          back.isConnected &&
          document.querySelector(OPEN_DIALOG) === null
        ) {
          back.focus({ preventScroll: true });
        }
      }}
      {...dismiss}
    >
      <form className="cabinet-dialog-form" noValidate onSubmit={submit}>
        {phone ? (
          <SheetHeader
            lang={lang}
            id={titleId}
            heading={heading}
            title={title}
            onBack={back}
            onClose={requestClose}
          />
        ) : null}
        <div className="sheet-scroll cabinet-scroll">
          <div className="cabinet-dialog-head">
            {phone ? null : (
              <>
                <button
                  type="button"
                  className="auth-nav-button"
                  onClick={onClose}
                >
                  <Icon
                    icon="material-symbols:close"
                    className="auth-nav-icon"
                    data-live="turn"
                  />
                  {t.authClose}
                </button>
                <h2
                  id={titleId}
                  ref={heading}
                  tabIndex={-1}
                  className="auth-title"
                >
                  {title}
                </h2>
              </>
            )}
            {description === undefined ? null : (
              <p className="auth-description">{description}</p>
            )}
          </div>
          {children === undefined ? null : (
            <div className="cabinet-dialog-body">{children}</div>
          )}
        </div>
        <div className="auth-divider" />
        <div className="cabinet-dialog-foot">
          <button
            type="button"
            className="cabinet-secondary"
            onClick={back ?? requestClose}
          >
            {back === undefined ? t.cancel : t.authBack}
          </button>
          <button
            type="submit"
            className={danger ? "cabinet-danger" : "auth-primary"}
            aria-disabled={busy ? "true" : undefined}
          >
            {action}
          </button>
        </div>
      </form>
      {phone ? prompt : null}
    </dialog>
  );
}
