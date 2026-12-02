import { AppWindow, LogOut, Monitor, ShieldCheck, Smartphone, Tablet, type LucideIcon } from "lucide-react";
import { Badge, Button, Skeleton } from "@/shared/ui-kit";
import { SettingsGroup } from "@/shared/ui-kit/patterns/GeneralSettings";
import type { SessionRow, SessionsListState } from "../hooks/useAccountSessions";
import type { SessionDeviceIcon } from "../model";
import "./activeSessions.css";

const deviceIcons: Record<SessionDeviceIcon, LucideIcon> = { app: AppWindow, computer: Monitor, phone: Smartphone, tablet: Tablet };

type TwoStepSessionsPanelProps = {
  twoFactorEnabled: boolean;
  onSetUpTwoFactor: () => void;
  onTurnOffTwoFactor: () => void;
  sessions: SessionsListState;
  /** Sessions being signed out right now. */
  signingOutIds: ReadonlySet<string>;
  otherCount: number;
  onRetrySessions: () => void;
  onSignOutDevice: (row: SessionRow) => void;
  onSignOutOthers: () => void;
  signingOutOthers: boolean;
};

/** The side panel of Password & Security: two-step verification and the devices signed in to the account. */
export function TwoStepSessionsPanel({ twoFactorEnabled, onSetUpTwoFactor, onTurnOffTwoFactor, sessions, signingOutIds, otherCount, onRetrySessions, onSignOutDevice, onSignOutOthers, signingOutOthers }: TwoStepSessionsPanelProps) {
  return (
    <SettingsGroup title="Two-Step Verification & Sessions" description="Protect your sign-in and see where your account is signed in.">
      <section className="tanaw-account-security-section" aria-labelledby="two-step-heading">
        <h4 id="two-step-heading">Two-Step Verification (2FA)</h4>
        <div className="tanaw-account-status-row">
          <span className="tanaw-account-status-icon" data-on={twoFactorEnabled} aria-hidden="true">
            <ShieldCheck size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="tanaw-account-status-title">
              Authenticator app
              <Badge tone={twoFactorEnabled ? "success" : "neutral"} dot={twoFactorEnabled} size="sm">
                {twoFactorEnabled ? "Enabled" : "Off"}
              </Badge>
            </p>
            <p className="tanaw-account-status-detail">
              {twoFactorEnabled
                ? "Signing in asks for your password and a 6-digit code from your authenticator app."
                : "Ask for a 6-digit code from an app on your phone each time you sign in, as well as your password."}
            </p>
          </div>
        </div>
        <div className="tanaw-account-status-actions">
          {twoFactorEnabled ? (
            <Button variant="danger" size="sm" onClick={onTurnOffTwoFactor}>
              Turn off 2FA
            </Button>
          ) : (
            <Button variant="secondary" size="sm" leadingIcon={<ShieldCheck size={15} aria-hidden="true" />} onClick={onSetUpTwoFactor}>
              Set up 2FA
            </Button>
          )}
        </div>
      </section>

      <section className="tanaw-account-security-section" aria-labelledby="active-session-heading">
        <h4 id="active-session-heading">Active Sessions</h4>
        <p className="tanaw-account-status-detail">Devices signed in to your account. Sign out any you do not recognize.</p>
        <SessionList sessions={sessions} signingOutIds={signingOutIds} onRetry={onRetrySessions} onSignOutDevice={onSignOutDevice} />
        <div className="tanaw-account-sessions-actions">
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<LogOut size={15} aria-hidden="true" />}
            loading={signingOutOthers}
            disabled={sessions.status === "ready" && otherCount === 0}
            onClick={onSignOutOthers}
          >
            Sign out other devices
          </Button>
        </div>
      </section>
    </SettingsGroup>
  );
}

type SessionListProps = {
  sessions: SessionsListState;
  signingOutIds: ReadonlySet<string>;
  onRetry: () => void;
  onSignOutDevice: (row: SessionRow) => void;
};

function SessionList({ sessions, signingOutIds, onRetry, onSignOutDevice }: SessionListProps) {
  if (sessions.status === "loading") {
    return (
      <ul className="tanaw-account-sessions" aria-busy="true" aria-label="Loading signed-in devices">
        {[0, 1].map((row) => (
          <li key={row} className="tanaw-account-session-row">
            <Skeleton className="size-9 rounded-(--settings-radius)" />
            <div className="min-w-0 flex-1">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="mt-1.5 h-3.5 w-56 max-w-full" />
            </div>
          </li>
        ))}
      </ul>
    );
  }
  if (sessions.status === "error") {
    return (
      <div className="tanaw-account-sessions-note" role="alert">
        <p>{sessions.message}</p>
        <Button variant="link" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }
  if (sessions.rows.length === 0) {
    return <p className="tanaw-account-sessions-note">No signed-in devices to show.</p>;
  }
  return (
    <ul className="tanaw-account-sessions" aria-label="Signed-in devices">
      {sessions.rows.map((row) => {
        const DeviceIcon = deviceIcons[row.icon];
        return (
          <li key={row.id} className="tanaw-account-session-row">
            <span className="tanaw-account-status-icon" data-on={row.current} aria-hidden="true">
              <DeviceIcon size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="tanaw-account-status-title">
                {row.label}
                {row.current && (
                  <Badge tone="success" dot size="sm">
                    This device
                  </Badge>
                )}
              </p>
              <p className="tanaw-account-status-detail">{row.detail}</p>
            </div>
            {!row.current && (
              <Button variant="ghost" size="sm" className="tanaw-account-session-signout" loading={signingOutIds.has(row.id)} onClick={() => onSignOutDevice(row)} aria-label={`Sign out ${row.label}`}>
                Sign out
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
