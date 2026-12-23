"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import {
  BadgeCheck,
  Ban,
  Bell,
  BookOpenCheck,
  FileBarChart,
  Gavel,
  Handshake,
  LayoutDashboard,
  Leaf,
  type LucideIcon,
  Package,
  QrCode,
  Recycle,
  ScrollText,
  ShieldCheck,
  ShoppingCart,
  Sprout,
  Store,
  Truck,
  Users,
} from "lucide-react";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  superAdminOnly?: boolean;
}

const NAV: { title: string; items: NavItem[] }[] = [
  { title: "", items: [{ href: "/overview", label: "Overview", icon: LayoutDashboard }] },
  {
    title: "People",
    items: [
      { href: "/users", label: "Members", icon: Users },
      { href: "/verifications", label: "Verifications", icon: BadgeCheck },
    ],
  },
  {
    title: "Traceability",
    items: [
      { href: "/records", label: "Cultivation records", icon: BookOpenCheck },
      { href: "/harvests", label: "Farming journeys", icon: Leaf },
      { href: "/qr-codes", label: "QR approvals", icon: QrCode },
    ],
  },
  {
    title: "Commerce",
    items: [
      { href: "/marketplace", label: "Marketplace listings", icon: Store },
      { href: "/orders", label: "Buyer orders", icon: ShoppingCart },
      { href: "/supplier-orders", label: "Supplier orders", icon: Truck },
      { href: "/catalogue", label: "Supplier catalogue", icon: Package },
    ],
  },
  {
    title: "Agreements",
    items: [
      { href: "/buybacks", label: "Buy-back projects", icon: Recycle },
      { href: "/agreements", label: "Farmer–buyer agreements", icon: Handshake },
      { href: "/cancellations", label: "Cancellation requests", icon: Ban },
      { href: "/disputes", label: "Disputes", icon: Gavel },
    ],
  },
  {
    title: "Platform",
    items: [
      { href: "/notifications", label: "Broadcasts", icon: Bell },
      { href: "/reports", label: "Reports & exports", icon: FileBarChart },
      { href: "/audit-logs", label: "Audit log", icon: ScrollText },
      { href: "/admins", label: "Admin accounts", icon: ShieldCheck, superAdminOnly: true },
    ],
  },
];

export function Sidebar({ isSuperAdmin }: { isSuperAdmin: boolean }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex h-full flex-col">
      <Link href="/overview" className="flex items-center gap-2.5 px-5 py-5">
        <span className="flex size-9 items-center justify-center rounded-lg bg-brand-300/20 text-brand-200">
          <Sprout className="size-5" />
        </span>
        <span>
          <span className="block text-sm font-bold text-white">TraceRoot</span>
          <span className="block text-[11px] text-brand-200">Admin console</span>
        </span>
      </Link>
      <div className="flex-1 space-y-5 overflow-y-auto px-3 pb-6">
        {NAV.map((group) => {
          const items = group.items.filter((i) => !i.superAdminOnly || isSuperAdmin);
          if (items.length === 0) return null;
          return (
            <div key={group.title || "root"}>
              {group.title ? (
                <p className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-brand-300/80">
                  {group.title}
                </p>
              ) : null}
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={clsx(
                          "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition",
                          active
                            ? "bg-white/15 font-semibold text-white"
                            : "text-brand-100/85 hover:bg-white/10 hover:text-white",
                        )}
                      >
                        <Icon className="size-4 shrink-0" />
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </nav>
  );
}
