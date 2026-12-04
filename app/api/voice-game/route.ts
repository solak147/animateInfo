import { NextResponse } from "next/server";

const DATASET = "joujiboi/japanese-anime-speech";
const DATASET_URL = `https://huggingface.co/datasets/${DATASET}`;
const TOTAL_ROWS = 73_004;

type AudioCell = { src?: string } | Array<{ src?: string }>;

type DatasetResponse = {
  rows?: Array<{
    row_idx?: number;
    row?: {
      audio?: AudioCell;
      transcription?: string;
    };
  }>;
};

export async function GET() {
  const rowIndex = Math.floor(Math.random() * TOTAL_ROWS);
  const url = new URL("https://datasets-server.huggingface.co/rows");
  url.searchParams.set("dataset", DATASET);
  url.searchParams.set("config", "default");
  url.searchParams.set("split", "train");
  url.searchParams.set("offset", String(rowIndex));
  url.searchParams.set("length", "1");

  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) {
      return NextResponse.json({ error: "Hugging Face 暫時無法提供音檔，請稍後再試。" }, { status: 502 });
    }

    const data = (await response.json()) as DatasetResponse;
    const row = data.rows?.[0]?.row;
    const audio = row?.audio;
    const audioUrl = Array.isArray(audio) ? audio[0]?.src : audio?.src;
    const transcription = row?.transcription;

    if (!audioUrl || !transcription?.trim()) {
      return NextResponse.json({ error: "這次沒有取得可用題目，請再抽一次。" }, { status: 502 });
    }

    return NextResponse.json({
      audioUrl,
      transcription,
      rowIndex: data.rows?.[0]?.row_idx ?? rowIndex,
      datasetUrl: DATASET_URL,
    });
  } catch {
    return NextResponse.json({ error: "連線 Hugging Face 失敗，請檢查網路後再試。" }, { status: 502 });
  }
}
