"use client";

import { Icon } from "@iconavo-ui/react";
import { createPortal } from "react-dom";
import { countOf, ICON_FORMS } from "../../lib/format";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { type SearchStatus as Status, statusSpeech } from "../../lib/search";
import { Button } from "../ui/button";

/**
 * Временные индикаторы поиска — в поле общей раскладки (ADR-0040). Сообщения о сбоях и объяснение
 * похожей выдачи остаются перед результатами, вместе с действиями «Повторить» и «Изменить запрос».
 * Экранному диктору — отдельная фраза в строке role="status".
 */
export function SearchStatus({
  lang,
  fieldSlot,
  status,
  onRetry,
  onEdit,
}: {
  lang: Lang;
  fieldSlot?: HTMLElement | null;
  status: Status;
  onRetry: () => void;
  onEdit: () => void;
}) {
  const t = DICTIONARIES[lang];
  if (status.kind === "none") return null;
  if (status.kind === "meaning-only") {
    return (
      <>
        <span className="search-badge" aria-hidden="true">
          <span className="search-badge-mark">≈</span>
          {t.searchStepMeaning}
        </span>
        <span>{t.searchNoExact}</span>
        <button type="button" className="search-edit" onClick={onEdit}>
          {t.searchEdit}
        </button>
      </>
    );
  }
  const { words, meaning, added } = status;
  const inField =
    fieldSlot != null && (meaning === "pending" || meaning === "done");
  const check = (
    <Icon icon="material-symbols:check" className="search-step-icon" />
  );
  const steps = (
    <span className="search-steps" data-meaning={meaning}>
      <span
        className="search-step search-step-words"
        data-found={words > 0 ? "" : undefined}
        aria-hidden="true"
      >
        {words > 0 ? check : null}
        {t.searchStepWords}
        <span className="search-step-count">· {words}</span>
      </span>
      <span
        className="search-step search-step-meaning"
        data-state={meaning}
        aria-hidden="true"
      >
        {meaning === "pending" ? <span className="search-step-ring" /> : null}
        {meaning === "done" ? check : null}
        {meaning === "done" && added > 0 ? (
          <>
            <span className="search-step-wide">
              {t.searchStepMeaning}
              <span className="search-step-count">· +{added}</span>
            </span>
            {inField ? (
              <span className="search-step-compact">
                +{countOf(lang, added, ICON_FORMS[lang])}
              </span>
            ) : null}
          </>
        ) : (
          {
            pending: t.searchStepMeaningPending,
            done: t.searchStepMeaning,
            slow: t.searchStepMeaningSlow,
            off: t.searchStepMeaningOff,
          }[meaning]
        )}
      </span>
      {meaning === "slow" ? (
        <Button variant="outline" onClick={onRetry}>
          {t.searchRetry}
        </Button>
      ) : null}
    </span>
  );
  return (
    <>
      <span className="sr-only">{statusSpeech(status, t)}</span>
      {inField ? createPortal(steps, fieldSlot) : steps}
    </>
  );
}
