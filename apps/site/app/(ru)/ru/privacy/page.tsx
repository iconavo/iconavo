import type { Metadata } from "next";
import { Legal } from "../../../../components/pages/Legal";
import { DICTIONARIES } from "../../../../lib/i18n";
import { legalPage } from "../../../../lib/legal";

const page = legalPage("privacy", "ru");

export const metadata: Metadata = {
  title: page.title,
  description: DICTIONARIES.ru.privacyDescription,
};

export default function Page() {
  return <Legal page={page} lang="ru" />;
}
