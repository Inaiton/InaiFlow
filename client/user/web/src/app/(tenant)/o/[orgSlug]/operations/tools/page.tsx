import type { Metadata } from "next";
import { ToolsPage } from "@/features/operations/components/tools/ToolsPage";

export const metadata: Metadata = { title: "Tools management" };
export default function Page() {
  return <ToolsPage />;
}
