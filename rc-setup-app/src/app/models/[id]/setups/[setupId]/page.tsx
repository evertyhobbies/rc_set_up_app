import { redirect } from "next/navigation";
import { oldModelLink } from "@/lib/oldLinks";

/** Old link to a setup: open it on the car it belongs to. */
export default async function OldSetupPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; setupId: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const { id, setupId } = await params;
  const { view } = await searchParams;
  redirect(await oldModelLink(id, setupId, view));
}
