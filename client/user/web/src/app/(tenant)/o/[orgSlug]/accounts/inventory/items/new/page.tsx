import { redirect } from "next/navigation";

/** Creation is the shared popup on the list now; keep old links (Alt C, voucher quick-create, bookmarks) working. */
export default async function Page({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<{ name?: string; type?: string }> }) {
  const [{ orgSlug }, { name, type }] = await Promise.all([params, searchParams]);
  const q = new URLSearchParams({ new: type === "process" ? "process" : "item", ...(name ? { name } : {}) });
  redirect(`/o/${orgSlug}/accounts/inventory/items?${q}`);
}
