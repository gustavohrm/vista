/**
 * Puts a line break at a field's cursor, replacing any selected text, as `Alt+Enter` does in a
 * table's cell.
 *
 * @returns The field's new value.
 */
export function insertLineBreak(field: HTMLTextAreaElement): string {
  field.setRangeText("\n", field.selectionStart, field.selectionEnd, "end");
  return field.value;
}
