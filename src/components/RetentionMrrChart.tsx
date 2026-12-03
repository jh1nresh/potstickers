"use client";

import React, { useMemo, useState } from "react";
import { formatCurrencyCents, isSavedOutcome } from "@/lib/retention";
import type { CancelSession } from "@/lib/types";

interface ChartBucket {
  label: string;
  savedCents: number;
  churnedCents: number;
  savedCount: number;
  churnedCount: number;
}

function buildChartBuckets(sessions: CancelSession[]): ChartBucket[] {
  // 6 rolling 2-day buckets across the last 12 days, derived from real persisted sessions
  const bucketDefs = [
    { label: "12d ago", minDays: 11, maxDays: 999 },
    { label: "10d ago", minDays: 9, maxDays: 10 },
    { label: "8d ago", minDays: 7, maxDays: 8 },
    { label: "6d ago", minDays: 5, maxDays: 6 },
    { label: "4d ago", minDays: 3, maxDays: 4 },
    { label: "Last 48h", minDays: 0, maxDays: 2 },
  ];

  const nowMs = Date.now();
  const buckets: ChartBucket[] = bucketDefs.map((b) => ({
    label: b.label,
    savedCents: 0,
    churnedCents: 0,
    savedCount: 0,
    churnedCount: 0,
  }));

  for (const s of sessions) {
    if (s.outcome === "started") continue;
    const ts = Date.parse(s.completed_at || s.created_at);
    const daysAgo = Number.isFinite(ts)
      ? Math.max(0, Math.floor((nowMs - ts) / (24 * 3600 * 1000)))
      : 0;

    let targetIndex = bucketDefs.findIndex(
      (b) => daysAgo >= b.minDays && daysAgo <= b.maxDays
    );
    if (targetIndex === -1) targetIndex = 0;

    if (isSavedOutcome(s.outcome)) {
      buckets[targetIndex].savedCents += s.saved_mrr_cents;
      buckets[targetIndex].savedCount += 1;
    } else if (s.outcome === "canceled") {
      buckets[targetIndex].churnedCents += s.mrr_cents;
      buckets[targetIndex].churnedCount += 1;
    }
  }

  return buckets;
}

function smoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx.toFixed(1)} ${p0.y.toFixed(1)}, ${cx.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export function RetentionMrrChart({ sessions }: { sessions: CancelSession[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const buckets = useMemo(() => buildChartBuckets(sessions), [sessions]);

  const totalSavedCents = buckets.reduce((acc, b) => acc + b.savedCents, 0);
  const totalChurnedCents = buckets.reduce((acc, b) => acc + b.churnedCents, 0);

  const rawMax = Math.max(
    10000,
    ...buckets.map((b) => Math.max(b.savedCents, b.churnedCents))
  );
  // Round ceiling up to nearest $100
  const maxCents = Math.ceil(rawMax / 10000) * 10000;

  // Chart coordinate geometry (responsive SVG viewBox)
  const width = 680;
  const height = 288;
  const padLeft = 52;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 36;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const zeroY = padTop + plotH * 0.56;
  const topSpan = zeroY - padTop;
  const bottomSpan = padTop + plotH - zeroY;

  const stepX = buckets.length > 1 ? plotW / (buckets.length - 1) : plotW;

  const savedPoints = buckets.map((b, i) => ({
    x: padLeft + i * stepX,
    y: zeroY - (b.savedCents / maxCents) * (topSpan - 6),
  }));

  const churnedPoints = buckets.map((b, i) => ({
    x: padLeft + i * stepX,
    y: zeroY + (b.churnedCents / maxCents) * (bottomSpan - 6),
  }));

  const savedLine = smoothPath(savedPoints);
  const savedArea = `${savedLine} L ${savedPoints[savedPoints.length - 1].x.toFixed(1)} ${zeroY.toFixed(1)} L ${savedPoints[0].x.toFixed(1)} ${zeroY.toFixed(1)} Z`;

  const churnedLine = smoothPath(churnedPoints);
  const churnedArea = `${churnedLine} L ${churnedPoints[churnedPoints.length - 1].x.toFixed(1)} ${zeroY.toFixed(1)} L ${churnedPoints[0].x.toFixed(1)} ${zeroY.toFixed(1)} Z`;

  const activeBucket = hoveredIdx !== null ? buckets[hoveredIdx] : null;

  const yTicks = [
    { cents: maxCents, y: zeroY - (topSpan - 6), label: formatCurrencyCents(maxCents) },
    {
      cents: Math.round(maxCents / 2),
      y: zeroY - (topSpan - 6) * 0.5,
      label: formatCurrencyCents(Math.round(maxCents / 2)),
    },
    { cents: 0, y: zeroY, label: "$0" },
    {
      cents: maxCents,
      y: zeroY + (bottomSpan - 6),
      label: `-${formatCurrencyCents(maxCents)}`,
    },
  ];

  return (
    <div className="flex h-full flex-col justify-between rounded-[12px] border border-app-hairline bg-app-card p-6 shadow-app-card">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-sans text-[16px] font-medium leading-6 text-app-ink">
            Saved vs churned MRR
          </h2>
          <p className="mt-0.5 text-[13px] leading-5 text-app-secondary">
            {activeBucket
              ? `${activeBucket.label} · ${formatCurrencyCents(activeBucket.savedCents)} saved (${activeBucket.savedCount}), ${formatCurrencyCents(activeBucket.churnedCents)} churned (${activeBucket.churnedCount})`
              : `${formatCurrencyCents(totalSavedCents)} saved against ${formatCurrencyCents(totalChurnedCents)} churned across completed sessions`}
          </p>
        </div>

        <div className="flex items-center gap-5 text-[12px] text-app-secondary">
          <span className="inline-flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-terracotta" />
            <span>Saved MRR</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-neutral-400" />
            <span>Churned MRR</span>
          </span>
        </div>
      </div>

      <div className="mt-5 w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Saved versus churned monthly recurring revenue chart"
          className="h-[288px] w-full overflow-visible"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          <defs>
            <linearGradient id="savedMrrFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#B84426" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#B84426" stopOpacity="0.01" />
            </linearGradient>
            <linearGradient id="churnedMrrFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#737373" stopOpacity="0.02" />
              <stop offset="100%" stopColor="#737373" stopOpacity="0.12" />
            </linearGradient>
          </defs>

          {/* Horizontal muted gridlines */}
          {yTicks.map((tick, idx) => (
            <g key={idx}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={tick.y}
                y2={tick.y}
                stroke={tick.cents === 0 ? "rgba(23, 23, 23, 0.14)" : "rgba(23, 23, 23, 0.06)"}
                strokeWidth={1}
              />
              <text
                x={padLeft - 10}
                y={tick.y + 4}
                textAnchor="end"
                className="fill-[#737373] font-mono text-[11px] tabular-nums"
              >
                {tick.label}
              </text>
            </g>
          ))}

          {/* Mirrored areas */}
          <path d={savedArea} fill="url(#savedMrrFill)" />
          <path d={churnedArea} fill="url(#churnedMrrFill)" />

          {/* Smooth strokes */}
          <path
            d={savedLine}
            fill="none"
            stroke="#B84426"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={churnedLine}
            fill="none"
            stroke="#A3A3A3"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Interactive vertical guide and nodes */}
          {buckets.map((b, i) => {
            const x = savedPoints[i].x;
            const isHovered = hoveredIdx === i;
            return (
              <g key={b.label}>
                {isHovered && (
                  <line
                    x1={x}
                    x2={x}
                    y1={padTop}
                    y2={height - padBottom}
                    stroke="rgba(23, 23, 23, 0.12)"
                    strokeDasharray="3 3"
                  />
                )}
                <circle
                  cx={x}
                  cy={savedPoints[i].y}
                  r={isHovered ? 4.5 : 3}
                  fill="#FFFFFF"
                  stroke="#B84426"
                  strokeWidth={2}
                />
                {b.churnedCents > 0 && (
                  <circle
                    cx={x}
                    cy={churnedPoints[i].y}
                    r={isHovered ? 4 : 2.5}
                    fill="#FFFFFF"
                    stroke="#737373"
                    strokeWidth={1.5}
                  />
                )}
                <text
                  x={x}
                  y={height - 10}
                  textAnchor="middle"
                  className={`font-mono text-[11px] ${
                    isHovered ? "fill-[#171717]" : "fill-[#737373]"
                  }`}
                >
                  {b.label}
                </text>
                {/* Invisible hit column */}
                <rect
                  x={x - stepX / 2}
                  y={padTop}
                  width={stepX}
                  height={plotH}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(i)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
