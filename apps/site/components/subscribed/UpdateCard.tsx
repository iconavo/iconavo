"use client";

import { Icon } from "@iconavo-ui/react";
import {
  type MouseEvent,
  memo,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { copyText } from "../../lib/clipboard";
import { countOf, formatDate, ICON_FORMS } from "../../lib/format";
import { DICTIONARIES, href, type Lang } from "../../lib/i18n";
import {
  type GroupKind,
  groupOpen,
  PREVIEW_GUESS_COLUMNS,
  previewColumns,
  previewFit,
  type Update,
  type UpdateGroup,
} from "../../lib/updates";
import { PageLink } from "../PageLink";

const GROUP_LABELS: Record<
  GroupKind,
  | "subscribedAdded"
  | "subscribedChanged"
  | "subscribedRenamed"
  | "subscribedRemoved"
> = {
  added: "subscribedAdded",
  changed: "subscribedChanged",
  renamed: "subscribedRenamed",
  removed: "subscribedRemoved",
};

/** Колонок превью по ширине места; 0 — ещё не замерили (сервер и первая отрисовка в браузере). */
function useColumns(): [RefObject<HTMLUListElement | null>, number] {
  const ref = useRef<HTMLUListElement>(null);
  const [columns, setColumns] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const measure = () => setColumns(previewColumns(el.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, columns];
}

/**
 * Превью — иконки, добавленные в выпуске: не больше двух рядов, остальные — в плитке «+N», которая
 * показывает все. До замера ширины — столько, сколько помещается в два ряда по PREVIEW_GUESS_COLUMNS, и
 * CSS держит два ряда (data-guess). Отступ и линия под превью — у внешнего блока: обрезка до двух рядов —
 * у списка плиток, иначе третий ряд был бы виден в нижнем отступе. Щелчок по иконке открывает её панель,
 * с Ctrl — страницу иконки.
 */
function Preview({
  lang,
  set,
  names,
  onOpen,
}: {
  lang: Lang;
  set: string;
  names: readonly string[];
  onOpen: (e: MouseEvent<HTMLAnchorElement>, icon: string) => void;
}) {
  const t = DICTIONARIES[lang];
  const [ref, columns] = useColumns();
  const [all, setAll] = useState(false);
  const fit = all
    ? { shown: names.length, more: 0 }
    : previewFit(names.length, columns === 0 ? PREVIEW_GUESS_COLUMNS : columns);
  return (
    <div className="update-preview">
      <ul
        className="update-tiles"
        ref={ref}
        data-guess={columns === 0 ? "" : undefined}
      >
        {names.slice(0, fit.shown).map((name) => {
          const icon = `${set}:${name}`;
          return (
            <li key={name}>
              <a
                className="update-icon"
                href={href(lang, `/${set}/${name}`)}
                data-icon={icon}
                aria-label={name}
                title={name}
                onClick={(e) => onOpen(e, icon)}
              >
                <Icon icon={icon} />
              </a>
            </li>
          );
        })}
        {fit.more > 0 ? (
          <li>
            <button
              type="button"
              className="update-icon update-more"
              aria-label={t.subscribedMore.replace("{count}", String(fit.more))}
              onClick={() => setAll(true)}
            >
              +{fit.more}
            </button>
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/**
 * Группа изменений: короткие Added и Changed раскрыты, длинные (больше GROUP_OPEN_MAX имён), Renamed и
 * Removed — свёрнуты (groupOpen, решение владельца 9 декабря 2026); Copy — имена списком, и у свёрнутой.
 */
function ChangeGroup({ lang, group }: { lang: Lang; group: UpdateGroup }) {
  const t = DICTIONARIES[lang];
  const id = useId();
  const [open, setOpen] = useState(() => groupOpen(group));
  const [copied, setCopied] = useState(false);
  const label = t[GROUP_LABELS[group.kind]];
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2_000);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <section className="update-group" data-kind={group.kind}>
      <div className="update-group-head">
        <button
          type="button"
          className="update-group-toggle"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          <Icon
            icon={
              open
                ? "material-symbols:keyboard-arrow-down"
                : "material-symbols:keyboard-arrow-right"
            }
            className="update-chevron"
          />
          <span className="update-dot" aria-hidden="true" />
          <span className="update-group-label">{label}</span>
          <span className="update-count">{group.names.length}</span>
        </button>
        <button
          type="button"
          className="update-copy"
          aria-label={`${copied ? t.subscribedCopied : t.subscribedCopy}: ${label}`}
          onClick={() => {
            void copyText(group.names.join("\n")).then(() => setCopied(true));
          }}
        >
          <Icon
            icon={
              copied
                ? "material-symbols:check"
                : "material-symbols:content-copy"
            }
            className="update-copy-icon"
            data-live="copy"
            data-live-state={copied ? "done" : undefined}
          />
          {copied ? t.subscribedCopied : t.subscribedCopy}
        </button>
      </div>
      <ul id={id} className="update-names" hidden={!open}>
        {group.names.map((name) => (
          <li key={name} className="update-name">
            {name}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Карточка выпуска (компонент «Set Update» макета): название набора и «New», дата, выпуск и сколько иконок
 * в наборе после него, «Open set»; превью добавленных; группы изменений. Её же показывает лента «Что нового»
 * (NewsFeed): там у первого выпуска набора вместо превью и групп — строка «набор добавлен в каталог».
 */
export const UpdateCard = memo(function UpdateCard({
  lang,
  update,
  name,
  onOpen,
}: {
  lang: Lang;
  update: Update;
  name: string;
  onOpen: (e: MouseEvent<HTMLAnchorElement>, icon: string) => void;
}) {
  const t = DICTIONARIES[lang];
  const id = useId();
  return (
    <article className="update-card" aria-labelledby={id}>
      <header className="update-head">
        <div className="update-info">
          <h2 className="update-title" id={id}>
            {name}
            {update.fresh ? (
              <span className="update-new">{t.subscribedNew}</span>
            ) : null}
          </h2>
          <p className="update-meta">
            <span className="update-date">{formatDate(lang, update.date)}</span>
            <span className="update-release">
              <span className="update-label">{t.subscribedRelease}</span>{" "}
              {update.release}
            </span>
            <span className="update-total">
              <span className="update-label">{t.subscribedTotal}</span>{" "}
              {countOf(lang, update.total, ICON_FORMS[lang])}
            </span>
          </p>
        </div>
        <PageLink lang={lang} path={`/${update.set}`} className="update-open">
          {t.subscribedOpenSet}
          <Icon
            icon="material-symbols:arrow-outward"
            className="pill-icon"
            data-live="out"
          />
        </PageLink>
      </header>
      {/* Первый выпуск набора — его загрузка в каталог: вместо тысяч имён — одна строка («Что нового»). */}
      {update.first ? <p className="update-first">{t.newsFirst}</p> : null}
      {update.added.length > 0 ? (
        <Preview
          lang={lang}
          set={update.set}
          names={update.added}
          onOpen={onOpen}
        />
      ) : null}
      {update.groups.length > 0 ? (
        <div className="update-changes">
          {update.groups.map((group) => (
            <ChangeGroup key={group.kind} lang={lang} group={group} />
          ))}
        </div>
      ) : null}
    </article>
  );
});
