import { loadSearchReader } from "./readers";
import type { IndexCounts, SearchIndex } from "./search-index";

/** What the window asks of the index's worker. Each answer is the index's counts after it. */
export type IndexRequest =
  | {
      type: "index";
      folderId: string;
      path: string;
      bytes: Uint8Array;
      size: number;
      modifiedAt: number;
      createdAt: number | null;
    }
  | { type: "skip-too-large"; folderId: string; path: string }
  | { type: "skip-unreadable"; folderId: string; path: string }
  | { type: "remove"; folderId: string; path: string }
  | { type: "move"; folderId: string; from: string; to: string }
  | { type: "remove-folder"; folderId: string }
  | { type: "keep-only"; folderId: string; paths: readonly string[] };

/**
 * Applies a request to the index. A file is read by its format's reader here, in the worker, so
 * reading never stalls typing.
 *
 * @returns The index's counts after the request.
 */
export async function handleIndexRequest(index: SearchIndex, request: IndexRequest): Promise<IndexCounts> {
  switch (request.type) {
    case "index": {
      const { folderId, path } = request;
      const reader = await loadSearchReader(path);
      const reading = reader?.({ path, bytes: request.bytes });
      if (!reading) {
        index.skip(folderId, path, "no-reader");
      } else if (reading.kind === "binary") {
        index.skip(folderId, path, "binary");
      } else {
        const { size, modifiedAt, createdAt } = request;
        index.put({
          folderId,
          path,
          size,
          modifiedAt,
          createdAt,
          fields: reading.fields,
          isReadOnly: reading.isReadOnly,
        });
      }
      break;
    }
    case "skip-too-large":
      index.skip(request.folderId, request.path, "too-large");
      break;
    case "skip-unreadable":
      index.skip(request.folderId, request.path, "unreadable");
      break;
    case "remove":
      index.remove(request.folderId, request.path);
      break;
    case "move":
      index.move(request.folderId, request.from, request.to);
      break;
    case "remove-folder":
      index.removeFolder(request.folderId);
      break;
    case "keep-only":
      index.keepOnly(request.folderId, new Set(request.paths));
      break;
  }
  return index.counts();
}
