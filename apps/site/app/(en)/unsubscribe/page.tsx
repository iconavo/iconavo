import type { Metadata } from "next";
import { UnsubscribePage } from "../../../components/pages/Unsubscribe";
import { unsubscribeMetadata } from "../../../lib/metadata";

// Отписка от письма раз в неделю (шаг 3 фазы 5, PR 5в): страница статическая, ключ и отписка — в браузере;
// не индексируется.
export const metadata: Metadata = unsubscribeMetadata("en");

export default function Page() {
  return <UnsubscribePage lang="en" />;
}
