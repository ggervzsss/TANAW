import { useQuery } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { getRequest, requestDetailQueryKey } from "@/shared/services/requests";

/**
 * A request named in the address (`?request=<id>`), fetched by its ID at the same time as the list,
 * so a request older than the newest 200 still opens. It shares the detail cache with the open
 * request's conversation, so opening a linked request fetches it once. A request that is not found
 * (withdrawn, or a reference number rather than an ID) is not asked for again.
 */
export function useLinkedRequest(requestId: string | null) {
  return useQuery({
    queryKey: requestDetailQueryKey(requestId ?? ""),
    queryFn: () => getRequest(encodeURIComponent(requestId ?? "")),
    enabled: Boolean(requestId),
    retry: (failures, error) => !(isAxiosError(error) && (error.response?.status === 404 || error.response?.status === 403)) && failures < 1,
  });
}
