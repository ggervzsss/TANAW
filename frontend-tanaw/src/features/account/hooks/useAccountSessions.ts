import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast/headless";
import { useAuthStore } from "@/app/store/authStore";
import { useSystemDisplayPreferences } from "@/shared/providers/systemDisplayPreferences";
import { getApiErrorMessage } from "@/shared/utils/apiErrors";
import { sessionDetailLabel, sessionDeviceIcon, sessionDeviceLabel, type SessionDeviceIcon } from "../model";
import { activeSessionsQueryKey, listActiveSessions, signOutOtherSessions, signOutSession } from "../services";

/** Signed-in devices refresh this often while the page is open, and whenever the window regains focus. */
const REFRESH_INTERVAL_MS = 30_000;

export type SessionRow = {
  id: string;
  current: boolean;
  label: string;
  detail: string;
  icon: SessionDeviceIcon;
};

export type SessionsListState = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; rows: SessionRow[] };

/** The time now, ticking with the refresh so "5 min ago" stays true between fetches. */
function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** Every device signed in to this account, with signing out one of them or all the others. */
export function useAccountSessions() {
  const queryClient = useQueryClient();
  const accountId = useAuthStore((state) => state.user?.id);
  const { dateFormat, timeFormat } = useSystemDisplayPreferences();
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const [isSigningOutOthers, setIsSigningOutOthers] = useState(false);
  const [signingOutIds, setSigningOutIds] = useState<ReadonlySet<string>>(() => new Set());
  const now = useNow(REFRESH_INTERVAL_MS);
  const queryKey = useMemo(() => [...activeSessionsQueryKey, accountId] as const, [accountId]);
  const sessions = useQuery({
    queryKey,
    queryFn: listActiveSessions,
    enabled: Boolean(accountId),
    staleTime: REFRESH_INTERVAL_MS / 2,
    refetchInterval: REFRESH_INTERVAL_MS,
    refetchOnWindowFocus: true,
  });

  const rows = useMemo<SessionRow[] | null>(
    () =>
      sessions.data?.sessions.map((session) => ({
        id: session.id,
        current: session.current,
        label: sessionDeviceLabel(session),
        detail: sessionDetailLabel(session, now, dateFormat, timeFormat),
        icon: sessionDeviceIcon(session),
      })) ?? null,
    [dateFormat, now, sessions.data, timeFormat],
  );

  const list: SessionsListState =
    rows !== null
      ? { status: "ready", rows }
      : sessions.isError
        ? { status: "error", message: getApiErrorMessage(sessions.error, "Signed-in devices could not be loaded.") }
        : { status: "loading" };
  const otherCount = rows?.filter((row) => !row.current).length ?? 0;
  const refresh = () => queryClient.invalidateQueries({ queryKey: activeSessionsQueryKey });

  const signOutDevice = async (row: SessionRow) => {
    if (row.current || signingOutIds.has(row.id)) return;
    setSigningOutIds((ids) => new Set(ids).add(row.id));
    try {
      await signOutSession(row.id);
      toast.success(`Signed out ${row.label}.`);
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 404) toast.success(`${row.label} is already signed out.`);
      else toast.error(getApiErrorMessage(error, "Unable to sign out that device. Try again."));
    } finally {
      setSigningOutIds((ids) => {
        const next = new Set(ids);
        next.delete(row.id);
        return next;
      });
      await refresh();
    }
  };

  const signOutOthers = async () => {
    if (isSigningOutOthers) return;
    setIsSigningOutOthers(true);
    try {
      const result = await signOutOtherSessions();
      setConfirmingSignOut(false);
      toast.success(result.signedOut > 0 ? "Signed out of every other device." : "No other devices were signed in.");
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Unable to sign out other devices. Try again."));
    } finally {
      setIsSigningOutOthers(false);
      await refresh();
    }
  };

  return {
    list,
    otherCount,
    signingOutIds,
    retry: () => void sessions.refetch(),
    signOutDevice: (row: SessionRow) => void signOutDevice(row),
    confirmingSignOut,
    isSigningOut: isSigningOutOthers,
    askToSignOutOthers: () => setConfirmingSignOut(true),
    cancelSignOutOthers: () => {
      if (!isSigningOutOthers) setConfirmingSignOut(false);
    },
    signOutOthers,
  };
}
