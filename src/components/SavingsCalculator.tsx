"use client";

import React, { useState } from "react";

export function SavingsCalculator() {
  const [mrrThousands, setMrrThousands] = useState(50);

  // Churnkey starts at $250/mo and scales up with MRR / revenue share
  const churnkeyMonthly = mrrThousands <= 25 ? 250 : mrrThousands <= 100 ? 450 : 850;
  const cloudProMonthly = 29;
  const selfHostAnnualSavings = churnkeyMonthly * 12;
  const cloudProAnnualSavings = (churnkeyMonthly - cloudProMonthly) * 12;

  return (
    <div className="rounded-2xl border border-border bg-white p-6 sm:p-8 shadow-card">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-md">
          <span className="font-mono text-xs font-semibold uppercase tracking-wider text-terracotta">
            The Churnkey Tax Calculator
          </span>
          <h3 className="mt-2 font-serif text-2xl sm:text-3xl font-semibold text-ink">
            Why pay a $3,000+/yr toll just to show a cancel modal?
          </h3>
          <p className="mt-2 text-sm text-ink-muted leading-relaxed">
            Retention tools shouldn&apos;t eat the MRR they save. Slide your current SaaS MRR to compare annual cost.
          </p>

          <div className="mt-5">
            <div className="flex items-center justify-between text-xs font-medium text-ink-muted">
              <span>Your Monthly Recurring Revenue (MRR)</span>
              <span className="font-mono text-base font-bold text-ink tabular-nums">
                ${mrrThousands}k / mo
              </span>
            </div>
            <input
              type="range"
              min={5}
              max={250}
              step={5}
              value={mrrThousands}
              onChange={(e) => setMrrThousands(Number(e.target.value))}
              aria-label="Monthly recurring revenue in thousands"
              className="mt-2 w-full accent-[#C84B31] cursor-pointer"
            />
            <div className="mt-1 flex justify-between font-mono text-[11px] text-ink-subtle">
              <span>$5k</span>
              <span>$50k</span>
              <span>$150k</span>
              <span>$250k</span>
            </div>
          </div>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3 lg:max-w-xl">
          <div className="rounded-xl border border-border bg-paper p-4">
            <div className="text-xs font-medium text-ink-muted">Churnkey</div>
            <div className="mt-2 font-mono text-2xl font-bold text-ink tabular-nums">
              ${churnkeyMonthly}
              <span className="text-xs font-normal text-ink-subtle">/mo</span>
            </div>
            <div className="mt-1 font-mono text-xs text-ink-subtle tabular-nums">
              ${(churnkeyMonthly * 12).toLocaleString()}/yr
            </div>
            <div className="mt-3 text-[11px] text-ink-muted">
              Closed source · Usage tiers
            </div>
          </div>

          <div className="rounded-xl border-2 border-terracotta bg-terracotta-soft/60 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-terracotta-dark">
                Potstickers Cloud
              </span>
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-ink tabular-nums">
              $29
              <span className="text-xs font-normal text-ink-subtle">/mo</span>
            </div>
            <div className="mt-1 font-mono text-xs font-semibold text-sage tabular-nums">
              Save ${cloudProAnnualSavings.toLocaleString()}/yr
            </div>
            <div className="mt-3 text-[11px] text-ink-muted">
              Flat rate · Zero revenue tax
            </div>
          </div>

          <div className="rounded-xl border border-sage/35 bg-sage-soft/75 p-4">
            <div className="text-xs font-semibold text-sage">Self-Hosted</div>
            <div className="mt-2 font-mono text-2xl font-bold text-ink tabular-nums">
              $0
              <span className="text-xs font-normal text-ink-subtle">/mo</span>
            </div>
            <div className="mt-1 font-mono text-xs font-semibold text-sage tabular-nums">
              Save ${selfHostAnnualSavings.toLocaleString()}/yr
            </div>
            <div className="mt-3 text-[11px] text-ink-muted">
              AGPL-3.0 · 1-min Docker
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
