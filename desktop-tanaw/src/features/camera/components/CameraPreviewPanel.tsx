import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { createPortal } from "react-dom";
import { CircleAlert, MapPin, Maximize, Minimize, Play, RefreshCw, Settings, Square, Video } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { Button, cn, useSkeletonReveal } from "../../../ui-kit";
import type { Camera } from "../../../types/enterprise";
import { getUserFacingIssueMessage } from "../../toasts/services/persistent-issue";
import { useBoundedLoading } from "../hooks/useBoundedLoading";
import { CAMERA_MORPH_TRANSITION, useCameraMorph } from "../hooks/useCameraMorph";
import { CameraSettingsPanel } from "./CameraSettingsPanel";
import { cameraDisplayKey, readCameraDisplay } from "../model/camera-display";
import { cameraModeName } from "../utils/camera-mode";
import { CameraLiveMetrics } from "./CameraLiveMetrics";
import { CameraMonitorSkeleton } from "./CameraSetupSkeleton";
import { CameraStatusBadge } from "./CameraList";
import { CameraValidationWarnings } from "./CameraValidationWarnings";
import { CameraVideoPreview, type CameraPreviewState } from "./CameraVideoPreview";
import { NoCameraSelected } from "./NoCameraSelected";
import { PerformanceStatus } from "./PerformanceStatus";
import type { MlAreaState, MlCounts, MlDetections, MlHealth, MlServiceStatus } from "../services/ml-service";

export type CameraPreviewPanelProps = {
  storageKey?: string;
  /** The saved cameras are still loading; the panel shows a placeholder in its own shape. */
  loading?: boolean;
  runtimeReady?: boolean;
  cameras?: Camera[];
  activeCam?: Camera;
  area?: MlAreaState | null;
  cameraIpError?: string;
  counts: MlCounts;
  detections: MlDetections;
  editForm: Camera | null;
  error: string | null;
  hasStoredPassword: boolean;
  health: MlHealth | null;
  isRestartingService: boolean;
  isEditMode: boolean;
  isSaving: boolean;
  isStarting: boolean;
  isStopping: boolean;
  isTesting: boolean;
  serviceStatus: MlServiceStatus | null;
  serviceError: string | null;
  streamUrl: string;
  warnings: string[];
  onCancelEdit: () => void;
  onDelete: () => void;
  onEdit: () => void;
  onRestartService: () => void;
  onSave: (countingEnabled?: boolean) => void | Promise<boolean | undefined>;
  onStartProcessing: () => void | Promise<boolean | void>;
  onStopProcessing: () => void | Promise<boolean | undefined>;
  onTestConnection: () => void;
  onEditFormChange: Dispatch<SetStateAction<Camera | null>>;
  /**
   * Where Camera Settings opens: a layer over the camera page, so the page stays behind it, blurred.
   * Without one, Camera Settings takes the preview's place.
   */
  settingsHost?: HTMLElement | null;
};

/** How long the preview's overlay controls stay up after the pointer last moved over a live camera. */
const OVERLAY_IDLE_MS = 2500;
/** How soon they rest once the pointer leaves the stage. */
const OVERLAY_LEAVE_MS = 900;

export function CameraPreviewPanel(props: CameraPreviewPanelProps) {
  const { activeCam, editForm, error, isEditMode, isRestartingService, onRestartService, serviceError } = props;
  const [previewState, setPreviewState] = useState<CameraPreviewState>("connecting");

  useEffect(() => {
    setPreviewState("connecting");
  }, [activeCam?.id]);

  const showSkeleton = !activeCam && Boolean(props.loading) && !serviceError && !error;
  // The selected camera fades in where its outline stood, when the outline was seen.
  const reveal = useSkeletonReveal(showSkeleton);

  if (showSkeleton) return <CameraMonitorSkeleton />;

  if (!activeCam)
    return (
      <div className="camera-empty-state">
        {(serviceError || error) && (
          <div className="camera-settings-error" role="alert">
            <p>{serviceError || error}</p>
            <button type="button" className="design-button" disabled={isRestartingService} onClick={onRestartService}>
              {isRestartingService ? "Restarting service..." : "Retry camera service"}
            </button>
          </div>
        )}
        <NoCameraSelected />
      </div>
    );

  const settings = isEditMode && editForm ? <CameraSettingsPanel key={activeCam.id} {...props} initialPreviewState={previewState} activeCam={activeCam} editForm={editForm} /> : null;
  if (settings && !props.settingsHost) return settings;

  // The monitor stays mounted under Camera Settings, so its live video carries on behind the blur
  // and does not reconnect when Settings closes.
  return (
    <>
      <CameraMonitor key={activeCam.id} {...props} activeCam={activeCam} onPreviewStateChange={setPreviewState} reveal={reveal} />
      {settings && props.settingsHost ? createPortal(settings, props.settingsHost) : null}
    </>
  );
}

