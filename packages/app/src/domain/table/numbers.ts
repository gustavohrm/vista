const POINT_NUMBER = /^-?\d+(?:\.\d+)?$/;
const POINT_OR_COMMA_NUMBER = /^-?\d+(?:[.,]\d+)?$/;

/** How a file writes its decimals: after `.` always, and after `,` too when its separator isn't a comma. */
export interface NumberReading {
  /** Whether `,` also starts a decimal part, as in a file whose separator is `;` or a tab. */
  decimalComma: boolean;
}

/** Whether a file whose fields are separated by `delimiter` may write a decimal part after `,`. */
export function readsDecimalComma(delimiter: string): boolean {
  return delimiter !== ",";
}

/**
 * Reads a cell as a number, as the CSV table spec's number rule has it: after its spaces are trimmed,
 * an optional `-`, digits, and an optional decimal part. Grouped digits such as `1,000`, a currency
 * sign, or a percent are not numbers, since their reading depends on a locale the file doesn't state.
 *
 * @returns The number, or null when the value isn't one.
 */
export function parseTableNumber(value: string, reading: NumberReading): number | null {
  const trimmed = value.trim();
  if (!(reading.decimalComma ? POINT_OR_COMMA_NUMBER : POINT_NUMBER).test(trimmed)) {
    return null;
  }
  return Number(trimmed.replace(",", "."));
}

/** How many digits a number written as `value` has after its decimal mark. */
export function decimalPlacesOf(value: string): number {
  const mark = value.trim().search(/[.,]/);
  return mark < 0 ? 0 : value.trim().length - mark - 1;
}
