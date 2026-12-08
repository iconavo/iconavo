import { Icon } from "@iconavo-ui/react";
import {
  CATALOG_TAG,
  getSet,
  getSets,
  orderSets,
  revisionLabel,
} from "../../lib/catalog";
import { countOf, SET_FORMS } from "../../lib/format";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { Crumbs } from "../Crumbs";
import { PageLink } from "../PageLink";

/** Раскрывающийся текст: строка со стрелкой, как у групп изменений в карточке выпуска, и сам текст. */
function LicenseText({ label, text }: { label: string; text: string }) {
  return (
    <details className="license-more">
      <summary className="license-toggle">
        <Icon
          icon="material-symbols:keyboard-arrow-right"
          className="license-chevron"
        />
        {label}
      </summary>
      <pre className="license-text">{text}</pre>
    </details>
  );
}

/**
 * Лицензии /licenses (ADR-0037, ADR-0017) в стиле сайта (решение владельца 8 декабря 2026): шапка — как у
 * списка наборов (крошки «Icon Sets / Licenses», заголовок, строка сведений — наборов и лицензий, «Что
 * нового»; линия), ниже — серая подпись и карточка на набор, как у карточки выпуска: название и «Open set»,
 * автор, лицензия с кодом SPDX и источник с версией в ряд, полный текст лицензии (и NOTICE, если он есть у
 * автора) — под стрелкой. Данные — из /collection?info=true edge API. Юридические тексты сайта — фаза 7.
 */
export async function Licenses({ lang }: { lang: Lang }) {
  const t = DICTIONARIES[lang];
  const ids = orderSets(Object.keys(await getSets()));
  // Общая страница — метка catalog, а не по набору (ADR-0039).
  const sets = (
    await Promise.all(ids.map((id) => getSet(id, CATALOG_TAG)))
  ).flatMap((set) => (set === undefined ? [] : [set]));
  const licenses = [...new Set(sets.map((s) => s.info.license.title))].sort(
    (a, b) => a.localeCompare(b, "en"),
  );
  return (
    <main id="content" className="page licenses-page">
      <header className="set-head">
        <div className="set-head-title">
          <Crumbs
            lang={lang}
            items={[{ path: "/", label: t.navIconSets }]}
            current={t.licensesTitle}
          />
          <PageLink lang={lang} path="/" className="set-back">
            <Icon
              icon="material-symbols:keyboard-arrow-left"
              className="pill-chevron"
              data-live="left"
            />
            {t.navIconSets}
          </PageLink>
          <h1 className="set-title">{t.licensesTitle}</h1>
        </div>
        <ul className="set-meta">
          <li>
            <span>{countOf(lang, sets.length, SET_FORMS[lang])}</span>
          </li>
          <li>
            <span className="set-meta-label">{t.setsLicenses}:</span>
            <span>{licenses.join(", ")}</span>
          </li>
          <li>
            <PageLink lang={lang} path="/changelog">
              {t.setNewsShort}
            </PageLink>
          </li>
        </ul>
      </header>
      <div className="set-body">
        <p className="page-note">{t.licensesLead}</p>
        <div className="license-list">
          {sets.map(({ prefix, info }) => (
            <section
              key={prefix}
              id={prefix}
              className="update-card license-card"
              aria-labelledby={`license-${prefix}`}
            >
              <header className="update-head">
                <h2 className="update-title" id={`license-${prefix}`}>
                  {info.name}
                </h2>
                <PageLink
                  lang={lang}
                  path={`/${prefix}`}
                  className="update-open"
                >
                  {t.subscribedOpenSet}
                  <Icon
                    icon="material-symbols:arrow-outward"
                    className="pill-icon"
                    data-live="out"
                  />
                </PageLink>
              </header>
              <dl className="license-facts">
                <div>
                  <dt>{t.setAuthor}</dt>
                  <dd>
                    {info.author.url === undefined ? (
                      info.author.name
                    ) : (
                      <a href={info.author.url}>{info.author.name}</a>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{t.setLicense}</dt>
                  <dd>
                    {info.license.url === undefined ? (
                      info.license.title
                    ) : (
                      <a href={info.license.url}>{info.license.title}</a>
                    )}{" "}
                    <code className="license-code">{info.license.spdx}</code>
                  </dd>
                </div>
                <div>
                  <dt>{t.licenseSource}</dt>
                  <dd>
                    <a href={info.license.source}>
                      {info.license.source.replace(/^https:\/\//, "")}
                    </a>{" "}
                    <code className="license-code">
                      {revisionLabel(info.license.revision)}
                    </code>
                  </dd>
                </div>
              </dl>
              <div className="license-texts">
                <LicenseText label={t.licenseText} text={info.license.text} />
                {info.license.notice === undefined ? null : (
                  <LicenseText
                    label={t.licenseNotice}
                    text={info.license.notice}
                  />
                )}
              </div>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}
