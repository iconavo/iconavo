import type { Metadata } from "next";
import { Legal } from "../../../components/pages/Legal";
import { DICTIONARIES } from "../../../lib/i18n";
import { legalPage } from "../../../lib/legal";

// Страница статическая: текст — apps/site/content/legal/privacy.en.md, читается при сборке (PR 6б).
const page = legalPage("privacy", "en");

export const metadata: Metadata = {
  title: page.title,
  description: DICTIONARIES.en.privacyDescription,
};

export default function Page() {
  return <Legal page={page} lang="en" />;
}
