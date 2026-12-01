import { formatBytes, type JobResult } from "@tuneporter/shared";
import { motion } from "framer-motion";
import { downloadUrl } from "../lib/api.js";

interface Props {
  result: JobResult;
  demo: boolean;
  onReset: () => void;
}

export function ResultCard({ result, demo, onReset }: Props) {
  const expiry = new Date(result.expiresAt);
  const minutes = Number.isNaN(expiry.getTime())
    ? "an hour"
    : `${Math.max(1, Math.round((expiry.getTime() - Date.now()) / 60_000))} min`;

  return (
    <motion.section
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      className="rise mt-7 rounded-xl border border-mint/30 bg-mint/[0.04] p-6"
    >
      <div className="flex items-start gap-4">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-mint/15 text-mint">
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" aria-hidden="true">
            <path d="m5 13 4 4L19 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-white">Ready to download</h2>
          <p className="mono mt-1 truncate text-xs text-muted" title={result.fileName}>{result.fileName}</p>
          <p className="mt-2 text-xs text-muted">
            {formatBytes(result.fileSize)} · {result.count} {result.count === 1 ? "file" : "files"} · {result.format.toUpperCase()}
          </p>
          {result.skipped !== undefined && result.skipped.length > 0 && (
            <details className="mt-3 rounded-lg border border-amber/25 bg-amber/5 px-3 py-2 text-xs text-amber">
              <summary className="cursor-pointer">
                {result.skipped.length} {result.skipped.length === 1 ? "track" : "tracks"} skipped — click for details
              </summary>
              <ul className="mono mt-2 max-h-32 space-y-1 overflow-y-auto text-[11px]">
                {result.skipped.map((item) => (
                  <li key={item.id} title={item.reason}>
                    {item.id} · {item.title} — {item.reason.slice(0, 90)}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {demo ? (
            <p className="mt-4 rounded-lg border border-amber/30 bg-amber/5 px-3 py-2 text-xs text-amber">
              Demo mode: this is a simulated result. No file was created and no download link is available.
            </p>
          ) : (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <a className="btn-primary" href={downloadUrl(result.token)} download={result.fileName}>
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" aria-hidden="true">
                  <path d="M10 3v10m-4-4 4 4 4-4M4 16h12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Download {result.count > 1 ? "ZIP" : result.format.toUpperCase()}
              </a>
              <span className="text-xs text-muted">Link expires in about {minutes}</span>
            </div>
          )}
        </div>
      </div>
      <button type="button" onClick={onReset} className="btn-ghost mt-5">
        Convert another link
      </button>
    </motion.section>
  );
}
