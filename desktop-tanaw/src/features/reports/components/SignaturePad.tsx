import { Eraser, Undo2 } from "lucide-react";
import { memo, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { SIGNATURE_BOX, extendStroke, signaturePoint, signatureStrokePath, type SignatureStroke } from "../model/report-signature";

type SignaturePadProps = {
  strokes: SignatureStroke[];
  onChange: (strokes: SignatureStroke[]) => void;
  disabled?: boolean;
  /** The element naming the pad, such as the section heading. */
  labelledBy?: string;
  /** The element with the pad's instructions or its current issue. */
  describedBy?: string;
  /** A short status shown beside Undo and Clear, such as what the signature still needs. */
  note?: ReactNode;
};

/** Points closer than this, in the box's units, are folded together so a slow pen does not flood the record. */
const MIN_POINT_SPACING = 1.25;
/** Set on the page while a stroke is being drawn, so the pen cursor stays even when the stroke runs past the box. */
const SIGNING_ATTRIBUTE = "data-signing";

/** The strokes already drawn; they redraw only when a stroke is added or taken back, not on every pen move. */
const SignatureInk = memo(function SignatureInk({ strokes }: { strokes: SignatureStroke[] }) {
  return strokes.map((stroke, index) => <path key={index} className="signature-pad-ink" d={signatureStrokePath(stroke)} />);
});

/**
 * Where the person sending a report signs, with a mouse, touchpad, finger or stylus. The field is
 * left clear: a quiet "Sign here" shows until the first stroke, and nothing else is drawn in it. The pad keeps
 * the strokes in the signature box's own units, so the signature looks the same wherever it is
 * shown later. Undo takes back the last stroke; Clear starts again.
 *
 * The pointer shows as a pen while over the pad and while drawing. The system crosshair is not
 * used: Windows draws it by inverting the screen under it, which can leave it invisible.
 */
export function SignaturePad({ strokes, onChange, disabled = false, labelledBy, describedBy, note }: SignaturePadProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const activePointer = useRef<number | null>(null);
  const activeStroke = useRef<SignatureStroke | null>(null);
  const frame = useRef<number | null>(null);
  const [active, setActive] = useState<SignatureStroke | null>(null);

  // Never leave the page in drawing mode, whatever closes the dialog.
  useEffect(
    () => () => {
      document.documentElement.removeAttribute(SIGNING_ATTRIBUTE);
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    [],
  );

  const pointFrom = (event: { clientX: number; clientY: number }): [number, number] | null => {
    const pad = padRef.current;
    if (!pad) return null;
    const rect = pad.getBoundingClientRect();
    return signaturePoint(event.clientX - rect.left, event.clientY - rect.top, rect);
  };

  // A pen reports moves faster than the screen redraws; show the stroke once per frame.
  const showActive = () => {
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      setActive(activeStroke.current);
    });
  };

  const finish = () => {
    const stroke = activeStroke.current;
    activePointer.current = null;
    activeStroke.current = null;
    if (frame.current !== null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
    document.documentElement.removeAttribute(SIGNING_ATTRIBUTE);
    setActive(null);
    if (stroke && stroke.length > 0) onChange([...strokes, stroke]);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || activePointer.current !== null) return;
    // Only the main button of a mouse draws; a pen or finger always does.
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const point = pointFrom(event);
    if (!point) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    document.documentElement.setAttribute(SIGNING_ATTRIBUTE, "");
    activePointer.current = event.pointerId;
    activeStroke.current = [point];
    setActive([point]);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointer.current !== event.pointerId || !activeStroke.current) return;
    // A fast pen reports several positions per frame; take them all for a smooth line.
    const samples = event.nativeEvent.getCoalescedEvents?.() ?? [];
    let stroke = activeStroke.current;
    for (const sample of samples.length > 0 ? samples : [event]) {
      const point = pointFrom(sample);
      if (!point) continue;
      const last = stroke[stroke.length - 1];
      if (last && Math.hypot(point[0] - last[0], point[1] - last[1]) < MIN_POINT_SPACING) continue;
      stroke = extendStroke(stroke, point);
    }
    if (stroke !== activeStroke.current) {
      activeStroke.current = stroke;
      showActive();
    }
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointer.current !== event.pointerId) return;
    // The lift itself may land a little past the last move; keep it so the stroke ends where the pen did.
    const point = event.type === "pointerup" ? pointFrom(event) : null;
    if (point && activeStroke.current) activeStroke.current = extendStroke(activeStroke.current, point);
    finish();
  };

  const isEmpty = strokes.length === 0 && !active;

  return (
    <div className="signature-pad" data-disabled={disabled || undefined}>
      <div
        ref={padRef}
        className="signature-pad-surface"
        role="img"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        aria-label={labelledBy ? undefined : "Signature"}
        data-signature-pad
        data-empty={isEmpty || undefined}
        data-drawing={active ? "" : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onLostPointerCapture={onPointerEnd}
      >
        <svg className="signature-pad-canvas" viewBox={`0 0 ${SIGNATURE_BOX.width} ${SIGNATURE_BOX.height}`} aria-hidden="true" focusable="false">
          <SignatureInk strokes={strokes} />
          {active && <path className="signature-pad-ink" d={signatureStrokePath(active)} />}
        </svg>
        {isEmpty && <span className="signature-pad-hint">Sign here</span>}
      </div>
      <div className="signature-pad-actions">
        {note}
        <button type="button" className="signature-pad-action" onClick={() => onChange(strokes.slice(0, -1))} disabled={disabled || strokes.length === 0}>
          <Undo2 size={15} aria-hidden="true" />
          Undo
        </button>
        <button type="button" className="signature-pad-action" onClick={() => onChange([])} disabled={disabled || strokes.length === 0}>
          <Eraser size={15} aria-hidden="true" />
          Clear
        </button>
      </div>
    </div>
  );
}
