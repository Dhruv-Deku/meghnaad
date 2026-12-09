// The finale's live features: reports from real phones, Beat the Sabha, raining now and the seed cost.
// No bundled mocks here: these only make sense against the live server, and errors say what went wrong.

async function req(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

/** A random id for this phone, kept in its browser: one vote per phone, a report limit per phone. */
export function deviceId() {
  const fresh = () => `p-${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`;
  try {
    let id = localStorage.getItem('meghnaad-device');
    if (!id) { id = fresh(); localStorage.setItem('meghnaad-device', id); }
    return id;
  } catch {
    return fresh();
  }
}

export const getVote = () => req('/api/vote');
export const openVote = () => req('/api/vote/open', { method: 'POST' });
export const revealVote = () => req('/api/vote/reveal', { method: 'POST' });
export const closeVote = () => req('/api/vote/close', { method: 'POST' });
export const castVote = (roundId, choice) => req('/api/vote', { method: 'POST', body: { roundId, choice, voter: deviceId() } });

export const getRainingNow = () => req('/api/raining-now');
export const getSeedCost = () => req('/api/seed-cost');
export const getRealReports = (days = 7) => req(`/api/reports/real?days=${days}`);

/** A rain report from a real phone. source: 'field' (a farmer) or 'judge' (someone in the hall). */
export const sendPhoneReport = ({ text, lang, place, source }) =>
  req('/api/report', { method: 'POST', body: { text, lang, place, source, device: deviceId() } });

/** Listen to one kind of server event ('vote', 'report'). Returns the unsubscribe function. */
export function onServerEvent(name, fn) {
  if (typeof EventSource === 'undefined') return () => {};
  const es = new EventSource('/api/events');
  es.addEventListener(name, (e) => {
    try { fn(JSON.parse(e.data)); } catch { /* ignore a malformed event */ }
  });
  return () => es.close();
}

/** The crop doctor: a photo (base64 JPEG) and the farmer's words -> { problem, confidence, signs, steps, answer, sources }. */
export const postPhoto = ({ image, words, lang, place }) =>
  req('/api/photo', { method: 'POST', body: { image, mime: 'image/jpeg', words, lang, place } });

/** A phone photo shrunk to at most 1024 px on its long side, as base64 JPEG: a few hundred KB on a farmer's data plan. */
export function shrinkPhoto(file, max = 1024) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file is not a photo this phone can open.')); };
    img.src = url;
  });
}
