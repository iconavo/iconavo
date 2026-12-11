import { Icon } from "@iconavo-ui/react";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import type { LegalPage } from "../../lib/legal";
import { Crumbs } from "../Crumbs";
import { Markdown } from "../Markdown";
import { PageLink } from "../PageLink";

/**
 * «Privacy» и «Terms of Use» (ADR-0055): шапка каталога, текст в типографике документации
 * и оглавление рядом с колонкой текста или над ней.
 */
export function Legal({ page, lang }: { page: LegalPage; lang: Lang }) {
  const t = DICTIONARIES[lang];
  const contents = page.headings.filter((h) => h.depth === 2);
  const links =
    contents.length > 0 ? (
      <ul>
        {contents.map((heading) => (
          <li key={heading.id}>
            <a href={`#${heading.id}`}>{heading.text}</a>
          </li>
        ))}
      </ul>
    ) : null;
  return (
    <main id="content" className="page docs-page legal-page">
      <header className="set-head legal-head">
        <div className="set-head-title">
          <Crumbs
            lang={lang}
            items={[{ path: "/", label: t.navIconSets }]}
            current={page.title}
          />
          <PageLink lang={lang} path="/" className="set-back">
            <Icon
              icon="material-symbols:keyboard-arrow-left"
              className="pill-chevron"
              data-live="left"
            />
            {t.navIconSets}
          </PageLink>
          <h1 className="set-title">{page.title}</h1>
          <p className="legal-updated">{page.updated}</p>
        </div>
      </header>
      <div className="set-body legal-body">
        {links ? (
          <details className="docs-menu legal-toc-menu">
            <summary data-dropdown-trigger="">
              <Icon
                icon="material-symbols:format-list-bulleted"
                className="docs-menu-icon"
              />
              {t.onThisPage}
              <Icon
                icon="material-symbols:keyboard-arrow-down"
                className="docs-menu-chevron"
                data-live="menu"
              />
            </summary>
            <nav className="toc" aria-label={t.onThisPage}>
              {links}
            </nav>
          </details>
        ) : null}
        <article className="docs-main prose">
          <Markdown blocks={page.blocks} />
        </article>
        {links ? (
          <nav className="toc" aria-labelledby="toc-title">
            <p id="toc-title" className="toc-title">
              {t.onThisPage}
            </p>
            {links}
          </nav>
        ) : null}
      </div>
    </main>
  );
}
