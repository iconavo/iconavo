import type { Metadata } from "next";
import { SubscribedPage } from "../../../../components/pages/Subscribed";
import { subscribedMetadata } from "../../../../lib/metadata";

export const metadata: Metadata = subscribedMetadata("ru");

export default function Page() {
  return <SubscribedPage lang="ru" />;
}
