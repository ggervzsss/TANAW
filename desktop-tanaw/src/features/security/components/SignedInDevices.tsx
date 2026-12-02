import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { AppWindow, LogOut, Monitor, Smartphone, Tablet, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, ConfirmDialog, Skeleton } from "../../../ui-kit";
import { SettingsGroup } from "../../../ui-kit/patterns/GeneralSettings";
import { useSystemDisplayPreferences } from "../../preferences/system-display-preferences";
import { notifyError, notifySuccess } from "../../toasts/services/toast-service";
import { activeSessionsQueryKey, listActiveSessions, signOutOtherSessions, signOutSession, type ActiveSession } from "../api/sessions";
import { sessionDetailLabel, sessionDeviceIcon, sessionDeviceLabel, type SessionDeviceIcon } from "../utils/active-sessions";
import "./signed-in-devices.css";

/** The list refreshes this often while the page is open, and whenever the window regains focus. */
const REFRESH_INTERVAL_MS = 30_000;
const deviceIcons: Record<SessionDeviceIcon, LucideIcon> = { app: AppWindow, computer: Monitor, phone: Smartphone, tablet: Tablet };

function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/**
 * Computers and browsers signed in to this enterprise account. Signing other devices out only ends
 * their sessions on the server: it never touches the cameras monitored on this computer.
 */
export function SignedInDevices() {
  const queryClient = useQueryClient();
  const { timeFormat } = useSystemDisplayPreferences();
  const now = useNow(REFRESH_INTERVAL_MS);
  const [signingOutIds, setSigningOutIds] = useState<ReadonlySet<string>>(() => new Set());
  const [confirming, setConfirming] = useState(false);
  const [signingOutOthers, setSigningOutOthers] = useState(false);
  const sessions = useQuery({
    queryKey: activeSessionsQueryKey,
    queryFn: listActiveSessions,
    staleTime: REFRESH_INTERVAL_MS / 2,
    refetchInterval: REFRESH_INTERVAL_MS,
    refetchOnWindowFocus: true,
  });
  const rows = sessions.data?.sessions ?? null;
  const otherCount = rows?.filter((session) => !session.current).length ?? 0;
  const refresh = () => queryClient.invalidateQueries({ queryKey: activeSessionsQueryKey });

  const signOutDevice = async (session: ActiveSession) => {
    const label = sessionDeviceLabel(session);
    setSigningOutIds((ids) => new Set(ids).add(session.id));
    try {
      await signOutSession(session.id);
      notifySuccess(`Signed out ${label}.`);
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 404) notifySuccess(`${label} is already signed out.`);
      else notifyError("Unable to sign out that device. Try again.");
    } finally {
      setSigningOutIds((ids) => {
        const next = new Set(ids);
        next.delete(session.id);
        return next;
      });
      await refresh();
    }
  };

  const signOutOthers = async () => {
    if (signingOutOthers) return;
    setSigningOutOthers(true);
    try {
      const result = await signOutOtherSessions();
      setConfirming(false);
      notifySuccess(result.signedOut > 0 ? "Signed out of every other device." : "No other devices were signed in.");
    } catch {
      notifyError("Unable to sign out other devices. Try again.");
    } finally {
      setSigningOutOthers(false);
      await refresh();
    }
  };

  return (
    <SettingsGroup title="Active sessions" description="Computers and browsers signed in to this enterprise account. Camera monitoring here keeps running when you sign other devices out.">
      {rows === null ? (
        sessions.isError ? (
          <div className="tanaw-sessions-note" role="alert">
            <p>Signed-in devices could not be loaded.</p>
            <Button variant="link" size="sm" onClick={() => void sessions.refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <ul className="tanaw-sessions" aria-busy="true" aria-label="Loading signed-in devices">
            {[0, 1].map((row) => (
              <li key={row} className="tanaw-session-row">
                <Skeleton className="size-9 rounded-(--settings-radius)" />
                <div className="min-w-0 flex-1">
                  <Skeleton className="h-4 w-44" />
                  <Skeleton className="mt-1.5 h-3.5 w-60 max-w-full" />
                </div>
              </li>
            ))}
          </ul>
        )
      ) : (
        <ul className="tanaw-sessions" aria-label="Signed-in devices">
          {rows.map((session) => {
            const label = sessionDeviceLabel(session);
            const DeviceIcon = deviceIcons[sessionDeviceIcon(session)];
            return (
              <li key={session.id} className="tanaw-session-row">
                <span className="tanaw-session-icon" data-current={session.current} aria-hidden="true">
                  <DeviceIcon size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="tanaw-session-title">
                    {label}
                    {session.current && (
                      <Badge tone="success" dot size="sm">
                        This device
                      </Badge>
                    )}
                  </p>
                  <p className="tanaw-session-detail">{sessionDetailLabel(session, now, timeFormat)}</p>
                </div>
                {!session.current && (
                  <Button variant="ghost" size="sm" loading={signingOutIds.has(session.id)} onClick={() => void signOutDevice(session)} aria-label={`Sign out ${label}`}>
                    Sign out
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="tanaw-sessions-actions">
        <Button variant="secondary" size="sm" leadingIcon={<LogOut size={15} aria-hidden="true" />} disabled={rows !== null && otherCount === 0} onClick={() => setConfirming(true)}>
          Sign out other devices
        </Button>
      </div>
      {confirming && (
        <ConfirmDialog
          title="Sign out other devices?"
          confirmLabel="Sign out other devices"
          icon={<LogOut size={19} />}
          busy={signingOutOthers}
          onConfirm={() => void signOutOthers()}
          onCancel={() => {
            if (!signingOutOthers) setConfirming(false);
          }}
        >
          Every other computer and browser signed in to this enterprise account will be signed out right away and will need the password to sign in again. This computer stays signed in, and its cameras keep counting.
        </ConfirmDialog>
      )}
    </SettingsGroup>
  );
}
