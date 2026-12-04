type Corner = "bottom-left" | "bottom-right" | "top-left" | "top-right";

const cornerClasses: Record<Corner, string> = {
  "bottom-left": "bottom-0 left-0 -translate-x-1/2 translate-y-1/2",
  "bottom-right": "bottom-0 right-0 translate-x-1/2 translate-y-1/2",
  "top-left": "top-0 left-0 -translate-x-1/2 -translate-y-1/2",
  "top-right": "top-0 right-0 translate-x-1/2 -translate-y-1/2",
};

/** Hairline `+` markers positioned on section border intersections. */
export default function GridCrosses({
  corners = ["bottom-left", "bottom-right"],
}: {
  corners?: Corner[];
}) {
  return (
    <>
      {corners.map(corner => (
        <svg
          key={corner}
          aria-hidden="true"
          width="9"
          height="9"
          viewBox="0 0 9 9"
          fill="none"
          className={`pointer-events-none absolute z-10 hidden text-zinc-400 md:block ${cornerClasses[corner]}`}
        >
          <path d="M4.5 0V9M0 4.5H9" stroke="currentColor" strokeWidth="1" />
        </svg>
      ))}
    </>
  );
}
