import { useEffect, useRef, useState } from "react";
import type { Format, JobEvent, JobRequest, JobResult, ProbeResult, Quality } from "@tuneporter/shared";
import { motion } from "framer-motion";
import { Footer } from "./components/Footer.js";
import { FormatPicker } from "./components/FormatPicker.js";
import { Header } from "./components/Header.js";
import { ProbingCard } from "./components/ProbingCard.js";
import { ResultCard } from "./components/ResultCard.js";
import { Terminal } from "./components/Terminal.js";
import { TrackList } from "./components/TrackList.js";
import { UrlForm } from "./components/UrlForm.js";
import { useJobStream } from "./hooks/useJobStream.js";
import { createJob, getHealth, getJob, probe, resumeJob, type Health } from "./lib/api.js";
import { demoProbe, runDemo } from "./lib/demo.js";
import { clearSession, loadSession, saveSession } from "./lib/session.js";

type Stage = "idle" | "probing" | "configured" | "processing" | "done";

const STEPS = [
  { n: "01", title: "Paste a link", body: "A single video, or a whole playlist. Tuneporter reads the track list first." },
  { n: "02", title: "Pick what you want", body: "Select every track or only a few, then choose MP3 or MP4 and a quality." },
  { n: "03", title: "Watch it happen", body: "The terminal shows the real server work, then hands you a direct download." },
];

