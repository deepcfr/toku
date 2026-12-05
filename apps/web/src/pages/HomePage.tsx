import Hero from "@/components/hero/Hero";
import ChannelModes from "@/components/sections/ChannelModes";
import HowItWorks from "@/components/sections/HowItWorks";
import { ProgressiveBlur } from "@/components/ui/progressive-blur";

export default function HomePage() {
  return (
    <>
      <Hero />
      <ChannelModes />
      <HowItWorks />
      <ProgressiveBlur
        fixed
        position="bottom"
        height="88px"
        className="bg-linear-to-t from-white/70 via-white/20 to-transparent"
      />
    </>
  );
}
