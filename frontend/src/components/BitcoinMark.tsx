type Props = { className?: string; spinning?: boolean };

/** Simple circular Bitcoin glyph — used for the loading screen and home icons. */
export function BitcoinMark({ className = "w-8 h-8", spinning = false }: Props) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={`${className} ${spinning ? "animate-pulse" : ""}`}
      aria-hidden="true"
    >
      <circle cx="16" cy="16" r="15" fill="#F7931A" />
      <text
        x="16"
        y="22"
        textAnchor="middle"
        fontFamily="Space Grotesk, sans-serif"
        fontWeight="700"
        fontSize="18"
        fill="#0B0B0D"
      >
        ₿
      </text>
    </svg>
  );
}
