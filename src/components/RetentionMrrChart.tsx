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

const BUCKET_DEFS = [
  { label: "12d ago", minDays: 11, maxDays: Infinity },
  { label: "10d ago", minDays: 9, maxDays: 10 },
  { label: "8d ago", minDays: 7, maxDays: 8 },
  { label: "6d ago", minDays: 5, maxDays: 6 },
  { label: "4d ago", minDays: 3, maxDays: 4 },
  { label: "Last 48h", minDays: 0, maxDays: 2 },
];

function formatCompactDollars(cents: number): string {
  const dollars = Math.round(cents / 100);
  if (dollars >= 1_000_000) return `$${(dollars / 1_000_000).toFixed(dollars >= 10_000_000 ? 0 : 1)}M`;
  if (dollars >= 10_000) return `$${Math.round(dollars / 1000)}k`;
  return formatCurrencyCents(cents);
}

function buildChartBuckets(sessions: CancelSession[]): ChartBucket[] {
  const nowMs = Date.now();
  const buckets = BUCKET_DEFS.map((b) => ({ label: b.label, savedCents: 0, churnedCents: 0, savedCount: 0, churnedCount: 0 }));
  for (const s of sessions) {
    if (s.outcome === "started") continue;
    const ts = Date.parse(s.completed_at || s.created_at);
    const daysAgo = Number.isFinite(ts) ? Math.max(0, Math.floor((nowMs - ts) / 86_400_000)) : 0;
    const idx = Math.max(0, BUCKET_DEFS.findIndex((b) => daysAgo >= b.minDays && daysAgo <= b.maxDays));
    if (isSavedOutcome(s.outcome)) {
      buckets[idx].savedCents += s.saved_mrr_cents;
      buckets[idx].savedCount += 1;
    } else if (s.outcome === "canceled") {
      buckets[idx].churnedCents += s.mrr_cents;
      buckets[idx].churnedCount += 1;
    }
  }
  return buckets;
}

function smoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return "";
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const cx = (pts[i].x + pts[i + 1].x) / 2;
    d += ` C ${cx.toFixed(1)} ${pts[i].y.toFixed(1)}, ${cx.toFixed(1)} ${pts[i + 1].y.toFixed(1)}, ${pts[i + 1].x.toFixed(1)} ${pts[i + 1].y.toFixed(1)}`;
  }
  return d;
}

