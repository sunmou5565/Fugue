import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  useReactFlow,
  type EdgeProps,
} from '@xyflow/react';
import { IconButton } from '@astryxdesign/core/IconButton';
import type { EdgeBendPoint } from '@shared/schemas';
import { CloseIcon } from '../../components/Icons';
import { useCanvasContext } from './canvasContext';
import styles from './FlowEdges.module.css';

const BEZIER_CURVATURE = 0.25;
const BEND_RADIUS = 18;

interface Point {
  x: number;
  y: number;
}

function controlOffset(distance: number): number {
  if (distance >= 0) return 0.5 * distance;
  return BEZIER_CURVATURE * 25 * Math.sqrt(-distance);
}

function controlPoint(
  position: string | undefined,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): [number, number] {
  switch (position) {
    case 'left':
      return [x1 - controlOffset(x1 - x2), y1];
    case 'right':
      return [x1 + controlOffset(x2 - x1), y1];
    case 'top':
      return [x1, y1 - controlOffset(y1 - y2)];
    case 'bottom':
      return [x1, y1 + controlOffset(y2 - y1)];
    default:
      return [x1, y1];
  }
}

function bezierMidpoint(
  sourceX: number,
  sourceY: number,
  sourcePosition: string | undefined,
  targetX: number,
  targetY: number,
  targetPosition: string | undefined,
): Point {
  const [sourceControlX, sourceControlY] = controlPoint(
    sourcePosition,
    sourceX,
    sourceY,
    targetX,
    targetY,
  );
  const [targetControlX, targetControlY] = controlPoint(
    targetPosition,
    targetX,
    targetY,
    sourceX,
    sourceY,
  );
  // Cubic Bezier at t = 0.5.
  return {
    x: (sourceX + 3 * sourceControlX + 3 * targetControlX + targetX) / 8,
    y: (sourceY + 3 * sourceControlY + 3 * targetControlY + targetY) / 8,
  };
}

function bentGeometry(
  source: Point,
  bend: Point,
  target: Point,
): {
  path: string;
  labelX: number;
  labelY: number;
} {
  const sourceDx = source.x - bend.x;
  const sourceDy = source.y - bend.y;
  const targetDx = target.x - bend.x;
  const targetDy = target.y - bend.y;
  const sourceDistance = Math.hypot(sourceDx, sourceDy);
  const targetDistance = Math.hypot(targetDx, targetDy);
  let path: string;
  if (sourceDistance < 1 || targetDistance < 1) {
    path = `M ${source.x},${source.y} L ${bend.x},${bend.y} L ${target.x},${target.y}`;
  } else {
    const sourceUnitX = sourceDx / sourceDistance;
    const sourceUnitY = sourceDy / sourceDistance;
    const targetUnitX = targetDx / targetDistance;
    const targetUnitY = targetDy / targetDistance;
    const radius = Math.min(BEND_RADIUS, sourceDistance / 2, targetDistance / 2);
    const before = {
      x: bend.x + sourceUnitX * radius,
      y: bend.y + sourceUnitY * radius,
    };
    const after = {
      x: bend.x + targetUnitX * radius,
      y: bend.y + targetUnitY * radius,
    };
    path = `M ${source.x},${source.y} L ${before.x},${before.y} Q ${bend.x},${bend.y} ${after.x},${after.y} L ${target.x},${target.y}`;
  }
  const totalDistance = sourceDistance + targetDistance;
  let labelX = bend.x;
  let labelY = bend.y;
  if (totalDistance > 0) {
    const half = totalDistance / 2;
    if (half <= sourceDistance) {
      const t = half / sourceDistance;
      labelX = source.x + (bend.x - source.x) * t;
      labelY = source.y + (bend.y - source.y) * t;
    } else {
      const t = targetDistance > 0 ? (half - sourceDistance) / targetDistance : 0;
      labelX = bend.x + (target.x - bend.x) * t;
      labelY = bend.y + (target.y - bend.y) * t;
    }
  }
  return { path, labelX, labelY };
}

export function DisconnectableEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  selected,
  data,
}: EdgeProps) {
  const {
    removeEdge,
    beginEdgeBendEdit,
    updateEdgeBendPoint,
    finishEdgeBendEdit,
    resetEdgeBendPoint,
  } = useCanvasContext();
  const reactFlow = useReactFlow();
  const [isHovered, setIsHovered] = useState(false);
  const [isDraggingBend, setIsDraggingBend] = useState(false);
  const hideTimerRef = useRef<number | null>(null);
  const isShortEdge = Math.hypot(targetX - sourceX, targetY - sourceY) < 170;
  const bendPoint = (data as { bendPoint?: EdgeBendPoint } | undefined)?.bendPoint;
  const [bezierPath, defaultLabelX, defaultLabelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });
  const bent = bendPoint
    ? bentGeometry({ x: sourceX, y: sourceY }, bendPoint, { x: targetX, y: targetY })
    : null;
  const edgePath = bent?.path ?? bezierPath;
  const labelX = bent?.labelX ?? defaultLabelX;
  const labelY = bent?.labelY ?? defaultLabelY;
  const handlePoint =
    bendPoint ?? bezierMidpoint(sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition);

  const showAction = (): void => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    setIsHovered(true);
  };

  const scheduleHide = (): void => {
    if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null;
      setIsHovered(false);
    }, 260);
  };

  useEffect(
    () => () => {
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    },
    [],
  );

  const handleBendPointerDown = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    beginEdgeBendEdit(id);
    setIsDraggingBend(true);
    showAction();
  };

  const handleBendPointerMove = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (!isDraggingBend) return;
    updateEdgeBendPoint(id, reactFlow.screenToFlowPosition({ x: event.clientX, y: event.clientY }));
  };

  const handleBendPointerEnd = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (!isDraggingBend) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setIsDraggingBend(false);
    finishEdgeBendEdit();
  };

  const showControls = selected || isHovered || isDraggingBend;

  return (
    <>
      <g onMouseEnter={showAction} onMouseLeave={scheduleHide}>
        <BaseEdge id={id} path={edgePath} />
      </g>
      {showControls ? (
        <EdgeLabelRenderer>
          <div
            className={`${styles.edgeAction} nodrag nopan`}
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY + (isShortEdge ? -44 : -24)}px)`,
            }}
            onMouseEnter={showAction}
            onMouseLeave={scheduleHide}
          >
            <IconButton
              variant="ghost"
              size="sm"
              width={28}
              label="断开连接"
              tooltip="断开连接"
              icon={<CloseIcon />}
              onClick={() => removeEdge(id)}
            />
          </div>
          <button
            type="button"
            className={`${styles.bendHandle} ${isDraggingBend ? styles.bendHandleDragging : ''} nodrag nopan`}
            style={{
              transform: `translate(-50%, -50%) translate(${handlePoint.x}px, ${handlePoint.y}px)`,
            }}
            aria-label="调整连线布局点"
            title="拖动调整连线布局；双击重置"
            onPointerDown={handleBendPointerDown}
            onPointerMove={handleBendPointerMove}
            onPointerUp={handleBendPointerEnd}
            onPointerCancel={handleBendPointerEnd}
            onDoubleClick={(event) => {
              event.stopPropagation();
              resetEdgeBendPoint(id);
            }}
            onMouseEnter={showAction}
            onMouseLeave={scheduleHide}
          />
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}
