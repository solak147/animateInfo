"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

const GAME_WIDTH = 720;
const GAME_HEIGHT = 860;

export type ChallengeView = {
  rowIndex: number;
  transcription: string;
  datasetUrl: string;
};

export type PlayerView = {
  name: string;
  score: number;
};

export type VoiceGameView = {
  phase: "setup" | "playing" | "finished";
  playerNames: string[];
  roundsPerPlayer: number;
  players: PlayerView[];
  turnIndex: number;
  challenge: ChallengeView | null;
  loading: boolean;
  error: string;
  answer: string;
  score: number | null;
  listening: boolean;
  micCountdownActive: boolean;
  micProgress: number;
  remainingTime: number | null;
  audioFinished: boolean;
  audioPlaying: boolean;
  speechError: string;
  audioPlaybackError: string;
  waveformError: string;
  referenceWaveform: number[];
  voiceWaveform: number[];
  showAnswer: boolean;
};

export type VoiceGameEngineHandle = {
  update: (state: VoiceGameView) => void;
  startDraw: () => void;
  showDrawResult: (rowIndex: number) => void;
  showDrawError: () => void;
  startMicCountdown: (seconds: number) => void;
  startCountdown: (seconds: number) => void;
  stopCountdown: () => void;
};

type VoiceGameEngineProps = {
  initialState: VoiceGameView;
  onReady: (ready: boolean) => void;
  onDrawComplete: () => void;
  onMicCountdownComplete: () => void;
  onCountdownTick: (seconds: number) => void;
  onCountdownComplete: () => void;
  onPlayerNamesChange: (names: string[]) => void;
  onRoundsChange: (rounds: number) => void;
  onStartParty: () => void;
  onAddPlayer: () => void;
  onRemovePlayer: (index: number) => void;
  onLoadChallenge: () => void;
  onPlayAudio: () => void;
  onAnswerChange: (answer: string) => void;
  onStartListening: () => void;
  onSubmit: () => void;
  onNextTurn: () => void;
  onToggleAnswer: () => void;
  onRestart: () => void;
};

type EngineSceneHandle = {
  setView: (state: VoiceGameView) => void;
  startDraw: () => void;
  showDrawResult: (rowIndex: number) => void;
  showDrawError: () => void;
  startMicCountdown: (seconds: number) => void;
  startCountdown: (seconds: number) => void;
  stopCountdown: () => void;
};

