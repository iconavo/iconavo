import type { Metadata } from "next";
import { SubscribedPage } from "../../../components/pages/Subscribed";
import { subscribedMetadata } from "../../../lib/metadata";

// Раздел Subscribed (шаг 3 фазы 5, PR 5б): страница статическая, лента — в браузере; не индексируется.
export const metadata: Metadata = subscribedMetadata("en");

export default function Page() {
  return <SubscribedPage lang="en" />;
}
