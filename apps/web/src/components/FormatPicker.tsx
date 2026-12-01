import {
  resolveFormats,
  type Format,
  type Quality,
} from "@tuneporter/shared";
import { motion } from "framer-motion";

interface Props {
  format: Format;
  quality: Quality;
  onFormatChange: (format: Format) => void;
  onQualityChange: (quality: Quality) => void;
  disabled: boolean;
}

const FORMATS: Array<{ value: Format; name: string; detail: string }> = [
  { value: "mp3", name: "MP3", detail: "audio only · smaller" },
  { value: "mp4", name: "MP4", detail: "video + audio" },
];

export function FormatPicker({ format, quality, onFormatChange, onQualityChange, disabled }: Props) {
  const options = resolveFormats(format);

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-7">
      <p className="mb-3 text-xs font-medium uppercase tracking-[0.16em] text-muted">Output</p>
      <div role="group" aria-label="Output format" className="grid gap-3 sm:grid-cols-2">
        {FORMATS.map((item) => {
          const active = format === item.value;
          return (
            <button
              key={item.value}
              type="button"
              disabled={disabled}
              onClick={() => {
                onFormatChange(item.value);
                const newOptions = resolveFormats(item.value);
                if (!newOptions.some((option) => option.value === quality)) {
                  const fallback = newOptions[1] ?? newOptions[0];
                  if (fallback) onQualityChange(fallback.value);
                }
              }}
              aria-pressed={active}
              className={`rounded-xl border p-4 text-left transition ${
                active
                  ? "border-mint/60 bg-mint/[0.07] shadow-[0_0_0_1px_rgba(124,247,196,0.15)]"
                  : "border-line bg-black/20 hover:border-white/20"
              } disabled:opacity-50`}
            >
              <span className="flex items-center justify-between">
                <span className="mono text-base font-bold text-white">{item.name}</span>
                <span className={`h-3 w-3 rounded-full border ${active ? "border-mint bg-mint" : "border-muted"}`} />
              </span>
              <span className="mt-1 block text-[11px] text-muted">{item.detail}</span>
            </button>
          );
        })}
      </div>

      <div role="group" aria-label="Quality" className="mt-4 flex flex-wrap gap-2">
        {options.map((option) => {
          const active = quality === option.value;
          return (
            <button
              key={option.value}
              type="button"
              disabled={disabled}
              title={option.detail}
              onClick={() => onQualityChange(option.value)}
              aria-pressed={active}
              className={`mono rounded-lg border px-3 py-2 text-xs transition ${
                active ? "border-mint/60 bg-mint/10 text-mint" : "border-line text-muted hover:border-white/20"
              } disabled:opacity-50`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </motion.div>
  );
}
