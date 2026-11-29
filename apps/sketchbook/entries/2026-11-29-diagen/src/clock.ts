// Live mode's fixed timestep. A frame's real time goes into an accumulator,
// and the simulation runs in whole ticks of TICK seconds, so tick N is the
// same however fast the screen draws. A frame runs at most MAX_TICKS_PER_FRAME
// ticks; past that the leftover time is dropped, so a slow machine (or a tab
// coming back from the background) runs in slow motion instead of spiralling.

/** One tick, in seconds. */
export const TICK = 1 / 60;

export const MAX_TICKS_PER_FRAME = 4;

/**
 * How many ticks to run for a frame that took `frame` seconds, given `carry`
 * seconds left over from the last one. Returns the ticks and the new carry.
 */
export function ticksFor(carry: number, frame: number): { ticks: number; carry: number } {
  const total = carry + Math.max(0, frame);
  // The epsilon stops a frame of exactly one tick rounding down to none.
  const due = Math.floor(total / TICK + 1e-9);
  if (due > MAX_TICKS_PER_FRAME) return { ticks: MAX_TICKS_PER_FRAME, carry: 0 };
  return { ticks: due, carry: Math.max(0, total - due * TICK) };
}
