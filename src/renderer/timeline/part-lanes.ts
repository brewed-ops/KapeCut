/**
 * The Part Lanes (#72) go here: rows in #part-lanes, between the Scene strips and the Audio lanes. A row with
 * data-lane="<name>" gets its label at the Timeline's left from timeline-ui.ts. Their styles are part-lanes.css.
 */
export function wirePartLanes() {
  return {
    /** The Timeline is laid out: Project time t is t * px from the track's left, up to `duration`. */
    layout(_px: number, _duration: number) {},
    /** Project time t is on screen; called on every draw. */
    at(_t: number) {},
  }
}
