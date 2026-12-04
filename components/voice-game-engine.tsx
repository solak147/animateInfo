"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

const GAME_WIDTH = 720;
const GAME_HEIGHT = 310;

export type VoiceGameEngineHandle = {
  startDraw: () => void;
  showDrawResult: (rowIndex: number) => void;
  showDrawError: () => void;
  startMicCountdown: (seconds: number) => void;
  startCountdown: (seconds: number) => void;
  stopCountdown: () => void;
  showScore: (score: number) => void;
};

type VoiceGameEngineProps = {
  onReady: (ready: boolean) => void;
  onDrawComplete: () => void;
  onMicCountdownComplete: () => void;
  onCountdownTick: (seconds: number) => void;
  onCountdownComplete: () => void;
};

type EngineSceneHandle = {
  startDraw: () => void;
  showDrawResult: (rowIndex: number) => void;
  showDrawError: () => void;
  startMicCountdown: (seconds: number) => void;
  startCountdown: (seconds: number) => void;
  stopCountdown: () => void;
  showScore: (score: number) => void;
};

export const VoiceGameEngine = forwardRef<VoiceGameEngineHandle, VoiceGameEngineProps>(
  function VoiceGameEngine({ onReady, onDrawComplete, onMicCountdownComplete, onCountdownTick, onCountdownComplete }, ref) {
    const mountRef = useRef<HTMLDivElement>(null);
    const sceneRef = useRef<EngineSceneHandle | null>(null);
    const callbacksRef = useRef({ onReady, onDrawComplete, onMicCountdownComplete, onCountdownTick, onCountdownComplete });
    callbacksRef.current = { onReady, onDrawComplete, onMicCountdownComplete, onCountdownTick, onCountdownComplete };

    useImperativeHandle(ref, () => ({
      startDraw: () => sceneRef.current?.startDraw(),
      showDrawResult: (rowIndex) => sceneRef.current?.showDrawResult(rowIndex),
      showDrawError: () => sceneRef.current?.showDrawError(),
      startMicCountdown: (seconds) => sceneRef.current?.startMicCountdown(seconds),
      startCountdown: (seconds) => sceneRef.current?.startCountdown(seconds),
      stopCountdown: () => sceneRef.current?.stopCountdown(),
      showScore: (score) => sceneRef.current?.showScore(score),
    }), []);

    useEffect(() => {
      let disposed = false;
      let game: import("phaser").Game | null = null;

      const createGame = async () => {
        const Phaser = await import("phaser");
        if (disposed || !mountRef.current) return;

        class VoiceGameScene extends Phaser.Scene implements EngineSceneHandle {
          private statusText!: Phaser.GameObjects.Text;
          private promptText!: Phaser.GameObjects.Text;
          private timerText!: Phaser.GameObjects.Text;
          private trackText!: Phaser.GameObjects.Text;
          private waveBars: Phaser.GameObjects.Rectangle[] = [];
          private countdownEvent?: Phaser.Time.TimerEvent;
          private drawEvent?: Phaser.Time.TimerEvent;
          private micCountdownEvent?: Phaser.Time.TimerEvent;
          private micCountdownOverlay?: Phaser.GameObjects.Container;

          constructor() {
            super("voice-game");
          }

          create() {
            sceneRef.current = this;
            const { width, height } = this.scale;
            this.add.rectangle(0, 0, width, height, 0x1c1c32).setOrigin(0);
            this.add.text(30, 22, "RANDOM AUDIO DRAW", {
              color: "#bdb5ff",
              fontFamily: "Arial, sans-serif",
              fontSize: "11px",
              fontStyle: "bold",
              letterSpacing: 2,
            });
            this.add.text(30, 43, "隨機抽取音檔", {
              color: "#f5f3ff",
              fontFamily: "Arial, sans-serif",
              fontSize: "18px",
              fontStyle: "bold",
            });

            this.add.rectangle(174, 181, 270, 156, 0x29283e).setStrokeStyle(2, 0x514b72);
            this.add.circle(84, 132, 5, 0xffe58a);
            this.add.circle(264, 132, 5, 0xffe58a);
            this.add.text(64, 144, "RANDOM TRACK", {
              color: "#aaa7bd",
              fontFamily: "Arial, sans-serif",
              fontSize: "10px",
              fontStyle: "bold",
              letterSpacing: 1,
            });
            this.trackText = this.add.text(64, 162, "AUDIO #-----", {
              color: "#ffe58a",
              fontFamily: "Arial, sans-serif",
              fontSize: "24px",
              fontStyle: "bold",
            });

            this.waveBars = Array.from({ length: 25 }, (_, index) => {
              const height = 8 + ((index * 17) % 25);
              return this.add.rectangle(67 + index * 9, 232, 4, height, index % 3 === 0 ? 0xf28d67 : 0x8879df);
            });
            this.add.text(64, 266, "♫   ANIME VOICE DATA", {
              color: "#aaa7bd",
              fontFamily: "Arial, sans-serif",
              fontSize: "9px",
              fontStyle: "bold",
              letterSpacing: 1,
            });

            this.add.text(355, 88, "倒數時間", {
              color: "#aaa7bd",
              fontFamily: "Arial, sans-serif",
              fontSize: "12px",
            });
            this.timerText = this.add.text(350, 108, "等待抽取", {
              color: "#ffe58a",
              fontFamily: "Arial, sans-serif",
              fontSize: "35px",
              fontStyle: "bold",
            });
            this.promptText = this.add.text(355, 167, "按「開始派對」抽取隨機音檔", {
              color: "#f5f3ff",
              fontFamily: "Arial, sans-serif",
              fontSize: "15px",
              fontStyle: "bold",
              wordWrap: { width: 330 },
            });
            this.statusText = this.add.text(355, 211, "抽到音檔後開始倒數", {
              color: "#aaa7bd",
              fontFamily: "Arial, sans-serif",
              fontSize: "12px",
              wordWrap: { width: 325 },
            });

            callbacksRef.current.onReady(true);
          }

          startDraw() {
            this.stopCountdown();
            this.drawEvent?.remove(false);
            this.micCountdownEvent?.remove(false);
            this.micCountdownOverlay?.destroy(true);
            this.micCountdownOverlay = undefined;
            this.trackText.setText("AUDIO #-----").setColor("#ffe58a");
            this.timerText.setText("抽取中…").setColor("#ffe58a");
            this.promptText.setText("正在隨機挑選一段音檔");
            this.statusText.setText("音波掃描中，請稍候");
            this.animateWave();
            this.drawEvent = this.time.addEvent({
              delay: 95,
              loop: true,
              callback: () => {
                const randomId = Phaser.Math.Between(1, 73004);
                this.trackText.setText(`AUDIO #${String(randomId).padStart(5, "0")}`);
                this.animateWave();
              },
            });
          }

          showDrawResult(rowIndex: number) {
            this.drawEvent?.remove(false);
            let frame = 0;
            const finalId = String(rowIndex + 1).padStart(5, "0");
            this.drawEvent = this.time.addEvent({
              delay: 75,
              repeat: 13,
              callback: () => {
                frame += 1;
                if (frame < 14) {
                  const randomId = Phaser.Math.Between(1, 73004);
                  this.trackText.setText(`AUDIO #${String(randomId).padStart(5, "0")}`);
                  this.animateWave();
                  return;
                }

                this.drawEvent = undefined;
                this.trackText.setText(`AUDIO #${finalId}`).setColor("#ffe58a");
                this.timerText.setText("抽取完成").setColor("#ffe58a");
                this.promptText.setText(`抽到第 ${rowIndex + 1} 題`);
                this.statusText.setText("播放音檔，模仿聽到的台詞");
                this.animateWave(true);
                callbacksRef.current.onDrawComplete();
              },
            });
          }

          showDrawError() {
            this.drawEvent?.remove(false);
            this.drawEvent = undefined;
            this.trackText.setText("AUDIO #ERROR").setColor("#ff9d87");
            this.timerText.setText("抽取失敗").setColor("#ff9d87");
            this.promptText.setText("暫時無法取得音檔");
            this.statusText.setText("請重新載入再試一次");
          }

          startMicCountdown(seconds: number) {
            this.micCountdownEvent?.remove(false);
            this.micCountdownOverlay?.destroy(true);
            const overlay = this.add.container(0, 0).setDepth(20).setAlpha(0);
            this.micCountdownOverlay = overlay;
            overlay.add(this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x080b18, 0.84));
            overlay.add(this.add.text(GAME_WIDTH / 2, 91, "準備模仿", {
              color: "#bdb5ff",
              fontFamily: "Arial, sans-serif",
              fontSize: "13px",
              fontStyle: "bold",
              letterSpacing: 2,
            }).setOrigin(0.5));
            const number = this.add.text(GAME_WIDTH / 2, 159, "", {
              color: "#ffe58a",
              fontFamily: "Arial, sans-serif",
              fontSize: "68px",
              fontStyle: "bold",
              stroke: "#1c1c32",
              strokeThickness: 8,
            }).setOrigin(0.5);
            overlay.add(number);
            this.tweens.add({ targets: overlay, alpha: 1, duration: 180 });

            let remaining = Math.max(1, Math.floor(seconds));
            const tick = () => {
              if (remaining > 0) {
                number.setText(String(remaining)).setScale(0.65);
                this.tweens.add({
                  targets: number,
                  scale: 1,
                  duration: 420,
                  ease: "Back.easeOut",
                });
                remaining -= 1;
                this.micCountdownEvent = this.time.delayedCall(1000, tick);
                return;
              }

              number.setText("開始！");
              this.micCountdownEvent = this.time.delayedCall(350, () => {
                this.tweens.add({
                  targets: overlay,
                  alpha: 0,
                  duration: 220,
                  onComplete: () => {
                    overlay.destroy(true);
                    this.micCountdownOverlay = undefined;
                    this.micCountdownEvent = undefined;
                    callbacksRef.current.onMicCountdownComplete();
                  },
                });
              });
            };
            tick();
          }

          startCountdown(seconds: number) {
            this.stopCountdown();
            const duration = Math.max(1, Math.floor(seconds));
            let remaining = duration;
            const updateTimer = () => {
              this.timerText.setText(`00:${String(remaining).padStart(2, "0")}`);
              this.timerText.setColor(remaining <= 10 ? "#ff9d87" : "#ffe58a");
              callbacksRef.current.onCountdownTick(remaining);
            };
            this.promptText.setText("模仿剛抽出的音檔台詞");
            this.statusText.setText("限時完成模仿");
            updateTimer();
            this.countdownEvent = this.time.addEvent({
              delay: 1000,
              repeat: duration - 1,
              callback: () => {
                remaining -= 1;
                updateTimer();
                if (remaining === 0) {
                  this.countdownEvent = undefined;
                  this.timerText.setText("時間到！").setColor("#ff9d87");
                  this.statusText.setText("本回合分數已結算");
                  callbacksRef.current.onCountdownComplete();
                }
              },
            });
          }

          stopCountdown() {
            this.countdownEvent?.remove(false);
            this.countdownEvent = undefined;
          }

          showScore(score: number) {
            this.stopCountdown();
            this.timerText.setText("得分").setColor("#ffe58a");
            this.statusText.setText(score >= 85 ? "完美重現！" : score >= 55 ? "表現不錯！" : "再接再厲！");
            const popup = this.add.text(535, 145, `${score} 分`, {
              color: "#ffe58a",
              fontFamily: "Arial, sans-serif",
              fontSize: "38px",
              fontStyle: "bold",
              stroke: "#1c1c32",
              strokeThickness: 6,
            }).setOrigin(0.5).setScale(0.4).setAlpha(0);
            this.tweens.add({
              targets: popup,
              alpha: 1,
              scale: 1,
              y: 125,
              duration: 520,
              ease: "Back.easeOut",
              onComplete: () => {
                this.time.delayedCall(1500, () => popup.destroy());
              },
            });
          }

          shutdown() {
            this.stopCountdown();
            this.drawEvent?.remove(false);
            this.micCountdownEvent?.remove(false);
            this.micCountdownOverlay?.destroy(true);
          }

          private animateWave(randomize = false) {
            this.waveBars.forEach((bar) => {
              const scale = randomize ? Phaser.Math.FloatBetween(0.25, 1.8) : 0.8;
              bar.setScale(1, scale);
            });
          }
        }

        game = new Phaser.Game({
          type: Phaser.AUTO,
          width: GAME_WIDTH,
          height: GAME_HEIGHT,
          parent: mountRef.current,
          backgroundColor: "#1c1c32",
          scale: {
            mode: Phaser.Scale.FIT,
            autoCenter: Phaser.Scale.CENTER_BOTH,
            width: GAME_WIDTH,
            height: GAME_HEIGHT,
          },
          scene: [VoiceGameScene],
          banner: false,
        });
      };

      void createGame();
      return () => {
        disposed = true;
        sceneRef.current = null;
        game?.destroy(true);
        callbacksRef.current.onReady(false);
      };
    }, []);

    return <div className="voice-game-engine" ref={mountRef} role="img" aria-label="Phaser 隨機抽取音檔動畫與倒數計時畫面" />;
  },
);
