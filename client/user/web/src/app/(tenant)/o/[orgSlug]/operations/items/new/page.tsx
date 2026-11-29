import { redirect } from "next/navigation";

/** Creation is a popup on the list now; keep old links (create menu, bookmarks) working. */
export default async function Page({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<{ type?: string }> }) {
  const [{ orgSlug }, { type }] = await Promise.all([params, searchParams]);
  redirect(`/o/${orgSlug}/operations/items?new=${type === "process" ? "process" : "item"}`);
}
