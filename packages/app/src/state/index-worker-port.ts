import { handleIndexRequest } from "../domain/search/index-requests";
import { sortByRelevance, type FileResult, type SearchOutcome } from "../domain/search/match";
import type { QueryProblem } from "../domain/search/query";
import { SearchIndex, type IndexCounts } from "../domain/search/search-index";
import { runRegexJob, startSearch, type RegexPart, type SearchRequest } from "../domain/search/search-requests";
import type { IndexPort } from "./search-indexer";

/** How long a regular expression may run before its worker is ended and what it found is shown. */
export const REGEX_TIME_LIMIT_MS = 3_000;

type IndexAnswer =
  | { id: number; counts: IndexCounts }
  | { id: number; search: WorkerSearchAnswer }
  | { id: number; error: string };

/** What the index's worker answers a search with: the outcome, or null once a regular expression's job is handed on. */
interface WorkerSearchAnswer {
  problems: QueryProblem[];
  pattern: string | null;
  outcome: SearchOutcome | null;
}

/** A search's outcome, and its query's problems for the hint below the field. */
export interface SearchAnswer {
  problems: QueryProblem[];
  /** The Regular expression toggle's pattern, as the search ran it, which Replace All runs again; else null. */
  pattern: string | null;
  outcome: SearchOutcome;
  /** Whether a regular expression ran past `REGEX_TIME_LIMIT_MS` and was stopped; the results are what it found. */
  isTimedOut: boolean;
}

export interface IndexWorkerPort extends IndexPort {
  /**
   * Runs a search, stopping the one in progress, whose promise resolves with null.
   *
   * @returns The answer, or null when a later search or `stopSearch` stopped it.
   */
  search(request: SearchRequest): Promise<SearchAnswer | null>;
  /** Stops the search in progress, as when the view closes. */
  stopSearch(): void;
  /** Ends the workers and fails what they hadn't answered. */
  terminate(): void;
}

export interface IndexWorkerPortOptions {
  /** Starts the index's worker; a test passes a fake. */
  createWorker?: () => Worker;
  /** Starts the regular-expression worker; a test passes a fake. */
  createRegexWorker?: () => Worker;
}

/**
 * Starts the index's worker and sends it requests and searches. A file's bytes are handed over
 * rather than copied, since the window doesn't keep them. A regular expression runs in a second
 * worker, which is ended when it runs too long or a new search starts, so the index is kept.
 */
