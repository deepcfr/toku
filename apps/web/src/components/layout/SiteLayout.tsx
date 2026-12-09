import { Outlet } from "react-router-dom";
import Navbar from "./Navbar";

const gutterPatternClasses =
  "row-span-full row-start-1 hidden border-zinc-300/50 bg-[repeating-linear-gradient(315deg,var(--pattern-fg)_0,var(--pattern-fg)_1px,transparent_0,transparent_50%)] bg-size-[10px_10px] bg-fixed";

export default function SiteLayout({
  showNavbar = false,
  wide = false,
}: {
  showNavbar?: boolean;
  wide?: boolean;
}) {
  return (
    <div
      className={`grid min-h-screen grid-cols-1 bg-white text-zinc-950 [--pattern-fg:rgb(0_0_0/0.05)] ${
        wide
          ? "lg:grid-cols-[1fr_1.5rem_minmax(0,68rem)_1.5rem_1fr]"
          : "md:grid-cols-[1fr_1.5rem_minmax(0,48rem)_1.5rem_1fr]"
      }`}
    >
      <div
        aria-hidden="true"
        className={`${gutterPatternClasses} border-l-[0.5px] ${
          wide ? "lg:col-start-2 lg:block" : "md:col-start-2 md:block"
        }`}
      />
      <div
        className={`col-span-full col-start-1 mx-auto flex min-h-screen w-full flex-col border-x-[0.5px] border-zinc-300/50 ${
          wide
            ? "max-w-5xl lg:col-span-1 lg:col-start-3 lg:mx-0 lg:max-w-none"
            : "max-w-3xl md:col-span-1 md:col-start-3 md:mx-0 md:max-w-none"
        }`}
      >
        {showNavbar ? <Navbar /> : null}
        <main className="flex-1">
          <Outlet />
        </main>
      </div>
      <div
        aria-hidden="true"
        className={`${gutterPatternClasses} border-r-[0.5px] ${
          wide ? "lg:col-start-4 lg:block" : "md:col-start-4 md:block"
        }`}
      />
    </div>
  );
}
