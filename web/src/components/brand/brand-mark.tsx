interface Props {
  /** Extra classes for the wrapper; colour follows `currentColor`. */
  className?: string;
  /** Hide the wordmark and keep only the flame-and-wick symbol. */
  symbolOnly?: boolean;
  size?: number;
}

/**
 * The Ember & Wick identity: a flame held in an arch, with the wick as the stem.
 *
 * It is drawn as vectors with `currentColor`, so the same mark works on ivory,
 * sand and charcoal without a second asset.
 */
export function BrandMark({ className = "", symbolOnly = false, size = 34 }: Props) {
  return (
    <span className={`inline-flex items-center gap-3 ${className}`}>
      <svg
        viewBox="0 0 64 64"
        width={size}
        height={size}
        fill="none"
        aria-hidden="true"
        focusable="false"
        className="shrink-0"
      >
        <path
          d="M32 5.5c8.7 0 15.1 6.4 15.1 14.4 0 5.4-2.9 9.9-7.5 13.7-3.7 3.1-6.3 6-7.6 9.5-1.3-3.5-3.9-6.4-7.6-9.5-4.6-3.8-7.5-8.3-7.5-13.7C17 11.9 23.3 5.5 32 5.5Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
          opacity="0.55"
        />
        <path
          d="M32 15.4c4.9 3.6 7.1 7.8 7.1 12 0 4.9-3.1 8.4-7.1 10.8-4-2.4-7.1-5.9-7.1-10.8 0-4.2 2.2-8.4 7.1-12Z"
          fill="currentColor"
        />
        <path d="M32 43.5V52" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      {symbolOnly ? null : (
        <span className="font-display uppercase leading-none tracking-[0.2em]">
          Ember <span className="text-[#d99055]">&amp;</span> Wick
        </span>
      )}
    </span>
  );
}
