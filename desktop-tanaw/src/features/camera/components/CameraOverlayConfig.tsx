import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import type { Camera, TripwireLine, TripwirePoint } from "../../../types/enterprise";
import { buildTripwireSvgPath, clampPoint, createTripwireLine, getTripwireAnchors, normalizeTripwireLine } from "../utils/tripwire-path";
import { findNearestPointIndex, getDefaultTripwires, getPointerPercent, insertPointAtNearestSegment, isFullFrameRoi, midpointOfLongestSegment, normalizeTripwires } from "../model/camera-overlay";
import { CountingLineTools, type CountingLineKind } from "./CountingLineTools";

type CameraOverlayConfigProps = {
  config: Camera["config"];
  onEditCheckpoint?: () => void;
  isEditMode: boolean;
  onConfigChange?: (config: Camera["config"]) => void;
  /** Where the line tools render: the editor's footer, under the video, so nothing covers it. */
  toolsSlot?: HTMLElement | null;
};

type TripwireKind = CountingLineKind;
type SelectedPoint = { line: TripwireKind; pointIndex: number };
type DragState = { mode: "point"; line: TripwireKind; pointIndex: number } | { mode: "path"; line: TripwireKind; origin: TripwirePoint; originalPoints: TripwirePoint[] };

const lineStyles: Record<TripwireKind, { color: string; label: string }> = {
  entry: { color: "#22c55e", label: "ENTRY" },
  exit: { color: "#ef4444", label: "EXIT" },
};

export function CameraOverlayConfig({ config, isEditMode, onConfigChange, onEditCheckpoint, toolsSlot }: CameraOverlayConfigProps) {
  const [activeLine, setActiveLine] = useState<TripwireKind>("entry");
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [selectedPoint, setSelectedPoint] = useState<SelectedPoint | null>(null);
  const canEdit = isEditMode && Boolean(onConfigChange);
  const tripwires = normalizeTripwires(config.tripwires ?? getDefaultTripwires(config.tripwire));
  const activeTripwire = tripwires[activeLine];
  const activePoints = getTripwireAnchors(activeTripwire);
  const activeCurve = activeTripwire.curve ?? "smooth";
  const canDeleteSelectedPoint = Boolean(selectedPoint && selectedPoint.line === activeLine && activePoints.length > 2);
  const showRoiOverlay = !isFullFrameRoi(config.roi);

  const updateLine = (line: TripwireKind, nextLine: TripwireLine) => {
    onConfigChange?.({
      ...config,
      tripwires: {
        ...tripwires,
        [line]: normalizeTripwireLine(nextLine),
      },
    });
  };

  const updateLinePoints = (line: TripwireKind, points: TripwirePoint[], curve = tripwires[line].curve ?? "smooth") => {
    updateLine(line, createTripwireLine(points, curve));
  };

  const handleCanvasPointerDown = () => {
    if (canEdit) setSelectedPoint(null);
  };

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!canEdit || dragState === null) return;

    const point = getPointerPercent(event);
    if (dragState.mode === "point") {
      const points = getTripwireAnchors(tripwires[dragState.line]);
      const nextPoints = points.map((existingPoint, index) => (index === dragState.pointIndex ? point : existingPoint));
      updateLinePoints(dragState.line, nextPoints);
      return;
    }

    const deltaX = point.x - dragState.origin.x;
    const deltaY = point.y - dragState.origin.y;
    updateLinePoints(
      dragState.line,
      dragState.originalPoints.map((originalPoint) =>
        clampPoint({
          x: originalPoint.x + deltaX,
          y: originalPoint.y + deltaY,
        }),
      ),
    );
  };

  const handlePointerUp = (event: PointerEvent<SVGSVGElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragState(null);
  };

  const handleDoubleClick = (event: React.MouseEvent<SVGSVGElement>) => {
    if (!canEdit) return;

    const point = getPointerPercent(event);
    const nextPoints = insertPointAtNearestSegment(activePoints, point);
    const pointIndex = findNearestPointIndex(nextPoints, point);
    updateLinePoints(activeLine, nextPoints);
    setSelectedPoint({ line: activeLine, pointIndex });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!canEdit || (event.key !== "Delete" && event.key !== "Backspace")) return;
    if (!deleteSelectedPoint()) return;

    event.preventDefault();
  };

  const addPointToActivePath = () => {
    const insertion = midpointOfLongestSegment(activePoints);
    const nextPoints = [...activePoints.slice(0, insertion.segmentIndex + 1), insertion.point, ...activePoints.slice(insertion.segmentIndex + 1)];
    updateLinePoints(activeLine, nextPoints);
    setSelectedPoint({ line: activeLine, pointIndex: insertion.segmentIndex + 1 });
  };

  const deleteSelectedPoint = () => {
    if (!canDeleteSelectedPoint || selectedPoint?.line !== activeLine) return false;

    const nextPoints = activePoints.filter((_, index) => index !== selectedPoint.pointIndex);
    updateLinePoints(activeLine, nextPoints);
    setSelectedPoint({ line: activeLine, pointIndex: Math.min(selectedPoint.pointIndex, nextPoints.length - 1) });
    return true;
  };

  const toggleCurveMode = () => {
    updateLinePoints(activeLine, activePoints, activeCurve === "smooth" ? "linear" : "smooth");
  };

  const resetActiveLine = () => {
    updateLine(activeLine, getDefaultTripwires(config.tripwire)[activeLine]);
    setSelectedPoint(null);
  };

  // The tools render in the footer through a portal but stay in this React tree, so their clicks
  // still record an undo checkpoint and Delete pressed on them still reaches handleKeyDown.
  return (
    <div className={`absolute inset-0 ${canEdit ? "" : "pointer-events-none"}`} onPointerDownCapture={() => { if (canEdit) onEditCheckpoint?.(); }} onKeyDownCapture={() => { if (canEdit) onEditCheckpoint?.(); }} onKeyDown={handleKeyDown} tabIndex={canEdit ? 0 : -1}>
      {showRoiOverlay && (
        <div
          className={`pointer-events-none absolute border-2 border-dashed ${isEditMode ? "border-tanaw-blue bg-tanaw-blue/10" : "border-tanaw-blue/60 bg-tanaw-blue/5"}`}
          style={{
            top: `${config.roi.top}%`,
            left: `${config.roi.left}%`,
            width: `${config.roi.width}%`,
            height: `${config.roi.height}%`,
          }}
        >
          <span className="absolute right-1 bottom-1 rounded-lg bg-white/90 px-1 text-[9px] font-bold text-tanaw-blue shadow-sm">ROI</span>
        </div>
      )}

      {canEdit &&
        toolsSlot &&
        createPortal(
          <CountingLineTools
            activeLine={activeLine}
            canDeletePoint={canDeleteSelectedPoint}
            smooth={activeCurve === "smooth"}
            onAddPoint={addPointToActivePath}
            onChooseLine={(line) => {
              setActiveLine(line);
              setSelectedPoint(null);
            }}
            onDeletePoint={deleteSelectedPoint}
            onResetLine={resetActiveLine}
            onToggleSmooth={toggleCurveMode}
          />,
          toolsSlot,
        )}

      <svg
        data-testid="counting-lines"
        className={`absolute inset-0 h-full w-full touch-none ${canEdit ? "cursor-default" : ""}`}
        preserveAspectRatio="none"
        viewBox="0 0 100 100"
        onDoubleClick={handleDoubleClick}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {(["entry", "exit"] as const).map((line) => (
          <TripwireSvgPath
            key={line}
            canEdit={canEdit}
            isActive={activeLine === line}
            line={tripwires[line]}
            lineKind={line}
            selectedPointIndex={selectedPoint?.line === line ? selectedPoint.pointIndex : null}
            onPathPointerDown={(event) => {
              if (!canEdit) return;
              event.stopPropagation();
              setActiveLine(line);
              setSelectedPoint(null);
              event.currentTarget.ownerSVGElement?.setPointerCapture(event.pointerId);
              setDragState({
                mode: "path",
                line,
                origin: getPointerPercent(event),
                originalPoints: getTripwireAnchors(tripwires[line]),
              });
            }}
            onPointPointerDown={(event, pointIndex) => {
              if (!canEdit) return;
              event.stopPropagation();
              setActiveLine(line);
              setSelectedPoint({ line, pointIndex });
              event.currentTarget.ownerSVGElement?.setPointerCapture(event.pointerId);
              setDragState({ mode: "point", line, pointIndex });
            }}
          />
        ))}
      </svg>
    </div>
  );
}

