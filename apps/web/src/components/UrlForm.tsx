import { motion } from "framer-motion";

interface Props {
  url: string;
  onUrlChange: (value: string) => void;
  onSubmit: () => void;
  loading: boolean;
  error: string | null;
}

export function UrlForm({ url, onUrlChange, onSubmit, loading, error }: Props) {
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
      <label htmlFor="source-url" className="mb-2 block text-xs font-medium uppercase tracking-[0.16em] text-muted">
        YouTube video or playlist link
      </label>
      <form
        className="flex flex-col gap-3 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <input
          id="source-url"
          className="field mono text-sm"
          type="text"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
          placeholder="https://www.youtube.com/playlist?list=..."
          value={url}
          onChange={(event) => onUrlChange(event.target.value)}
          aria-invalid={error !== null}
          aria-describedby={error ? "url-error" : undefined}
        />
        <button className="btn-primary shrink-0 px-6" type="submit" disabled={loading || url.trim().length === 0}>
          {loading ? (
            <>
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#052018]/30 border-t-[#052018]" />
              Reading…
            </>
          ) : (
            <>
              Analyze link
              <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" aria-hidden="true">
                <path d="M4 10h11m-4-4 4 4-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </>
          )}
        </button>
      </form>
      {error !== null && (
        <p id="url-error" role="alert" className="mt-3 text-xs text-amber">
          <span aria-hidden="true">!</span> {error}
        </p>
      )}
    </motion.div>
  );
}
