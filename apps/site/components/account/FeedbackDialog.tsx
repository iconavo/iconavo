"use client";

import { Icon } from "@iconavo-ui/react";
import { DropdownMenu as Primitive } from "radix-ui";
import {
  type DragEvent,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { type MessageKey, useSession } from "../../lib/account";
import { getSets, orderSets } from "../../lib/catalog";
import {
  browserOf,
  FEEDBACK_LIMITS,
  type FeedbackField,
  type FeedbackKind,
  feedbackApi,
  feedbackErrorOf,
  feedbackPanelStore,
  feedbackRequestStore,
  pageOf,
  SCREENSHOT,
  screenshotProblem,
  useFeedbackRequest,
} from "../../lib/feedback";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { usePanelOpen } from "../../lib/panel-store";
import { toastStore } from "../../lib/toast";
import { CabinetDialog } from "./CabinetDialog";
import { Field, TextArea } from "./fields";

type Errors = Partial<Record<FeedbackField | "form", MessageKey>>;

type Draft = {
  text: string;
  icons: string;
  family: string;
  use: string;
  feature: string;
  why: string;
  rating: number;
  file: File | null;
};

const EMPTY_DRAFT: Draft = {
  text: "",
  icons: "",
  family: "",
  use: "",
  feature: "",
  why: "",
  rating: 0,
  file: null,
};
const drafts = new Map<string, Partial<Record<FeedbackKind, Draft>>>();
const listeners = new Set<() => void>();

function subscribeDrafts(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function writeDraft(owner: string, kind: FeedbackKind, draft?: Draft) {
  const forms = drafts.get(owner) ?? {};
  if (draft === undefined) delete forms[kind];
  else forms[kind] = draft;
  drafts.set(owner, forms);
  for (const listener of listeners) listener();
}

const TITLES: Record<FeedbackKind, MessageKey> = {
  bug: "feedbackBugTitle",
  icons: "feedbackIconsTitle",
  feature: "feedbackFeatureTitle",
  feedback: "feedbackTitle",
};
const TEXTS: Record<FeedbackKind, MessageKey> = {
  bug: "feedbackBugText",
  icons: "feedbackIconsText",
  feature: "feedbackFeatureText",
  feedback: "feedbackText",
};
const ACTIONS: Record<FeedbackKind, MessageKey> = {
  bug: "feedbackSendReport",
  icons: "feedbackSendRequest",
  feature: "feedbackSendRequest",
  feedback: "feedbackSend",
};
const THANKS: Record<FeedbackKind, MessageKey> = {
  bug: "feedbackSentReport",
  icons: "feedbackSentRequest",
  feature: "feedbackSentRequest",
  feedback: "feedbackSentFeedback",
};

/**
 * Окна обратной связи (кадры K2–K6 макета «Личный кабинет») — из меню аккаунта, отдельным куском сборки,
 * как окно входа. Оболочка — окно кабинета (CabinetDialog): 440 px, «Cancel» и главная кнопка, на телефоне —
 * шторка. После отправки — сообщение «Thanks! We got your report» (K3).
 */
export default function FeedbackDialog({
  lang,
  families,
}: {
  lang: Lang;
  families: Record<string, string>;
}) {
  const t = DICTIONARIES[lang];
  const open = usePanelOpen(feedbackPanelStore);
  const request = useFeedbackRequest();
  const kind = request.kind;
  const session = useSession();
  const owner = session.status === "signed-in" ? session.user.email : "";
  const draft = useSyncExternalStore(
    subscribeDrafts,
    () => drafts.get(owner)?.[kind] ?? EMPTY_DRAFT,
    () => EMPTY_DRAFT,
  );
  const { text, icons, family, use, feature, why, rating, file } = draft;
  const edit = (patch: Partial<Draft>) =>
    writeDraft(owner, kind, {
      ...(drafts.get(owner)?.[kind] ?? EMPTY_DRAFT),
      ...patch,
    });
  const opener = useRef<HTMLElement | null>(null);
  const ids = {
    text: useId(),
    icons: useId(),
    use: useId(),
    feature: useId(),
    why: useId(),
    better: useId(),
  };
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const working = useRef(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: request.serial changes for each opening
  useEffect(() => {
    opener.current = request.opener;
    setErrors({});
  }, [request.serial]);

  const clear = (field: keyof Errors) =>
    setErrors((prev) => ({ ...prev, [field]: undefined, form: undefined }));

  async function send() {
    if (working.current) return;
    const problems: Errors = {};
    if (kind === "bug" && text.trim() === "") {
      problems.text = "feedbackErrorText";
    }
    if (kind === "icons" && icons.trim() === "") {
      problems.icons = "feedbackErrorIcons";
    }
    if (kind === "feature" && feature.trim() === "") {
      problems.feature = "feedbackErrorFeature";
    }
    if (kind === "feedback" && rating === 0) {
      problems.rating = "feedbackErrorRating";
    }
    if (Object.keys(problems).length > 0) {
      setErrors(problems);
      return;
    }
    const form = new FormData();
    form.set("kind", kind);
    if (kind === "bug") {
      form.set("text", text);
      form.set("page", pageOf(location.href));
      form.set("browser", browserOf(navigator.userAgent));
      if (file !== null) form.set("screenshot", file, file.name);
    } else if (kind === "icons") {
      form.set("icons", icons);
      if (family !== "") form.set("family", family);
      form.set("use", use);
    } else if (kind === "feature") {
      form.set("feature", feature);
      form.set("why", why);
    } else {
      form.set("rating", String(rating));
      form.set("text", text);
    }
    working.current = true;
    setBusy(true);
    try {
      const reply = await feedbackApi.send(form);
      if (reply.ok) {
        if (drafts.get(owner)?.[kind] === draft) writeDraft(owner, kind);
        if (feedbackRequestStore.get().serial === request.serial)
          feedbackPanelStore.set(false);
        toastStore.show(t[THANKS[kind]], undefined, "success");
        return;
      }
      if (feedbackRequestStore.get().serial !== request.serial) return;
      const error = feedbackErrorOf(reply.code);
      setErrors({ [error.field ?? "form"]: error.message });
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  return (
    <CabinetDialog
      lang={lang}
      name={`feedback-${kind}`}
      open={open}
      onClose={() => feedbackPanelStore.set(false)}
      title={t[TITLES[kind]]}
      description={t[TEXTS[kind]]}
      action={t[ACTIONS[kind]]}
      busy={busy}
      onSubmit={() => void send()}
      opener={opener}
    >
      {kind === "bug" ? (
        <>
          <TextArea
            t={t}
            id={ids.text}
            label={t.feedbackBugField}
            value={text}
            maxLength={FEEDBACK_LIMITS.text}
            onChange={(value) => {
              edit({ text: value });
              clear("text");
            }}
            error={errors.text}
          />
          <ScreenshotDrop
            lang={lang}
            file={file}
            error={errors.file}
            onFile={(next) => {
              edit({ file: next });
              clear("file");
            }}
            onProblem={() => setErrors({ file: "feedbackErrorFile" })}
          />
        </>
      ) : null}
      {kind === "icons" ? (
        <>
          <Field
            t={t}
            id={ids.icons}
            label={t.feedbackIconsField}
            value={icons}
            maxLength={FEEDBACK_LIMITS.short}
            autoComplete="off"
            onChange={(value) => {
              edit({ icons: value });
              clear("icons");
            }}
            error={errors.icons}
          />
          <FamilyMenu
            lang={lang}
            families={families}
            value={family}
            onChange={(value) => edit({ family: value })}
          />
          <TextArea
            t={t}
            id={ids.use}
            label={t.feedbackIconsUse}
            value={use}
            maxLength={FEEDBACK_LIMITS.text}
            onChange={(value) => edit({ use: value })}
          />
        </>
      ) : null}
      {kind === "feature" ? (
        <>
          <Field
            t={t}
            id={ids.feature}
            label={t.feedbackFeatureField}
            value={feature}
            maxLength={FEEDBACK_LIMITS.short}
            autoComplete="off"
            onChange={(value) => {
              edit({ feature: value });
              clear("feature");
            }}
            error={errors.feature}
          />
          <TextArea
            t={t}
            id={ids.why}
            label={t.feedbackFeatureWhy}
            value={why}
            maxLength={FEEDBACK_LIMITS.text}
            onChange={(value) => edit({ why: value })}
          />
        </>
      ) : null}
      {kind === "feedback" ? (
        <>
          <Stars
            lang={lang}
            value={rating}
            error={errors.rating}
            onChange={(value) => {
              edit({ rating: value });
              clear("rating");
            }}
          />
          <TextArea
            t={t}
            id={ids.better}
            label={t.feedbackBetter}
            value={text}
            maxLength={FEEDBACK_LIMITS.text}
            onChange={(value) => edit({ text: value })}
          />
        </>
      ) : null}
      {errors.form === undefined ? null : (
        <p className="auth-note auth-note-error" role="alert">
          {t[errors.form]}
        </p>
      )}
      {/* «We’ll reply from support@iconavo.dev» — только у ошибки, как в кадре K2; адрес поддержки вместо почты
          человека — решение владельца 30 ноября 2026 (ADR-0055). Ответить владелец может на любое письмо. */}
      {kind !== "bug" ? null : <p className="auth-note">{t.feedbackReply}</p>}
    </CabinetDialog>
  );
}

/**
 * «Add a screenshot» (кадр K2): пунктирная рамка, щелчок или перетаскивание файла; выбранный — имя и ✕.
 * Поле файла внутри подписи — до него доходят с клавиатуры.
 */
function ScreenshotDrop({
  lang,
  file,
  error,
  onFile,
  onProblem,
}: {
  lang: Lang;
  file: File | null;
  error?: MessageKey;
  onFile: (file: File | null) => void;
  onProblem: () => void;
}) {
  const t = DICTIONARIES[lang];
  const [over, setOver] = useState(false);
  const noteId = useId();
  const take = (next: File | undefined) => {
    if (next === undefined) return;
    if (screenshotProblem(next)) {
      onProblem();
      return;
    }
    onFile(next);
  };
  if (file !== null) {
    return (
      <div className="feedback-shot">
        <Icon
          icon="material-symbols:check-circle"
          className="feedback-shot-icon"
        />
        <span className="feedback-shot-name">{file.name}</span>
        <button
          type="button"
          className="feedback-shot-remove"
          aria-label={t.feedbackShotRemove}
          onClick={() => onFile(null)}
        >
          <Icon icon="material-symbols:close" data-live="turn" />
        </button>
      </div>
    );
  }
  return (
    <div
      className="auth-input"
      data-invalid={error === undefined ? undefined : ""}
    >
      <label
        className="feedback-drop"
        data-over={over ? "" : undefined}
        onDragOver={(e: DragEvent) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e: DragEvent) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer.files[0]);
        }}
      >
        <input
          type="file"
          className="feedback-drop-input"
          accept={SCREENSHOT.types.join(",")}
          aria-describedby={noteId}
          onChange={(e) => {
            take(e.currentTarget.files?.[0]);
            e.currentTarget.value = "";
          }}
        />
        <Icon icon="material-symbols:upload" className="feedback-drop-icon" />
        <span className="feedback-drop-title">{t.feedbackShotAdd}</span>
        <span id={noteId} className="feedback-drop-hint">
          {t.feedbackShotHint}
        </span>
      </label>
      {error === undefined ? null : (
        <p className="auth-note auth-note-error" role="alert">
          {t[error]}
        </p>
      )}
    </div>
  );
}

/**
 * «Any family ▾» (кадр K4): поле-кнопка и меню наборов. Меню — внутри окна (portal в сам <dialog>): окно
 * модальное, и всё вне его неактивно. Esc закрывает только меню.
 */
function FamilyMenu({
  lang,
  families,
  value,
  onChange,
}: {
  lang: Lang;
  families: Record<string, string>;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = DICTIONARIES[lang];
  const [open, setOpen] = useState(false);
  const [sets, setSets] = useState(families);
  const latest = useRef<Record<string, string> | null>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let live = true;
    getSets().then(
      (all) => {
        if (!live) return;
        // Свежие наборы попадут в следующее открытие. Текущий список остаётся под курсором.
        latest.current = Object.fromEntries(
          Object.entries(all).map(([id, set]) => [id, set.name]),
        );
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);

  const current = value === "" ? t.feedbackAnyFamily : (sets[value] ?? value);

  return (
    <Primitive.Root
      modal={false}
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setSets(latest.current ?? families);
          setContainer(trigger.current?.closest("dialog") ?? null);
        }
        setOpen(next);
      }}
    >
      <Primitive.Trigger asChild>
        <button
          ref={trigger}
          type="button"
          className="feedback-select"
          aria-label={`${t.feedbackFamily}: ${current}`}
        >
          <span className="feedback-select-value">{current}</span>
          <Icon
            icon="material-symbols:keyboard-arrow-down"
            className="feedback-select-icon"
            data-live="menu"
          />
        </button>
      </Primitive.Trigger>
      <Primitive.Portal container={container}>
        <Primitive.Content
          align="start"
          sideOffset={4}
          className="feedback-menu"
          aria-label={t.feedbackFamily}
          onEscapeKeyDown={(e) => {
            // Esc закрывает меню, а окно — нет: отменённое нажатие окно не закрывает.
            e.preventDefault();
            setOpen(false);
          }}
        >
          <Primitive.RadioGroup value={value} onValueChange={onChange}>
            {["", ...orderSets(Object.keys(sets))].map((id) => (
              <Primitive.RadioItem
                key={id}
                value={id}
                className="feedback-menu-item"
              >
                <span className="feedback-menu-check">
                  <Primitive.ItemIndicator>
                    <Icon icon="material-symbols:check" />
                  </Primitive.ItemIndicator>
                </span>
                {id === "" ? t.feedbackAnyFamily : sets[id]}
              </Primitive.RadioItem>
            ))}
          </Primitive.RadioGroup>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

/**
 * Звёзды (кадр K6): пять настоящих радиокнопок, скрытых за значками, — Tab попадает на выбранную, стрелки
 * меняют оценку, скринридер читает «4 of 5».
 */
function Stars({
  lang,
  value,
  error,
  onChange,
}: {
  lang: Lang;
  value: number;
  error?: MessageKey;
  onChange: (value: number) => void;
}) {
  const t = DICTIONARIES[lang];
  const name = useId();
  const noteId = useId();
  return (
    <div
      className="auth-input"
      data-invalid={error === undefined ? undefined : ""}
    >
      <fieldset
        className="feedback-stars"
        aria-describedby={error === undefined ? undefined : noteId}
      >
        <legend className="sr-only">{t.feedbackText}</legend>
        {[1, 2, 3, 4, 5].map((n) => (
          <label
            key={n}
            className="feedback-star"
            data-on={n <= value ? "" : undefined}
          >
            <input
              type="radio"
              name={name}
              value={n}
              className="sr-only"
              checked={value === n}
              onChange={() => onChange(n)}
            />
            <Icon
              icon={
                n <= value
                  ? "material-symbols:star"
                  : "material-symbols:star-outline"
              }
            />
            <span className="sr-only">
              {t.feedbackStar.replace("{n}", String(n))}
            </span>
          </label>
        ))}
      </fieldset>
      {error === undefined ? null : (
        <p id={noteId} className="auth-note auth-note-error">
          {t[error]}
        </p>
      )}
    </div>
  );
}
