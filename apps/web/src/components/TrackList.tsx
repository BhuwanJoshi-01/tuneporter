import { formatDuration, type ProbeResult } from "@tuneporter/shared";
import { motion } from "framer-motion";

interface Props {
  probe: ProbeResult;
  selected: string[];
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onClear: () => void;
}

export function TrackList({ probe, selected, onToggle, onSelectAll, onClear }: Props) {
  const allSelected = selected.length === probe.entries.length;

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-7">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.16em] text-mint">
            {probe.kind === "playlist" ? "Playlist found" : "Video found"}
          </p>
          <h2 className="mt-1 text-lg font-semibold text-white">{probe.title}</h2>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="pill mono">{probe.entries.length} {probe.entries.length === 1 ? "track" : "tracks"}</span>
          <button type="button" className="btn-ghost" onClick={allSelected ? onClear : onSelectAll}>
            {allSelected ? "Clear all" : "Select all"}
          </button>
        </div>
      </div>

      <div className="scroll-thin max-h-72 overflow-y-auto rounded-xl border border-line bg-black/30">
        {probe.entries.map((entry) => {
          const checked = selected.includes(entry.id);
          return (
            <label
              key={entry.id}
              className={`flex cursor-pointer items-center gap-3 border-b border-white/5 px-4 py-3 transition last:border-0 ${
                checked ? "bg-mint/[0.04]" : "hover:bg-white/[0.02]"
              }`}
            >
              <input
                type="checkbox"
                className="checkbox"
                checked={checked}
                onChange={() => onToggle(entry.id)}
                aria-label={`Select ${entry.title}`}
              />
              <span className="mono w-7 shrink-0 text-[11px] text-muted">
                {String(entry.index).padStart(2, "0")}
              </span>
              <span className={`min-w-0 flex-1 truncate text-sm ${checked ? "text-white" : "text-[#aab8c9]"}`} title={entry.title}>
                {entry.title}
              </span>
              <span className="mono shrink-0 text-[11px] text-muted">{formatDuration(entry.duration)}</span>
            </label>
          );
        })}
      </div>

      <p className="mono mt-2 text-[11px] text-muted">
        {selected.length} selected · files are delivered as {selected.length > 1 ? "a ZIP archive" : "a single file"}
      </p>
    </motion.div>
  );
}
