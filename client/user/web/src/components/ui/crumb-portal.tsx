"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

const noop = () => () => {};

/** Renders children into the top bar's route slot (nothing on the server / before the slot exists). */
export function CrumbPortal({ slotId, children }: { slotId: string; children: ReactNode }) {
  const target = useSyncExternalStore(noop, () => document.getElementById(slotId), () => null);
  return target ? createPortal(children, target) : null;
}
