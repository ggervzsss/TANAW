import { BellRing, BookOpen, Building2, Compass, FileText, Inbox, LayoutGrid, Lightbulb, MapPinned, SlidersHorizontal, UserCog, Users, Wrench, type LucideIcon } from "lucide-react";
import { createElement } from "react";

const categoryIcons: Record<string, LucideIcon> = {
  "Getting Started": Compass,
  "Dashboard & Map": MapPinned,
  Requests: Inbox,
  Enterprises: Building2,
  "LGU Personnel": Users,
  Reports: FileText,
  "Alerts & Requests": BellRing,
  System: SlidersHorizontal,
  "Account & Settings": UserCog,
  Troubleshooting: Wrench,
  "Features Explained": Lightbulb,
};

/** A topic's icon; null is All topics. */
export function CategoryIcon({ category, size }: { category: string | null; size: number }) {
  return createElement(category === null ? LayoutGrid : (categoryIcons[category] ?? BookOpen), { size, "aria-hidden": true });
}
