import { motion } from "framer-motion";
import type { Health } from "../lib/api.js";

interface Props {
  demo: boolean;
  onToggleDemo: () => void;
  health: Health | null;
}

const REPO = "https://github.com/BhuwanJoshi-01/tuneporter";

export function Header({ demo, onToggleDemo, health }: Props) {
  return (
    <motion.header
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-5 py-6 sm:px-8"
    >
      <a href="#top" className="group flex items-center gap-3" aria-label="Tuneporter home">
        <span className="grid h-9 w-9 place-items-center rounded-lg border border-mint/25 bg-mint/10">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
            <path d="M5 16V8h3l8-4v12h-3L5 16Z" fill="#7cf7c4" />
            <path d="M5 16c0 2.8 2.9 5 6.5 5s6.5-2.2 6.5-5" stroke="#7cf7c4" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </span>
        <span>
          <span className="mono block text-sm font-bold tracking-tight text-white">tuneporter</span>
          <span className="block text-[10px] uppercase tracking-[0.22em] text-muted">offline, by design</span>
        </span>
      </a>

      <nav className="flex items-center gap-2 sm:gap-4" aria-label="Main navigation">
        <span
          className="pill mono hidden sm:inline-flex"
          title="Worker status from the API health endpoint"
          aria-live="polite"
        >
          <span className={demo ? "h-1.5 w-1.5 rounded-full bg-amber" : health ? "live-dot" : "h-1.5 w-1.5 rounded-full bg-rose"} />
          {demo ? "demo worker" : health ? `worker ${health.queue.active} active` : "worker offline"}
        </span>
        <a className="hidden text-xs text-muted transition hover:text-mint sm:block" href={`${REPO}#readme`}>Docs</a>
        <a className="hidden text-xs text-muted transition hover:text-mint sm:block" href={`${REPO}/blob/main/docs/CLI.md`}>CLI</a>
        <a className="hidden text-xs text-muted transition hover:text-mint sm:block" href={REPO}>GitHub</a>
        <button
          type="button"
          onClick={onToggleDemo}
          aria-pressed={demo}
          className={`rounded-full border px-3 py-1.5 text-[11px] font-medium transition ${
            demo
              ? "border-mint/50 bg-mint/10 text-mint"
              : "border-white/10 text-muted hover:border-mint/30 hover:text-mint"
          }`}
        >
          {demo ? "Demo on" : "Demo mode"}
        </button>
      </nav>
    </motion.header>
  );
}
