import { DEFAULT_PAGE_SIZE } from "@/shared/ui-kit/lib/tableView";
import type { ViewSkeletonProps } from "@/shared/ui-kit/patterns/ViewSkeleton";

export type PageShape = Omit<ViewSkeletonProps, "label" | "className">;

/** A record table's page of rows and the page controls under it. */
const page = { rows: DEFAULT_PAGE_SIZE, pager: true } as const;

/** Each portal page's skeleton shape, by its path after the role (":id" stands for one record). */
const shapes: Record<string, PageShape> = {
  "admin/dashboard": { variant: "dashboard" },
  "admin/enterprises": { variant: "page", action: "text", figures: 3, filters: 5, ...page },
  "admin/enterprises/:id": { variant: "detail", back: true },
  "admin/reports": { variant: "page", lede: 2, action: "field", filters: 3, ...page },
  "admin/activity": { variant: "page", back: true, lede: 2, filters: 3, filterLabels: false, ...page },
  "admin/requests": { variant: "split", back: true, lede: 2, action: "text", filters: 3 },
  "it/requests": { variant: "page", lede: 2, filters: 3, filterWidths: "compact", statusLine: false, ...page },
  "it/enterprises": { variant: "page", lede: 2, action: "button", figures: 3, filters: 1, ...page },
  "it/enterprises/:id": { variant: "page", back: true, action: "text", tabs: 3, rows: 4 },
  "it/personnel": { variant: "page", lede: 2, action: "button", filters: 2, ...page },
  "it/system": { variant: "page", tabs: 3, ...page },
  "it/notifications": { variant: "list" },
  "staff/reports": { variant: "page", action: "field", filters: 4, ...page },
  "staff/consolidated-reports": { variant: "page", action: "field", tabs: 2, ...page },
  "staff/notifications": { variant: "list" },
};

/**
 * The shape of the portal page at `pathname`, so the placeholder shown while that page's code (or
 * the session) loads has the same sections in the same places as the page that replaces it.
 */
export function portalPageShape(pathname: string): PageShape {
  const [role = "", page = "", detail, ...rest] = pathname.split("/").filter(Boolean);
  if (page === "settings") return { variant: "settings" };
  if (page === "help") return { variant: "help" };
  const key = detail && rest.length === 0 ? `${role}/${page}/:id` : `${role}/${page}`;
  return shapes[key] ?? { variant: "page" };
}

