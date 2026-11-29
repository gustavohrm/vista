/** Text with accents, and case unless it counts, taken out, and the way back to the original's offsets. */
export interface FoldedText {
  text: string;
  /**
   * The original span each folded code unit came from, or null when every code unit folded to
   * exactly one, so offsets are the same in both.
   */
  spans: { starts: Int32Array; ends: Int32Array } | null;
}

/** Text that folds by lowercasing alone, as most notes are. */
const ASCII = /^\p{ASCII}*$/u;
const MARKS = /\p{M}/gu;
const FINAL_SIGMA = /ς/g;
const folds = new Map<string, string>();
const caseKeepingFolds = new Map<string, string>();

/**
 * Takes accents out of a text, so `programacao` finds `Programação`, and lowercases it unless case
 * counts, as the workspace switcher matches names.
 *
 * @param text - The text to fold.
 * @param isMatchCase - Whether case counts, with the **Match case** toggle.
 * @returns The folded text and the way back to the original's offsets.
 */
export function foldText(text: string, isMatchCase: boolean): FoldedText {
  if (ASCII.test(text)) {
    return { text: isMatchCase ? text : text.toLowerCase(), spans: null };
  }
  const cache = isMatchCase ? caseKeepingFolds : folds;
  const parts: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  let isOneToOne = true;
  for (let index = 0; index < text.length;) {
    const codePoint = text.codePointAt(index)!;
    const character = String.fromCodePoint(codePoint);
    let folded = cache.get(character);
    if (folded === undefined) {
      folded = foldCharacter(character, isMatchCase);
      cache.set(character, folded);
    }
    const end = index + character.length;
    if (folded.length !== character.length) {
      isOneToOne = false;
    }
    if (folded === "" && ends.length > 0) {
      // A lone accent belongs to the letter before it, so a match ending at that letter takes it too.
      ends[ends.length - 1] = end;
    }
    parts.push(folded);
    for (let unit = 0; unit < folded.length; unit += 1) {
      starts.push(index);
      ends.push(end);
    }
    index = end;
  }
  const folded = parts.join("");
  return { text: folded, spans: isOneToOne ? null : { starts: Int32Array.from(starts), ends: Int32Array.from(ends) } };
}

/** Folds a query's word or phrase as the text it's searched in is folded. */
export function foldNeedle(text: string, isMatchCase: boolean): string {
  return foldText(text, isMatchCase).text;
}

/** The original span of a folded span. */
export function originalSpan(folded: FoldedText, from: number, to: number): { from: number; to: number } {
  if (folded.spans === null) {
    return { from, to };
  }
  return { from: folded.spans.starts[from]!, to: folded.spans.ends[to - 1]! };
}

function foldCharacter(character: string, isMatchCase: boolean): string {
  // A final sigma is the sigma a capital lowercases to, as lowercasing a whole word gives.
  const cased = isMatchCase ? character : character.toLowerCase().replace(FINAL_SIGMA, "σ");
  // Composing again after the accents are out keeps a Hangul syllable one character, not its letters.
  return cased.normalize("NFD").replace(MARKS, "").normalize("NFC");
}
