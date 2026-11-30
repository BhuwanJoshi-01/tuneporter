import { useEffect, useRef, useState } from "react";
import type { JobEvent, JobResult } from "@tuneporter/shared";
import { eventUrl, getJob } from "../lib/api.js";

interface Handlers {
  onEvent: (event: JobEvent) => void;
  onReady: (result: JobResult) => void;
  onError: (message: string) => void;
}

/** SSE log stream with a polling safety net, so a dropped connection cannot lose the result. */
export function useJobStream(jobId: string | null, handlers: Handlers): boolean {
  const [connected, setConnected] = useState(false);
  const handlersRef = useRef(handlers);

  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    if (!jobId) return;
    let finished = false;
    const finishReady = (result: JobResult | null | undefined): void => {
      if (finished || !result) return;
      finished = true;
      handlersRef.current.onReady(result);
    };
    const finishError = (message: string): void => {
      if (finished) return;
      finished = true;
      handlersRef.current.onError(message);
    };

    const source = new EventSource(eventUrl(jobId));
    source.addEventListener("open", () => setConnected(true));
    source.addEventListener("message", (raw) => {
      try {
        const event = JSON.parse((raw as MessageEvent<string>).data) as JobEvent;
        handlersRef.current.onEvent(event);
        if (event.type === "job.error") finishError(event.message);
      } catch {
        // Ignore a malformed line; the next event will arrive.
      }
    });
    source.onerror = () => setConnected(false);

    const poll = window.setInterval(() => {
      if (finished) return;
      void getJob(jobId)
        .then((job) => {
          if (finished || !job) return;
          if (job.state === "ready") finishReady(job.result);
          else if (job.state === "error") finishError(job.error ?? "The job failed.");
        })
        .catch(() => setConnected(false));
    }, 2500);

    return () => {
      finished = true;
      source.close();
      window.clearInterval(poll);
      setConnected(false);
    };
  }, [jobId]);

  return connected;
}
