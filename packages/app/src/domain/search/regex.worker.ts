/// <reference lib="webworker" />
import { runRegexJob, type RegexJob } from "./search-requests";

/**
 * The regular-expression worker: it receives a port, takes one job from the index's worker through
 * it, and reports each part of what it finds to the window, which ends the worker when a search runs
 * too long or a new one starts.
 */
self.addEventListener("message", (event: MessageEvent<{ port: MessagePort }>) => {
  const { port } = event.data;
  port.addEventListener("message", (job: MessageEvent<RegexJob>) => {
    port.close();
    runRegexJob(job.data, (part) => self.postMessage(part));
  });
  port.start();
});
