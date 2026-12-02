import { Button } from "@/components/ui/button";
import { Route, Routes } from "react-router-dom";

export default function App() {
  return (
    <main className="min-h-screen bg-white text-zinc-950">
      <Routes>
        <Route
          path="/"
          element={
            <div className="mx-auto max-w-6xl px-6 py-24">
              <p className="font-mono text-xs uppercase tracking-widest text-zinc-600">
                toku
              </p>
              <h1 className="mt-4 text-4xl font-semibold tracking-tight text-zinc-950">
                Ready to build.
              </h1>
              <div className="mt-8 flex flex-wrap items-center gap-3 font-mono">
                <Button className="uppercase">Default</Button>
                <Button className="[--raise-bg:var(--color-blue-600)] uppercase">
                  Blue
                </Button>
                <Button variant="secondary" className="uppercase">
                  Secondary
                </Button>
                <Button variant="outline" className="uppercase">
                  Outline
                </Button>
                <Button variant="ghost" className="uppercase">
                  Ghost
                </Button>
                <Button variant="destructive" className="uppercase">
                  Destructive
                </Button>
                <Button variant="push" className="uppercase">
                  Push
                </Button>
                <Button variant="link" className="uppercase">
                  Link
                </Button>
              </div>
            </div>
          }
        />
      </Routes>
    </main>
  );
}
