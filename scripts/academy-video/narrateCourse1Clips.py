#!/usr/bin/env python3
"""
Record the English narration of the re-made Course 1 clips.

    python3 scripts/academy-video/narrateCourse1Clips.py [--changed] [slug ...]

Every cue is spoken from its caption text exactly as written in
scripts/academy-video/course1ClipScripts.mjs, so captions, transcript and
voice are the same words. The voice is the open Kokoro-82M text-to-speech
model (Apache-2.0), voice af_heart, at the revision pinned in
course1ClipTimeline.mjs (CLIP_VOICE), the same model and revision as the
Academy reader voice (src/lib/academy/narrationScript.mjs).

  --changed   record only clips whose script hash differs from the one in
              course1ClipNarration.json (or that have no recording yet).

Output:
  * one 24 kHz mono WAV per cue in .cache/course1-narration/<slug>/<n>.wav
    (outside public/, never deployed), mixed onto the video by
    renderCourse1Clips.mjs at each cue's caption start;
  * scripts/academy-video/course1ClipNarration.json: for every clip the
    script hash it was recorded from and the spoken length of every cue,
    which sets the caption timing and the clip length.

Setup: Python 3.12 and
    pip install -r scripts/academy-voice/requirements.txt --extra-index-url https://download.pytorch.org/whl/cpu
(.github/workflows/academy-course1-clips.yml does this on a GitHub runner;
huggingface.co must be reachable to fetch the pinned model once.)
"""

import json
import os
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CACHE = os.path.join(ROOT, '.cache', 'course1-narration')
TIMINGS = os.path.join(ROOT, 'scripts', 'academy-video', 'course1ClipNarration.json')


def clip_plan():
    """Voice settings and, per clip, its cue texts and script hash, from the Node modules."""
    code = (
        "Promise.all([import('./scripts/academy-video/course1ClipScripts.mjs'), import('./scripts/academy-video/course1ClipTimeline.mjs')])"
        ".then(([s, t]) => process.stdout.write(JSON.stringify({ voice: t.CLIP_VOICE, clips: Object.fromEntries("
        "Object.entries(s.COURSE1_CLIP_SCRIPTS).map(([slug, script]) => [slug, { hash: t.scriptHash(script), cues: s.clipCues(script) }])) })))"
    )
    out = subprocess.run(['node', '-e', code], cwd=ROOT, check=True, capture_output=True, text=True)
    return json.loads(out.stdout)


def load_timings():
    if os.path.exists(TIMINGS):
        with open(TIMINGS, encoding='utf-8') as fh:
            return json.load(fh)
    return {'clips': {}}


def main(argv):
    changed_only = '--changed' in argv
    only = {a for a in argv if not a.startswith('--')}
    plan = clip_plan()
    voice = plan['voice']
    timings = load_timings()
    recorded = timings.get('clips', {})

    todo = []
    for slug, clip in plan['clips'].items():
        if only and slug not in only:
            continue
        if changed_only and recorded.get(slug, {}).get('hash') == clip['hash'] and all(
                os.path.exists(os.path.join(CACHE, slug, '%d.wav' % (i + 1))) for i in range(len(clip['cues']))):
            continue
        todo.append(slug)
    if not todo:
        print('no clip needs a new recording')
        return

    import numpy as np
    import soundfile as sf
    import torch
    from huggingface_hub import snapshot_download
    from kokoro import KModel, KPipeline

    model_dir = snapshot_download(voice['model'], revision=voice['revision'],
                                  allow_patterns=['config.json', 'kokoro-v1_0.pth', 'voices/%s.pt' % voice['voice']])
    model = KModel(repo_id=voice['model'], config=os.path.join(model_dir, 'config.json'),
                   model=os.path.join(model_dir, 'kokoro-v1_0.pth')).eval()
    pipeline = KPipeline(lang_code='a', repo_id=voice['model'], model=model)
    voice_pack = pipeline.load_voice(os.path.join(model_dir, 'voices', voice['voice'] + '.pt'))
    rate = int(voice['sampleRate'])

    for slug in todo:
        clip = plan['clips'][slug]
        folder = os.path.join(CACHE, slug)
        os.makedirs(folder, exist_ok=True)
        lengths = []
        for index, text in enumerate(clip['cues']):
            with torch.inference_mode():
                parts = [r.audio.numpy() for r in pipeline(text, voice=voice_pack, speed=float(voice['speed']), split_pattern=None)
                         if r.audio is not None]
            if not parts:
                raise SystemExit('%s cue %d: Kokoro produced no audio' % (slug, index + 1))
            audio = np.concatenate(parts).astype(np.float32)
            # Trim leading and trailing near-silence so the cue length is the speech.
            loud = np.nonzero(np.abs(audio) > 0.01)[0]
            if not loud.size:
                raise SystemExit('%s cue %d: the recording is silent' % (slug, index + 1))
            audio = audio[max(0, loud[0] - 240): min(len(audio), loud[-1] + 480)]
            sf.write(os.path.join(folder, '%d.wav' % (index + 1)), audio, rate, subtype='PCM_16')
            lengths.append(round(len(audio) / rate, 3))
        recorded[slug] = {'hash': clip['hash'], 'cues': lengths}
        print(slug, lengths, flush=True)

    with open(TIMINGS, 'w', encoding='utf-8') as fh:
        json.dump({
            'model': '%s@%s' % (voice['model'], voice['revision']),
            'voice': voice['voice'],
            'speed': voice['speed'],
            'sampleRate': voice['sampleRate'],
            'clips': {slug: recorded[slug] for slug in sorted(recorded) if slug in plan['clips']},
        }, fh, indent=2)
        fh.write('\n')


if __name__ == '__main__':
    main(sys.argv[1:])
