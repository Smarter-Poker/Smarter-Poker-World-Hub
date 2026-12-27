#!/usr/bin/env python3
"""
Record the English narration of the twenty Course 2 demonstration videos.

    python3 scripts/academy-video/narrateCourse2Demos.py [slug ...]

Every cue is spoken from its English caption text exactly as written in
scripts/academy-video/course2DemoScripts.mjs, so the captions and the
transcript are the words of the narration. The voice is the open Kokoro-82M
text-to-speech model (Apache-2.0), voice af_heart, 24 kHz, at the pinned
model revision below. Kokoro's misaki front end reads figures the way a
person would ("1/2" as "one two", "5%" as "five percent", "-9.3" as "minus
nine point three").

Output:
  * one 24 kHz mono WAV per cue in .cache/course2-narration/<slug>/<n>.wav
    (outside public/, never deployed), which renderCourse2Demos.mjs mixes
    onto the video at each cue's start;
  * scripts/academy-video/course2DemoNarration.json, the spoken length of
    every cue. course2DemoScripts.mjs reads it so a frame always holds at
    least as long as its narration, and the caption cue covers the speech.

After running this, run `node scripts/academy-video/renderCourse2Demos.mjs`.

Setup (Kokoro needs Python 3.10 to 3.12):
    uv venv -p python3.12 /tmp/ttsenv
    uv pip install -p /tmp/ttsenv/bin/python \\
      --index-url https://download.pytorch.org/whl/cpu \\
      --extra-index-url https://pypi.org/simple --index-strategy unsafe-best-match \\
      torch==2.7.1 kokoro==0.9.4 soundfile
    VIRTUAL_ENV=/tmp/ttsenv /tmp/ttsenv/bin/python scripts/academy-video/narrateCourse2Demos.py
"""

import json
import os
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CACHE = os.path.join(ROOT, '.cache', 'course2-narration')
TIMINGS = os.path.join(ROOT, 'scripts', 'academy-video', 'course2DemoNarration.json')

REPO_ID = 'hexgrad/Kokoro-82M'
REVISION = 'f3ff3571791e39611d31c381e3a41a3af07b4987'
VOICE = 'af_heart'
SPEED = 1.0
SAMPLE_RATE = 24000


def demo_cues():
    """English cue text of every demonstration, read from the frame scripts."""
    code = (
        "import('./scripts/academy-video/course2DemoScripts.mjs').then(({ COURSE2_DEMO_SCRIPTS }) => "
        "process.stdout.write(JSON.stringify(Object.fromEntries(Object.entries(COURSE2_DEMO_SCRIPTS)"
        ".map(([slug, frames]) => [slug, frames.map((frame) => frame.cue.en)])))))"
    )
    out = subprocess.run(['node', '-e', code], cwd=ROOT, check=True, capture_output=True, text=True)
    return json.loads(out.stdout)


def main(only):
    import numpy as np
    import soundfile as sf
    from huggingface_hub import hf_hub_download
    from kokoro import KModel, KPipeline

    config = hf_hub_download(REPO_ID, 'config.json', revision=REVISION)
    weights = hf_hub_download(REPO_ID, 'kokoro-v1_0.pth', revision=REVISION)
    voice = hf_hub_download(REPO_ID, f'voices/{VOICE}.pt', revision=REVISION)
    model = KModel(repo_id=REPO_ID, config=config, model=weights).eval()
    pipeline = KPipeline(lang_code='a', repo_id=REPO_ID, model=model)

    timings = {}
    if os.path.exists(TIMINGS):
        with open(TIMINGS) as fh:
            timings = json.load(fh).get('cues', {})

    for slug, cues in demo_cues().items():
        if only and slug not in only:
            continue
        folder = os.path.join(CACHE, slug)
        os.makedirs(folder, exist_ok=True)
        lengths = []
        for index, text in enumerate(cues):
            parts = [result.audio.numpy() for result in pipeline(text, voice=voice, speed=SPEED, split_pattern=None)
                     if result.audio is not None]
            if not parts:
                raise SystemExit(f'{slug} cue {index + 1}: no audio')
            audio = np.concatenate(parts)
            # Trim leading and trailing near-silence so the cue length is the speech.
            loud = np.nonzero(np.abs(audio) > 0.01)[0]
            audio = audio[max(0, loud[0] - 240): min(len(audio), loud[-1] + 480)]
            sf.write(os.path.join(folder, f'{index + 1}.wav'), audio, SAMPLE_RATE, subtype='PCM_16')
            lengths.append(round(len(audio) / SAMPLE_RATE, 3))
        timings[slug] = lengths
        print(slug, lengths)

    with open(TIMINGS, 'w') as fh:
        json.dump({
            'model': f'{REPO_ID}@{REVISION}',
            'voice': VOICE,
            'speed': SPEED,
            'sampleRate': SAMPLE_RATE,
            'cues': {slug: timings[slug] for slug in sorted(timings)},
        }, fh, indent=2)
        fh.write('\n')


if __name__ == '__main__':
    main(set(sys.argv[1:]))
