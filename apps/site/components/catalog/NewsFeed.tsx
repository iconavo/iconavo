"use client";

import { type MouseEvent, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { iconOpened } from "../../lib/analytics";
import type { PanelSet } from "../../lib/catalog";
import { formatNumber } from "../../lib/format";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { PAGE_PANEL_ID } from "../../lib/panel-layout";
import { useStableCallback } from "../../lib/stable-callback";
import { FEED_PAGE, type Update } from "../../lib/updates";
import { useUrlQuery, withParams } from "../../lib/url-query";
import { IconPanel } from "../icon/IconPanel";
import { PanelWarmup } from "../icon/PanelWarmup";
import { usePanel } from "../icon/usePanel";
import { PanelLayout } from "../panel/PanelLayout";
import { UpdateCard } from "../subscribed/UpdateCard";
import { Chips, plainClick } from "./Chips";

/**
 * Лента «Что нового» в стиле сайта (решение владельца 8 декабря 2026): фильтр по набору — чипсами с числом
 * выпусков, как фильтры страницы наборов (?set=lucide — на него ведут README пакетов данных в npm, ADR-0026);
 * выпуски — карточками раздела Subscribed (UpdateCard): превью добавленных, группы изменений, «Open set»;
 * первый выпуск набора — строкой «набор добавлен в каталог». Карточек — по FEED_PAGE, дальше — «Show earlier
 * updates». Щелчок по иконке превью — её панель (?icon=), как в Subscribed и на странице набора; до первого
 * открытия панель прогревается (PanelWarmup, 9 декабря 2026).
 */
export function NewsFeed({
  lang,
  updates,
  sets,
  panelSets,
}: {
  lang: Lang;
  updates: Update[];
  sets: { id: string; name: string }[];
  /**
   * Сведения о наборах для панели и её прогрева — от страницы, как у сетки набора: без них панель спросила
   * бы /collections сама, и оборванный уходом со страницы запрос WebKit писал в консоль ошибкой.
   */
  panelSets: Readonly<Record<string, PanelSet>>;
}) {
  const t = DICTIONARIES[lang];
  const { query, hrefOf, navigate } = useUrlQuery();
  const panel = usePanel(query, navigate);
  const openIcon = useStableCallback(
    (e: MouseEvent<HTMLAnchorElement>, icon: string) => {
      if (plainClick(e)) iconOpened(icon, "other");
      panel.onCardClick(e, icon);
    },
  );
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setSlot(document.getElementById(PAGE_PANEL_ID));
  }, []);
  const [shown, setShown] = useState(FEED_PAGE);

  const param = query.get("set");
  const set = sets.some((s) => s.id === param) ? param : null;
  const visible = set === null ? updates : updates.filter((u) => u.set === set);
  const names = Object.fromEntries(sets.map((s) => [s.id, s.name]));
  const chip = (key: string, label: string, value: string | undefined) => {
    const next = withParams(query, { set: value });
    const count =
      value === undefined
        ? updates.length
        : updates.filter((u) => u.set === value).length;
    return {
      key,
      label,
      count: formatNumber(lang, count),
      href: hrefOf(next),
      current: (set ?? undefined) === value,
      onSelect: () => {
        setShown(FEED_PAGE);
        navigate(next);
      },
    };
  };

  const panelNode =
    panel.icon === undefined ? null : (
      <IconPanel
        lang={lang}
        icon={panel.icon}
        sets={panelSets}
        focus={panel.focus}
        onClose={panel.close}
        onPick={(name) => panel.open(name)}
      />
    );
  return (
    <>
      <PanelLayout
        open={panel.icon !== undefined}
        slot={slot}
        icon={panel.icon}
      >
        <div className="set-browser">
          <div className="grid-filters">
            <Chips
              label={t.newsSet}
              chips={[
                chip("", t.filterAll, undefined),
                ...sets.map((s) => chip(s.id, s.name, s.id)),
              ]}
            />
          </div>
          <div className="news-feed">
            {visible.slice(0, shown).map((update) => (
              <UpdateCard
                key={update.version}
                lang={lang}
                update={update}
                name={names[update.set] ?? update.set}
                onOpen={openIcon}
              />
            ))}
            {visible.length > shown ? (
              <button
                type="button"
                className="subscribed-earlier"
                onClick={() => setShown((n) => n + FEED_PAGE)}
              >
                {t.subscribedEarlier}
              </button>
            ) : null}
          </div>
        </div>
        {slot === null ? panelNode : null}
      </PanelLayout>
      {slot !== null && panelNode !== null
        ? createPortal(panelNode, slot)
        : null}
      <PanelWarmup
        lang={lang}
        sets={panelSets}
        open={panel.icon !== undefined}
      />
    </>
  );
}
