"use client";

import { Icon } from "@iconavo-ui/react";
import {
  type MouseEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { openAuth, useSession } from "../../lib/account";
import { iconOpened } from "../../lib/analytics";
import { getReleases, getSets, type Release } from "../../lib/catalog";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { PAGE_PANEL_ID } from "../../lib/panel-layout";
import { useStableCallback } from "../../lib/stable-callback";
import { loadSubscriptions, useSubscriptions } from "../../lib/subscriptions";
import { FEED_PAGE, feedOf, tabsOf } from "../../lib/updates";
import { useUrlQuery, withParams } from "../../lib/url-query";
import { plainClick } from "../catalog/Chips";
import { IconPanel } from "../icon/IconPanel";
import { PanelWarmup } from "../icon/PanelWarmup";
import { usePanel } from "../icon/usePanel";
import { PageLink } from "../PageLink";
import { PanelLayout } from "../panel/PanelLayout";
import { UpdateCard } from "./UpdateCard";

/** Когда человек открывал раздел в этом браузере (решение владельца 30 ноября 2026: «New» — по браузеру). */
export const VISIT_KEY = "iconavo-subscribed-visit";

function readVisit(): number | undefined {
  try {
    const value = Number(localStorage.getItem(VISIT_KEY));
    return Number.isFinite(value) && value > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

function writeVisit(now: number): void {
  try {
    localStorage.setItem(VISIT_KEY, String(now));
  } catch {
    // Хранилище закрыто: «New» будет считаться от подписки.
  }
}

type Data =
  | { releases: Release[]; names: Readonly<Record<string, string>> }
  | "error"
  | undefined;

/** Заглушка ленты, пока подписки и выпуски грузятся. */
function Skeleton({ label }: { label: string }) {
  return (
    <div className="subscribed-feed" aria-busy="true">
      <p className="sr-only" role="status">
        {label}
      </p>
      {[0, 1].map((n) => (
        <div key={n} className="update-card update-skeleton" aria-hidden="true">
          <span className="update-skeleton-title" />
          <span className="update-skeleton-line" />
          <span className="update-skeleton-icons" />
        </div>
      ))}
    </div>
  );
}

/**
 * Лента раздела Subscribed (шаг 3 фазы 5, PR 5б): вкладки «All updates» и наборов, карточки выпусков свежие
 * сверху, «Show earlier updates». Состояния: гость — вход, нет подписок — пустой экран макета, подписки без
 * выпусков — «No updates yet». Набор вкладки — в адресе (?set=), панель иконки —
 * тоже (?icon=), как на странице набора.
 */
export function SubscribedFeed({ lang }: { lang: Lang }) {
  const t = DICTIONARIES[lang];
  const session = useSession();
  const subscriptions = useSubscriptions();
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
  // «New» — от прошлого визита в этом браузере; этот визит запоминается сразу, один раз за показ раздела:
  // в режиме разработки React запускает эффект дважды, и второй запуск прочитал бы только что записанное.
  const signedIn = session.status === "signed-in";
  const [lastVisit, setLastVisit] = useState<number | undefined>();
  const visited = useRef(false);
  useEffect(() => {
    if (!signedIn || visited.current) return;
    visited.current = true;
    setLastVisit(readVisit());
    writeVisit(Date.now());
  }, [signedIn]);

  const sets =
    subscriptions.status === "ready" ? subscriptions.sets : undefined;
  const key = sets?.map((s) => s.set).join(",");
  const [data, setData] = useState<Data>(undefined);
  const [shown, setShown] = useState(FEED_PAGE);
  // biome-ignore lint/correctness/useExhaustiveDependencies: выпуски — заново, когда меняется список наборов
  useEffect(() => {
    if (sets === undefined || sets.length === 0) return;
    let live = true;
    setData(undefined);
    Promise.all([
      getSets(),
      Promise.all(sets.map((s) => getReleases(undefined, s.set))),
    ])
      .then(([info, lists]) => {
        if (!live) return;
        setData({
          releases: lists.flat(),
          names: Object.fromEntries(
            Object.entries(info).map(([id, set]) => [id, set.name]),
          ),
        });
      })
      .catch(() => {
        if (live) setData("error");
      });
    return () => {
      live = false;
    };
  }, [key]);

  const feed = useMemo(
    () =>
      sets === undefined || data === undefined || data === "error"
        ? undefined
        : feedOf(data.releases, sets, lastVisit),
    [sets, data, lastVisit],
  );
  const tab = query.get("set") ?? "";
  const tabs =
    feed === undefined || sets === undefined ? [] : tabsOf(feed, sets);
  const current = tabs.includes(tab) ? tab : "";
  const visible = (feed ?? []).filter(
    (u) => current === "" || u.set === current,
  );

  let body: ReactNode;
  if (session.status === "guest") {
    body = (
      <div className="cabinet-note">
        <p>{t.subscribedGuest}</p>
        <button
          type="button"
          className="auth-primary cabinet-note-button"
          onClick={(e) => openAuth("login", { opener: e.currentTarget })}
        >
          {t.topLogIn}
        </button>
      </div>
    );
  } else if (subscriptions.status === "error" || data === "error") {
    body = (
      <div className="cabinet-note" role="alert">
        <p>{t.subscribedLoadError}</p>
        <button
          type="button"
          className="cabinet-secondary"
          onClick={() => {
            setData(undefined);
            void loadSubscriptions();
          }}
        >
          {t.accountRetry}
        </button>
      </div>
    );
  } else if (sets !== undefined && sets.length === 0) {
    body = (
      <div className="subscribed-empty">
        <Icon icon="site:add-alert-light" className="subscribed-empty-icon" />
        <h2 className="subscribed-empty-title">{t.subscribedNoneTitle}</h2>
        <p className="subscribed-empty-text">{t.subscribedNoneText}</p>
        <PageLink lang={lang} path="/" className="subscribed-browse">
          {t.subscribedBrowse}
        </PageLink>
      </div>
    );
  } else if (feed === undefined || sets === undefined) {
    body = <Skeleton label={t.subscribedLoading} />;
  } else {
    const names = data?.names ?? {};
    body = (
      <>
        <nav className="subscribed-tabs" aria-label={t.subscribedTabs}>
          <ul className="subscribed-tab-list">
            {["", ...tabs].map((set) => (
              <li key={set || "all"}>
                <a
                  href={hrefOf(withParams(query, { set: set || undefined }))}
                  aria-current={set === current ? "page" : undefined}
                  onClick={(e) => {
                    if (!plainClick(e)) return;
                    e.preventDefault();
                    setShown(FEED_PAGE);
                    navigate(withParams(query, { set: set || undefined }), {
                      replace: true,
                    });
                  }}
                >
                  {set === "" ? t.subscribedAll : (names[set] ?? set)}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="subscribed-feed">
          {visible.length === 0 ? (
            <p className="subscribed-none">{t.subscribedNoUpdates}</p>
          ) : (
            visible
              .slice(0, shown)
              .map((update) => (
                <UpdateCard
                  key={update.version}
                  lang={lang}
                  update={update}
                  name={names[update.set] ?? update.set}
                  onOpen={openIcon}
                />
              ))
          )}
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
      </>
    );
  }

  const panelNode =
    panel.icon === undefined ? null : (
      <IconPanel
        lang={lang}
        icon={panel.icon}
        focus={panel.focus}
        onClose={panel.close}
        onPick={(name) => panel.open(name)}
      />
    );
  return (
    <div className="subscribed-body">
      <PanelLayout
        open={panel.icon !== undefined}
        slot={slot}
        icon={panel.icon}
      >
        {body}
        {slot === null ? panelNode : null}
      </PanelLayout>
      {slot !== null && panelNode !== null
        ? createPortal(panelNode, slot)
        : null}
      {/* Прогрев панели (9 декабря 2026) — когда карточки уже есть: лента приходит после загрузки страницы. */}
      {feed !== undefined && visible.length > 0 ? (
        <PanelWarmup lang={lang} open={panel.icon !== undefined} />
      ) : null}
    </div>
  );
}
