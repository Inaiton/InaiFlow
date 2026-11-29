"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Skeleton } from "@/components/ui";
import { useOpsPath } from "../../paths";

/** /operations/workflows — workflows now live on each item's page; there is no cross-item list. */
export function WorkflowsPage() {
  const p = useOpsPath();
  const router = useRouter();
  useEffect(() => router.replace(p("/items")), [router, p]);
  return <Skeleton className="h-32" />;
}
