import { describe, it, expect, vi } from 'vitest';
import { notifyError, onNotify } from './notify.js';

describe('notifyError', () => {
  it('reaches every listener with the text and the retry, until they unsubscribe', () => {
    const fn = vi.fn();
    const off = onNotify(fn);
    const retry = () => {};
    notifyError('The server did not answer', retry);
    expect(fn).toHaveBeenCalledWith({ text: 'The server did not answer', retry });
    off();
    notifyError('again');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
