import { afterEach, describe, expect, it, vi } from "vitest";

import { createInThreadIndexPort, createIndexWorkerPort, REGEX_TIME_LIMIT_MS } from "./index-worker-port";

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
    const port = createIndexWorkerPort({ createWorker: () => worker });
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
    void createIndexWorkerPort({ createWorker: () => worker }).send({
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
    const sent = createIndexWorkerPort({ createWorker: () => worker }).send({ type: "remove-folder", folderId: "a" });
    answer({ id: 0, error: "broken" });
    await expect(sent).rejects.toThrow("The search index failed: broken");
  });

  it("rejects what the worker hadn't answered when it ends", async () => {
    const { worker } = fakeWorker();
    const port = createIndexWorkerPort({ createWorker: () => worker });
    const sent = port.send({ type: "remove-folder", folderId: "a" });
    port.terminate();
    await expect(sent).rejects.toThrow("The search index stopped.");
    expect(worker.terminate).toHaveBeenCalled();
  });
});

const request = (text: string, isRegex: boolean) => ({
  text,
  isRegex,
  isMatchCase: false,
  isWholeWord: false,
  folders: [],
  now: 0,
});
const result = (path: string, score: number) => ({
  folderId: "a",
  path,
  size: 1,
  modifiedAt: 0,
  createdAt: null,
  isReadOnly: false,
  matches: [],
  score,
});

function setUpSearch() {
  const index = fakeWorker();
  const regex = fakeWorker();
  const createRegexWorker = vi.fn(() => regex.worker);
  const port = createIndexWorkerPort({ createWorker: () => index.worker, createRegexWorker });
  return { index, regex, createRegexWorker, port };
}

describe("createIndexWorkerPort searches", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("resolves words and phrases with the index's answer", async () => {
    const { index, port, createRegexWorker } = setUpSearch();
    const searched = port.search(request("plan", false));
    const outcome = { kind: "results", files: [], matchCount: 0, isTruncated: false };
    index.answer({ id: 0, search: { problems: [], pattern: null, outcome } });
    await expect(searched).resolves.toEqual({ problems: [], pattern: null, outcome, isTimedOut: false });
    expect(createRegexWorker).not.toHaveBeenCalled();
  });

  it("gathers a regular expression's parts from its own worker, by relevance", async () => {
    const { index, regex, port } = setUpSearch();
    const searched = port.search(request("p.an", true));
    index.answer({ id: 0, search: { problems: [{ kind: "unknown-key", key: "x" }], pattern: "p.an", outcome: null } });
    // Lets the index's answer arrive first, so the regular expression's last part finishes the search.
    await Promise.resolve();
    regex.answer({ files: [result("low.md", 1)], matchCount: 1, isTruncated: false, isDone: false });
    regex.answer({ files: [result("high.md", 5)], matchCount: 2, isTruncated: false, isDone: true });
    await expect(searched).resolves.toEqual({
      problems: [{ kind: "unknown-key", key: "x" }],
      pattern: "p.an",
      outcome: {
        kind: "results",
        files: [result("high.md", 5), result("low.md", 1)],
        matchCount: 3,
        isTruncated: false,
      },
      isTimedOut: false,
    });
  });

  it("ends the regular expression's worker when the index fails its search", async () => {
    const { index, regex, port, createRegexWorker } = setUpSearch();
    const searched = port.search(request("p.an", true));
    index.answer({ id: 0, error: "broken" });
    await expect(searched).rejects.toThrow("broken");
    expect(regex.worker.terminate).toHaveBeenCalled();
    void port.search(request("p.an", true));
    expect(createRegexWorker).toHaveBeenCalledTimes(2);
  });

  it("waits for the index's answer when the regular expression finishes first", async () => {
    const { index, regex, port } = setUpSearch();
    const searched = port.search(request("p.an", true));
    regex.answer({ files: [], matchCount: 0, isTruncated: false, isDone: true });
    index.answer({ id: 0, search: { problems: [], pattern: "p.an", outcome: null } });
    await expect(searched).resolves.toMatchObject({ isTimedOut: false, outcome: { matchCount: 0 } });
  });

  it("stops a regular expression at 3 seconds, keeping what it found and the index", async () => {
    vi.useFakeTimers();
    const { index, regex, port } = setUpSearch();
    const searched = port.search(request("(a+)+$", true));
    index.answer({ id: 0, search: { problems: [], pattern: "p.an", outcome: null } });
    regex.answer({ files: [result("a.md", 1)], matchCount: 1, isTruncated: false, isDone: false });
    await vi.advanceTimersByTimeAsync(REGEX_TIME_LIMIT_MS);
    await expect(searched).resolves.toMatchObject({ isTimedOut: true, outcome: { matchCount: 1 } });
    expect(regex.worker.terminate).toHaveBeenCalled();
    expect(index.worker.terminate).not.toHaveBeenCalled();
  });

  it("stops the search in progress when a new one starts, starting a fresh worker", async () => {
    const { index, regex, port, createRegexWorker } = setUpSearch();
    const first = port.search(request("(a+)+$", true));
    index.answer({ id: 0, search: { problems: [], pattern: "p.an", outcome: null } });
    const second = port.search(request("b", true));
    await expect(first).resolves.toBeNull();
    expect(regex.worker.terminate).toHaveBeenCalledTimes(1);
    expect(createRegexWorker).toHaveBeenCalledTimes(2);
    index.answer({ id: 1, search: { problems: [], outcome: { kind: "invalid-regex" } } });
    await expect(second).resolves.toMatchObject({ outcome: { kind: "invalid-regex" } });
  });

  it("keeps an idle regular-expression worker for the next search", async () => {
    const { index, regex, port, createRegexWorker } = setUpSearch();
    const first = port.search(request("a", true));
    index.answer({ id: 0, search: { problems: [], pattern: "p.an", outcome: null } });
    regex.answer({ files: [], matchCount: 0, isTruncated: false, isDone: true });
    await first;
    void port.search(request("b", true));
    expect(regex.worker.terminate).not.toHaveBeenCalled();
    expect(createRegexWorker).toHaveBeenCalledTimes(1);
  });

  it("resolves with null when the view stops the search", async () => {
    const { port } = setUpSearch();
    const searched = port.search(request("a", false));
    port.stopSearch();
    await expect(searched).resolves.toBeNull();
  });
});

describe("createIndexWorkerPort when the worker fails", () => {
  it("rejects what it hadn't answered, and what is sent after", async () => {
    const { worker } = fakeWorker();
    const port = createIndexWorkerPort({ createWorker: () => worker });
    const sent = port.send({ type: "remove-folder", folderId: "a" });
    worker.dispatchEvent(new Event("error"));
    await expect(sent).rejects.toThrow("The search index stopped.");
    await expect(port.send({ type: "remove-folder", folderId: "a" })).rejects.toThrow("The search index stopped.");
  });
});

describe("createInThreadIndexPort", () => {
  it("applies requests in the order they were sent, as the worker does", async () => {
    const port = createInThreadIndexPort();
    const bytes = new TextEncoder().encode("plan");
    const indexed = port.send({
      type: "index",
      folderId: "a",
      path: "a.md",
      bytes,
      size: 4,
      modifiedAt: 0,
      createdAt: null,
    });
    const removed = port.send({ type: "remove", folderId: "a", path: "a.md" });
    await Promise.all([indexed, removed]);
    await expect(removed).resolves.toMatchObject({ files: 0 });
    const answer = await port.search({ ...request("plan", false), folders: [{ id: "a", name: "A" }] });
    expect(answer?.outcome).toMatchObject({ files: [] });
  });
});
