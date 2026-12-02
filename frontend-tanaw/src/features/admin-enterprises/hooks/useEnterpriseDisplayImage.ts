import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/app/store/authStore";
import { enterpriseDisplayImageQueryKey, fetchEnterpriseDisplayImage } from "@/features/enterprise-accounts/services";
import type { EnterpriseRow } from "../model/enterpriseDirectory";

export type EnterpriseDisplayImage = {
  /** The logo, once it has loaded; undefined while there is none, while it loads, or after it failed. */
  blob: Blob | undefined;
  isLoading: boolean;
  isError: boolean;
};

/**
 * The enterprise's logo as a blob, fetched through the authenticated client. The query key names
 * the upload's version, so its data never changes: it is never refetched (not even when a realtime
 * event invalidates the enterprise accounts), and a new upload, which brings a new version with the
 * refreshed accounts, loads under a new key.
 */
export function useEnterpriseDisplayImage({ accountId, hasDisplayImage, displayImageVersion }: Pick<EnterpriseRow, "accountId" | "hasDisplayImage" | "displayImageVersion">): EnterpriseDisplayImage {
  const token = useAuthStore((state) => state.token);
  const enabled = Boolean(token && accountId && hasDisplayImage && displayImageVersion);
  const query = useQuery({
    queryKey: enterpriseDisplayImageQueryKey(accountId ?? "", displayImageVersion ?? ""),
    queryFn: () => fetchEnterpriseDisplayImage(accountId as string, displayImageVersion as string),
    enabled,
    staleTime: "static",
    gcTime: 30 * 60 * 1000,
  });
  return {
    blob: enabled ? query.data : undefined,
    isLoading: enabled && query.isPending,
    isError: enabled && query.isError,
  };
}
