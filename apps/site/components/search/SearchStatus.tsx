"use client";

import { Icon } from "@iconavo-ui/react";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { type SearchStatus as Status, statusSpeech } from "../../lib/search";
import { Button } from "../ui/button";

/**
 * Строка статуса выдачи поиска (ADR-0040; макета нет — варианты прототипом, выбор владельца 9 декабря
 * 2026: «Шаги» и «Пометка ≈»). Поиск идёт в два шага — по словам сразу, по смыслу следом:
 * - пока ищем по смыслу — метки «✓ По словам · 6» и лаймовая «По смыслу…» с кружком;
 * - полная выдача пришла после ожидания — вторая метка с галочкой и числом новых, через 2 с строка гаснет
 *   (app/globals.css);
 * - не успели или поиск по смыслу недоступен — вторая метка серая, у «не успели» — «Повторить»;
 * - по словам ничего — лаймовая пометка «≈ По смыслу», объяснение и «Изменить запрос» (курсор в поле
 *   поиска, текст выделен — как Ctrl K).
 * Метки экранный диктор не читает: ему — одна фраза (statusSpeech). Строка — внутри role="status".
 */
export function SearchStatus({
  lang,
  status,
  onRetry,
  onEdit,
}: {
  lang: Lang;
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
  const check = (
    <Icon icon="material-symbols:check" className="search-step-icon" />
  );
  return (
    <span className="search-steps" data-meaning={meaning}>
      <span className="sr-only">{statusSpeech(status, t)}</span>
      <span
        className="search-step"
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
        {meaning === "pending"
          ? t.searchStepMeaningPending
          : meaning === "done"
            ? t.searchStepMeaning
            : meaning === "slow"
              ? t.searchStepMeaningSlow
              : t.searchStepMeaningOff}
        {meaning === "done" && added > 0 ? (
          <span className="search-step-count">· +{added}</span>
        ) : null}
      </span>
      {meaning === "slow" ? (
        <Button variant="outline" onClick={onRetry}>
          {t.searchRetry}
        </Button>
      ) : null}
    </span>
  );
}
