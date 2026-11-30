const ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(text: string): string {
  return text.replaceAll(/[&<>"']/g, (character) => ESCAPES[character] ?? character);
}

// What a changelog bullet may hold, in the order one pass finds them: a code span, a link, strong, or emphasis.
const TOKEN =
  /`([^`]+)`|\[((?:`[^`]*`|[^\]`])*)\]\(([^)\s]+)\)|\*\*(.+?)\*\*|(?<![\w*])[*_](?![\s*_])(.+?)(?<![\s*_])[*_](?![\w*])/g;

/**
 * Renders a changelog bullet's inline Markdown as HTML: code spans, links, strong, and emphasis. Everything
 * else is text, escaped, so an entry can never inject markup into a page. A link keeps only an `https:` or
 * site-relative target; any other becomes its text.
 *
 * @param markdown - One bullet, as the changelog parser's `ChangelogSection.items` holds it.
 * @returns The bullet as HTML.
 */
export function renderInline(markdown: string): string {
  let html = "";
  let end = 0;
  for (const match of markdown.matchAll(TOKEN)) {
    html += escapeHtml(markdown.slice(end, match.index));
    end = match.index + match[0].length;
    const [, code, label, href, strong, emphasis] = match;
    if (code !== undefined) {
      html += `<code>${escapeHtml(code)}</code>`;
    } else if (label !== undefined && href !== undefined) {
      const text = renderInline(label);
      html += /^(?:https:\/\/|\/(?!\/))/.test(href) ? `<a href="${escapeHtml(href)}">${text}</a>` : text;
    } else if (strong !== undefined) {
      html += `<strong>${renderInline(strong)}</strong>`;
    } else if (emphasis !== undefined) {
      html += `<em>${renderInline(emphasis)}</em>`;
    }
  }
  return html + escapeHtml(markdown.slice(end));
}
