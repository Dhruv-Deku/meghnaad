// Where the call is, for the console's progress strip: missed call, call, read-back, Megh Sabha, advice.
export const STAGES = ['Missed call', 'Call', 'Read-back', 'Megh Sabha', 'Advice'];

/** Index into STAGES, or -1 before the first missed call. */
export function consoleStage(phase, { confirmed = false, adviceDone = false } = {}) {
  if (adviceDone) return 4;
  if (confirmed) return 3;
  if (phase === 'readBack' || phase === 'whichPart') return 2;
  if (['open', 'routing', 'answer', 'asking', 'clarify', 'submitting', 'keypad', 'bye'].includes(phase)) return 1;
  if (phase === 'ringing') return 0;
  return -1;
}
