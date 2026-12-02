import { useEffect } from "react";
import type { ApiAssistantContext } from "@/contracts/api";
import { sameContext } from "../model/assistantLinks";
import { useAssistantStore } from "../model/assistantStore";

/**
 * Tells TANAW Insights what this page shows (its date range, reporting month or establishment), so
 * questions that name none follow the page. The context clears when the page closes.
 */
export function useAssistantPageContext(context: ApiAssistantContext) {
  const setContext = useAssistantStore((state) => state.setContext);
  const { page, start, end, month, enterpriseId } = context;
  useEffect(() => {
    const next: ApiAssistantContext = { page, start, end, month, enterpriseId };
    if (!sameContext(useAssistantStore.getState().context, next)) setContext(next);
  }, [setContext, page, start, end, month, enterpriseId]);
  useEffect(() => {
    return () => {
      setContext(null);
    };
  }, [setContext]);
}
