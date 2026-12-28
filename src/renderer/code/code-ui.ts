/**
 * The Code panel (#71) goes here: fill #code and unhide it, and app.css drops Notes to the bottom row. Its styles are
 * code.css.
 */
export function wireCode() {
  return {
    /** Scene page `file` is on screen at its own time `sceneTime`; called on every draw. */
    at(_file: string, _sceneTime: number) {},
  }
}
