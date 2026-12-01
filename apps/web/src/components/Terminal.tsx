import { useEffect, useRef, useState } from "react";
import { formatLogTime, type JobEvent, type JobEventType } from "@tuneporter/shared";
import { motion } from "framer-motion";

interface Props {
  events: JobEvent[];
  connected: boolean;
  progress: number;
  demo: boolean;
}

const TAGS: Record<JobEventType, string> = {
  "job.queued": "queue",
  "source.resolved": "resolve",
  "selection.accepted": "select",
  "download.start": "fetch",
  "download.progress": "progress",
  "download.done": "saved",
  "convert.start": "convert",
  "convert.done": "codec",
  "archive.add": "zip+",
  "archive.done": "zip",
  "job.ready": "ready",
  "job.error": "error",
  "worker.note": "worker",
};

export function Terminal({ events, connected, progress, demo }: Props) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const node = bodyRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [events]);

  const copy = async (): Promise<void> => {
    const text = events.map((event) => `[${formatLogTime(event.ts)}] ${event.message}`).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mt-7" aria-label="Live processing log">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs">
          <span className={connected || demo ? "live-dot" : "h-1.5 w-1.5 rounded-full bg-amber"} />
          <span className="mono text-muted">{demo ? "demo stream" : connected ? "live from server" : "connecting…"}</span>
        </div>
        <button type="button" aria-label="Copy the full job log" className="btn-ghost" onClick={() => void copy()}>
          {copied ? "Copied" : "Copy log"}
        </button>
      </div>

      <div className="terminal">
        <div className="flex items-center gap-2 border-b border-[#1b2634] bg-[#080c12] px-4 py-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
          <span className="mono ml-3 text-[11px] text-muted">tuneporter — worker.log</span>
          <span className="mono ml-auto text-[11px] text-mint">{Math.round(progress)}%</span>
        </div>

        <div ref={bodyRef} className="terminal-body scroll-thin" role="log" aria-live="polite" aria-relevant="additions">
          {events.length === 0 && <p className="term-line text-muted">waiting for the first event…</p>}
          {events.map((event, index) => (
            <div key={`${event.ts}-${index}`} className={`term-line term-${event.level}`}>
              <span className="term-time">{formatLogTime(event.ts)}</span>
              <span className="term-tag">{TAGS[event.type]}</span>
              <span className="term-msg">{event.message}</span>
            </div>
          ))}
        </div>

        <div className="progress-track" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100} aria-label="Job progress">
          <div className="progress-fill" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
        </div>
      </div>
    </motion.section>
  );
}
