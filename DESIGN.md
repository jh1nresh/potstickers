# Potstickers Design & UI Craft Rules

Irreducible visual and interaction decisions for Potstickers (mechanically enforceable rules live in `tests/repo-invariants.test.ts`).

## Surfaces & Palette
- **Landing (`stone` surface)**: Warm stoneware `#F7F4EE` page, `#FDFBF7` cards, `#1F1B16` ink, Newsreader serif display headline paired with Instrument Sans body and JetBrains Mono numbers.
- **Dashboard & Widget (`app` surface)**: Graphite Light `#FAFAFA` page, `#F4F4F5` sidebar, `#FFFFFF` cards, `#171717` ink.
- **Accent & Signature Detail**: Roasted terracotta `#B84426` (>5.2:1 contrast with white text) and the `1px dashed` terracotta `.receipt-rule` perforation separating offer summaries and retention receipts.

## Data Resilience & Stability
- Every table cell, email, note, and Stripe ref container must set `min-w-0` and `truncate` (with `title` tooltip) or `[overflow-wrap:anywhere]` so 200-char unbroken strings never push actions off-screen.
- Every numeric metric, counter, and chart tick uses `tabular-nums`; huge MRR values (`$99,999,999`) use compact chart axis labels (`$99.9M`) and flexible `min-w` badges rather than fixed narrow widths.
- Stateful buttons (`Copy`/`Copied`, `Save rule`/`Saving`, `Continue`/`Loading offer`) reserve fixed `min-w-*` widths so toggling labels causes zero horizontal layout shift.
- Loading states use height-matched static placeholders (no `animate-pulse`) to avoid vertical CLS jumps.

## Mobile & Tactile Interaction
- App shells use `min-h-[100dvh]` and pad fixed bottom chrome (toasts, footers) by `env(safe-area-inset-bottom, 0px)`.
- Touch hover states are gated via Tailwind `future.hoverOnlyWhenSupported: true` and `@media (hover: hover) and (pointer: fine)`; coarse-pointer inputs enforce `16px` font size to prevent iOS Safari auto-zoom without disabling user zoom.
- Every pressable button uses `active:scale-[0.98]`, `cubic-bezier(0.22, 1, 0.36, 1)` (`ease-unslop`), sub-300ms UI transitions on explicit properties only, and `focus-visible:ring-2 focus-visible:ring-terracotta/35`.
