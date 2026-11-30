import type { Metadata } from "next";
import { Legal } from "../../../../components/pages/Legal";
import { DICTIONARIES } from "../../../../lib/i18n";
import { legalPage } from "../../../../lib/legal";

const page = legalPage("terms", "ru");

export const metadata: Metadata = {
  title: page.title,
  description: DICTIONARIES.ru.termsDescription,
};

export default function Page() {
  return <Legal page={page} lang="ru" />;
}
