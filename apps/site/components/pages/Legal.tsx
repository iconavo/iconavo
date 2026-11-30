import { DICTIONARIES, type Lang } from "../../lib/i18n";
import type { LegalPage } from "../../lib/legal";
import { Markdown } from "../Markdown";

/**
 * «Privacy» и «Terms of Use» (шаг 3 фазы 5, PR 6б; ADR-0055) — в стиле документации (ADR-0050): заголовок
 * с датой обновления, текст и справа «On this page»; меню разделов документации здесь нет.
 */
export function Legal({ page, lang }: { page: LegalPage; lang: Lang }) {
  const t = DICTIONARIES[lang];
  const contents = page.headings.filter((h) => h.depth === 2);
  return (
    <main id="content" className="page docs-page legal-page">
      <header className="docs-head">
        <h1 className="docs-title">{page.title}</h1>
        <p className="legal-updated">{page.updated}</p>
      </header>
      <div className="docs-body legal-body">
        <article className="docs-main prose">
          <Markdown blocks={page.blocks} />
        </article>
        {contents.length > 0 ? (
          <nav className="toc" aria-labelledby="toc-title">
            <p id="toc-title" className="toc-title">
              {t.onThisPage}
            </p>
            <ul>
              {contents.map((h) => (
                <li key={h.id}>
                  <a href={`#${h.id}`}>{h.text}</a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </div>
    </main>
  );
}
