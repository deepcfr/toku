import SiteLayout from "@/components/layout/SiteLayout";
import { SoundEffects } from "@/components/ui/sound";
import AskPage from "@/pages/AskPage";
import ChannelPage from "@/pages/ChannelPage";
import DashboardPage from "@/pages/DashboardPage";
import HomePage from "@/pages/HomePage";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { useEffect } from "react";
import { Route, Routes } from "react-router-dom";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export default function App() {
  useEffect(() => {
    const motionQuery = window.matchMedia(REDUCED_MOTION_QUERY);
    let lenis: Lenis | null = null;

    const syncScroll = () => {
      if (motionQuery.matches) {
        lenis?.destroy();
        lenis = null;
        return;
      }

      if (!lenis) {
        lenis = new Lenis({
          autoRaf: true,
          anchors: true,
          lerp: 0.1,
          smoothWheel: true,
        });
      }
    };

    syncScroll();
    motionQuery.addEventListener("change", syncScroll);

    return () => {
      motionQuery.removeEventListener("change", syncScroll);
      lenis?.destroy();
    };
  }, []);

  return (
    <SoundEffects>
      <Routes>
        <Route element={<SiteLayout showNavbar />}>
          <Route path="/" element={<HomePage />} />
        </Route>
        <Route element={<SiteLayout wide />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/lobby" element={<DashboardPage defaultTab="lobby" />} />
          <Route path="/match" element={<DashboardPage defaultTab="lobby" />} />
          <Route path="/ask/:handle" element={<AskPage />} />
          <Route path="/dm/:token" element={<ChannelPage isDm />} />
          <Route path="/room/:token" element={<ChannelPage isDm={false} />} />
        </Route>
      </Routes>
    </SoundEffects>
  );
}
