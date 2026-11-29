import type { IndexCounts } from "../domain/search/search-index";
import type { IndexPort } from "./search-indexer";

type IndexAnswer = { id: number; counts: IndexCounts } | { id: number; error: string };

/**
 * Starts the index's worker and sends it requests. A file's bytes are handed over rather than
 * copied, since the window doesn't keep them.
 *
 * @param createWorker - Starts the worker; a test passes a fake.
 * @returns The port, and a function that ends the worker and fails what it hadn't answered.
 */
export function createIndexWorkerPort(
  createWorker: () => Worker = () =>
    new Worker(new URL("../domain/search/index.worker.ts", import.meta.url), { type: "module" }),
): IndexPort & { terminate(): void } {
  const worker = createWorker();
  const pending = new Map<number, { resolve: (counts: IndexCounts) => void; reject: (error: Error) => void }>();
  let nextId = 0;

  worker.addEventListener("message", (event: MessageEvent<IndexAnswer>) => {
    const answer = event.data;
    const waiting = pending.get(answer.id);
    pending.delete(answer.id);
    if ("error" in answer) {
      waiting?.reject(new Error(`The search index failed: ${answer.error}`));
    } else {
      waiting?.resolve(answer.counts);
    }
  });

  return {
    send(request) {
      const id = nextId;
      nextId += 1;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        const transfer = request.type === "index" ? [request.bytes.buffer] : [];
        worker.postMessage({ id, request }, transfer);
      });
    },
    terminate() {
      worker.terminate();
      for (const { reject } of pending.values()) {
        reject(new Error("The search index stopped."));
      }
      pending.clear();
    },
  };
}
