"use client";

import { Icon } from "@iconavo-ui/react";
import {
  type ReactNode,
  type Ref,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { CODE_LENGTH, digitsOnly, type MessageKey } from "../../lib/account";
import type { Dictionary } from "../../lib/i18n";
import { motionMs, reducedMotion } from "../../lib/motion";
import { useSpotlight, useSpotlightCells } from "../../lib/spotlight";

/** Моргание глаза пароля, мс, — если стили не прочитались (--motion-blink в app/globals.css). */
const BLINK_MS = 260;

/**
 * Поле окна входа (компонент Input макета): подпись внутри рамки 44 px. Пустое поле — подпись вместо
 * подсказки; в фокусе — подпись сверху мелко, значение ниже; заполненное без фокуса — только значение
 * (подпись остаётся для скринридера). Всё это — стилями по :focus-within и :placeholder-shown. Рамку
 * фокуса и свет за курсором рисует прожектор (lib/spotlight.ts, ADR-0038). Ошибка — красная рамка и текст
 * под полем, подсказка — серым там же.
 */
export function Field({
  t,
  id,
  label,
  type = "text",
  value,
  onChange,
  autoComplete,
  error,
  hint,
  inputRef,
  trailing,
  onBlur,
  maxLength,
}: {
  t: Dictionary;
  id: string;
  label: string;
  type?: "text" | "email" | "password";
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  error?: MessageKey;
  hint?: string;
  inputRef?: Ref<HTMLInputElement>;
  /** Кнопка справа в рамке — «показать пароль». */
  trailing?: ReactNode;
  /** Поле потеряло фокус — имя в кабинете сохраняется так. */
  onBlur?: () => void;
  maxLength?: number;
}) {
  const note = `${id}-note`;
  const spotlight = useSpotlight<HTMLDivElement>();
  return (
    <div
      className="auth-input"
      data-invalid={error === undefined ? undefined : ""}
    >
      <div
        ref={spotlight}
        className="auth-field spot"
        data-trailing={trailing === undefined ? undefined : ""}
      >
        <input
          ref={inputRef}
          id={id}
          className="auth-field-input"
          type={type}
          value={value}
          placeholder=" "
          autoComplete={autoComplete}
          spellCheck={false}
          autoCapitalize="off"
          aria-invalid={error === undefined ? undefined : true}
          aria-describedby={
            error !== undefined || hint !== undefined ? note : undefined
          }
          onChange={(e) => onChange(e.currentTarget.value)}
          {...(onBlur === undefined ? {} : { onBlur })}
          {...(maxLength === undefined ? {} : { maxLength })}
        />
        <label className="auth-label-clip" htmlFor={id}>
          <span className="auth-field-label">{label}</span>
        </label>
        {trailing}
      </div>
      {error !== undefined ? (
        <p id={note} className="auth-note auth-note-error">
          {t[error]}
        </p>
      ) : hint !== undefined ? (
        <p id={note} className="auth-note">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Многострочное поле (обратная связь, кадры K2–K6): рамка 112 px, подпись внутри. Пустое — подпись вместо
 * подсказки сверху; в фокусе и заполненное — подпись маленькая сверху, текст ниже.
 */
export function TextArea({
  t,
  id,
  label,
  value,
  onChange,
  error,
  maxLength,
}: {
  t: Dictionary;
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: MessageKey;
  maxLength?: number;
}) {
  const note = `${id}-note`;
  const spotlight = useSpotlight<HTMLDivElement>();
  return (
    <div
      className="auth-input"
      data-invalid={error === undefined ? undefined : ""}
    >
      <div ref={spotlight} className="auth-field auth-field-area spot">
        <textarea
          id={id}
          className="auth-field-textarea"
          value={value}
          placeholder=" "
          aria-invalid={error === undefined ? undefined : true}
          aria-describedby={error === undefined ? undefined : note}
          onChange={(e) => onChange(e.currentTarget.value)}
          {...(maxLength === undefined ? {} : { maxLength })}
        />
        <label className="auth-label-clip" htmlFor={id}>
          <span className="auth-area-label">{label}</span>
        </label>
      </div>
      {error === undefined ? null : (
        <p id={note} className="auth-note auth-note-error">
          {t[error]}
        </p>
      )}
    </div>
  );
}

/**
 * Пароль с кнопкой «показать» (значок глаза макета). Глаз «моргает» (ADR-0038, уточнение «движение полей
 * ввода»): сжимается по высоте, посередине моргания меняется рисунок; поле и кнопка меняются сразу. С
 * «уменьшить движение» — без моргания.
 */
export function PasswordField(
  props: Omit<Parameters<typeof Field>[0], "type" | "trailing">,
) {
  const [shown, setShown] = useState(false);
  /** Какой глаз нарисован: отстаёт от shown на половину моргания. */
  const [drawn, setDrawn] = useState(false);
  /** Набор кадров моргания: смена «1» ↔ «2» начинает его заново (app/globals.css). */
  const [blink, setBlink] = useState<"1" | "2">();
  const swap = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(swap.current), []);
  const toggle = () => {
    const next = !shown;
    setShown(next);
    clearTimeout(swap.current);
    if (reducedMotion()) {
      setDrawn(next);
      return;
    }
    setBlink((b) => (b === "1" ? "2" : "1"));
    swap.current = setTimeout(
      () => setDrawn(next),
      motionMs("--motion-blink", BLINK_MS) / 2,
    );
  };
  return (
    <Field
      {...props}
      type={shown ? "text" : "password"}
      trailing={
        <button
          type="button"
          className="auth-eye"
          aria-label={props.t.authShowPassword}
          aria-pressed={shown}
          data-blink={blink}
          onClick={toggle}
        >
          <Icon
            icon={
              drawn
                ? "material-symbols:visibility-off"
                : "material-symbols:visibility"
            }
          />
        </button>
      }
    />
  );
}

/**
 * Код из письма (компонент Code Input макета): шесть клеток 52 × 56 — рисунок, а вводит одно настоящее поле
 * поверх них, прозрачное. Так работают вставка целиком, подсказка кода из письма у телефона
 * (autocomplete=one-time-code) и скринридер: для него это одно поле «Код из письма». Курсор над клетками —
 * свет по их рамкам (lib/spotlight.ts); активная клетка — рамкой и кареткой.
 */
export function CodeField({
  t,
  value,
  onChange,
  error,
  inputRef,
}: {
  t: Dictionary;
  value: string;
  onChange: (value: string) => void;
  error?: MessageKey;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const id = useId();
  const note = `${id}-note`;
  const [focused, setFocused] = useState(false);
  const active = Math.min(value.length, CODE_LENGTH - 1);
  const spotlight = useSpotlightCells<HTMLDivElement>(".auth-code-cell");
  return (
    <div
      className="auth-input auth-code"
      data-invalid={error === undefined ? undefined : ""}
    >
      <div ref={spotlight} className="auth-code-box">
        <input
          ref={inputRef}
          id={id}
          className="auth-code-input"
          value={value}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={CODE_LENGTH}
          aria-label={t.authCode}
          aria-invalid={error === undefined ? undefined : true}
          aria-describedby={error === undefined ? undefined : note}
          onChange={(e) => onChange(digitsOnly(e.currentTarget.value))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        <span className="auth-code-cells" aria-hidden="true">
          {Array.from({ length: CODE_LENGTH }, (_, i) => {
            // Активная — первая пустая клетка: в ней вместо цифры каретка.
            const caret = focused && i === active && value.length < CODE_LENGTH;
            return (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: клетки постоянные, по порядку
                key={i}
                className="auth-code-cell spot"
                data-active={caret ? "" : undefined}
              >
                {caret ? (
                  <span className="auth-code-caret" />
                ) : (
                  (value[i] ?? "")
                )}
              </span>
            );
          })}
        </span>
      </div>
      {error === undefined ? null : (
        <p id={note} className="auth-note auth-note-error">
          {t[error]}
        </p>
      )}
    </div>
  );
}