export function createIndexWorkerPort({
  createWorker = () => new Worker(new URL("../domain/search/index.worker.ts", import.meta.url), { type: "module" }),
  createRegexWorker = () =>
    new Worker(new URL("../domain/search/regex.worker.ts", import.meta.url), { type: "module" }),
}: IndexWorkerPortOptions = {}): IndexWorkerPort {
  const worker = createWorker();
  const pending = new Map<number, { answer: (answer: IndexAnswer) => void; reject: (error: Error) => void }>();
  let nextId = 0;
  let regexWorker: Worker | null = null;
  /** Stops the search in progress: resolves it with null and ends a regular expression it runs. */
  let stopRunning: (() => void) | null = null;

  /** Set once the worker fails outside a request, such as running out of memory; nothing it is sent is answered then. */
  let isStopped = false;
  const failPending = () => {
    for (const { reject } of pending.values()) {
      reject(new Error("The search index stopped."));
    }
    pending.clear();
  };
  worker.addEventListener("error", () => {
    isStopped = true;
    failPending();
  });

  worker.addEventListener("message", (event: MessageEvent<IndexAnswer>) => {
    const answer = event.data;
    const waiting = pending.get(answer.id);
    pending.delete(answer.id);
    if ("error" in answer) {
      waiting?.reject(new Error(`The search index failed: ${answer.error}`));
    } else {
      waiting?.answer(answer);
    }
  });

  function post(message: object, transfer: Transferable[]): Promise<IndexAnswer> {
    return new Promise((answer, reject) => {
      if (isStopped) {
        reject(new Error("The search index stopped."));
        return;
      }
      const id = nextId;
      nextId += 1;
      pending.set(id, { answer, reject });
      worker.postMessage({ id, ...message }, transfer);
    });
  }

  function endRegexWorker() {
    regexWorker?.terminate();
    regexWorker = null;
  }

  return {
    async send(request) {
      const transfer = request.type === "index" ? [request.bytes.buffer] : [];
      const answer = await post({ request }, transfer);
      return (answer as { counts: IndexCounts }).counts;
    },

    search(request) {
      stopRunning?.();
      return new Promise((resolve, reject) => {
        let isSettled = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let problems: QueryProblem[] | null = null;
        let pattern: string | null = null;
        let isRegexDone = false;
        const found: FileResult[] = [];
        let matchCount = 0;
        let isTruncated = false;

        const finish = (done: () => void) => {
          if (isSettled) {
            return;
          }
          isSettled = true;
          clearTimeout(timer);
          regexWorker?.removeEventListener("message", onPart);
          stopRunning = null;
          done();
        };
        const settle = (answer: SearchAnswer | null) => finish(() => resolve(answer));
        const finishRegex = (isTimedOut: boolean) => {
          settle({
            problems: problems ?? [],
            pattern,
            outcome: { kind: "results", files: sortByRelevance(found), matchCount, isTruncated },
            isTimedOut,
          });
        };
        const onPart = (event: MessageEvent<RegexPart>) => {
          found.push(...event.data.files);
          matchCount += event.data.matchCount;
          isTruncated ||= event.data.isTruncated;
          isRegexDone = event.data.isDone;
          if (isRegexDone && problems !== null) {
            finishRegex(false);
          }
        };

        stopRunning = () => {
          if (request.isRegex && !isRegexDone) {
            endRegexWorker();
          }
          settle(null);
        };

        let transfer: Transferable[] = [];
        let port: MessagePort | undefined;
        if (request.isRegex) {
          const channel = new MessageChannel();
          regexWorker ??= createRegexWorker();
          regexWorker.addEventListener("message", onPart);
          regexWorker.postMessage({ port: channel.port2 }, [channel.port2]);
          port = channel.port1;
          transfer = [port];
        }
        const onAnswer = (answer: IndexAnswer) => {
          const { search } = answer as { search: WorkerSearchAnswer };
          problems = search.problems;
          pattern = search.pattern;
          if (search.outcome !== null) {
            settle({ problems, pattern, outcome: search.outcome, isTimedOut: false });
          } else if (isRegexDone) {
            finishRegex(false);
          } else if (!isSettled) {
            timer = setTimeout(() => {
              endRegexWorker();
              finishRegex(true);
            }, REGEX_TIME_LIMIT_MS);
          }
        };
        const onError = (error: unknown) => {
          if (!isSettled && request.isRegex && !isRegexDone) {
            endRegexWorker();
          }
          finish(() => reject(error));
        };
        void (async () => {
          try {
            onAnswer(await post({ search: request, port }, transfer));
          } catch (error) {
            onError(error);
          }
        })();
      });
    },

    stopSearch() {
      stopRunning?.();
    },

    terminate() {
      stopRunning?.();
      endRegexWorker();
      worker.terminate();
      isStopped = true;
      failPending();
    },
  };
}

/**
 * The same port without workers, for a runtime that has none, such as the test environment. It
 * holds the index in the window and searches there; a regular expression is not stopped at
 * `REGEX_TIME_LIMIT_MS`, since nothing can end it.
 */
export function createInThreadIndexPort(): IndexWorkerPort {
  const index = new SearchIndex();
  let searchId = 0;
  /** The requests sent so far, applied one after another as the worker applies them. */
  let applied: Promise<unknown> = Promise.resolve();
  return {
    send(request) {
      const previous = applied;
      const answer = (async () => {
        await previous;
        return handleIndexRequest(index, request);
      })();
      applied = (async () => {
        try {
          await answer;
        } catch {
          // A failed request doesn't stop the ones after it.
        }
      })();
      return answer;
    },
    async search(request) {
      searchId += 1;
      const id = searchId;
      // Answers after the requests sent before it and the current task, as a worker would, so a
      // later search can stop this one.
      await applied;
      await Promise.resolve();
      if (id !== searchId) {
        return null;
      }
      const started = startSearch(index, request);
      if ("outcome" in started) {
        return { problems: started.problems, pattern: null, outcome: started.outcome, isTimedOut: false };
      }
      const found: FileResult[] = [];
      let matchCount = 0;
      let isTruncated = false;
      runRegexJob(started.job, (part) => {
        found.push(...part.files);
        matchCount += part.matchCount;
        isTruncated ||= part.isTruncated;
      });
      return {
        problems: started.problems,
        pattern: started.job.query.pattern,
        outcome: { kind: "results", files: sortByRelevance(found), matchCount, isTruncated },
        isTimedOut: false,
      };
    },
    stopSearch() {
      searchId += 1;
    },
    terminate() {
      searchId += 1;
    },
  };
}

/** The index's port: in workers where the runtime has them, in the window otherwise. */
export function createSearchPort(): IndexWorkerPort {
  return typeof Worker === "undefined" ? createInThreadIndexPort() : createIndexWorkerPort();
}
