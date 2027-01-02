/** A text's width in pixels, in the cells' font. */
export type MeasureText = (text: string) => number;

/** About how wide a character of the cells' 13px font is, where nothing can measure text, such as jsdom. */
const APPROXIMATE_CHARACTER_WIDTH_PX = 7;

/** Measures by counting characters, where no canvas can measure text. */
export const approximateMeasure: MeasureText = (text) => text.length * APPROXIMATE_CHARACTER_WIDTH_PX;

/**
 * Measures text in a font with an offscreen canvas, which draws nothing, or by counting characters
 * where there is none.
 *
 * @param font - A CSS font, such as the grid's computed one.
 */
export function createTextMeasure(font: string): MeasureText {
  if (typeof OffscreenCanvas === "undefined") {
    return approximateMeasure;
  }
  const context = new OffscreenCanvas(1, 1).getContext("2d");
  if (!context) {
    return approximateMeasure;
  }
  context.font = font;
  const widths = new Map<string, number>();
  return (text) => {
    let width = widths.get(text);
    if (width === undefined) {
      width = context.measureText(text).width;
      // Words repeat across a column, so their widths are kept, up to a bound.
      if (widths.size > 10_000) {
        widths.clear();
      }
      widths.set(text, width);
    }
    return width;
  };
}
