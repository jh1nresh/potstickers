"use client";

import React, { useState } from "react";

export function SavingsCalculator() {
  const [mrrThousands, setMrrThousands] = useState(50);
  const churnkeyMonthly = mrrThousands <= 25 ? 250 : mrrThousands <= 100 ? 450 : 850;
  const tiers = [
    {
      name: "Churnkey",
      price: `$${churnkeyMonthly}`,
      detail: `$${(churnkeyMonthly * 12).toLocaleString()}/yr billed`,
      sub: "Closed source, MRR tiers",
      cardCls: "border-stone-hairline bg-stone-page",
      nameCls: "text-stone-secondary",
      footCls: "border-t border-stone-hairline",
      detailCls: "text-stone-secondary",
    },
    {
      name: "Potstickers Cloud",
      price: "$29",
      detail: `Save $${((churnkeyMonthly - 29) * 12).toLocaleString()}/yr`,
      sub: "Flat rate, 0% revenue tax",
      cardCls: "border-terracotta/30 bg-stone-card shadow-surface-sm",
      nameCls: "font-medium text-terracotta",
      footCls: "receipt-rule",
      detailCls: "font-medium text-positive",
    },
    {
      name: "Self-hosted",
      price: "$0",
      detail: `Save $${(churnkeyMonthly * 12).toLocaleString()}/yr`,
      sub: "AGPL-3.0, Docker ready",
      cardCls: "border-stone-hairline bg-stone-page",
      nameCls: "text-stone-secondary",
      footCls: "receipt-rule",
      detailCls: "font-medium text-positive",
    },
  ];

  return (
    <div className="rounded-[16px] border border-stone-hairline bg-stone-card p-6 sm:p-8 shadow-surface-sm">
      <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-md min-w-0">
          <div className="text-[12px] leading-4 tracking-[0.01em] text-stone-muted">Cost comparison</div>
          <h2 className="mt-2 font-sans text-[24px] sm:text-[28px] font-medium leading-[1.18] tracking-[-0.02em] text-stone-ink">
            Compare annual retention cost by MRR
          </h2>
          <p className="mt-2 text-[14px] leading-[22px] text-stone-secondary">
            Retention tooling should not take a growing cut of the subscriptions you save.
          </p>
          <div className="mt-6">
            <div className="flex items-center justify-between gap-2 text-[13px] leading-5">
              <span className="text-stone-secondary">Monthly recurring revenue</span>
              <span className="shrink-0 font-mono text-[15px] font-medium text-stone-ink tabular-nums">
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
              className="potstickers-range mt-3 w-full focus-visible:ring-2 focus-visible:ring-terracotta/35"
            />
            <div className="mt-2 flex justify-between font-mono text-[12px] leading-4 text-stone-muted tabular-nums">
              {["$5k", "$50k", "$150k", "$250k"].map((l) => <span key={l}>{l}</span>)}
            </div>
          </div>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-3 lg:max-w-[580px]">
          {tiers.map((tier) => (
            <div key={tier.name} className={`flex min-w-0 flex-col justify-between rounded-[12px] border p-5 ${tier.cardCls}`}>
              <div>
                <div className={`text-[13px] leading-5 ${tier.nameCls}`}>{tier.name}</div>
                <div className="mt-3 font-mono text-[28px] font-medium leading-none text-stone-ink tabular-nums">
                  {tier.price}
                  <span className="ml-1 font-sans text-[13px] font-normal text-stone-muted">/mo</span>
                </div>
              </div>
              <div className={`mt-5 pt-3 ${tier.footCls}`}>
                <div className={`font-mono text-[12px] leading-4 tabular-nums ${tier.detailCls}`}>{tier.detail}</div>
                <div className="mt-1 text-[12px] leading-4 text-stone-muted">{tier.sub}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
