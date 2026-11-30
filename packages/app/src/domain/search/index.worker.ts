/// <reference lib="webworker" />
import { handleIndexRequest, type IndexRequest } from "./index-requests";
import { SearchIndex } from "./search-index";
import { startSearch, type SearchRequest } from "./search-requests";

type Message = { id: number; request: IndexRequest } | { id: number; search: SearchRequest; port?: MessagePort };

/**
 * The index's worker: it holds the index and answers each message in order: a request with the
 * counts after it, and a search with its outcome, or with null once it hands a regular expression's
 * job to the regular-expression worker through the port that came with it.
 */
const index = new SearchIndex();
const waiting: Message[] = [];
let isDraining = false;

self.addEventListener("message", (event: MessageEvent<Message>) => {
  waiting.push(event.data);
  void drain();
});

async function drain(): Promise<void> {
  if (isDraining) {
    return;
  }
  isDraining = true;
  for (let message = waiting.shift(); message !== undefined; message = waiting.shift()) {
    const { id } = message;
    try {
      if ("search" in message) {
        self.postMessage({ id, search: search(message.search, message.port) });
      } else {
        // oxlint-disable-next-line eslint/no-await-in-loop -- requests apply in the order they were sent
        self.postMessage({ id, counts: await handleIndexRequest(index, message.request) });
      }
    } catch (error) {
      self.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
    }
  }
  isDraining = false;
}

function search(request: SearchRequest, port: MessagePort | undefined) {
  const started = startSearch(index, request);
  if ("job" in started) {
    port?.postMessage(started.job);
  } else {
    port?.close();
  }
  return {
    problems: started.problems,
    pattern: "job" in started ? started.job.query.pattern : null,
    outcome: "outcome" in started ? started.outcome : null,
  };
}