export default function App() {
  const [initial] = useState(loadSession);
  const [stage, setStage] = useState<Stage>(initial?.jobId ? "processing" : "idle");
  const [url, setUrl] = useState(initial?.url ?? "");
  const [probeResult, setProbeResult] = useState<ProbeResult | null>(initial?.probe ?? null);
  const [selected, setSelected] = useState<string[]>(initial?.selected ?? []);
  const [format, setFormat] = useState<Format>(initial?.format ?? "mp3");
  const [quality, setQuality] = useState<Quality>(initial?.quality ?? "192k");
  const [jobId, setJobId] = useState<string | null>(initial?.jobId ?? null);
  const [events, setEvents] = useState<JobEvent[]>([]);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<JobResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [demo, setDemo] = useState(false);
  const [health, setHealth] = useState<Health | null>(null);
  const demoAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    const poll = (): void => {
      void getHealth().then(setHealth);
    };
    poll();
    const timer = window.setInterval(poll, 5000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const saved = initial;
    if (!saved?.jobId) return;
    void getJob(saved.jobId)
      .then((job) => {
        if (!job) {
          clearSession();
          setJobId(null);
          setStage("idle");
          return;
        }
        if (job.state === "ready" && job.result) {
          setResult(job.result);
          setProgress(100);
          setStage("done");
        } else if (job.state === "error") {
          setError(job.error ?? "The job failed.");
          setStage("processing");
        } else {
          setStage("processing");
        }
      })
      .catch(() => undefined);
  }, [initial]);

  const applyProgress = (event: JobEvent, count: number): void => {
    const overall = event.data?.overall;
    if (typeof overall === "number") {
      setProgress(Math.min(100, Math.max(0, overall)));
      return;
    }
    const total = Math.max(1, count);
    if (event.type === "download.progress" && typeof event.data?.percent === "number") {
      const index = typeof event.data.index === "number" ? event.data.index : 1;
      setProgress(((index - 1 + event.data.percent / 100) / total) * 100);
    } else if (event.type === "download.done" && typeof event.data?.index === "number") {
      setProgress((event.data.index / total) * 100);
    }
  };

  const connected = useJobStream(jobId, {
    onEvent: (event) => {
      setEvents((previous) => [...previous, event]);
      applyProgress(event, selected.length);
    },
    onReady: (value) => {
      setResult(value);
      setProgress(100);
      setStage("done");
    },
    onError: (message) => {
      setError(message);
    },
  });

  const reset = (): void => {
    clearSession();
    demoAbort.current?.abort();
    demoAbort.current = null;
    setStage("idle");
    setUrl("");
    setProbeResult(null);
    setSelected([]);
    setJobId(null);
    setEvents([]);
    setProgress(0);
    setResult(null);
    setError(null);
  };

  const toggleDemo = (): void => {
    reset();
    setDemo((value) => !value);
  };

  const analyze = async (): Promise<void> => {
    if (url.trim().length === 0) return;
    setError(null);
    setStage("probing");
    try {
      let outcome: ProbeResult;
      if (demo) {
        await new Promise((resolve) => setTimeout(resolve, 800));
        outcome = demoProbe(url);
      } else {
        const response = await probe(url);
        if (!response.ok) {
          setError(response.message);
          setStage("idle");
          return;
        }
        outcome = response.result;
      }
      const allIds = outcome.entries.map((entry) => entry.id);
      setProbeResult(outcome);
      setSelected(allIds);
      setStage("configured");
      if (!demo) saveSession({ jobId: null, url, probe: outcome, selected: allIds, format, quality });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Network error. Is the API running?");
      setStage("idle");
    }
  };

  const start = async (): Promise<void> => {
    if (!probeResult || selected.length === 0) return;
    const request: JobRequest = {
      sourceUrl: probeResult.sourceUrl,
      entryIds: selected.length === probeResult.entries.length ? null : selected,
      format,
      quality,
    };
    setEvents([]);
    setResult(null);
    setProgress(0);
    setError(null);
    setStage("processing");

    if (demo) {
      const controller = new AbortController();
      demoAbort.current = controller;
      try {
        await runDemo(
          request,
          selected.length,
          (event) => {
            setEvents((previous) => [...previous, event]);
            applyProgress(event, selected.length);
          },
          (value) => {
            setResult(value);
            setProgress(100);
            setStage("done");
          },
          controller.signal,
        );
      } catch (cause) {
        if (cause instanceof DOMException && cause.name === "AbortError") return;
        setError(cause instanceof Error ? cause.message : "Demo failed.");
      }
      return;
    }

    try {
      const id = await createJob(request);
      setJobId(id);
      saveSession({ jobId: id, url, probe: probeResult, selected, format, quality });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start the job.");
      setStage("configured");
    }
  };

  const resume = async (): Promise<void> => {
    if (!jobId) return;
    setError(null);
    try {
      const recovered = await resumeJob(jobId);
      setEvents([]);
      setProgress(0);
      setStage("processing");
      setEvents([
        {
          type: "worker.note",
          level: "info",
          message: `Resume requested · ${recovered} files recovered from disk will be skipped`,
          ts: new Date().toISOString(),
          jobId,
        },
      ]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not resume.");
    }
  };

  const toggleEntry = (id: string): void => {
    setSelected((previous) =>
      previous.includes(id) ? previous.filter((value) => value !== id) : [...previous, id],
    );
  };

  return (
    <div id="top" className="min-h-screen">
      <Header demo={demo} onToggleDemo={toggleDemo} health={health} />

      <main className="mx-auto max-w-5xl px-5 pb-20 sm:px-8">
        <section aria-label="Introduction" className="pb-10 pt-8 text-center sm:pt-14">
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}>
            <div className="mb-5 flex flex-wrap justify-center gap-2">
              <span className="pill">No ads</span>
              <span className="pill">No account</span>
              <span className="pill">MP3 + MP4</span>
              <span className="pill">Open source</span>
            </div>
            <h1 className="text-4xl font-semibold leading-[1.08] tracking-tight text-white sm:text-6xl">
              Your playlists.
              <br />
              <span className="bg-gradient-to-r from-mint to-[#6aa8ff] bg-clip-text text-transparent">Offline.</span>{" "}
              Uncluttered.
            </h1>
            <p className="mx-auto mt-5 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
              Paste a YouTube video or playlist. Pick MP3 or MP4. Watch the real work happen in the terminal, then download your files directly — no ads, no trackers, no middleman.
            </p>
          </motion.div>
        </section>

        <div className="panel rounded-2xl p-5 sm:p-7">
          <UrlForm
            url={url}
            onUrlChange={setUrl}
            onSubmit={() => void analyze()}
            loading={stage === "probing"}
            error={stage === "idle" ? error : null}
          />

          {stage === "probing" && <ProbingCard />}

          {probeResult !== null && (
            <fieldset disabled={stage !== "configured"} className={stage !== "configured" ? "opacity-80" : ""}>
              <TrackList
                probe={probeResult}
                selected={selected}
                onToggle={toggleEntry}
                onSelectAll={() => setSelected(probeResult.entries.map((entry) => entry.id))}
                onClear={() => setSelected([])}
              />

              <FormatPicker
                format={format}
                quality={quality}
                onFormatChange={setFormat}
                onQualityChange={setQuality}
                disabled={stage !== "configured"}
              />

              {stage === "configured" && (
                <button
                  type="button"
                  className="btn-primary mt-7 w-full py-3.5 text-sm"
                  onClick={() => void start()}
                  disabled={selected.length === 0}
                >
                  Start download · {selected.length} {selected.length === 1 ? "track" : "tracks"} · {format.toUpperCase()}
                  <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" aria-hidden="true">
                    <path d="M4 10h11m-4-4 4 4-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              )}
            </fieldset>
          )}

          {(stage === "processing" || stage === "done") && (
            <Terminal events={events} connected={connected} progress={progress} demo={demo} />
          )}

          {error !== null && stage === "processing" && (
            <div className="mt-4 rounded-lg border border-rose/30 bg-rose/5 px-3 py-2 text-xs text-rose">
              <p role="alert">{error}</p>
              {jobId !== null && !demo && (
                <button type="button" className="btn-ghost mt-3" onClick={() => void resume()}>
                  Resume · skip already downloaded tracks
                </button>
              )}
            </div>
          )}

          {stage === "done" && result !== null && (
            <ResultCard result={result} demo={demo} onReset={reset} />
          )}
        </div>

        <section className="mt-14 grid gap-4 sm:grid-cols-3">
          {STEPS.map((step) => (
            <div key={step.n} className="rounded-xl border border-white/5 bg-white/[0.015] p-5">
              <span className="mono text-xs text-mint">{step.n}</span>
              <h2 className="mt-3 text-sm font-semibold text-white">{step.title}</h2>
              <p className="mt-2 text-xs leading-relaxed text-muted">{step.body}</p>
            </div>
          ))}
        </section>
      </main>

      <Footer />
    </div>
  );
}
