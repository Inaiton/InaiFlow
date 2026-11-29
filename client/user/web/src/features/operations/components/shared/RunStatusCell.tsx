"use client";

import { CircleCheck, CircleDashed, CirclePause, CirclePlay, CircleX } from "lucide-react";
import { TONE_CLASSES, Tooltip } from "@/components/ui";
import type { Schemas } from "@/core/api/types";
import { RUN_LABEL, RUN_TONE, RunStatusBadge } from "./status";

type RunStatus = Schemas["RunStatus"];

const RUN_ICON: Record<RunStatus, typeof CirclePlay> = {
  PLANNED: CircleDashed, IN_PROGRESS: CirclePlay, QC_HOLD: CirclePause, COMPLETED: CircleCheck, CANCELLED: CircleX,
};

/** Status cell: full badge from sm up, icon alone on phones (column is pinned right). */
export function RunStatusCell({ status }: { status: RunStatus }) {
  const Icon = RUN_ICON[status];
  return (
    <>
      <span className="sm:hidden">
        <Tooltip content={RUN_LABEL[status]}>
          <span role="img" aria-label={RUN_LABEL[status]} className="inline-flex"><Icon className={`size-[18px] ${TONE_CLASSES[RUN_TONE[status]].text}`} aria-hidden /></span>
        </Tooltip>
      </span>
      <span className="max-sm:hidden"><RunStatusBadge status={status} /></span>
    </>
  );
}

