import type { Metadata } from "next";
import { Home } from "../../../components/pages/Home";
import { homeMetadata } from "../../../lib/catalog-view";

export function generateMetadata(): Promise<Metadata> {
  return homeMetadata("en");
}

export default function Page() {
  return <Home lang="en" />;
}
