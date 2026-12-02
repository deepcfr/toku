import { Route, Routes } from "react-router-dom";

export default function App() {
  return (
    <main className="min-h-screen bg-white text-zinc-950">
      <Routes>
        <Route
          path="/"
          element={
            <div className="mx-auto max-w-[72rem] px-6 py-24">
              <p className="font-mono text-xs uppercase tracking-widest text-zinc-600">
                toku
              </p>
              <h1 className="mt-4 text-4xl font-semibold tracking-tight text-zinc-950">
                Ready to build.
              </h1>
            </div>
          }
        />
      </Routes>
    </main>
  );
}
