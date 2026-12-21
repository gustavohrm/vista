const LINE_BREAK = /\r\n|\r|\n/;

/**
 * How many lines a value takes in a wrapped cell: each of its lines, broken between words where the
 * next word would cross the cell's width, and inside a word wider than the whole line, as the
 * browser wraps a cell's text.
 *
 * @param options - The width the text has, and how wide a piece of text is, both in pixels.
 */
export function wrappedLineCount(value: string, options: { width: number; measure: (text: string) => number }): number {
  const { width, measure } = options;
  let count = 0;
  for (const line of value.split(LINE_BREAK)) {
    count++;
    let current = "";
    for (const word of line.split(" ")) {
      const candidate = current === "" ? word : `${current} ${word}`;
      if (measure(candidate) <= width) {
        current = candidate;
        continue;
      }
      if (current !== "") {
        count++;
      }
      // A word wider than the line breaks wherever it reaches the edge.
      current = "";
      for (const character of word) {
        if (current !== "" && measure(current + character) > width) {
          count++;
          current = "";
        }
        current += character;
      }
    }
  }
  return Math.max(count, 1);
}
