import { redirect } from "next/navigation";

/** My Parts was folded into the parts catalog (your own entries sit beside everyone's); old links land there. */
export default async function MyPartsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  redirect(`/admin/parts-catalog${tab ? `?cat=${encodeURIComponent(tab)}` : ""}`);
}
