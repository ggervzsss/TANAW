import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { Check, CircleAlert, Info, LoaderCircle, X } from "lucide-react";
import { useLocation } from "react-router-dom";
import toast, { resolveValue, useToaster, type DefaultToastOptions, type Toast } from "react-hot-toast/headless";
import { routes } from "@/app/routers/routes";
import { AuthSessionManager } from "@/app/session/AuthSessionManager";
import { useAuthStore } from "@/app/store/authStore";
import { TOAST_DURATION_MS } from "@/shared/config/app.config";
import { queryClient } from "@/shared/lib/queryClient";
import { SystemDisplayPreferencesProvider } from "@/shared/providers/SystemDisplayPreferencesProvider";
import { useSwipeDismiss } from "@/shared/ui-kit";
import { RealtimeProvider } from "@/shared/realtime/RealtimeProvider";

type AppProvidersProps = {
  children: ReactNode;
};

const portalToastContainerStyle: CSSProperties = {
  top: "calc(var(--tanaw-topbar-height) + clamp(12px, 2svh, 16px))",
  left: "max(16px, env(safe-area-inset-left))",
  right: "max(16px, env(safe-area-inset-right))",
};

const authToastContainerStyle: CSSProperties = {
  top: "max(clamp(16px, 3svh, 28px), calc(env(safe-area-inset-top) + 12px))",
  left: "max(16px, env(safe-area-inset-left))",
  right: "max(16px, env(safe-area-inset-right))",
};

const tanawToastOptions = {
  duration: TOAST_DURATION_MS,
  className: "tanaw-toast",
  success: {
    className: "tanaw-toast tanaw-toast--success",
    iconTheme: {
      primary: "#16a34a",
      secondary: "#ffffff",
    },
  },
  error: {
    className: "tanaw-toast tanaw-toast--error",
    iconTheme: {
      primary: "#a40e0e",
      secondary: "#ffffff",
    },
  },
} satisfies DefaultToastOptions;

const portalRoutePrefixes = [routes.it.root, routes.admin.root, routes.staff.root] as const;

export function AppProviders({ children }: AppProvidersProps) {
  const authenticated = useAuthStore((state) => state.status === "authenticated");
  const token = useAuthStore((state) => state.token);
  const accountId = useAuthStore((state) => state.user?.id);
  const markAnonymous = useAuthStore((state) => state.markAnonymous);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthSessionManager />
      <RealtimeProvider authenticated={authenticated} token={token} onUnauthorized={markAnonymous}>
        <SystemDisplayPreferencesProvider authenticated={authenticated} accountId={accountId}>
          {children}
          <TanawToaster />
        </SystemDisplayPreferencesProvider>
      </RealtimeProvider>
    </QueryClientProvider>
  );
}

const TOAST_GUTTER_PX = 10;

/**
 * Toasts under the topbar (styles/components.css). Each toast rides in its own slot, placed by the
 * measured heights of the toasts above it, so a new toast pushes the others down and a leaving one
 * lets them glide back up. Resting the pointer on a toast pauses every timer.
 */
function TanawToaster() {
  const { pathname } = useLocation();
  const { toasts, handlers } = useToaster(tanawToastOptions);
  const [paused, setPaused] = useState(false);
  const hasPortalTopbar = portalRoutePrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  const containerClassName = hasPortalTopbar ? "tanaw-toast-viewport tanaw-toast-viewport--portal" : "tanaw-toast-viewport tanaw-toast-viewport--auth";

  const pause = () => {
    setPaused(true);
    handlers.startPause();
  };
  const resume = () => {
    setPaused(false);
    handlers.endPause();
  };

  return (
    <div data-rht-toaster="" data-paused={paused || undefined} className={containerClassName} style={hasPortalTopbar ? portalToastContainerStyle : authToastContainerStyle}>
      {toasts.map((item) => (
        <TanawToast
          key={item.id}
          toast={item}
          offset={handlers.calculateOffset(item, { reverseOrder: false, gutter: TOAST_GUTTER_PX })}
          onHeight={handlers.updateHeight}
          onPause={pause}
          onResume={resume}
        />
      ))}
    </div>
  );
}

type TanawToastProps = {
  toast: Toast;
  offset: number;
  onHeight: (toastId: string, height: number) => void;
  onPause: () => void;
  onResume: () => void;
};

function TanawToast({ toast: item, offset, onHeight, onPause, onResume }: TanawToastProps) {
  const slotRef = useRef<HTMLDivElement>(null);
  const swipeRef = useRef<HTMLDivElement>(null);
  // A toast can be flicked away up or to either side, even with a short quick flick; pulled down,
  // it stretches and springs back. A finger holding it pauses the timers, as a resting mouse does.
  useSwipeDismiss(swipeRef, {
    directions: ["up", "left", "right"],
    onDismiss: () => toast.dismiss(item.id),
    onDragStart: (event) => event.pointerType !== "mouse" && onPause(),
    onDragEnd: (event) => event.pointerType !== "mouse" && onResume(),
    disabled: !item.visible,
  });

  useLayoutEffect(() => {
    const slot = slotRef.current;
    if (!slot) return undefined;
    const measure = () => onHeight(item.id, slot.getBoundingClientRect().height);
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(slot);
    return () => observer.disconnect();
  }, [item.id, onHeight]);

  const className = [item.className ?? "tanaw-toast", item.visible ? "" : "tanaw-toast--leaving"].filter(Boolean).join(" ");

  return (
    <div ref={slotRef} className="tanaw-toast-slot" style={{ translate: `0 ${offset}px` }}>
      <div ref={swipeRef} className="tanaw-toast-swipe">
        <div
          className={className}
          style={item.style}
          // A resting mouse pauses the timers; a finger tapping the toast (say, to dismiss it) does not.
          onPointerEnter={(event) => event.pointerType === "mouse" && onPause()}
          onPointerLeave={(event) => event.pointerType === "mouse" && onResume()}
        >
          <span className="tanaw-toast__icon" aria-hidden="true">
            {resolveToastIcon(item)}
          </span>
          <div className="tanaw-toast__message" {...item.ariaProps}>
            {resolveValue(item.message, item)}
          </div>
          <button type="button" className="tanaw-toast__dismiss" aria-label="Dismiss notification" disabled={!item.visible} onClick={() => toast.dismiss(item.id)}>
            <X size={15} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

function resolveToastIcon(item: Toast): ReactNode {
  if (item.icon) return item.icon;
  if (item.type === "success") return <Check strokeWidth={2.6} />;
  if (item.type === "error") return <CircleAlert strokeWidth={2.2} />;
  if (item.type === "loading") return <LoaderCircle className="animate-spin motion-reduce:animate-none" strokeWidth={2.2} />;
  return <Info strokeWidth={2.2} />;
}
