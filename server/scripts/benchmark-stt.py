"""Speech-recognition accuracy on Google FLEURS test recordings (CC-BY 4.0, raw/fleurs, gitignored):
the N shortest clips per language are sent to Sarvam speech-to-text and compared with the human
transcript. Reports word error rate (WER) and character error rate (CER, fairer for Indic scripts).

  python server/scripts/benchmark-stt.py --dry-run          # shows clips, audio minutes and cost; spends nothing
  python server/scripts/benchmark-stt.py --n 20             # runs it (needs SARVAM_API_KEY in .env)

Output: server/data/cache/stt-benchmark.json
"""
import argparse, io, json, os, tarfile, time, unicodedata, urllib.request, uuid, wave

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
FLEURS = os.path.join(ROOT, 'raw', 'fleurs')
OUT = os.path.join(ROOT, 'server', 'data', 'cache', 'stt-benchmark.json')
LANGS = {'hi_in': 'hi-IN', 'gu_in': 'gu-IN', 'mr_in': 'mr-IN', 'te_in': 'te-IN', 'kn_in': 'kn-IN'}
RUPEES_PER_MIN = 0.49          # Sarvam pay-as-you-go speech-to-text price (sarvam.ai/api-pricing, Nov 2026)


def env_key():
    for line in open(os.path.join(ROOT, '.env'), encoding='utf-8'):
        if line.startswith('SARVAM_API_KEY='):
            return line.split('=', 1)[1].strip()
    return None


def norm(s):
    s = unicodedata.normalize('NFC', s.lower())
    return ''.join(c if c.isalnum() or c.isspace() else ' ' for c in s).split()


def edit_distance(a, b):
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        cur = [i]
        for j, y in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x != y)))
        prev = cur
    return prev[-1]


def pick_clips(lang, n):
    rows = [l.rstrip('\n').split('\t') for l in open(os.path.join(FLEURS, f'{lang}-test.tsv'), encoding='utf-8')]
    rows = [r for r in rows if len(r) > 5 and r[5].isdigit()]
    rows.sort(key=lambda r: int(r[5]))                      # shortest first: cheapest, and like short farmer answers
    seen, out = set(), []
    for r in rows:
        if r[0] in seen:
            continue                                        # one recording per sentence
        seen.add(r[0])
        out.append({'file': r[1], 'ref': r[3] or r[2], 'seconds': int(r[5]) / 16000})
        if len(out) == n:
            break
    return out


def sarvam(wav_bytes, lang, key, model):
    boundary = uuid.uuid4().hex
    parts = []
    for name, value in (('model', model), ('language_code', lang)):
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode())
    parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="clip.wav"\r\nContent-Type: audio/wav\r\n\r\n'.encode() + wav_bytes + b'\r\n')
    parts.append(f'--{boundary}--\r\n'.encode())
    req = urllib.request.Request('https://api.sarvam.ai/speech-to-text', data=b''.join(parts), method='POST',
                                 headers={'api-subscription-key': key, 'Content-Type': f'multipart/form-data; boundary={boundary}'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r).get('transcript', '')


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--n', type=int, default=20)
    ap.add_argument('--model', default='saaras:v4')
    ap.add_argument('--dry-run', action='store_true')
    args = ap.parse_args()

    plan = {lang: pick_clips(lang, args.n) for lang in LANGS}
    minutes = sum(c['seconds'] for clips in plan.values() for c in clips) / 60
    print(f'{sum(len(c) for c in plan.values())} clips, {minutes:.1f} min of audio, about Rs {minutes * RUPEES_PER_MIN:.1f} of Sarvam credit')
    if args.dry_run:
        for lang, clips in plan.items():
            print(f'  {lang}: {len(clips)} clips, {sum(c["seconds"] for c in clips):.0f} s')
        raise SystemExit

    key = env_key()
    if not key:
        raise SystemExit('SARVAM_API_KEY not set in .env')
    results = {}
    for lang, clips in plan.items():
        with tarfile.open(os.path.join(FLEURS, f'{lang}-test.tar.gz')) as tar:
            members = {os.path.basename(m.name): m for m in tar.getmembers()}
            words = wrong_w = chars = wrong_c = 0
            samples = []
            for c in clips:
                wav = tar.extractfile(members[c['file']]).read()
                try:
                    hyp = sarvam(wav, LANGS[lang], key, args.model)
                except Exception as e:
                    print(f'  {lang} {c["file"]}: {e}'); continue
                r, h = norm(c['ref']), norm(hyp)
                words += len(r); wrong_w += edit_distance(r, h)
                rc, hc = ''.join(r), ''.join(h)
                chars += len(rc); wrong_c += edit_distance(rc, hc)
                if len(samples) < 3:
                    samples.append({'reference': c['ref'], 'heard': hyp})
                time.sleep(0.3)
        results[lang] = {'clips': len(clips), 'werPct': round(100 * wrong_w / max(words, 1), 1),
                         'cerPct': round(100 * wrong_c / max(chars, 1), 1), 'samples': samples}
        print(f'  {LANGS[lang]}: WER {results[lang]["werPct"]}%  CER {results[lang]["cerPct"]}%', flush=True)
    json.dump({'source': 'Google FLEURS test set (CC-BY 4.0), shortest clips per language', 'model': args.model,
               'date': time.strftime('%Y-%m-%d'), 'audioMinutes': round(minutes, 1), 'languages': results},
              open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('saved stt-benchmark.json')
