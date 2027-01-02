/** A wiki link, such as `[[Plan]]`, as the writer escapes it. A name after `^` may be a footnote's instead. */
const ESCAPED_WIKI_LINK = /\\\[\\\[(?!\^)((?:\\[^[\]\n]|[^[\]\\\n])+)\]\]/g;

/** An escape in a link's name that protects nothing, whatever is around the link. */
const NEEDLESS_ESCAPE = new RegExp(
  [
    String.raw`(?<=[\p{L}\p{N}])\\(?=_[\p{L}\p{N}])`, // Inside a word, `_` never opens or closes emphasis.
    String.raw`(?<=\s)\\(?=~\s)`, // Between spaces, `~` never opens or closes strikethrough.
    String.raw`\\(?=&(?!#?[a-z\d]+;))`, // `&` starts an entity only when one ends with `;`.
    String.raw`\\(?=\.)`, // A dot matters only in a web address, which is read as a link even when escaped.
  ].join("|"),
  "giu",
);

/** An escape of a `_` or `~` that can only open, so it marks nothing unless something after the name closes it. */
const OPENING_ESCAPE = /(?<=[\s\p{P}])\\(?=[_~][\p{L}\p{N}])/gu;

// Other tools read `[[Plan]]` as a link and `\[\[Plan]]` as text, and the writer escapes every `[`. It escapes a `(`
// after one too, so the brackets alone never make a Markdown link. Every other `_` and `~` in the text is escaped, so
// only the emphasis or strikethrough that holds the link could close one in a name. The rules stand in for parsing the
// text again, which took seconds in a note with a thousand links.
export function unescapeWikiLinks(text: string, isInsideMark: boolean): string {
  return text.replace(ESCAPED_WIKI_LINK, (_escaped, name: string) => {
    const link = `[[${name}]]`.replace(NEEDLESS_ESCAPE, "");
    return isInsideMark ? link : link.replace(OPENING_ESCAPE, "");
  });
}
