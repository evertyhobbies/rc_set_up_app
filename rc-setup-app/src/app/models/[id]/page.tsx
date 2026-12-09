import { redirect } from "next/navigation";
import { oldModelLink } from "@/lib/oldLinks";

/** Old link to a model's setups: go to your car on that chassis. */
export default async function OldModelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(await oldModelLink(id));
}
