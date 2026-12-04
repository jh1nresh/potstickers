import React from "react";

export function PotstickersLogo({
  size = 24,
  showWordmark = true,
  tone = "stone",
}: {
  size?: number;
  showWordmark?: boolean;
  tone?: "stone" | "app";
}) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Roasted terracotta rounded subscription card */}
        <rect x="2" y="6" width="26" height="20" rx="5" fill="#B84426" />
        {/* Warm ivory EMV card chip */}
        <rect x="6" y="14" width="5" height="4" rx="1" fill="#FDFBF7" />
        {/* Subtle pressed seam where retention clasp grips the card */}
        <rect x="15" y="12" width="1.5" height="8" fill="#8E3019" />
        {/* Warm brass retention clasp clipping the right edge */}
        <rect x="16" y="12" width="14" height="8" rx="3" fill="#C89F56" />
        {/* Folded brass edge wrapping around the card perimeter */}
        <path
          d="M26 12H27.5C28.8807 12 30 13.1193 30 14.5V17.5C30 18.8807 28.8807 20 27.5 20H26V12Z"
          fill="#9C7735"
        />
        {/* Clean warm ivory clasp bar detail */}
        <rect x="18" y="15" width="5" height="2" rx="1" fill="#FDFBF7" />
      </svg>
      {showWordmark && (
        <span
          className={`font-sans text-[17px] font-semibold leading-none tracking-[-0.01em] ${
            tone === "app" ? "text-app-ink" : "text-stone-ink"
          }`}
        >
          Potstickers
        </span>
      )}
    </span>
  );
}
