import type { Metadata } from "next";
import { Suspense } from "react";
import { ItemsPage } from "@/features/operations/components/items/ItemsPage";

export const metadata: Metadata = { title: "Items & processes" };
export default function Page() {
  return <Suspense><ItemsPage /></Suspense>;
}
