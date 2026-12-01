const REPO = "https://github.com/BhuwanJoshi-01/tuneporter";

export function Footer() {
  return (
    <footer aria-label="Site footer" className="mx-auto w-full max-w-5xl border-t border-white/5 px-5 py-8 sm:px-8">
      <div className="flex flex-col gap-4 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>
          <span className="mono text-white">tuneporter</span> · MIT licensed · no ads, no cookies, no analytics
        </p>
        <p className="flex flex-wrap gap-4">
          <a className="transition hover:text-mint" href={`${REPO}/blob/main/docs/LEGAL.md`}>Intended use</a>
          <a className="transition hover:text-mint" href={`${REPO}/blob/main/docs/TROUBLESHOOTING.md`}>Troubleshooting</a>
          <a className="transition hover:text-mint" href={REPO}>Source</a>
        </p>
      </div>
      <p className="mt-3 text-[11px] text-[#5b6b80]">
        For personal archives of content you have the right to download. Respect copyright and YouTube&apos;s terms.
      </p>
    </footer>
  );
}
