/** Pixelated Cobalt Blue badge mark paired with Departure Mono wordmark. */
export default function TokuLogo() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="relative inline-flex size-[26px] shrink-0 items-center justify-center rounded-[7px] bg-blue-600 shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_1px_2px_rgb(37_99_235/0.28)] ring-1 ring-blue-700/80">
        <svg
          viewBox="0 0 28 28"
          width="26"
          height="26"
          aria-hidden="true"
          shapeRendering="crispEdges"
          className="size-[26px]"
        >
          <rect x="10" y="5" width="4" height="4" fill="#ffffff" />
          <rect x="8" y="9" width="10" height="2.5" fill="#ffffff" />
          <rect x="10" y="11.5" width="4" height="7" fill="#ffffff" />
          <rect x="14" y="18.5" width="4" height="2.5" fill="#ffffff" />
          <rect x="18" y="16.5" width="2" height="2" fill="#93c5fd" />
        </svg>
      </span>
      <span className="font-departure text-[20px] leading-none tracking-tight text-zinc-950">
        toku.
      </span>
    </span>
  );
}
