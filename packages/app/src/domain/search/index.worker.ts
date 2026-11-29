/// <reference lib="webworker" />
import { handleIndexRequest, type IndexRequest } from "./index-requests";
import { SearchIndex } from "./search-index";

type Message = { id: number; request: IndexRequest };

/** The index's worker: it holds the index and answers each request, in order, with the counts after it. */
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
    const { id, request } = message;
    try {
      // oxlint-disable-next-line eslint/no-await-in-loop -- requests apply in the order they were sent
      self.postMessage({ id, counts: await handleIndexRequest(index, request) });
    } catch (error) {
      self.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
    }
  }
  isDraining = false;
}
