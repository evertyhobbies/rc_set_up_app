import { redirect } from "next/navigation";

/** New cars are made in the Garage; new chassis are added to the catalog. */
export default async function NewModelPage({ searchParams }: { searchParams: Promise<{ admin?: string }> }) {
  const { admin } = await searchParams;
  redirect(admin !== undefined ? "/admin/catalog?tab=models" : "/garage?add=1");
}
