import { adminEnterpriseDetailsPath, routes } from "@/app/routers/routes";
import type { ApiAssistantAction, ApiAssistantContext } from "@/contracts/api";
import { withReportMonth } from "@/features/admin-reports/model/reportLinks";
import { monthFromKeyId } from "@/features/admin-reports/model/reportMonths";

/** The Admin page an answer's action opens. */
export function assistantActionPath(action: ApiAssistantAction): string {
  if (action.target === "enterprise" && action.enterpriseId) return adminEnterpriseDetailsPath(action.enterpriseId);
  if (action.target === "requests") return routes.admin.requests;
  if (action.target === "reports") {
    const month = monthFromKeyId(action.month);
    return month ? `${routes.admin.reports}?${withReportMonth(new URLSearchParams(), month).toString()}` : routes.admin.reports;
  }
  return routes.admin.dashboard;
}

/** The context sent with a question; a page that says nothing about itself is "other". */
export function questionContext(context: ApiAssistantContext | null): ApiAssistantContext {
  return context ?? { page: "other" };
}

/** True when two contexts describe the same thing on screen, so a page does not re-publish it. */
export function sameContext(left: ApiAssistantContext | null, right: ApiAssistantContext | null) {
  if (left === right) return true;
  if (!left || !right) return false;
  return left.page === right.page && left.start === right.start && left.end === right.end && left.month === right.month && left.enterpriseId === right.enterpriseId;
}
