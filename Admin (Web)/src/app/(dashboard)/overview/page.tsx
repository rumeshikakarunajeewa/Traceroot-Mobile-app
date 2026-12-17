import { PageHeader } from "@/components/ui";
import { requireAdmin } from "@/server/auth";

export default async function OverviewPage() {
  await requireAdmin();
  return <PageHeader title="Overview" description="Platform health at a glance." />;
}
