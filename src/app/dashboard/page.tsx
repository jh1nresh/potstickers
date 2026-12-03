import { DashboardClient } from "@/components/DashboardClient";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const rawTab = typeof params.tab === "string" ? params.tab : "overview";
  const validTabs = ["overview", "rules", "dunning", "install"] as const;
  const initialTab = validTabs.includes(rawTab as (typeof validTabs)[number])
    ? (rawTab as (typeof validTabs)[number])
    : "overview";

  return <DashboardClient initialTab={initialTab} />;
}
