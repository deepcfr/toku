/** Bordered lime presence beacon matching the CAD UI chrome. */
export function StatusDot({
  active = true,
  pulse = true,
}: {
  active?: boolean;
  pulse?: boolean;
}) {
  if (!active) {
    return (
      <span
        aria-hidden="true"
        className="inline-flex size-2 shrink-0 rounded-full border border-zinc-400 bg-zinc-200"
      />
    );
  }

  return (
    <span aria-hidden="true" className="relative flex size-2 shrink-0">
      {pulse ? (
        <span className="absolute inline-flex size-full animate-ping rounded-full border border-lime-600 bg-lime-400 opacity-75 motion-reduce:animate-none" />
      ) : null}
      <span className="inline-flex size-2 rounded-full border border-lime-600 bg-lime-400" />
    </span>
  );
}
