/** The module that names the folder the docs' sources are read from. */
export const DOCS_ROOT_MODULE = "virtual:vista/docs-root";

/**
 * A Vite plugin that serves `virtual:vista/docs-root`: the folder the docs' sources are read from, laid out as
 * the repository is, so `{root}/docs/changelog/` and `{root}/packages/app/docs/`. The site's pages are bundled
 * before they are rendered, so they can't find the repository from their own location.
 *
 * @param root - The folder's absolute path.
 * @returns The plugin.
 */
export function docsRoot(root: string) {
  const resolved = `\0${DOCS_ROOT_MODULE}`;
  return {
    name: "vista-docs-root",
    resolveId: (id: string) => (id === DOCS_ROOT_MODULE ? resolved : undefined),
    load: (id: string) => (id === resolved ? `export default ${JSON.stringify(root)};` : undefined),
  };
}
