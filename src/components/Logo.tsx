import React from "react";

export function PotstickersLogo({
  size = 28,
  showWordmark = true,
}: {
  size?: number;
  showWordmark?: boolean;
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
        <rect width="32" height="32" rx="8" fill="#C84B31" />
        {/* Crisp pleated potsticker crescent */}
        <path
          d="M7.5 20.5C7.5 14.5 11.3 10.5 16 10.5C20.7 10.5 24.5 14.5 24.5 20.5C24.5 21.6 23.6 22.5 22.5 22.5H9.5C8.4 22.5 7.5 21.6 7.5 20.5Z"
          fill="#FAF7F2"
        />
        {/* Golden pan-seared crust base */}
        <path
          d="M9.5 22.5H22.5"
          stroke="#161412"
          strokeWidth="2"
          strokeLinecap="round"
        />
        {/* Pleat folds */}
        <path
          d="M12.5 11.5L13.5 14.5M16 10.7V14.2M19.5 11.5L18.5 14.5"
          stroke="#C84B31"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
      {showWordmark && (
        <span className="font-serif text-xl font-semibold tracking-tight text-ink">
          Potstickers
        </span>
      )}
    </span>
  );
}
