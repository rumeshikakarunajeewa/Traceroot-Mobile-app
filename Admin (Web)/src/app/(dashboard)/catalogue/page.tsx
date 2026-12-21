import type { Metadata } from "next";
import Link from "next/link";
import { Eye, EyeOff, Package } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { DataTable, Filters, Pagination } from "@/components/DataTable";
import { Badge, PageHeader } from "@/components/ui";
import { getCurrentAdmin } from "@/server/auth";
import { listCatalogue, type CatalogueRow } from "@/server/repos/commerce";
import { formatDate, formatLKR, humanize } from "@/lib/format";
import { oneOf, page as pageOf, str } from "@/lib/params";
import { setCatalogueAvailableAction } from "./actions";

export const metadata: Metadata = { title: "Supplier catalogue" };

export default async function CataloguePage(props: PageProps<"/catalogue">) {
  const sp = await props.searchParams;
  const page = pageOf(sp);
  const category = oneOf(sp, "category", ["", "seed", "fertilizer", "pesticide", "tool", "other"] as const, "");
  const state = oneOf(sp, "state", ["", "available", "hidden", "out"] as const, "");
  const [{ rows, total }, admin] = await Promise.all([
    listCatalogue({ q: str(sp, "q"), category, state, page }),
    getCurrentAdmin(),
  ]);
  const canEdit = admin?.role !== "viewer";

  return (
    <div>
      <PageHeader
        title="Supplier catalogue"
        description="Inputs suppliers sell to farmers. Hide an item that is banned, mislabelled or unsafe."
      />
      <Filters
        sp={sp}
        searchPlaceholder="Search product or supplier…"
        selects={[
          {
            name: "category",
            label: "Category",
            options: [
              { value: "", label: "All" },
              { value: "seed", label: "Seeds" },
              { value: "fertilizer", label: "Fertilizer" },
              { value: "pesticide", label: "Pesticide" },
              { value: "tool", label: "Tools" },
              { value: "other", label: "Other" },
            ],
          },
          {
            name: "state",
            label: "Visibility",
            options: [
              { value: "", label: "All" },
              { value: "available", label: "Visible" },
              { value: "hidden", label: "Hidden" },
              { value: "out", label: "Out of stock" },
            ],
          },
        ]}
      />
      <DataTable<CatalogueRow>
        rows={rows}
        rowKey={(c) => c.id}
        empty="No catalogue items match."
        columns={[
          {
            header: "Product",
            cell: (c) => (
              <div className="flex items-center gap-3">
                {c.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.image_url} alt="" className="size-10 rounded-md object-cover" />
                ) : (
                  <span className="flex size-10 items-center justify-center rounded-md bg-cream text-muted">
                    <Package className="size-4" />
                  </span>
                )}
                <div>
                  <p className="font-semibold">{c.name}</p>
                  {c.description ? <p className="line-clamp-1 max-w-xs text-xs text-muted">{c.description}</p> : null}
                </div>
              </div>
            ),
          },
          { header: "Category", cell: (c) => <Badge tone="blue">{humanize(c.category)}</Badge> },
          {
            header: "Supplier",
            cell: (c) => (
              <Link href={`/users/${c.supplier_id}`} className="hover:underline">
                {c.supplier_name ?? "Supplier"}
              </Link>
            ),
          },
          {
            header: "Price",
            cell: (c) => (
              <span>
                {formatLKR(c.price)} / {c.unit}
              </span>
            ),
          },
          {
            header: "Stock",
            cell: (c) =>
              (c.stock_qty ?? 0) > 0 ? <span>{c.stock_qty}</span> : <Badge tone="amber">Out of stock</Badge>,
          },
          {
            header: "Visibility",
            cell: (c) => (c.is_available ? <Badge tone="green">Visible</Badge> : <Badge tone="gray">Hidden</Badge>),
          },
          { header: "Added", cell: (c) => <span className="text-xs">{formatDate(c.created_at)}</span> },
          {
            header: "Actions",
            cell: (c) =>
              !canEdit ? null : c.is_available ? (
                <ActionForm
                  action={setCatalogueAvailableAction}
                  fields={{ itemId: c.id, available: "false" }}
                  label="Hide"
                  variant="danger"
                  reason="Why hide this item? (sent to the supplier)"
                  icon={<EyeOff className="size-3.5" />}
                />
              ) : (
                <ActionForm
                  action={setCatalogueAvailableAction}
                  fields={{ itemId: c.id, available: "true" }}
                  label="Show"
                  confirm="Make this item visible to farmers again?"
                  icon={<Eye className="size-3.5" />}
                />
              ),
          },
        ]}
      />
      <Pagination sp={sp} page={page} total={total} basePath="/catalogue" />
    </div>
  );
}
