import { Suspense } from "react";
import { LogOut } from "lucide-react";
import { Sidebar } from "@/components/Sidebar";
import { Badge } from "@/components/ui";
import { requireAdmin } from "@/server/auth";
import { humanize } from "@/lib/format";

async function RoleAwareSidebar() {
  const admin = await requireAdmin();
  return <Sidebar isSuperAdmin={admin.role === "super_admin"} />;
}

async function UserMenu() {
  const admin = await requireAdmin();
  return (
    <div className="flex items-center gap-3">
      <div className="text-right leading-tight">
        <p className="text-sm font-semibold text-brand-800">{admin.fullName}</p>
        <p className="text-xs text-muted">{admin.email}</p>
      </div>
      <Badge tone={admin.role === "viewer" ? "gray" : admin.role === "super_admin" ? "red" : "green"}>
        {humanize(admin.role)}
      </Badge>
      <form action="/api/auth/logout" method="post">
        <button
          type="submit"
          className="flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-brand-800 hover:bg-brand-50"
        >
          <LogOut className="size-3.5" /> Sign out
        </button>
      </form>
    </div>
  );
}

function SidebarSkeleton() {
  return (
    <div className="space-y-3 p-5">
      <div className="h-9 w-32 animate-pulse rounded-lg bg-white/10" />
      {Array.from({ length: 10 }).map((_, i) => (
        <div key={i} className="h-7 animate-pulse rounded-lg bg-white/5" />
      ))}
    </div>
  );
}

export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 bg-brand-800 lg:block">
        <Suspense fallback={<SidebarSkeleton />}>
          <RoleAwareSidebar />
        </Suspense>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-16 items-center justify-end border-b border-line bg-white/90 px-6 backdrop-blur">
          <Suspense fallback={<div className="h-9 w-56 animate-pulse rounded-lg bg-stone-200/70" />}>
            <UserMenu />
          </Suspense>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-8">{children}</main>
      </div>
    </div>
  );
}
