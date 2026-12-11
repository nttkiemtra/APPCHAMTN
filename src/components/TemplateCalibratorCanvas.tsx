import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Crosshair,
  Maximize2,
  Minimize2,
  Move,
  RotateCcw,
  Sparkles,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { CalibrationBlock, CalibrationBlockKind } from '../types';
import { autoSnapBlockToPrintedBubbles, getBlockBubbleCenters } from '../services/omr';

interface TemplateCalibratorCanvasProps {
  canonicalImageUrl: string | null;
  canonicalCanvas: HTMLCanvasElement | null;
  foundCorners: boolean;
  blocks: CalibrationBlock[];
  onChangeBlocks: (nextBlocks: CalibrationBlock[]) => void;
  onResetBlocks: () => void;
  isVi?: boolean;
}

type ResizeHandle = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface DragSession {
  blockId: string;
  handle: ResizeHandle;
  startX: number;
  startY: number;
  origRect: { x: number; y: number; w: number; h: number };
}

const KIND_STYLE: Record<
  CalibrationBlockKind,
  { stroke: string; fill: string; badgeBg: string; ring: string; dot: string }
> = {
  examCode: {
    stroke: '#2563eb',
    fill: 'rgba(37, 99, 235, 0.08)',
    badgeBg: '#2563eb',
    ring: '#1d4ed8',
    dot: 'bg-blue-600'
  },
  sbd: {
    stroke: '#0284c7',
    fill: 'rgba(2, 132, 199, 0.08)',
    badgeBg: '#0284c7',
    ring: '#0369a1',
    dot: 'bg-sky-600'
  },
  p1: {
    stroke: '#4f46e5',
    fill: 'rgba(79, 70, 229, 0.08)',
    badgeBg: '#4f46e5',
    ring: '#4338ca',
    dot: 'bg-indigo-600'
  },
  p2: {
    stroke: '#9333ea',
    fill: 'rgba(147, 51, 234, 0.08)',
    badgeBg: '#9333ea',
    ring: '#7e22ce',
    dot: 'bg-purple-600'
  },
  p3: {
    stroke: '#d97706',
    fill: 'rgba(217, 119, 6, 0.09)',
    badgeBg: '#d97706',
    ring: '#b45309',
    dot: 'bg-amber-600'
  },
  p4_bubbles: {
    stroke: '#059669',
    fill: 'rgba(5, 150, 105, 0.09)',
    badgeBg: '#059669',
    ring: '#047857',
    dot: 'bg-emerald-600'
  },
  p4_text: {
    stroke: '#059669',
    fill: 'rgba(5, 150, 105, 0.09)',
    badgeBg: '#059669',
    ring: '#047857',
    dot: 'bg-emerald-600'
  }
};

function clampBlockRect(x: number, y: number, w: number, h: number) {
  const cw = Math.max(24, Math.min(960, Math.round(w * 10) / 10));
  const ch = Math.max(24, Math.min(460, Math.round(h * 10) / 10));
  const cx = Math.max(10, Math.min(990 - cw, Math.round(x * 10) / 10));
  const cy = Math.max(10, Math.min(490 - ch, Math.round(y * 10) / 10));
  return { x: cx, y: cy, w: cw, h: ch };
}

