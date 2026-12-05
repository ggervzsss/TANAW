import { QueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";

/**
 * A read that got no answer at all (a dropped or timed-out connection) is tried three more times,
 * one, two and four seconds apart, before the page shows an error; any other failure once more.
 */
export function shouldRetryQuery(failureCount: number, error: unknown) {
  if (isAxiosError(error) && !error.response) return failureCount < 3;
  return failureCount < 1;
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: shouldRetryQuery,
      refetchOnWindowFocus: false,
      staleTime: 5 * 60 * 1000,
    },
  },
});
