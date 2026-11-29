"use client";

import { useRouter } from "next/navigation";
import type { Schemas } from "@/core/api/types";
import { ItemWizard as SharedItemWizard, type ItemKind } from "@/features/accounts/public";
import { useSaveItem } from "../../api/items";
import { useOpsPath } from "../../paths";

/** Operations entry to the shared item/process popup: saves through `/operations/items`, opens the item after create. */
export function ItemWizard({ kind, item, open, onOpenChange }: { kind: ItemKind; item?: Schemas["OpsItemOut"]; open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const p = useOpsPath();
  const save = useSaveItem(item?.id);
  return (
    <SharedItemWizard kind={kind} item={item} open={open} onOpenChange={onOpenChange} saving={save.isPending}
      onSave={async (body) => {
        const out = await save.mutateAsync(body);
        if (!item) router.push(p(`/items/${out.id}`));
      }} />
  );
}
