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
        <rect width="32" height="32" rx="7" fill="#B84426" />
        <path
          d="M7.5 20.5C7.5 14.8 11.2 11 16 11C20.8 11 24.5 14.8 24.5 20.5C24.5 21.5 23.7 22.25 22.7 22.25H9.3C8.3 22.25 7.5 21.5 7.5 20.5Z"
          fill="#FDFBF7"
        />
        <path
          d="M12.5 12L13.4 14.8M16 11.2V14.5M19.5 12L18.6 14.8"
          stroke="#B84426"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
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
