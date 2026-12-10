#!/usr/bin/env python3
"""
Record the Academy reader narration with the same voice as the Course 2
demonstrations, so every page is read by a natural voice instead of the
device's speech voice.

    node scripts/academy-video/exportReaderNarration.mjs
    python3 scripts/academy-video/narrateReaderPages.py [en|es ...]

Input: .cache/reader-narration/segments.json, every text the reader speaks
(scripts/academy-video/readerNarrationSegments.mjs), already turned into
spoken words (src/lib/academy/readerNarrationSpeech.mjs).

Output:
  * public/academy/narration/<lang>/<hash>.m4a, one AAC file per text, named
    by narrationHash(text), so a recording is used only while the page still
    says exactly what was recorded;
  * public/academy/narration/manifest.json, the hashes that have a recording.
    The reader plays a lesson from recordings when every piece it is about to
    say has one, and otherwise reads it with the best device voice.

Recordings whose text is no longer spoken anywhere are deleted, so an edited
page never keeps an old recording.

The voice is the open Kokoro-82M text-to-speech model (Apache-2.0) at the
pinned revision below: af_heart for English, ef_dora for Spanish, 24 kHz,
normal speed. Spanish uses Kokoro's espeak-ng front end, so espeak-ng must be
installed. ffmpeg encodes each file as 48 kbit/s mono AAC.

Setup (Kokoro needs Python 3.10 to 3.12, and Hugging Face to be reachable):
    uv venv -p python3.12 /tmp/ttsenv
    uv pip install -p /tmp/ttsenv/bin/python \\
      --index-url https://download.pytorch.org/whl/cpu \\
      --extra-index-url https://pypi.org/simple --index-strategy unsafe-best-match \\
      torch kokoro==0.9.4 soundfile
    VIRTUAL_ENV=/tmp/ttsenv /tmp/ttsenv/bin/python scripts/academy-video/narrateReaderPages.py

Then run `node --test __tests__/academy-reader-narration.test.mjs`.
"""

import json
import os
import subprocess
import sys
import tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SEGMENTS = os.path.join(ROOT, '.cache', 'reader-narration', 'segments.json')
OUT = os.path.join(ROOT, 'public', 'academy', 'narration')
MANIFEST = os.path.join(OUT, 'manifest.json')

REPO_ID = 'hexgrad/Kokoro-82M'
REVISION = 'f3ff3571791e39611d31c381e3a41a3af07b4987'
VOICES = {'en': ('a', 'af_heart'), 'es': ('e', 'ef_dora')}
SPEED = 1.0
SAMPLE_RATE = 24000


def main(only):
    import numpy as np
    import soundfile as sf
    from huggingface_hub import hf_hub_download
    from kokoro import KModel, KPipeline

    if not os.path.exists(SEGMENTS):
        raise SystemExit('Run node scripts/academy-video/exportReaderNarration.mjs first.')
    with open(SEGMENTS) as fh:
        segments = json.load(fh)

    config = hf_hub_download(REPO_ID, 'config.json', revision=REVISION)
    weights = hf_hub_download(REPO_ID, 'kokoro-v1_0.pth', revision=REVISION)
    model = KModel(repo_id=REPO_ID, config=config, model=weights).eval()

    manifest = {'ext': 'm4a', 'voices': {}, 'en': [], 'es': []}
    for lang, (lang_code, voice_name) in VOICES.items():
        folder = os.path.join(OUT, lang)
        os.makedirs(folder, exist_ok=True)
        wanted = {item['hash']: item['text'] for item in segments if item['lang'] == lang}
        manifest['voices'][lang] = f'Kokoro-82M {voice_name}'
        if not only or lang in only:
            voice = hf_hub_download(REPO_ID, f'voices/{voice_name}.pt', revision=REVISION)
            pipeline = KPipeline(lang_code=lang_code, repo_id=REPO_ID, model=model)
            todo = [h for h in sorted(wanted) if not os.path.exists(os.path.join(folder, f'{h}.m4a'))]
            for count, digest in enumerate(todo, 1):
                parts = [result.audio.numpy() for result in pipeline(wanted[digest], voice=voice, speed=SPEED)
                         if result.audio is not None]
                if not parts:
                    raise SystemExit(f'{lang} {digest}: no audio')
                audio = np.concatenate(parts)
                loud = np.nonzero(np.abs(audio) > 0.01)[0]
                audio = audio[max(0, loud[0] - 240): min(len(audio), loud[-1] + 2400)]
                with tempfile.NamedTemporaryFile(suffix='.wav') as wav:
                    sf.write(wav.name, audio, SAMPLE_RATE, subtype='PCM_16')
                    subprocess.run([
                        'ffmpeg', '-v', 'error', '-y', '-i', wav.name, '-ac', '1', '-c:a', 'aac', '-b:a', '48k',
                        '-movflags', '+faststart', os.path.join(folder, f'{digest}.m4a'),
                    ], check=True)
                if count % 50 == 0 or count == len(todo):
                    print(f'{lang}: {count} of {len(todo)} recorded')
        # Remove recordings of text the reader no longer speaks.
        for name in os.listdir(folder):
            if name.endswith('.m4a') and name[:-4] not in wanted:
                os.remove(os.path.join(folder, name))
        manifest[lang] = sorted(name[:-4] for name in os.listdir(folder) if name.endswith('.m4a'))

    with open(MANIFEST, 'w') as fh:
        json.dump(manifest, fh, indent=2)
        fh.write('\n')
    print({lang: len(manifest[lang]) for lang in VOICES})


if __name__ == '__main__':
    main(set(sys.argv[1:]))
