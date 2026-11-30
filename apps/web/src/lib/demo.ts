import type { JobEvent, JobEventType, JobRequest, JobResult, LogLevel, ProbeResult } from "@tuneporter/shared";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export function demoProbe(url: string): ProbeResult {
  const entries = [
    { index: 1, id: "abcdefghijk", title: "Midnight Drive — Lo-fi Session", duration: 224, url: "https://www.youtube.com/watch?v=abcdefghijk", thumbnail: null },
    { index: 2, id: "klmnopqrstu", title: "Rain on the Window — Ambient Set", duration: 311, url: "https://www.youtube.com/watch?v=klmnopqrstu", thumbnail: null },
    { index: 3, id: "uvwxyz12345", title: "Slow Morning — Study Mix", duration: 186, url: "https://www.youtube.com/watch?v=uvwxyz12345", thumbnail: null },
  ];
  return {
    kind: "playlist",
    id: "PL-demo-0001",
    title: "Demo playlist · three tracks",
    entries,
    sourceUrl: url,
    webpageUrl: url,
  };
}

export async function runDemo(
  request: JobRequest,
  count: number,
  onEvent: (event: JobEvent) => void,
  onReady: (result: JobResult) => void,
  signal: AbortSignal,
): Promise<void> {
  let step = 0;
  const emit = (type: JobEventType, level: LogLevel, message: string): void => {
    step += 1;
    onEvent({
      type,
      level,
      message,
      ts: new Date(Date.now() + step * 900).toISOString(),
      jobId: "demo",
    });
  };
  const tick = async (ms = 420): Promise<void> => {
    if (signal.aborted) throw new DOMException("aborted", "AbortError");
    await sleep(ms);
    if (signal.aborted) throw new DOMException("aborted", "AbortError");
  };

  emit("worker.note", "info", "Demo mode · no server, no network, no real files");
  await tick();
  emit("source.resolved", "info", "Resolving source and reading track list…");
  await tick(600);
  emit("selection.accepted", "info", `${count} tracks selected · ${request.format.toUpperCase()} ${request.quality}`);

  for (let index = 1; index <= count; index += 1) {
    await tick(250);
    emit("download.start", "info", `[${String(index).padStart(2, "0")}/${String(count).padStart(2, "0")}] Track ${index}`);
    await tick(500);
    emit("download.progress", "dim", "   45% · 2.1 MB / 4.6 MB · 1.8 MiB/s");
    await tick(420);
    emit("download.progress", "dim", "   90% · 4.1 MB / 4.6 MB · 1.7 MiB/s");
    await tick(420);
    emit("download.done", "success", `  saved track-${index}.${request.format} · 4.6 MB`);
    await tick(220);
    emit("convert.start", "info", request.format === "mp3" ? "Converting audio to MP3…" : "Muxing video into MP4…");
    await tick(380);
    emit("convert.done", "success", request.format === "mp3" ? "  MP3 ready" : "  MP4 muxed and ready");
  }

  if (count > 1) {
    await tick(300);
    emit("worker.note", "info", `Preparing ZIP with ${count} ${request.format.toUpperCase()} files…`);
    for (let index = 1; index <= count; index += 1) {
      await tick(150);
      emit("archive.add", "dim", `  + ${String(index).padStart(2, "0")} - Track ${index}.${request.format}`);
    }
    await tick(400);
    emit("archive.done", "success", "  ZIP ready");
  }

  const fileName = count === 1 ? `01 - Track 1.${request.format}` : `tuneporter-${request.format}-${count}-tracks.zip`;
  onReady({
    token: "demo",
    fileName,
    fileSize: count * 4_600_000,
    format: request.format,
    count,
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  });
}