export function RetentionMrrChart({ sessions }: { sessions: CancelSession[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const buckets = useMemo(() => buildChartBuckets(sessions), [sessions]);

  const totalSaved = buckets.reduce((a, b) => a + b.savedCents, 0);
  const totalChurned = buckets.reduce((a, b) => a + b.churnedCents, 0);
  const completedCount = buckets.reduce((a, b) => a + b.savedCount + b.churnedCount, 0);
  const rawMax = Math.max(10_000, ...buckets.map((b) => Math.max(b.savedCents, b.churnedCents)));
  const maxCents = Math.ceil(rawMax / 10_000) * 10_000;

  const width = 680, height = 288, padLeft = 60, padRight = 20, padTop = 20, padBottom = 36;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const zeroY = padTop + plotH * 0.56;
  const topSpan = zeroY - padTop - 6;
  const bottomSpan = padTop + plotH - zeroY - 6;
  const stepX = plotW / Math.max(1, buckets.length - 1);

  const savedPts = buckets.map((b, i) => ({ x: padLeft + i * stepX, y: zeroY - (b.savedCents / maxCents) * topSpan }));
  const churnedPts = buckets.map((b, i) => ({ x: padLeft + i * stepX, y: zeroY + (b.churnedCents / maxCents) * bottomSpan }));
  const closeArea = (line: string, pts: Array<{ x: number; y: number }>) =>
    `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${zeroY.toFixed(1)} L ${pts[0].x.toFixed(1)} ${zeroY.toFixed(1)} Z`;

  const savedLine = smoothPath(savedPts);
  const churnedLine = smoothPath(churnedPts);
  const active = hoveredIdx !== null ? buckets[hoveredIdx] : null;
  const yTicks = [
    { cents: maxCents, y: zeroY - topSpan, label: formatCompactDollars(maxCents) },
    { cents: Math.round(maxCents / 2), y: zeroY - topSpan * 0.5, label: formatCompactDollars(Math.round(maxCents / 2)) },
    { cents: 0, y: zeroY, label: "$0" },
    { cents: maxCents, y: zeroY + bottomSpan, label: `-${formatCompactDollars(maxCents)}` },
  ];

  const subtitle = active
    ? `${active.label} · ${formatCurrencyCents(active.savedCents)} saved (${active.savedCount}), ${formatCurrencyCents(active.churnedCents)} churned (${active.churnedCount})`
    : completedCount === 0
      ? "No completed cancel sessions yet"
      : `${formatCurrencyCents(totalSaved)} saved against ${formatCurrencyCents(totalChurned)} churned across ${completedCount} completed ${completedCount === 1 ? "session" : "sessions"}`;

  return (
    <div className="flex h-full flex-col justify-between rounded-[12px] border border-app-hairline bg-app-card p-6 shadow-app-card">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="font-sans text-[16px] font-medium leading-6 text-app-ink">Saved vs churned MRR</h2>
          <p title={subtitle} className="mt-0.5 min-h-[20px] truncate text-[13px] leading-5 text-app-secondary tabular-nums">
            {subtitle}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-5 text-[12px] text-app-secondary">
          <span className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-terracotta" /><span>Saved MRR</span></span>
          <span className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-neutral-400" /><span>Churned MRR</span></span>
        </div>
      </div>

      <div className="mt-5 w-full overflow-hidden">
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Saved versus churned monthly recurring revenue chart" className="h-[288px] w-full" onMouseLeave={() => setHoveredIdx(null)}>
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

          {yTicks.map((tick, idx) => (
            <g key={idx}>
              <line x1={padLeft} x2={width - padRight} y1={tick.y} y2={tick.y} stroke={tick.cents === 0 ? "rgba(23,23,23,0.14)" : "rgba(23,23,23,0.06)"} strokeWidth={1} />
              <text x={padLeft - 10} y={tick.y + 4} textAnchor="end" className="fill-[#737373] font-mono text-[11px] tabular-nums">{tick.label}</text>
            </g>
          ))}

          <path d={closeArea(savedLine, savedPts)} fill="url(#savedMrrFill)" />
          <path d={closeArea(churnedLine, churnedPts)} fill="url(#churnedMrrFill)" />
          <path d={savedLine} fill="none" stroke="#B84426" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          <path d={churnedLine} fill="none" stroke="#A3A3A3" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />

          {buckets.map((b, i) => {
            const x = savedPts[i].x;
            const isHovered = hoveredIdx === i;
            return (
              <g key={b.label}>
                {isHovered && <line x1={x} x2={x} y1={padTop} y2={height - padBottom} stroke="rgba(23,23,23,0.12)" strokeDasharray="3 3" />}
                <circle cx={x} cy={savedPts[i].y} r={isHovered ? 4.5 : 3} fill="#FFFFFF" stroke="#B84426" strokeWidth={2} />
                {b.churnedCents > 0 && <circle cx={x} cy={churnedPts[i].y} r={isHovered ? 4 : 2.5} fill="#FFFFFF" stroke="#737373" strokeWidth={1.5} />}
                <text x={x} y={height - 10} textAnchor="middle" className={`font-mono text-[11px] ${isHovered ? "fill-[#171717]" : "fill-[#737373]"}`}>{b.label}</text>
                <rect
                  x={x - stepX / 2}
                  y={padTop}
                  width={stepX}
                  height={plotH}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(i)}
                  onClick={() => setHoveredIdx((curr) => (curr === i ? null : i))}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