type CameraMonitorProps = CameraPreviewPanelProps & {
  activeCam: Camera;
  onPreviewStateChange: (state: CameraPreviewState) => void;
  /** The skeleton-reveal class, when the monitor takes the place of its skeleton. */
  reveal?: string;
};

function CameraMonitor({
  activeCam, area, reveal, counts, detections, error, health, isRestartingService, isSaving, isStarting, isStopping, isTesting,
  onEdit, onEditFormChange, onPreviewStateChange, onRestartService, onStartProcessing, onStopProcessing,
  runtimeReady = true, serviceError, serviceStatus, storageKey, streamUrl, warnings,
}: CameraMonitorProps) {
  const previewRef = useRef<HTMLElement>(null);
  const reduceMotion = useReducedMotion() ?? false;
  const iconRef = useRef<HTMLSpanElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useCameraMorph(iconRef, `camera-icon-${activeCam.id}`);
  useCameraMorph(titleRef, `camera-title-${activeCam.id}`);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const starting = isStarting || ["starting", "connecting"].includes(counts.status);
  const processBusy = starting || isStopping;
  const controlsDisabled = isRestartingService || isSaving || isTesting;
  const serviceIssue = serviceStatus?.error ?? serviceError;
  const issue = serviceIssue ?? error ?? health?.error ?? counts.error;
  const metricsLoading = useBoundedLoading(!runtimeReady && !serviceIssue);
  const displayPreferences = readCameraDisplay(cameraDisplayKey(storageKey ?? "tanaw-camera", activeCam.id));
  const canRefresh = Boolean(counts.running && streamUrl);
  const processLabel = starting ? "Starting Camera…" : isStopping ? "Stopping Camera…" : counts.running ? "Stop Camera" : "Start Camera";
  const fullscreenLabel = fullscreen ? "Exit Fullscreen" : "Fullscreen";
  const FullscreenIcon = fullscreen ? Minimize : Maximize;
  const ProcessIcon = counts.running ? Square : Play;

  useEffect(() => {
    const updateFullscreen = () => setFullscreen(document.fullscreenElement === previewRef.current);
    document.addEventListener("fullscreenchange", updateFullscreen);
    return () => document.removeEventListener("fullscreenchange", updateFullscreen);
  }, []);

  const handlePreviewStateChange = useCallback((state: CameraPreviewState) => {
    onPreviewStateChange(state);
    if (state === "live" || state === "failed") setRefreshing(false);
  }, [onPreviewStateChange]);

  // The overlay toolbar rests (dims back) a moment after the pointer stops or leaves the stage.
  const [overlayIdle, setOverlayIdle] = useState(false);
  const overlayTimer = useRef<number | null>(null);
  const restOverlay = useCallback((delay: number) => {
    if (overlayTimer.current !== null) window.clearTimeout(overlayTimer.current);
    overlayTimer.current = window.setTimeout(() => {
      overlayTimer.current = null;
      setOverlayIdle(true);
    }, delay);
  }, []);
  const wakeOverlay = useCallback(() => {
    setOverlayIdle(false);
    restOverlay(OVERLAY_IDLE_MS);
  }, [restOverlay]);
  useEffect(() => {
    restOverlay(OVERLAY_IDLE_MS);
    return () => {
      if (overlayTimer.current !== null) window.clearTimeout(overlayTimer.current);
    };
  }, [restOverlay]);

  async function toggleFullscreen() {
    const preview = previewRef.current;
    if (!preview) return;
    setFullscreenError(false);
    try {
      if (document.fullscreenElement === preview) await document.exitFullscreen();
      else await preview.requestFullscreen();
    } catch {
      setFullscreenError(true);
    }
  }

  let previewUrl = streamUrl;
  if (streamUrl && refreshVersion > 0) {
    const url = new URL(streamUrl);
    url.searchParams.set("refresh", String(refreshVersion));
    previewUrl = url.href;
  }

  return (
    <div className={cn("camera-preview-card", reveal)} role="region" aria-label="Selected camera">
      <header className="camera-preview-heading">
        <span ref={iconRef} className="camera-identity-icon"><Video size={20} aria-hidden="true" /></span>
        <div className="camera-identity">
          <div className="camera-identity-title">
            <h3 ref={titleRef} title={activeCam.name}>{activeCam.name}</h3>
            <CameraStatusBadge status={isStopping ? "stopping" : starting ? "starting" : activeCam.status} />
          </div>
          <p><MapPin size={14} aria-hidden="true" /><span>{activeCam.zone} · {cameraModeName(activeCam.analysisMode)}</span></p>
        </div>
        <div className="camera-header-actions">
          <Button variant="secondary" aria-label="Edit configuration" leadingIcon={<Settings size={16} aria-hidden="true" />} onClick={onEdit}>Settings</Button>
        </div>
      </header>

      <motion.div
        className="camera-preview-layout"
        initial={reduceMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reduceMotion ? { duration: 0 } : CAMERA_MORPH_TRANSITION}
      >
        <section ref={previewRef} className="camera-preview-surface" aria-labelledby="camera-preview-heading">
          {/* The controls ride inside the stage as a quiet overlay toolbar, as in a video player: always
              in view, dimmed at rest, at full strength while the stage is pointed at or a control has
              focus. While the camera is live they dim again once the pointer rests on the picture. */}
          <div
            className="camera-preview-frame"
            data-overlay-idle={counts.running && overlayIdle ? "" : undefined}
            onPointerMove={wakeOverlay}
            onPointerEnter={wakeOverlay}
            onPointerLeave={() => restOverlay(OVERLAY_LEAVE_MS)}
          >
            <CameraVideoPreview displayPreferences={displayPreferences} area={area} activeCam={activeCam} counts={counts}
              detections={detections} editForm={null} health={health} isProcessing={counts.running} isEditMode={false}
              onEditFormChange={onEditFormChange} streamUrl={previewUrl} onPreviewStateChange={handlePreviewStateChange} />
            <div className="camera-preview-toolbar camera-preview-overlay">
              <h4 id="camera-preview-heading" className="camera-overlay-chip"><Video size={16} aria-hidden="true" />Camera Preview</h4>
              <div className="camera-preview-actions camera-overlay-chip" role="group" aria-label="Camera preview controls">
                <Button size="sm" variant={counts.running ? "secondary" : "primary"} title={processLabel} loading={processBusy}
                  disabled={controlsDisabled || Boolean(serviceIssue && !counts.running)} leadingIcon={<ProcessIcon size={15} aria-hidden="true" />}
                  onClick={() => counts.running ? void onStopProcessing() : void onStartProcessing()}>
                  {processLabel}
                </Button>
                {canRefresh && (
                  <Button size="sm" variant="secondary" className="camera-icon-button" aria-label={refreshing ? "Refreshing Preview" : "Refresh Preview"}
                    title="Reload the video preview" disabled={controlsDisabled || processBusy} loading={refreshing}
                    onClick={() => {
                      setRefreshing(true);
                      setRefreshVersion((version) => version + 1);
                    }}>
                    {!refreshing && <RefreshCw size={16} aria-hidden="true" />}
                  </Button>
                )}
                {typeof document !== "undefined" && document.fullscreenEnabled && (
                  <Button size="sm" variant="secondary" className="camera-icon-button" aria-label={fullscreenLabel}
                    title={fullscreen ? "Exit fullscreen (Esc)" : "View the camera preview fullscreen"} onClick={() => void toggleFullscreen()}>
                    <FullscreenIcon size={16} aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>
            {/* Camera issues sit inside the stage, anchored to its lower edge, so the stage never moves
                down and stays level with Live Metrics; the stage's own message says what to do. */}
            {(issue || warnings.length > 0 || fullscreenError) && (
              <div className="camera-preview-notices">
                {issue && (
                  <div className="camera-preview-issue" role="alert">
                    <CircleAlert size={16} aria-hidden="true" />
                    <span className="camera-preview-issue-text" title={getUserFacingIssueMessage(issue)}>{getUserFacingIssueMessage(issue)}</span>
                    {serviceIssue && (
                      <Button variant="secondary" size="sm" loading={isRestartingService} onClick={onRestartService}>Retry camera service</Button>
                    )}
                  </div>
                )}
                {fullscreenError && (
                  <p className="camera-preview-issue" role="alert">
                    <CircleAlert size={16} aria-hidden="true" />
                    <span className="camera-preview-issue-text">Fullscreen is unavailable. Try again.</span>
                  </p>
                )}
                <CameraValidationWarnings warnings={warnings} />
              </div>
            )}
          </div>
        </section>
        <CameraLiveMetrics activeCam={activeCam} area={area} counts={counts} health={health} runtimeReady={runtimeReady && !serviceIssue} loading={metricsLoading}
          footer={<PerformanceStatus effectiveProfile={health?.effective_processing_profile ?? null} analyticsFps={health?.analytics_fps ?? null} />} />
      </motion.div>
    </div>
  );
}
