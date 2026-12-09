// Stage mode's input. Wispr Flow types whatever the presenter says into the focused field, so this field
// keeps the focus, and runs the words as a command once they stop arriving. No hands needed after setup.
import { useEffect, useRef, useState } from 'react';
import { stageCommand } from './stage.js';
import { isTypingTarget } from './shortcuts.js';

const SETTLE_MS = 900;

export default function StageBar({ onCommand }) {
  const [text, setText] = useState('');
  const [last, setLast] = useState(null);
  const input = useRef(null);

  // Take the focus back whenever it leaves, unless the presenter moved to another text field on purpose.
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    let t;
    const keep = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const a = document.activeElement;
        if (a === input.current || (a && isTypingTarget(a))) return;
        input.current?.focus({ preventScroll: true });
      }, 250);
    };
    window.addEventListener('focusout', keep);
    window.addEventListener('click', keep);
    return () => { clearTimeout(t); window.removeEventListener('focusout', keep); window.removeEventListener('click', keep); };
  }, []);

  const run = (said) => {
    if (!said.trim()) return;
    setText('');
    const action = stageCommand(said);
    setLast({ said: said.trim(), ok: Boolean(action) });
    if (action) onCommand(action);
  };

  // Wispr Flow pastes the words in one go; run them when nothing new has arrived for a moment.
  useEffect(() => {
    if (!text.trim()) return undefined;
    const t = setTimeout(() => run(text), SETTLE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  return (
    <form className="stagebar" onSubmit={(e) => { e.preventDefault(); run(text); }}>
      <span className="stagebar-dot" aria-hidden="true" />
      <label className="sr-only" htmlFor="stage-in">Stage command</label>
      <input id="stage-in" ref={input} value={text} onChange={(e) => setText(e.target.value)} placeholder="Stage mode: speak a command" autoComplete="off" spellCheck={false} />
      {last && <span className={`stagebar-last${last.ok ? '' : ' is-miss'}`} role="status">{last.ok ? '✓' : 'Not a command:'} {last.said}</span>}
    </form>
  );
}