type TripwireSvgPathProps = {
  canEdit: boolean;
  isActive: boolean;
  line: TripwireLine;
  lineKind: TripwireKind;
  selectedPointIndex: number | null;
  onPathPointerDown: (event: PointerEvent<SVGPathElement>) => void;
  onPointPointerDown: (event: PointerEvent<SVGCircleElement>, pointIndex: number) => void;
};

function TripwireSvgPath({ canEdit, isActive, line, lineKind, selectedPointIndex, onPathPointerDown, onPointPointerDown }: TripwireSvgPathProps) {
  const style = lineStyles[lineKind];
  const points = getTripwireAnchors(line);
  const path = buildTripwireSvgPath(line);
  const firstPoint = points[0];
  const labelX = Math.min(94, Math.max(2, firstPoint.x + 1.5));
  const labelY = Math.min(96, Math.max(4, firstPoint.y - 2));

  return (
    <g>
      <path d={path} fill="none" stroke="rgba(0,0,0,0.62)" strokeLinecap="round" strokeLinejoin="round" strokeWidth={isActive ? 3.4 : 2.8} vectorEffect="non-scaling-stroke" />
      <path
        d={path}
        fill="none"
        stroke={style.color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={isActive ? 2.5 : 2}
        vectorEffect="non-scaling-stroke"
        className={canEdit ? "cursor-move" : ""}
        onPointerDown={onPathPointerDown}
      />
      {canEdit && <path d={path} fill="none" stroke="transparent" strokeLinecap="round" strokeLinejoin="round" strokeWidth={8} className="cursor-move" onPointerDown={onPathPointerDown} />}
      <text x={labelX} y={labelY} fill={style.color} className="text-[2.7px] font-bold drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]">
        {style.label}
      </text>
      {canEdit &&
        points.map((point, pointIndex) => {
          const isSelected = selectedPointIndex === pointIndex;
          return (
            <g key={`${lineKind}-${pointIndex}`}>
              <circle
                cx={point.x}
                cy={point.y}
                r={isSelected ? 2.4 : isActive ? 1.9 : 1.35}
                fill={isSelected ? style.color : "#ffffff"}
                stroke={isSelected ? "#ffffff" : style.color}
                strokeWidth={isSelected ? 0.9 : 0.75}
                vectorEffect="non-scaling-stroke"
                className="cursor-grab"
                onPointerDown={(event) => onPointPointerDown(event, pointIndex)}
              />
              {isSelected && <circle cx={point.x} cy={point.y} r={3.25} fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth={0.65} vectorEffect="non-scaling-stroke" />}
            </g>
          );
        })}
    </g>
  );
}
