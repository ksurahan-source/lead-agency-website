/**
 * The one HIOB logo ("불 켜진 문", 2026-12-24): a sun in the doorway of the h.
 * Source: hiob/docs/brand/logo/build.mjs. The letters take the colour around them.
 *
 * @param {{ height?: number | string, className?: string, title?: string, sun?: string }} props
 *   sun: "#F06A43" on dark ground.
 */
export default function Logo({ height = 28, className, title = 'HIOB', sun = '#E4511F' }) {
  return (
    <svg
      viewBox="10 0 266 95"
      role="img"
      aria-label={title}
      className={className}
      style={{
        height: typeof height === 'number' ? `${height}px` : height,
        width: 'auto',
        display: 'block',
      }}
    >
      <g fill="none" stroke="currentColor" strokeWidth="20">
        <path d="M20 4V95M20 59a26 26 0 0 1 52 0V95M102 30V95M214 4V95" />
        <circle cx="157" cy="59" r="26" />
        <circle cx="240" cy="59" r="26" />
      </g>
      <path d="M220 75H240V95H220Z" fill="currentColor" />
      <circle cx="102" cy="12" r="11.5" fill="currentColor" />
      <circle cx="46" cy="82" r="13" fill={sun} />
    </svg>
  );
}
