import type { Metadata } from "next";
import { Legal } from "../../../components/pages/Legal";
import { DICTIONARIES } from "../../../lib/i18n";
import { legalPage } from "../../../lib/legal";

// Страница статическая: текст — apps/site/content/legal/terms.en.md, читается при сборке (PR 6б).
const page = legalPage("terms", "en");

export const metadata: Metadata = {
  title: page.title,
  description: DICTIONARIES.en.termsDescription,
};

export default function Page() {
  return <Legal page={page} lang="en" />;
}
