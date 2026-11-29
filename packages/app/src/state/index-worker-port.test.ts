import { describe, expect, it, vi } from "vitest";

import { createIndexWorkerPort } from "./index-worker-port";

function fakeWorker() {
  const target = new EventTarget();
  const worker = Object.assign(target, { postMessage: vi.fn(), terminate: vi.fn() }) as unknown as Worker & {
    postMessage: ReturnType<typeof vi.fn>;
  };
  const answer = (data: unknown) => target.dispatchEvent(new MessageEvent("message", { data }));
  return { worker, answer };
}

const counts = {
  files: 1,
  skipped: { "too-large": 0, binary: 0, "no-reader": 0, unreadable: 0, "over-memory": 0 },
  textBytes: 2,
};

describe("createIndexWorkerPort", () => {
  it("resolves each request with its own answer", async () => {
    const { worker, answer } = fakeWorker();
    const port = createIndexWorkerPort(() => worker);
    const first = port.send({ type: "remove-folder", folderId: "a" });
    const second = port.send({ type: "remove-folder", folderId: "b" });
    answer({ id: 1, counts: { ...counts, files: 2 } });
    answer({ id: 0, counts });
    await expect(first).resolves.toEqual(counts);
    await expect(second).resolves.toMatchObject({ files: 2 });
  });

  it("hands a file's bytes over rather than copying them", () => {
    const { worker } = fakeWorker();
    const bytes = new Uint8Array([1, 2]);
    void createIndexWorkerPort(() => worker).send({
      type: "index",
      folderId: "a",
      path: "a.md",
      bytes,
      size: 2,
      modifiedAt: 1,
      createdAt: null,
    });
    expect(worker.postMessage.mock.calls[0]?.[1]).toEqual([bytes.buffer]);
  });

  it("rejects a request the worker failed", async () => {
    const { worker, answer } = fakeWorker();
    const sent = createIndexWorkerPort(() => worker).send({ type: "remove-folder", folderId: "a" });
    answer({ id: 0, error: "broken" });
    await expect(sent).rejects.toThrow("The search index failed: broken");
  });

  it("rejects what the worker hadn't answered when it ends", async () => {
    const { worker } = fakeWorker();
    const port = createIndexWorkerPort(() => worker);
    const sent = port.send({ type: "remove-folder", folderId: "a" });
    port.terminate();
    await expect(sent).rejects.toThrow("The search index stopped.");
    expect(worker.terminate).toHaveBeenCalled();
  });
});
