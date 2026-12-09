import { Check, CircleAlert, ImageUp, LoaderCircle, RefreshCw, Trash2, Upload, X } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import type { SignatureUploadControls } from "../hooks/useSignatureUpload";
import { signatureImageSource } from "../model/report-signature";
import { SIGNATURE_UPLOAD_ACCEPT, SIGNATURE_UPLOAD_MAX_BYTES, type SignatureUploadStage } from "../model/signature-upload";

type SignatureUploadProps = {
  upload: SignatureUploadControls;
  disabled?: boolean;
  labelledBy?: string;
  describedBy?: string;
  /** A short status shown beside the actions. */
  note?: ReactNode;
};

/** The stages shown while an image is prepared, in order. */
const STAGES: Array<[SignatureUploadStage, string]> = [
  ["reading", "Opening the image"],
  ["assessing", "Checking image quality"],
  ["extracting", "Removing the background"],
  ["verifying", "Checking the result"],
];

/**
 * Upload a photo or scan of a signature instead of drawing it. TANAW checks the image, lifts the
 * signature off its background and shows the result to confirm, with the original beside it to
 * compare; only a confirmed signature counts. An image that cannot be cleaned faithfully is
 * refused with the reason and a way to upload another.
 */
export function SignatureUpload({ upload, disabled = false, labelledBy, describedBy, note }: SignatureUploadProps) {
  const { state, choose, confirm, remove, cancel } = upload;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [view, setView] = useState<"cleaned" | "original">("cleaned");
  const busy = disabled || state.status === "processing";
  const processed = state.status === "review" || state.status === "confirmed" ? state.processed : null;
  // Each new result opens on the cleaned signature.
  useEffect(() => {
    setView("cleaned");
  }, [processed]);

  const pick = () => inputRef.current?.click();
  const dropTarget = busy
    ? {}
    : {
        onDragOver: (event: DragEvent<HTMLElement>) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          setDragging(true);
        },
        onDragLeave: () => setDragging(false),
        onDrop: (event: DragEvent<HTMLElement>) => {
          event.preventDefault();
          setDragging(false);
          choose(event.dataTransfer.files[0]);
        },
      };

  const input = (
    <input
      ref={inputRef}
      type="file"
      name="signature-image"
      className="signature-upload-input"
      accept={SIGNATURE_UPLOAD_ACCEPT}
      disabled={busy}
      aria-labelledby={state.status === "empty" ? labelledBy : undefined}
      aria-describedby={describedBy}
      tabIndex={state.status === "empty" ? undefined : -1}
      onChange={(event) => {
        choose(event.target.files?.[0]);
        event.target.value = "";
      }}
    />
  );

  let surface: ReactNode;
  if (state.status === "empty") {
    surface = (
      <label className="signature-pad-surface signature-upload-drop" data-dragging={dragging || undefined} {...dropTarget}>
        {input}
        <span className="signature-upload-icon" aria-hidden="true">
          <ImageUp size={18} strokeWidth={1.9} />
        </span>
        <span className="signature-upload-title">{dragging ? "Drop the image to upload it" : "Upload a photo or scan of your signature"}</span>
        <span className="signature-upload-hint">
          Choose a file or drop it here · PNG, JPG or WebP, up to {SIGNATURE_UPLOAD_MAX_BYTES / (1024 * 1024)} MB
        </span>
      </label>
    );
  } else if (state.status === "processing") {
    const current = STAGES.findIndex(([stage]) => stage === state.stage);
    surface = (
      <div className="signature-pad-surface signature-upload-processing" aria-busy="true">
        <div className="signature-upload-scan" aria-hidden="true">
          <img src={state.preview} alt="" draggable={false} />
          <span className="signature-upload-sweep" />
        </div>
        <div className="signature-upload-progress">
          <p className="signature-upload-progress-title" role="status">
            {STAGES[current]?.[1] ?? "Preparing your signature"}…
          </p>
          <ol className="signature-upload-steps" aria-label="Preparing your signature">
            {STAGES.map(([stage, label], index) => {
              const step = index < current ? "done" : index === current ? "active" : "pending";
              return (
                <li key={stage} data-step={step}>
                  <span className="signature-upload-step-mark" aria-hidden="true">
                    {step === "done" ? <Check size={12} strokeWidth={2.6} /> : step === "active" ? <LoaderCircle size={12} strokeWidth={2.6} className="signature-upload-spin" /> : null}
                  </span>
                  {label}
                  <span className="sr-only">{step === "done" ? " (done)" : step === "active" ? " (in progress)" : ""}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    );
  } else if (state.status === "error") {
    surface = (
      <div className="signature-pad-surface signature-upload-problem" data-dragging={dragging || undefined} data-problem={state.problem.code} {...dropTarget}>
        {input}
        <span className="signature-upload-icon" data-tone="warning" aria-hidden="true">
          <CircleAlert size={18} strokeWidth={1.9} />
        </span>
        <div className="signature-upload-problem-text" role="alert">
          <p className="signature-upload-title">{state.problem.title}</p>
          <p className="signature-upload-hint">{state.problem.message}</p>
        </div>
        <button type="button" className="signature-pad-action" data-emphasis onClick={pick} disabled={busy}>
          <Upload size={15} aria-hidden="true" />
          Reupload signature
        </button>
      </div>
    );
  } else {
    const cleaned = signatureImageSource(state.processed.signature);
    const showOriginal = state.status === "review" && view === "original";
    surface = (
      <figure className="signature-pad-surface signature-upload-preview" data-signature-upload-preview data-view={showOriginal ? "original" : "cleaned"} data-dragging={dragging || undefined} {...dropTarget}>
        {input}
        <img key={showOriginal ? "original" : "cleaned"} src={showOriginal ? state.original : (cleaned ?? undefined)} alt={showOriginal ? "The same part of your original image" : "Your signature, cleaned"} draggable={false} />
        {state.status === "review" ? (
          <div className="signature-upload-compare" role="radiogroup" aria-label="Show">
            {(["cleaned", "original"] as const).map((option) => (
              <label key={option} className="signature-upload-compare-option" data-selected={view === option || undefined}>
                <input type="radio" name="signature-upload-view" value={option} checked={view === option} onChange={() => setView(option)} />
                {option === "cleaned" ? "Cleaned" : "Original"}
              </label>
            ))}
          </div>
        ) : (
          <span className="signature-upload-badge">
            <Check size={13} strokeWidth={2.6} aria-hidden="true" />
            Confirmed
          </span>
        )}
        <figcaption className="signature-upload-file" title={state.fileName}>
          {state.fileName}
        </figcaption>
      </figure>
    );
  }

  return (
    <div className="signature-pad signature-upload" data-state={state.status} data-disabled={disabled || undefined}>
      {surface}
      {state.status === "processing" && input}
      <div className="signature-pad-actions">
        {note}
        {state.status === "processing" && (
          <button type="button" className="signature-pad-action" onClick={cancel} disabled={disabled}>
            <X size={15} aria-hidden="true" />
            Cancel
          </button>
        )}
        {processed && (
          <>
            <button type="button" className="signature-pad-action" onClick={pick} disabled={busy}>
              <RefreshCw size={15} aria-hidden="true" />
              Replace image
            </button>
            <button type="button" className="signature-pad-action" onClick={remove} disabled={busy}>
              <Trash2 size={15} aria-hidden="true" />
              Remove
            </button>
          </>
        )}
        {state.status === "review" && (
          <button type="button" className="signature-pad-action" data-emphasis onClick={confirm} disabled={busy}>
            <Check size={15} aria-hidden="true" />
            Use this signature
          </button>
        )}
      </div>
    </div>
  );
}
