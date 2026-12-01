import { motion } from "framer-motion";

export function ProbingCard() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="rise mt-6 rounded-xl border border-line bg-black/30 p-5"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="mb-4 flex items-center gap-2 text-xs text-mint">
        <span className="live-dot" />
        Contacting the worker
      </div>
      <div className="space-y-3">
        <div className="skeleton h-4 w-2/3" />
        <div className="skeleton h-3 w-5/6" />
        <div className="skeleton h-3 w-1/2" />
      </div>
      <p className="mono mt-5 text-[11px] text-muted">$ resolving source · reading flat playlist metadata</p>
    </motion.div>
  );
}
