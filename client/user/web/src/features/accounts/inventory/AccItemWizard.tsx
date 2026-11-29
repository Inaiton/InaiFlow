"use client";

import { useRouter } from "next/navigation";
import { useAccHref } from "../lib/api-base";
import { useSaveStockItem, type StockItem } from "./api";
import { ItemWizard, type ItemKind } from "./ItemWizard";

/** Accounts entry to the shared item/process popup: saves through `/accounts/stock-items`, opens the item after create. */
export function AccItemWizard({ kind, item, initialName, onClose }: { kind: ItemKind; item?: StockItem; initialName?: string; onClose: () => void }) {
  const router = useRouter();
  const href = useAccHref();
  const save = useSaveStockItem();
  return (
    <ItemWizard kind={kind} item={item} initialName={initialName} open onOpenChange={(o) => !o && onClose()} saving={save.isPending}
      onSave={async (body) => {
        const out = await save.mutateAsync({ id: item?.id, body });
        if (!item) router.push(href(`/inventory/items/${out.id}`));
      }} />
  );
}
