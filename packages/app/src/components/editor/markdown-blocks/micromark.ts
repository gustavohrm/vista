/*
 * The slice of micromark's tokenizer API the constructs here use. micromark's own types live in a
 * package this one doesn't depend on, and remark-math hands its constructs over untyped.
 */

/** A character code, or null at the end of the input. Line endings and tabs are negative. */
export type Code = number | null;

export type State = (code: Code) => State | undefined;

export interface Effects {
  enter: (type: string) => unknown;
  exit: (type: string) => unknown;
  consume: (code: Code) => void;
  check: (construct: Construct, ok: State, nok: State) => State;
}

export interface TokenizeContext {
  /** The code before the one the construct starts at. */
  previous: Code;
}

export interface Construct {
  name?: string;
  partial?: boolean;
  concrete?: boolean;
  tokenize: (this: TokenizeContext, effects: Effects, ok: State, nok: State) => State;
}

export interface SyntaxExtension {
  flow?: Record<number, Construct>;
  text?: Record<number, Construct>;
}

export const DOLLAR = 36;
export const BACKSLASH = 92;

/** A line ending: carriage return, line feed, or both. */
export function isLineEnding(code: Code): boolean {
  return code !== null && code < -2;
}

/** A space or a tab, as micromark codes them. */
export function isSpace(code: Code): boolean {
  return code === -2 || code === -1 || code === 32;
}

export function isDigit(code: Code): boolean {
  return code !== null && code >= 48 && code <= 57;
}
