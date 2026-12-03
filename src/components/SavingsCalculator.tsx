"use client";

import React, { useState } from "react";

export function SavingsCalculator() {
  const [mrrThousands, setMrrThousands] = useState(50);

  // Churnkey starts at $250/mo and scales up with MRR tiers
  const churnkeyMonthly = mrrThousands <= 25 ? 250 : mrrThousands <= 100 ? 450 : 850;
  const cloudProMonthly = 29;
  const selfHostAnnualSavings = churnkeyMonthly * 12;
  const cloudProAnnualSavings = (churnkeyMonthly - cloudProMonthly) * 12;

  return (
    <div className="rounded-[16px] border border-stone-hairline bg-stone-card p-6 sm:p-8 shadow-surface-sm">
      <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-md">
          <div className="text-[12px] leading-4 tracking-[0.01em] text-stone-muted">
            Cost comparison
          </div>
          <h2 className="mt-2 font-sans text-[24px] sm:text-[28px] font-medium leading-[1.18] tracking-[-0.02em] text-stone-ink">
            Compare annual retention cost by MRR
          </h2>
          <p className="mt-2 text-[14px] leading-[22px] text-stone-secondary">
            Retention tooling should not take a growing cut of the subscriptions you save.
          </p>

          <div className="mt-6">
            <div className="flex items-center justify-between text-[13px] leading-5">
              <span className="text-stone-secondary">Monthly recurring revenue</span>
              <span className="font-mono text-[15px] font-medium text-stone-ink tabular-nums">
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
              className="potstickers-range mt-3 w-full"
            />
            <div className="mt-2 flex justify-between font-mono text-[12px] leading-4 text-stone-muted tabular-nums">
              <span>$5k</span>
              <span>$50k</span>
              <span>$150k</span>
              <span>$250k</span>
            </div>
          </div>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-3 lg:max-w-[580px]">
          <div className="flex flex-col justify-between rounded-[12px] border border-stone-hairline bg-stone-page p-5">
            <div>
              <div className="text-[13px] leading-5 text-stone-secondary">Churnkey</div>
              <div className="mt-3 font-mono text-[28px] font-medium leading-none text-stone-ink tabular-nums">
                ${churnkeyMonthly}
                <span className="ml-1 font-sans text-[13px] font-normal text-stone-muted">
                  /mo
                </span>
              </div>
            </div>
            <div className="mt-5 border-t border-stone-hairline pt-3">
              <div className="font-mono text-[12px] leading-4 text-stone-secondary tabular-nums">
                ${(churnkeyMonthly * 12).toLocaleString()}/yr billed
              </div>
              <div className="mt-1 text-[12px] leading-4 text-stone-muted">
                Closed source, MRR tiers
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-[12px] border border-terracotta/30 bg-stone-card p-5 shadow-surface-sm">
            <div>
              <div className="text-[13px] font-medium leading-5 text-terracotta">
                Potstickers Cloud
              </div>
              <div className="mt-3 font-mono text-[28px] font-medium leading-none text-stone-ink tabular-nums">
                $29
                <span className="ml-1 font-sans text-[13px] font-normal text-stone-muted">
                  /mo
                </span>
              </div>
            </div>
            <div className="mt-5 receipt-rule pt-3">
              <div className="font-mono text-[12px] font-medium leading-4 text-positive tabular-nums">
                Save ${cloudProAnnualSavings.toLocaleString()}/yr
              </div>
              <div className="mt-1 text-[12px] leading-4 text-stone-muted">
                Flat rate, 0% revenue tax
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-[12px] border border-stone-hairline bg-stone-page p-5">
            <div>
              <div className="text-[13px] leading-5 text-stone-secondary">Self-hosted</div>
              <div className="mt-3 font-mono text-[28px] font-medium leading-none text-stone-ink tabular-nums">
                $0
                <span className="ml-1 font-sans text-[13px] font-normal text-stone-muted">
                  /mo
                </span>
              </div>
            </div>
            <div className="mt-5 receipt-rule pt-3">
              <div className="font-mono text-[12px] font-medium leading-4 text-positive tabular-nums">
                Save ${selfHostAnnualSavings.toLocaleString()}/yr
              </div>
              <div className="mt-1 text-[12px] leading-4 text-stone-muted">
                AGPL-3.0, Docker ready
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
