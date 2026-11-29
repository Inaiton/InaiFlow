import { redirect } from "next/navigation";

/** Editing is the shared popup on the item page now. */
export default async function Page({ params }: { params: Promise<{ orgSlug: string; id: string }> }) {
  const { orgSlug, id } = await params;
  redirect(`/o/${orgSlug}/accounts/inventory/items/${id}?edit=1`);
}
