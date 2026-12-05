import Hero from "@/components/hero/Hero";
import ChannelModes from "@/components/sections/ChannelModes";
import ClosingFooter from "@/components/sections/ClosingFooter";
import DirectMessagesSpotlight from "@/components/sections/DirectMessagesSpotlight";
import HowItWorks from "@/components/sections/HowItWorks";
import InboxSpotlight from "@/components/sections/InboxSpotlight";
import WireInspector from "@/components/sections/WireInspector";
import { ProgressiveBlur } from "@/components/ui/progressive-blur";

export default function HomePage() {
  return (
    <>
      <Hero />
      <ChannelModes />
      <InboxSpotlight />
      <DirectMessagesSpotlight />
      <HowItWorks />
      <WireInspector />
      <ClosingFooter />
      <ProgressiveBlur
        fixed
        position="bottom"
        height="88px"
        className="bg-linear-to-t from-white/70 via-white/20 to-transparent"
      />
    </>
  );
}