export const VoiceGameEngine = forwardRef<VoiceGameEngineHandle, VoiceGameEngineProps>(
  function VoiceGameEngine(props, ref) {
    const mountRef = useRef<HTMLDivElement>(null);
    const sceneRef = useRef<EngineSceneHandle | null>(null);
    const propsRef = useRef(props);
    propsRef.current = props;

    useImperativeHandle(ref, () => ({
      update: (state) => sceneRef.current?.setView(state),
      startDraw: () => sceneRef.current?.startDraw(),
      showDrawResult: (rowIndex) => sceneRef.current?.showDrawResult(rowIndex),
      showDrawError: () => sceneRef.current?.showDrawError(),
      startMicCountdown: (seconds) => sceneRef.current?.startMicCountdown(seconds),
      startCountdown: (seconds) => sceneRef.current?.startCountdown(seconds),
      stopCountdown: () => sceneRef.current?.stopCountdown(),
    }), []);

    useEffect(() => {
      let disposed = false;
      let game: import("phaser").Game | null = null;

      const createGame = async () => {
        const Phaser = await import("phaser");
        if (disposed || !mountRef.current) return;

        class VoiceGameScene extends Phaser.Scene implements EngineSceneHandle {
          private state: VoiceGameView | null = null;
          private countdownEvent?: Phaser.Time.TimerEvent;
          private drawEvent?: Phaser.Time.TimerEvent;
          private micCountdownEvent?: Phaser.Time.TimerEvent;
          private selectedPlayer = 0;
          private answerDialog: Phaser.GameObjects.Container | null = null;

          constructor() {
            super("voice-game");
          }

          preload() {
            this.load.image("award-background", "/images/voice-game-award-background.png");
          }

          create() {
            sceneRef.current = this;
            this.setView(propsRef.current.initialState);
            this.input.keyboard?.on("keydown", (event: KeyboardEvent) => {
              if (!this.state) return;
              if (this.state.phase === "setup") {
                if (event.key === "Backspace") {
                  const names = [...this.state.playerNames];
                  names[this.selectedPlayer] = names[this.selectedPlayer].slice(0, -1);
                  propsRef.current.onPlayerNamesChange(names);
                } else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey) {
                  const names = [...this.state.playerNames];
                  if (names[this.selectedPlayer].length < 16) {
                    names[this.selectedPlayer] += event.key;
                    propsRef.current.onPlayerNamesChange(names);
                  }
                }
              }
              if (this.state.phase === "playing" && this.state.score === null) {
                if (event.key === "Backspace") {
                  propsRef.current.onAnswerChange(this.state.answer.slice(0, -1));
                } else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey) {
                  propsRef.current.onAnswerChange(this.state.answer + event.key);
                } else if (event.key === "Enter" && !event.shiftKey) {
                  propsRef.current.onSubmit();
                }
              }
            });
            propsRef.current.onReady(true);
          }

          setView(state: VoiceGameView) {
            const previous = this.state;
            if (
              previous?.phase === "playing"
              && state.phase === "playing"
              && previous.score !== null
              && state.score !== null
            ) {
              this.state = state;
              if (previous.showAnswer !== state.showAnswer) {
                this.answerDialog?.destroy(true);
                this.answerDialog = state.showAnswer
                  ? this.renderAnswerDialog(state.challenge?.transcription || "")
                  : null;
              }
              return;
            }

            this.state = state;
            this.answerDialog = null;
            this.children.removeAll(true);
            if (state.phase === "setup") this.renderSetup();
            if (state.phase === "playing") this.renderPlaying();
            if (state.phase === "finished") this.renderFinished();
          }

          private text(x: number, y: number, value: string, size = 14, color = "#f5f3ff", style: Phaser.Types.GameObjects.Text.TextStyle = {}) {
            const readableColor: Record<string, string> = {
              "#aaa7bd": "#cbc8d9",
              "#9997aa": "#c2bfd0",
              "#8f8ca3": "#c2bfd0",
              "#858297": "#c2bfd0",
              "#bdb5ff": "#d1cbff",
            };
            return this.add.text(x, y, value, {
              fontFamily: "Arial, sans-serif",
              color: readableColor[color.toLowerCase()] || color,
              fontSize: `${size}px`,
              ...style,
            });
          }

          private panel(x: number, y: number, width: number, height: number, fill = 0x27263d, stroke = 0x49475d) {
            return this.add.rectangle(x, y, width, height, fill).setOrigin(0).setStrokeStyle(1, stroke);
          }

          private button(x: number, y: number, width: number, height: number, label: string, callback: () => void, fill = 0x7867ef, textColor = "#ffffff", disabled = false) {
            const container = this.add.container(x, y);
            const bg = this.add.rectangle(0, 0, width, height, disabled ? 0x514e60 : fill, 1)
              .setOrigin(0.5)
              .setStrokeStyle(1, disabled ? 0x514e60 : fill);
            const text = this.text(0, 0, label, 12, disabled ? "#9692a1" : textColor, { fontStyle: "bold" }).setOrigin(0.5);
            container.add([bg, text]);
            if (!disabled) {
              bg.setInteractive({ useHandCursor: true });
              bg.on("pointerdown", callback);
              text.setInteractive({ useHandCursor: true });
              text.on("pointerdown", callback);
            }
            return container;
          }

          private renderSetup() {
            if (!this.state) return;
            const state = this.state;
            const rowCount = Math.ceil(state.playerNames.length / 2);
            const listBottom = 290 + rowCount * 52;
            const addPlayerY = listBottom + 5;
            const settingY = Math.max(470, listBottom + (state.playerNames.length < 8 ? 100 : 76));
            const startY = Math.max(640, settingY + 165);
            const playerCount = `${state.playerNames.length} / 8`;

            this.text(360, 25, "ANIME VOICE PARTY", 10, "#bdb5ff", {
              fontStyle: "bold",
              letterSpacing: 2,
            }).setOrigin(0.5);
            this.text(360, 68, "動漫台詞模仿派對", 31, "#f5f3ff", { fontStyle: "bold" }).setOrigin(0.5);
            this.text(360, 111, "和朋友輪流挑戰，把每一句台詞演出來", 12, "#aaa7bd").setOrigin(0.5);
            this.add.rectangle(360, 143, 34, 2, 0x7867ef).setOrigin(0.5);

            this.panel(30, 162, 660, 668, 0x222139, 0x39384f);
            this.text(55, 188, "派對設定", 18, "#f5f3ff", { fontStyle: "bold" });
            this.text(55, 216, "先加入玩家，再選擇每人要挑戰幾題。", 10, "#aaa7bd");
            this.panel(604, 186, 60, 26, 0x353052, 0x49475d);
            this.text(634, 199, playerCount, 10, "#c8c0ff", { fontStyle: "bold" }).setOrigin(0.5);

            this.text(55, 257, "玩家名單", 12, "#f5f3ff", { fontStyle: "bold" });
            this.text(665, 259, "點選姓名欄後即可輸入", 9, "#8f8ca3").setOrigin(1, 0);
            state.playerNames.forEach((name, index) => {
              const columnX = index % 2 === 0 ? 50 : 365;
              const rowY = 282 + Math.floor(index / 2) * 52;
              const focused = this.selectedPlayer === index;
              this.add.rectangle(columnX, rowY, 305, 42, focused ? 0x302d4a : 0x29283e)
                .setOrigin(0)
                .setStrokeStyle(1, focused ? 0x7867ef : 0x3e3d53);
              this.add.circle(columnX + 19, rowY + 21, 12, focused ? 0x7867ef : 0x39384f);
              this.text(columnX + 19, rowY + 21, String(index + 1), 9, "#ffffff", { fontStyle: "bold" }).setOrigin(0.5);
              const input = this.add.rectangle(columnX + 38, rowY + 4, 222, 34, focused ? 0x25243a : 0x29283e)
                .setOrigin(0)
                .setInteractive({ useHandCursor: true });
              input.on("pointerdown", () => {
                this.selectedPlayer = index;
                this.setView({ ...this.state!, playerNames: [...state.playerNames] });
              });
              this.text(columnX + 49, rowY + 21, name || `玩家 ${index + 1}`, 11, name ? "#f5f3ff" : "#8f8ca3")
                .setOrigin(0, 0.5);
              if (state.playerNames.length > 1) {
                const remove = this.add.text(columnX + 280, rowY + 21, "×", {
                  fontFamily: "Arial, sans-serif",
                  fontSize: "16px",
                  color: "#aaa7bd",
                }).setOrigin(0.5);
                remove.setInteractive({ useHandCursor: true });
                remove.on("pointerdown", () => propsRef.current.onRemovePlayer(index));
              }
            });

            if (state.playerNames.length < 8) {
              this.button(122.5, addPlayerY, 145, 34, "+  新增玩家", () => propsRef.current.onAddPlayer(), 0x29283e, "#c8c0ff");
            }

            this.add.rectangle(360, settingY - 19, 610, 1, 0x3e3d53).setOrigin(0.5, 0);
            this.text(55, settingY, "每位玩家的回合", 12, "#f5f3ff", { fontStyle: "bold" });
            this.text(55, settingY + 23, "每題會抽取一段新的台詞", 9, "#aaa7bd");
            [1, 2, 3, 5].forEach((rounds, index) => {
              this.button(
                446 + index * 55,
                settingY + 20,
                48,
                36,
                `${rounds}`,
                () => propsRef.current.onRoundsChange(rounds),
                state.roundsPerPlayer === rounds ? 0x7867ef : 0x29283e,
                "#ffffff",
              );
            });
            this.text(665, settingY + 20, "回合", 9, "#aaa7bd").setOrigin(1, 0.5);

            const infoY = startY - 76;
            this.panel(50, infoY, 620, 42, 0x29283e, 0x39384f);
            this.text(360, infoY + 21, "輪流聽題　→　模仿台詞　→　查看文字相似度排行", 10, "#c2bfd0")
              .setOrigin(0.5);
            this.button(
              360,
              startY,
              620,
              50,
              "開始派對　→",
              () => propsRef.current.onStartParty(),
              0x7867ef,
              "#ffffff",
              state.playerNames.every((name) => !name.trim()),
            );
            this.text(360, 846, "本站不收集錄音・語音辨識由瀏覽器提供", 8, "#858297").setOrigin(0.5);
          }

          private renderPlaying() {
            if (!this.state) return;
            const state = this.state;
            const currentPlayer = state.players.length > 0 ? state.players[state.turnIndex % state.players.length] : null;
            const currentRound = state.players.length > 0 ? Math.floor(state.turnIndex / state.players.length) + 1 : 1;

            this.text(30, 20, "ANIME VOICE CHALLENGE", 10, "#bdb5ff", { fontStyle: "bold", letterSpacing: 2 });
            this.text(690, 22, `${state.turnIndex + 1} / ${state.players.length * state.roundsPerPlayer}`, 11, "#aaa7bd").setOrigin(1, 0);
            this.text(30, 44, `第 ${currentRound} 回合・${currentPlayer?.name || "玩家"} 的回合`, 12, "#aaa7bd");

            this.panel(30, 70, 660, 190);
            this.text(55, 88, "RANDOM AUDIO DRAW", 10, "#bdb5ff", { fontStyle: "bold", letterSpacing: 2 });
            this.text(55, 112, "隨機抽取音檔", 20, "#f5f3ff", { fontStyle: "bold" });
            this.panel(55, 145, 245, 92, 0x29283e, 0x514b72);
            this.text(72, 158, "RANDOM TRACK", 9, "#aaa7bd", { fontStyle: "bold", letterSpacing: 1 });
            this.text(72, 180, state.loading ? "AUDIO #-----" : state.challenge ? `AUDIO #${String(state.challenge.rowIndex + 1).padStart(5, "0")}` : "AUDIO #-----", 20, "#ffe58a", { fontStyle: "bold" });
            this.text(72, 215, "♫　ANIME VOICE DATA", 9, "#aaa7bd", { fontStyle: "bold" });

            this.text(330, 112, "倒數時間", 11, "#aaa7bd");
            this.text(330, 132, state.remainingTime !== null ? `00:${String(state.remainingTime).padStart(2, "0")}` : state.loading ? "抽取中…" : "等待抽取", 30, state.remainingTime !== null && state.remainingTime <= 10 ? "#ff9d87" : "#ffe58a", { fontStyle: "bold" });
            this.text(330, 180, state.challenge ? `第 ${state.challenge.rowIndex + 1} 題` : "正在準備題目", 16, "#f5f3ff", { fontStyle: "bold" });
            this.text(330, 205, state.error ? "無法取得音檔" : state.challenge ? "播放音檔，模仿聽到的台詞" : "抽到音檔後開始倒數", 11, "#aaa7bd", { wordWrap: { width: 325 } });

            this.button(555, 88, 115, 34, state.loading ? "抽取中…" : "重新抽題　↻", () => propsRef.current.onLoadChallenge(), 0x29283e, "#c8c0ff", state.loading || state.score !== null);

            this.panel(30, 276, 660, 90);
            this.text(55, 294, "LISTEN & REPEAT", 9, "#aaa7bd", { fontStyle: "bold", letterSpacing: 1 });
            this.button(150, 326, 190, 34, state.audioPlaying ? "音檔播放中…" : "播放音檔　▶", () => propsRef.current.onPlayAudio(), 0x353052, "#d0caff", state.loading || !state.challenge || state.audioPlaying);
            this.text(270, 326, state.audioPlaybackError || (state.challenge ? "作品名稱未提供；資料集多來自視覺小說" : "正在準備音檔"), 10, state.audioPlaybackError ? "#ffb5a4" : "#aaa7bd", { wordWrap: { width: 390 } }).setOrigin(0, 0.5);

            this.panel(30, 382, 660, 170);
            this.text(55, 400, "你的台詞", 12, "#f5f3ff", { fontStyle: "bold" });
            const answerBg = this.add.rectangle(55, 425, 610, 72, 0x25253a)
              .setOrigin(0)
              .setStrokeStyle(1, 0x49475d)
              .setInteractive({ useHandCursor: true });
            answerBg.on("pointerdown", () => this.text(55, 425, "", 1));
            this.text(68, 438, state.answer || "音檔播完會自動辨識，也可以手動輸入…", 12, state.answer ? "#f5f3ff" : "#9997aa", { wordWrap: { width: 584 } });
            if (state.speechError) this.text(55, 500, state.speechError, 9, "#ffb5a4");
            this.button(150, 530, 190, 38, state.listening ? "持續偵測中…" : state.micCountdownActive ? "準備開始…" : "重試麥克風　🎙", () => propsRef.current.onStartListening(), state.listening ? 0x49323d : 0x353052, state.listening ? "#ffb5a4" : "#d0caff", state.loading || !state.challenge || state.score !== null || state.audioPlaying || !state.audioFinished || state.listening || state.micCountdownActive);
            this.button(570, 530, 190, 38, "手動結算　→", () => propsRef.current.onSubmit(), 0x7867ef, "#ffffff", !state.answer.trim() || state.loading || !state.challenge || state.score !== null);

            this.panel(30, 568, 660, 84);
            this.renderWaveform(state);

            if (state.score !== null) {
              this.panel(30, 668, 660, 160);
              const awardBackground = this.add.image(360, 748, "award-background");
              const coverScale = Math.max(660 / awardBackground.width, 160 / awardBackground.height);
              awardBackground.setDisplaySize(awardBackground.width * coverScale, awardBackground.height * coverScale);
              const awardMaskShape = this.make.graphics({ x: 0, y: 0 });
              awardMaskShape.fillRect(30, 668, 660, 160);
              awardBackground.setMask(awardMaskShape.createGeometryMask());
              awardMaskShape.setVisible(false);
              this.add.rectangle(360, 748, 660, 160, 0x0b1028, 0.78).setOrigin(0.5);
              const awardTextShadow = { shadow: { color: "#080b1a", blur: 4, offsetX: 1, offsetY: 2, fill: true } };
              this.text(55, 686, "VOICE STAR", 9, "#f4eeff", { fontStyle: "bold", letterSpacing: 2, ...awardTextShadow });
              this.text(55, 712, `${state.score} 分`, 30, "#ffe58a", { fontStyle: "bold", ...awardTextShadow });
              this.text(55, 753, state.score >= 85 ? "太厲害了，幾乎一模一樣！" : state.score >= 55 ? "不錯喔，再聽一次更接近！" : "再聽一次，抓住每個音節！", 11, "#ffffff", { fontStyle: "bold", ...awardTextShadow });
              this.text(55, 780, `辨識：${state.answer || "未辨識到文字"}`, 10, "#c2bfd0", { wordWrap: { width: 300 } });
              this.button(207, 704, 95, 32, state.showAnswer ? "收起答案" : "看正解", () => {
                propsRef.current.onToggleAnswer();
              }, 0x29283e, "#c8c0ff");
              this.renderAward();
            } else {
              this.text(360, 674, state.waveformError || "藍色：音檔波形　橘色：麥克風波形　紅線：模仿掃描進度", 9, state.waveformError ? "#ffb5a4" : "#aaa7bd").setOrigin(0.5);
            }

            if (state.score !== null) {
              const totalTurns = state.players.length * state.roundsPerPlayer;
              this.button(570, 807, 165, 34, state.turnIndex + 1 >= totalTurns ? "查看最終排名　→" : "交給下一位　→", () => propsRef.current.onNextTurn(), 0x7867ef);
              if (state.showAnswer) this.renderAnswerDialog(state.challenge?.transcription || "");
            }
            if (state.micCountdownActive && state.remainingTime !== null) {
              this.renderMicCountdown(state.remainingTime);
            }
          }

          private renderMicCountdown(seconds: number) {
            this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x070a18, 0.94)
              .setOrigin(0)
              .setDepth(20);
            const halo = this.add.circle(360, 420, 110, 0x5b7dff, 0.1)
              .setStrokeStyle(2, 0x86cfff, 0.65)
              .setDepth(21);
            this.tweens.add({ targets: halo, scale: 1.65, alpha: 0, duration: 950, ease: "Sine.easeOut" });
            const innerRing = this.add.circle(360, 420, 84)
              .setStrokeStyle(1, 0xc4baff, 0.38)
              .setDepth(21);
            this.tweens.add({ targets: innerRing, angle: 360, duration: 6000, repeat: -1, ease: "Linear" });
            this.text(360, 296, "\u6e96\u5099\u958b\u53e3\u6a21\u4eff", 20, "#f5f3ff", { fontStyle: "bold", letterSpacing: 2 })
              .setOrigin(0.5)
              .setDepth(22);
            const number = this.text(360, 405, String(seconds), 128, "#ffffff", {
              fontStyle: "bold",
              stroke: "#5b7dff",
              strokeThickness: 5,
            }).setOrigin(0.5).setScale(0.72).setDepth(22);
            this.tweens.add({ targets: number, scale: 1, duration: 360, ease: "Back.easeOut" });
            this.text(360, 526, "\u5012\u6578\u7d50\u675f\u5f8c\u958b\u59cb\u6536\u97f3", 12, "#aeb9da", { letterSpacing: 1 })
              .setOrigin(0.5)
              .setDepth(22);
          }

          private renderAnswerDialog(transcription: string) {
            const visibleText = transcription.length > 320
              ? `${transcription.slice(0, 320)}…`
              : transcription;
            const fontSize = visibleText.length > 180 ? 11 : 14;
            const dialog = this.add.container(0, 0).setDepth(10);
            const backdrop = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x080b18, 0.72)
              .setOrigin(0);
            const panel = this.add.rectangle(45, 315, 630, 230, 0x27263d)
              .setOrigin(0)
              .setStrokeStyle(1, 0x7867ef);
            const title = this.text(72, 338, "正確台詞", 15, "#f5f3ff", { fontStyle: "bold" });
            const subtitle = this.text(72, 363, "音檔原始逐字稿", 9, "#aaa7bd");
            const closeButton = this.button(615, 342, 78, 30, "關閉　×", () => propsRef.current.onToggleAnswer(), 0x393550, "#c8c0ff");
            const textPanel = this.add.rectangle(70, 394, 580, 128, 0x1e1d31)
              .setOrigin(0)
              .setStrokeStyle(1, 0x39384f);
            const answerText = this.text(86, 408, visibleText || "沒有提供逐字稿。", fontSize, "#f5f3ff", {
              wordWrap: { width: 548 },
              lineSpacing: 4,
            });
            dialog.add([backdrop, panel, title, subtitle, closeButton, textPanel, answerText]);
            return dialog;
          }

          private renderWaveform(state: VoiceGameView) {
            const left = 48;
            const top = 588;
            const width = 624;
            const height = 44;
            this.text(55, 573, "TRACK", 7, "#62d9f4", { fontStyle: "bold", letterSpacing: 1 });
            this.text(108, 573, "VOICE", 7, "#ff83a6", { fontStyle: "bold", letterSpacing: 1 });
            const backdrop = this.add.graphics();
            backdrop.fillStyle(0x0b1020, 1);
            backdrop.fillRoundedRect(left, top, width, height, 10);
            backdrop.lineStyle(1, 0x303d5b, 0.9);
            backdrop.strokeRoundedRect(left, top, width, height, 10);
            backdrop.lineStyle(1, 0x26334d, 0.8);
            backdrop.lineBetween(left + 10, top + height / 2, left + width - 10, top + height / 2);
            backdrop.lineBetween(left + 10, top + 11, left + width - 10, top + 11);
            backdrop.lineBetween(left + 10, top + height - 11, left + width - 10, top + height - 11);
            const count = Math.min(48, state.referenceWaveform.length);
            const bars = this.add.graphics();
            for (let index = 0; index < count; index += 1) {
              const x = left + 12 + index * ((width - 24) / count);
              const refHeight = Math.max(3, Math.min(32, Math.pow(state.referenceWaveform[index], 1.3) * 36));
              const voiceHeight = Math.min(32, Math.pow(state.voiceWaveform[index], 1.3) * 36);
              bars.fillStyle(0x43c9f1, 0.22);
              bars.fillRoundedRect(x - 3.5, top + (height - refHeight - 5) / 2, 7, refHeight + 5, 4);
              bars.fillStyle(0x63e4ff, 0.92);
              bars.fillRoundedRect(x - 1.5, top + (height - refHeight) / 2, 3, refHeight, 2);
              if (voiceHeight > 1) {
                bars.fillStyle(0xff5f9f, 0.28);
                bars.fillRoundedRect(x - 3.5, top + (height - voiceHeight - 5) / 2, 7, voiceHeight + 5, 4);
                bars.fillStyle(0xff91b8, 0.95);
                bars.fillRoundedRect(x - 1.5, top + (height - voiceHeight) / 2, 3, voiceHeight, 2);
              }
            }
            const progress = Phaser.Math.Clamp(state.micProgress, 0, 1);
            const cursorX = left + 6 + progress * (width - 12);
            this.add.rectangle(cursorX, top + height / 2, 1, height - 12, 0xffd8ed, 0.85).setOrigin(0.5);
          }

          private renderAward() {
            // Keep the spotlight on the host while the result is revealed.
            this.add.ellipse(391, 785, 180, 280, 0x3652a0, 0.19).setDepth(0);
            this.add.triangle(392, 730, -35, -145, 35, -145, 0, 140, 0x8da5ff, 0.08).setDepth(0);
            this.text(365, 626, "SPECIAL GUEST", 8, "#d8ddff", { fontStyle: "bold", letterSpacing: 1.5 })
              .setOrigin(0.5)
              .setDepth(3);

            this.text(625, 690, "CHAMPION!", 8, "#ffe58a", { fontStyle: "bold", letterSpacing: 1 })
              .setOrigin(0.5)
              .setDepth(2);
          }

          private renderFinished() {
            if (!this.state) return;
            const state = this.state;
            this.text(360, 55, "PARTY RESULTS", 11, "#bdb5ff", { fontStyle: "bold", letterSpacing: 2 }).setOrigin(0.5);
            this.text(360, 92, "派對結束！", 38, "#f5f3ff", { fontStyle: "bold" }).setOrigin(0.5);
            this.text(360, 132, "本場最高文字相似度總分", 12, "#aaa7bd").setOrigin(0.5);
            const sorted = [...state.players].sort((a, b) => b.score - a.score);
            sorted.forEach((player, index) => {
              const y = 175 + index * 58;
              this.panel(80, y, 560, 50, index === 0 ? 0x393550 : 0x27263d, index === 0 ? 0x7867ef : 0x49475d);
              this.text(105, y + 29, index === 0 ? "👑" : String(index + 1), 16, index === 0 ? "#ffe58a" : "#c4baff", { fontStyle: "bold" }).setOrigin(0, 0.5);
              this.text(150, y + 29, player.name, 14, "#f5f3ff", { fontStyle: "bold" }).setOrigin(0, 0.5);
              this.text(615, y + 29, `${player.score} 分`, 14, "#c4baff", { fontStyle: "bold" }).setOrigin(1, 0.5);
            });
            this.button(210, 690, 300, 44, "再玩一場　↻", () => propsRef.current.onRestart(), 0x7867ef);
          }

          startDraw() {
            this.stopCountdown();
            this.drawEvent?.remove(false);
            this.drawEvent = this.time.addEvent({
              delay: 80,
              loop: true,
              callback: () => {
                if (!this.state) return;
                const randomId = Math.floor(Math.random() * 73004) + 1;
                this.setView({ ...this.state, loading: true, challenge: { rowIndex: randomId - 1, transcription: "", datasetUrl: "" } });
              },
            });
          }

          showDrawResult(rowIndex: number) {
            this.drawEvent?.remove(false);
            let frame = 0;
            this.drawEvent = this.time.addEvent({
              delay: 70,
              repeat: 13,
              callback: () => {
                frame += 1;
                if (frame < 14 || !this.state) return;
                this.drawEvent = undefined;
                propsRef.current.onDrawComplete();
              },
            });
          }

          showDrawError() {
            this.drawEvent?.remove(false);
            this.drawEvent = undefined;
          }

          startMicCountdown(seconds: number) {
            this.micCountdownEvent?.remove(false);
            let remaining = Math.max(1, Math.floor(seconds));
            const tick = () => {
              if (!this.state) return;
              if (remaining > 0) {
                this.setView({ ...this.state, micCountdownActive: true, remainingTime: remaining });
                remaining -= 1;
                this.micCountdownEvent = this.time.delayedCall(1000, tick);
              } else {
                this.setView({ ...this.state, micCountdownActive: false, remainingTime: null });
                propsRef.current.onMicCountdownComplete();
              }
            };
            tick();
          }

          startCountdown(seconds: number) {
            this.stopCountdown();
            let remaining = Math.max(1, Math.floor(seconds));
            const updateTimer = () => {
              if (!this.state) return;
              this.setView({ ...this.state, remainingTime: remaining });
              propsRef.current.onCountdownTick(remaining);
            };
            updateTimer();
            this.countdownEvent = this.time.addEvent({
              delay: 1000,
              repeat: remaining - 1,
              callback: () => {
                remaining -= 1;
                updateTimer();
                if (remaining === 0) {
                  this.countdownEvent = undefined;
                  propsRef.current.onCountdownComplete();
                }
              },
            });
          }

          stopCountdown() {
            this.countdownEvent?.remove(false);
            this.countdownEvent = undefined;
          }

          shutdown() {
            this.stopCountdown();
            this.drawEvent?.remove(false);
            this.micCountdownEvent?.remove(false);
          }
        }

        game = new Phaser.Game({
          type: Phaser.AUTO,
          width: GAME_WIDTH,
          height: GAME_HEIGHT,
          parent: mountRef.current,
          transparent: true,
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
        propsRef.current.onReady(false);
      };
    }, []);

    return (
      <div className="voice-game-engine" ref={mountRef} role="application" aria-label="動漫台詞模仿遊戲">
        {props.initialState.phase === "playing" && props.initialState.score !== null && (
          <>
            <div className="voice-game-presenter" aria-hidden="true">
              <img src="/images/award-presenter-sheet.png" alt="" />
            </div>
            <div className="voice-game-award-ribbons" aria-hidden="true">
              {Array.from({ length: 12 }, (_, index) => <i key={index} />)}
            </div>
          </>
        )}
      </div>
    );
  },
);
