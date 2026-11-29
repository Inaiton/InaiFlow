"use client";

import { Workflow } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { DataTable, EmptyState, ErrorState, StatusBadge, type ColumnDef } from "@/components/ui";
import type { Schemas } from "@/core/api/types";
import { describeError } from "@/core/api/error-messages";
import { formatDate } from "@/core/dates";
import { useWorkflows } from "../../api/workflows";
import { useOpsPath } from "../../paths";

type Wf = Schemas["WorkflowSummary"];

/** Workflows as ISO 8.5 controlled processes: version, clause mapping, publish date, live runs. */
export function ProcessEvidenceTab() {
  const p = useOpsPath();
  const router = useRouter();
  const list = useWorkflows();
  const cols = useMemo<ColumnDef<Wf, unknown>[]>(() => [
    {
      header: "Process", accessorKey: "name",
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-semibold text-fg">{row.original.name}</span>
          <span className="truncate text-xs text-fg-muted">{row.original.stock_item_name ?? "Standalone"}</span>
        </span>
      ),
    },
    { header: "Version", cell: ({ row }) => row.original.label, meta: { align: "right" } },
    { header: "ISO clause", cell: ({ row }) => row.original.iso_clause_ref ?? <span className="text-warning-text">Not mapped</span> },
    { header: "Steps", accessorKey: "node_count", meta: { align: "right" } },
    { header: "Active runs", accessorKey: "active_run_count", meta: { align: "right" } },
    { header: "Published", cell: ({ row }) => (row.original.published_at ? formatDate(row.original.published_at) : "—") },
    { id: "status", header: "Status", accessorKey: "status", cell: ({ row }) => <StatusBadge status={row.original.status} />, meta: { sticky: "right" } },
  ], []);
  if (list.isError) return <ErrorState message={describeError(list.error)} onRetry={() => void list.refetch()} />;
  return (
    <div className="pt-2">
      <DataTable aria-label="Controlled processes" columns={cols} data={list.data} loading={list.isPending} minWidth={760} pageSize={100}
        getRowId={(w) => w.id} onRowClick={(w) => router.push(p(`/workflows/${w.id}`))}
        empty={<EmptyState icon={Workflow} tone="violet" title="No workflows yet" description="Create one from Items & processes — each published version is a controlled process for the auditor." />} />
    </div>
  );
}
