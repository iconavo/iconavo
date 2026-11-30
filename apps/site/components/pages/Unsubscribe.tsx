import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { UnsubscribeForm } from "../account/UnsubscribeForm";

/**
 * Страница отписки от письма раз в неделю (шаг 3 фазы 5, PR 5в; ADR-0055): её открывает ссылка внизу письма.
 * Шапка — как у страницы аккаунта; страница статическая и всегда скрыта от поисковиков, ключ и отписка — в
 * браузере (UnsubscribeForm).
 */
export function UnsubscribePage({ lang }: { lang: Lang }) {
  const t = DICTIONARIES[lang];
  return (
    <main id="content" className="account-page">
      <header className="account-head unsubscribe-head">
        <h1 className="account-title">{t.unsubscribeTitle}</h1>
        <p className="account-lead">{t.unsubscribeLead}</p>
      </header>
      <UnsubscribeForm lang={lang} />
    </main>
  );
}
