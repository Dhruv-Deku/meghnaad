// Where the conversation is, for the console's progress strip: message, chat, read-back, Megh Sabha, advice.
export const STAGES = ['Message', 'Chat', 'Read-back', 'Megh Sabha', 'Advice'];

/** Index into STAGES, or -1 before the first missed call. */
export function consoleStage(phase, { confirmed = false, adviceDone = false } = {}) {
  if (adviceDone) return 4;
  if (confirmed) return 3;
  if (phase === 'readBack' || phase === 'whichPart') return 2;
  if (['open', 'routing', 'answer', 'asking', 'clarify', 'submitting', 'bye'].includes(phase)) return 1;
  if (phase === 'ringing') return 0;
  return -1;
}
