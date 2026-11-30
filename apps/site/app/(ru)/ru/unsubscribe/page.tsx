import type { Metadata } from "next";
import { UnsubscribePage } from "../../../../components/pages/Unsubscribe";
import { unsubscribeMetadata } from "../../../../lib/metadata";

export const metadata: Metadata = unsubscribeMetadata("ru");

export default function Page() {
  return <UnsubscribePage lang="ru" />;
}
