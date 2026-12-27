#!/usr/bin/env python3
"""
Record the narration of the three product demo videos.

    python3 scripts/product-video/narrate.py [slug ...]
    node scripts/product-video/render.mjs --sound [slug ...]

Same voice as the Academy: Kokoro-82M, af_heart, at the revision pinned in
scripts/academy-video/narrateCourse2Demos.py, whose header has the one-time
setup. Needs huggingface.co, or an already filled Hugging Face cache.
Writes .cache/product-narration/<slug>/<scene>.wav (never deployed).
"""

import json
import os
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'scripts', 'academy-video'))
from narrateCourse2Demos import REPO_ID, REVISION, SAMPLE_RATE, SPEED, VOICE  # noqa: E402


def scenes():
    code = ("import('./scripts/product-video/storyboards.mjs').then(({ STORYBOARDS }) => process.stdout.write(JSON.stringify("
            "Object.fromEntries(Object.entries(STORYBOARDS).map(([slug, b]) => [slug, b.scenes.map((s) => s.say)])))))")
    return json.loads(subprocess.run(['node', '-e', code], cwd=ROOT, check=True, capture_output=True, text=True).stdout)


def spoken(text):
    """The voice stops at the dot in our name, so it is said as two words."""
    return text.replace('Smarter.Poker', 'Smarter Poker')


def main(only):
    import numpy as np
    import soundfile as sf
    from huggingface_hub import hf_hub_download
    from kokoro import KModel, KPipeline

    config, weights, voice = (hf_hub_download(REPO_ID, name, revision=REVISION)
                              for name in ('config.json', 'kokoro-v1_0.pth', f'voices/{VOICE}.pt'))
    pipeline = KPipeline(lang_code='a', repo_id=REPO_ID, model=KModel(repo_id=REPO_ID, config=config, model=weights).eval())
    for slug, lines in scenes().items():
        if only and slug not in only:
            continue
        folder = os.path.join(ROOT, '.cache', 'product-narration', slug)
        os.makedirs(folder, exist_ok=True)
        for number, text in enumerate(lines, 1):
            audio = np.concatenate([r.audio.numpy() for r in pipeline(spoken(text), voice=voice, speed=SPEED, split_pattern=None) if r.audio is not None])
            loud = np.nonzero(np.abs(audio) > 0.01)[0]
            audio = audio[max(0, loud[0] - 240): loud[-1] + 480]
            sf.write(os.path.join(folder, f'{number}.wav'), audio, SAMPLE_RATE, subtype='PCM_16')
            print(slug, number, round(len(audio) / SAMPLE_RATE, 2))


if __name__ == '__main__':
    main(set(sys.argv[1:]))
