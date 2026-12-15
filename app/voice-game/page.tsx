import type { Metadata } from "next";
import { VoiceGame } from "@/components/voice-game";
import "./voice-game.css";

export const metadata: Metadata = {
  title: "動漫台詞模仿派對",
  description: "和朋友輪流模仿隨機日語動漫台詞，累積文字比對分數並爭奪派對冠軍。",
  alternates: { canonical: "/voice-game" },
};

export default function VoiceGamePage() {
  return (
    <main className="voice-game-page">
      <VoiceGame />
    </main>
  );
}