export const TemplateCalibratorCanvas: React.FC<TemplateCalibratorCanvasProps> = ({
  canonicalImageUrl,
  canonicalCanvas,
  foundCorners,
  blocks,
  onChangeBlocks,
  onResetBlocks,
  isVi = true
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [selectedId, setSelectedId] = useState<string>(() => blocks[0]?.id || '');
  const [zoom, setZoom] = useState<number>(100);
  const [showLabels, setShowLabels] = useState<boolean>(true);
  const [snapFeedback, setSnapFeedback] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragSession | null>(null);

  const activeSelectedId = useMemo(() => {
    if (blocks.some(b => b.id === selectedId)) return selectedId;
    return blocks[0]?.id || '';
  }, [blocks, selectedId]);

  const selectedBlock = useMemo(
    () => blocks.find(b => b.id === activeSelectedId) || null,
    [blocks, activeSelectedId]
  );

  // Render non-selected blocks first, selected block on top so handles are always accessible
  const orderedBlocks = useMemo(() => {
    const others = blocks.filter(b => b.id !== activeSelectedId);
    const sel = blocks.find(b => b.id === activeSelectedId);
    return sel ? [...others, sel] : others;
  }, [blocks, activeSelectedId]);

  const toLogicalPoint = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * 1000;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * 500;
    return { x, y };
  };

  const updateBlockRect = (
    blockId: string,
    updater: (prev: CalibrationBlock) => { x: number; y: number; w: number; h: number }
  ) => {
    onChangeBlocks(
      blocks.map(b => {
        if (b.id !== blockId) return b;
        const next = updater(b);
        return { ...b, ...clampBlockRect(next.x, next.y, next.w, next.h) };
      })
    );
  };

  const handleStartDrag = (
    e: React.PointerEvent<SVGElement>,
    block: CalibrationBlock,
    handle: ResizeHandle
  ) => {
    e.stopPropagation();
    e.preventDefault();
    setSelectedId(block.id);
    const pt = toLogicalPoint(e.clientX, e.clientY);
    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }
    setDrag({
      blockId: block.id,
      handle,
      startX: pt.x,
      startY: pt.y,
      origRect: { x: block.x, y: block.y, w: block.w, h: block.h }
    });
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    e.preventDefault();
    const pt = toLogicalPoint(e.clientX, e.clientY);
    const dx = pt.x - drag.startX;
    const dy = pt.y - drag.startY;
    const { x, y, w, h } = drag.origRect;

    let nx = x;
    let ny = y;
    let nw = w;
    let nh = h;

    if (drag.handle === 'move') {
      nx = x + dx;
      ny = y + dy;
    } else {
      if (drag.handle.includes('e')) {
        nw = Math.max(24, w + dx);
      }
      if (drag.handle.includes('s')) {
        nh = Math.max(24, h + dy);
      }
      if (drag.handle.includes('w')) {
        const clampedDx = Math.min(dx, w - 24);
        nx = x + clampedDx;
        nw = w - clampedDx;
      }
      if (drag.handle.includes('n')) {
        const clampedDy = Math.min(dy, h - 24);
        ny = y + clampedDy;
        nh = h - clampedDy;
      }
    }

    updateBlockRect(drag.blockId, () => ({ x: nx, y: ny, w: nw, h: nh }));
  };

  const handlePointerUp = () => {
    if (drag) setDrag(null);
  };

  const nudgeSelected = (dx: number, dy: number, dw = 0, dh = 0) => {
    if (!selectedBlock) return;
    updateBlockRect(selectedBlock.id, prev => ({
      x: prev.x + dx,
      y: prev.y + dy,
      w: prev.w + dw,
      h: prev.h + dh
    }));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!selectedBlock) return;
    const step = e.shiftKey ? 5 : 1;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      nudgeSelected(-step, 0);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      nudgeSelected(step, 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      nudgeSelected(0, -step);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      nudgeSelected(0, step);
    }
  };

  const handleAutoSnapSelected = () => {
    if (!canonicalCanvas || !selectedBlock) return;
    if (selectedBlock.kind === 'p4_text') {
      setSnapFeedback(
        isVi
          ? 'Khung điền chữ tự do kéo bằng tay để vừa ô viết.'
          : 'Drag text box manually to fit writing boxes.'
      );
      setTimeout(() => setSnapFeedback(null), 2600);
      return;
    }
    const { block: snapped, movedPx } = autoSnapBlockToPrintedBubbles(canonicalCanvas, selectedBlock, 18);
    onChangeBlocks(blocks.map(b => (b.id === snapped.id ? snapped : b)));
    setSnapFeedback(
      isVi
        ? `Đã tự bắt vòng tròn cho "${selectedBlock.label}" (dịch ${movedPx}px).`
        : `Auto-snapped "${selectedBlock.label}" (${movedPx}px).`
    );
    setTimeout(() => setSnapFeedback(null), 2800);
  };

  const handleAutoSnapAll = () => {
    if (!canonicalCanvas) return;
    let totalMoved = 0;
    const next = blocks.map(b => {
      if (b.kind === 'p4_text') return b;
      const res = autoSnapBlockToPrintedBubbles(canonicalCanvas, b, 18);
      totalMoved += res.movedPx;
      return res.block;
    });
    onChangeBlocks(next);
    setSnapFeedback(
      isVi
        ? `Đã tự căn khít ${blocks.length} vùng ô tô theo vòng tròn in trên phiếu (tổng dịch ${Math.round(totalMoved)}px).`
        : `Auto-snapped ${blocks.length} regions to printed circles.`
    );
    setTimeout(() => setSnapFeedback(null), 3200);
  };

  const getCursorForHandle = (h: ResizeHandle): string => {
    switch (h) {
      case 'nw':
      case 'se':
        return 'nwse-resize';
      case 'ne':
      case 'sw':
        return 'nesw-resize';
      case 'n':
      case 's':
        return 'ns-resize';
      case 'e':
      case 'w':
        return 'ew-resize';
      default:
        return 'move';
    }
  };

  return (
    <div
      className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col overflow-hidden focus:outline-none"
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      {/* Top Toolbar */}
      <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Move className="w-4 h-4 text-indigo-600 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-800 truncate">
              {isVi ? 'Kéo & Co Giãn Khung Ô Tô Trực Tiếp (1000 × 500)' : 'Interactive Grid Calibrator (1000 × 500)'}
            </div>
            <div className="text-[10px] text-slate-500">
              {foundCorners
                ? isVi
                  ? 'Đã bắt chuẩn 4 mốc đen góc • Kéo khung đặt khớp lên các vòng tròn in trên phiếu'
                  : '4 corner markers locked • Drag/resize boxes over printed bubbles'
                : isVi
                  ? 'Ảnh chưa có 4 mốc góc đen — hệ thống đã tự gắn 4 mốc chuẩn ở 4 góc để in/chấm'
                  : 'Added 4 standard corner markers so printed sheets align accurately'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Zoom Controls */}
          <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setZoom(z => Math.max(100, z - 25))}
              className="p-1 text-slate-600 hover:bg-slate-100 rounded"
              title="Thu nhỏ"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-1.5 text-slate-700 tabular-nums min-w-[42px] text-center">{zoom}%</span>
            <button
              type="button"
              onClick={() => setZoom(z => Math.min(225, z + 25))}
              className="p-1 text-slate-600 hover:bg-slate-100 rounded"
              title="Phóng to để căn khít từng pixel"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowLabels(v => !v)}
            className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition ${
              showLabels
                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {showLabels ? 'Ẩn nhãn' : 'Hiện nhãn'}
          </button>

          <button
            type="button"
            onClick={handleAutoSnapAll}
            disabled={!canonicalCanvas}
            className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11px] font-bold rounded-lg flex items-center gap-1 transition shadow-xs"
            title="Tự dò vòng tròn in trên ảnh và căn khít tất cả các vùng"
          >
            <Sparkles className="w-3 h-3 text-amber-300" />
            <span>{isVi ? 'Tự bắt vòng tròn' : 'Auto-snap all'}</span>
          </button>

          <button
            type="button"
            onClick={onResetBlocks}
            className="px-2 py-1 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold rounded-lg border border-slate-200 flex items-center gap-1 transition"
            title="Đưa tất cả khung về vị trí mặc định"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{isVi ? 'Mặc định' : 'Reset'}</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {snapFeedback && (
        <div className="px-3.5 py-1.5 bg-emerald-50 border-b border-emerald-200 text-emerald-800 text-[11px] font-semibold flex items-center gap-1.5">
          <Crosshair className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>{snapFeedback}</span>
        </div>
      )}

      {/* Interactive Scrollable Stage */}
      <div className="bg-slate-900 p-2 sm:p-3 overflow-auto max-h-[54vh] min-h-[260px] flex items-start justify-center">
        {canonicalImageUrl ? (
          <div
            className="relative select-none bg-white rounded shadow-lg shrink-0"
            style={{
              width: `${zoom}%`,
              maxWidth: zoom === 100 ? '100%' : 'none',
              aspectRatio: '2 / 1'
            }}
          >
            <img
              src={canonicalImageUrl}
              alt="Canonical OMR Sheet"
              draggable={false}
              className="w-full h-full object-fill rounded pointer-events-none block"
            />

            <svg
              ref={svgRef}
              viewBox="0 0 1000 500"
              className="absolute inset-0 w-full h-full touch-none select-none"
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            >
              {/* 4 Corner marker visual guides */}
              <g pointerEvents="none" stroke="#16a34a" strokeWidth="2.5" fill="none" opacity="0.85">
                <rect x="10" y="10" width="20" height="20" />
                <rect x="970" y="10" width="20" height="20" />
                <rect x="10" y="470" width="20" height="20" />
                <rect x="970" y="470" width="20" height="20" />
              </g>

              {orderedBlocks.map(blk => {
                const style = KIND_STYLE[blk.kind];
                const isSelected = blk.id === activeSelectedId;
                const cellW = blk.w / Math.max(1, blk.cols);
                const cellH = blk.h / Math.max(1, blk.rows);
                const bubbleR = Math.max(3.5, Math.min(7.8, Math.min(cellW, cellH) * 0.34));
                const pts = blk.kind !== 'p4_text' ? getBlockBubbleCenters(blk) : [];

                const handles: { key: ResizeHandle; cx: number; cy: number }[] = [
                  { key: 'nw', cx: blk.x, cy: blk.y },
                  { key: 'n', cx: blk.x + blk.w / 2, cy: blk.y },
                  { key: 'ne', cx: blk.x + blk.w, cy: blk.y },
                  { key: 'e', cx: blk.x + blk.w, cy: blk.y + blk.h / 2 },
                  { key: 'se', cx: blk.x + blk.w, cy: blk.y + blk.h },
                  { key: 's', cx: blk.x + blk.w / 2, cy: blk.y + blk.h },
                  { key: 'sw', cx: blk.x, cy: blk.y + blk.h },
                  { key: 'w', cx: blk.x, cy: blk.y + blk.h / 2 }
                ];

                const tagY = blk.y >= 18 ? blk.y - 14 : blk.y + blk.h + 2;

                return (
                  <g key={blk.id}>
                    {/* Main draggable body */}
                    <rect
                      x={blk.x}
                      y={blk.y}
                      width={blk.w}
                      height={blk.h}
                      fill={style.fill}
                      stroke={style.stroke}
                      strokeWidth={isSelected ? 2.4 : 1.4}
                      strokeDasharray={isSelected ? undefined : '4 2'}
                      style={{ cursor: 'move' }}
                      onPointerDown={e => handleStartDrag(e, blk, 'move')}
                    />

                    {/* Text-box rows for p4_text */}
                    {blk.kind === 'p4_text' &&
                      Array.from({ length: blk.rows }, (_, r) => (
                        <g key={r} pointerEvents="none">
                          <rect
                            x={blk.x + 2}
                            y={blk.y + r * cellH + 2}
                            width={Math.max(10, blk.w - 4)}
                            height={Math.max(8, cellH - 4)}
                            fill="rgba(5,150,105,0.06)"
                            stroke={style.ring}
                            strokeWidth="1.2"
                          />
                          {showLabels && (
                            <text
                              x={blk.x + 6}
                              y={blk.y + r * cellH + cellH * 0.65}
                              fontSize="8.5"
                              fontWeight="700"
                              fill={style.ring}
                            >
                              C{blk.startIndex + r}
                            </text>
                          )}
                        </g>
                      ))}

                    {/* Live bubble centers */}
                    {blk.kind !== 'p4_text' &&
                      pts.map((pt, idx) => (
                        <g key={idx} pointerEvents="none">
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={bubbleR}
                            fill={isSelected ? 'rgba(255,255,255,0.22)' : 'none'}
                            stroke={style.ring}
                            strokeWidth={isSelected ? 1.55 : 1.15}
                          />
                          <circle cx={pt.x} cy={pt.y} r="1.1" fill={style.ring} />
                          {showLabels && bubbleR >= 5 && (
                            <text
                              x={pt.x}
                              y={pt.y + 2.4}
                              textAnchor="middle"
                              fontSize="6.5"
                              fontWeight="700"
                              fill={style.ring}
                              opacity="0.88"
                            >
                              {pt.label}
                            </text>
                          )}
                        </g>
                      ))}

                    {/* Row question numbers along left edge for P1/P2/P3/P4_bubbles */}
                    {showLabels &&
                      (blk.kind === 'p1' ||
                        blk.kind === 'p2' ||
                        blk.kind === 'p3' ||
                        blk.kind === 'p4_bubbles') &&
                      Array.from({ length: blk.rows }, (_, r) => (
                        <text
                          key={`row-${r}`}
                          x={blk.x - 3}
                          y={blk.y + (r + 0.5) * cellH + 2.5}
                          textAnchor="end"
                          fontSize="7"
                          fontWeight="700"
                          fill={style.ring}
                          pointerEvents="none"
                        >
                          {blk.kind === 'p2' ? blk.rowLabels?.[r] || '' : blk.startIndex + r}
                        </text>
                      ))}

                    {/* Block label tag */}
                    <g
                      style={{ cursor: 'move' }}
                      onPointerDown={e => handleStartDrag(e, blk, 'move')}
                    >
                      <rect
                        x={blk.x}
                        y={tagY}
                        width={Math.max(46, blk.label.length * 5.6 + 10)}
                        height="13"
                        rx="3"
                        fill={style.badgeBg}
                        opacity={isSelected ? 1 : 0.82}
                      />
                      <text
                        x={blk.x + 5}
                        y={tagY + 9.5}
                        fontSize="8.5"
                        fontWeight="700"
                        fill="#ffffff"
                      >
                        {blk.label}
                      </text>
                    </g>

                    {/* 8 Resize handles on selected block */}
                    {isSelected &&
                      handles.map(h => (
                        <g key={h.key}>
                          {/* Invisible larger hit target for touch */}
                          <circle
                            cx={h.cx}
                            cy={h.cy}
                            r="9"
                            fill="transparent"
                            style={{ cursor: getCursorForHandle(h.key) }}
                            onPointerDown={e => handleStartDrag(e, blk, h.key)}
                          />
                          <rect
                            x={h.cx - 4}
                            y={h.cy - 4}
                            width="8"
                            height="8"
                            rx="1.5"
                            fill="#ffffff"
                            stroke={style.stroke}
                            strokeWidth="2"
                            pointerEvents="none"
                          />
                        </g>
                      ))}
                  </g>
                );
              })}
            </svg>
          </div>
        ) : (
          <div className="text-slate-400 text-xs text-center py-14">
            {isVi ? 'Đang chuẩn hóa ảnh mẫu phiếu 1000 × 500...' : 'Preparing canonical 1000 × 500 sheet...'}
          </div>
        )}
      </div>

      {/* Block Selector + Precision Fine-Tune Strip */}
      <div className="p-3 bg-slate-50 border-t border-slate-200 space-y-2.5">
        {/* Clickable block chips */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-1.5">
          <span className="text-[11px] font-bold text-slate-600 mr-1 w-full sm:w-auto">
            {isVi ? 'Chọn vùng căn chỉnh:' : 'Select region:'}
          </span>
          {blocks.map(blk => {
            const style = KIND_STYLE[blk.kind];
            const isSel = blk.id === activeSelectedId;
            return (
              <button
                key={blk.id}
                type="button"
                onClick={() => setSelectedId(blk.id)}
                className={`min-h-[38px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1.5 transition ${
                  isSel
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span className={`w-2 h-2 rounded-xs ${style.dot}`} />
                <span>{blk.label}</span>
              </button>
            );
          })}
        </div>

        {/* Selected block precision controls */}
        {selectedBlock && (
          <div className="p-2.5 bg-white border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2.5 text-[11px]">
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
              <div className="w-full sm:w-auto">
                <div className="font-bold text-slate-800">{selectedBlock.label}</div>
                <div className="text-[10px] text-slate-500 font-mono tabular-nums">
                  X:{Math.round(selectedBlock.x)} • Y:{Math.round(selectedBlock.y)} • Rộng:{Math.round(selectedBlock.w)} • Cao:{Math.round(selectedBlock.h)}
                </div>
              </div>

              {/* 1px position nudge */}
              <div className="flex flex-wrap items-center gap-2 sm:gap-1 border-l-0 sm:border-l border-slate-200 pl-0 sm:pl-2.5">
                <span className="text-[10px] font-semibold text-slate-500 mr-0.5">Dịch 1px:</span>
                <button
                  type="button"
                  onClick={() => nudgeSelected(-1, 0)}
                  className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 sm:p-1 flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg sm:rounded"
                  title="Sang trái 1px (hoặc phím ←)"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => nudgeSelected(0, -1)}
                  className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 sm:p-1 flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg sm:rounded"
                  title="Lên trên 1px (hoặc phím ↑)"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => nudgeSelected(0, 1)}
                  className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 sm:p-1 flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg sm:rounded"
                  title="Xuống dưới 1px (hoặc phím ↓)"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => nudgeSelected(1, 0)}
                  className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 sm:p-1 flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg sm:rounded"
                  title="Sang phải 1px (hoặc phím →)"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Width & Height fine-tune */}
              <div className="flex flex-wrap items-center gap-2 sm:gap-1 border-l-0 sm:border-l border-slate-200 pl-0 sm:pl-2.5">
                <span className="text-[10px] font-semibold text-slate-500">Rộng:</span>
                <button
                  type="button"
                  onClick={() => nudgeSelected(0, 0, -2, 0)}
                  className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 sm:px-1.5 sm:py-0.5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg sm:rounded font-bold"
                  title="Thu hẹp 2px"
                >
                  <Minimize2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => nudgeSelected(0, 0, 2, 0)}
                  className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 sm:px-1.5 sm:py-0.5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg sm:rounded font-bold"
                  title="Mở rộng 2px"
                >
                  <Maximize2 className="w-3 h-3" />
                </button>
                <span className="text-[10px] font-semibold text-slate-500 sm:ml-1">Cao:</span>
                <button
                  type="button"
                  onClick={() => nudgeSelected(0, 0, 0, -2)}
                  className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 sm:px-1.5 sm:py-0.5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg sm:rounded font-bold"
                >
                  -2
                </button>
                <button
                  type="button"
                  onClick={() => nudgeSelected(0, 0, 0, 2)}
                  className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 sm:px-1.5 sm:py-0.5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg sm:rounded font-bold"
                >
                  +2
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={handleAutoSnapSelected}
              disabled={!canonicalCanvas}
              className="w-full sm:w-auto min-h-[42px] sm:min-h-[34px] px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg font-bold flex items-center justify-center gap-1 transition"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>{isVi ? 'Bắt khít khung này' : 'Snap selected'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
