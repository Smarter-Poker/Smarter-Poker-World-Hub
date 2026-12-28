#!/usr/bin/env python3
"""Render Poker Academy narration with Kokoro and encode it for the reader.

Reads JSON lines { "hash", "lang", "text" } (written by planNarration.mjs or
exportNarrationManifest.mjs --jobs) and writes <out>/<lang>/<hash>.m4a:
AAC-LC, mono, 48 kHz, 48 kbps, faststart, loudness normalised to about
-16 LUFS, with 0.25 s of silence at the start and the end.

The model is pinned: the Hugging Face snapshot of VOICE.model at
VOICE.revision (voice.json, written from src/lib/academy/narrationScript.mjs),
English with KPipeline lang_code 'a' and the VOICE.en voice, Spanish with
lang_code 'e' and the VOICE.es voice. Text is split into sentences and the
sentences are joined with short natural pauses.

Each worker process runs torch on one thread, which renders faster per core
than one process on many threads; --workers defaults to the CPU count.

Hosted runners differ in speed by up to 2.4 times (measured 2.2 to 5.2 times
real time on four vCPUs), so with --help-shards the job keeps going after its
own shard: it takes the other shards' recordings from their short end and
renders each one the public bucket (--base) still lacks. uploadNarration.mjs
--watch uploads every file as soon as it is written, so a fast runner never
repeats a file a slow one has published. A file rendered twice is identical
and is uploaded once.

  python scripts/academy-voice/renderNarration.py --jobs jobs.jsonl --voice voice.json --out out [--workers 4] [--limit 6]
      [--help-shards plan-dir --base https://.../academy-voice]
"""
import argparse
import json
import multiprocessing as mp
import os
import re
import subprocess
import sys
import tempfile
import time

SAMPLE_RATE = 24000
EDGE_SILENCE_S = 0.25
# Seconds of silence after a sentence, by its last mark. VOICE.pauses in
# narrationScript.mjs (voice.json) sets them, and they are part of every
# file's hash; these values apply only to an older voice.json without them.
PAUSE_AFTER = {'.': 0.32, '?': 0.36, '!': 0.32, ':': 0.24, ';': 0.2, ',': 0.18}
TARGET_LUFS = -16.0
# Sentences end at . ? ! : ; followed by a space and the next sentence.
SENTENCE_END = re.compile(r'(?<=[.?!:;])\s+(?=[\"¿¡A-Za-zÁÉÍÓÚÑáéíóúñ])')
MAX_SENTENCE_CHARS = 380

_state = {}


def split_sentences(text):
    """Sentences in reading order; a very long one is split at commas."""
    sentences = []
    for sentence in SENTENCE_END.split(text.strip()):
        sentence = sentence.strip()
        if not sentence:
            continue
        while len(sentence) > MAX_SENTENCE_CHARS:
            cut = sentence.rfind(', ', 0, MAX_SENTENCE_CHARS)
            if cut < 80:
                break
            sentences.append(sentence[:cut + 1])
            sentence = sentence[cut + 2:].strip()
        sentences.append(sentence)
    return sentences


def pause_after(sentence, pauses=None):
    table = pauses or (_state.get('voice') or {}).get('pauses') or PAUSE_AFTER
    mark = sentence.rstrip()[-1:]
    return float(table.get(mark, table.get(',', PAUSE_AFTER[','])))


def snapshot(voice):
    from huggingface_hub import snapshot_download
    return snapshot_download(
        voice['model'], revision=voice['revision'],
        allow_patterns=['config.json', 'kokoro-v1_0.pth', 'voices/%s.pt' % voice['en'], 'voices/%s.pt' % voice['es']])


def init_worker(voice, model_dir):
    import torch
    torch.set_num_threads(1)
    from kokoro import KModel, KPipeline
    model = KModel(repo_id=voice['model'], config=os.path.join(model_dir, 'config.json'),
                   model=os.path.join(model_dir, 'kokoro-v1_0.pth')).eval()
    pipelines = {}
    for lang, code in (('en', 'a'), ('es', 'e')):
        pipeline = KPipeline(lang_code=code, repo_id=voice['model'], model=model)
        pipelines[lang] = (pipeline, pipeline.load_voice(os.path.join(model_dir, 'voices', voice[lang] + '.pt')))
    _state.update(voice=voice, pipelines=pipelines)


def compute_sentence_timings(chunk_lengths, sentences, pauses=None, sample_rate=SAMPLE_RATE, edge_silence_s=EDGE_SILENCE_S):
    """Exact [start_ms, end_ms] integer millisecond spans for each synthesized sentence chunk."""
    if len(chunk_lengths) != len(sentences):
        raise ValueError('chunk_lengths and sentences must have the same length')
    if not sentences:
        return [], int(round(2 * edge_silence_s * 1000.0))
    cursor = int(edge_silence_s * sample_rate)
    timings = []
    last_index = len(sentences) - 1
    for index, (length, sentence) in enumerate(zip(chunk_lengths, sentences)):
        start_ms = int(round(cursor * 1000.0 / sample_rate))
        if timings and start_ms < timings[-1][1]:
            start_ms = timings[-1][1]
        cursor += int(length)
        end_ms = int(round(cursor * 1000.0 / sample_rate))
        if end_ms <= start_ms:
            end_ms = start_ms + 1
        timings.append([start_ms, end_ms])
        if index < last_index:
            cursor += int(pause_after(sentence, pauses) * sample_rate)
        else:
            cursor += int(edge_silence_s * sample_rate)
    return timings, int(round(cursor * 1000.0 / sample_rate))


def timings_sidecar_path(out_dir, lang, file_hash):
    return os.path.join(out_dir, lang, file_hash + '.timings.json')


def write_timings_sidecar(out_dir, lang, file_hash, timings, duration_ms):
    path = timings_sidecar_path(out_dir, lang, file_hash)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    partial = path + '.part.json'
    payload = {
        'hash': file_hash,
        'lang': lang,
        'sample_rate': SAMPLE_RATE,
        'duration_ms': int(duration_ms),
        'sentences': timings,
    }
    with open(partial, 'w', encoding='utf-8') as handle:
        json.dump(payload, handle, separators=(',', ':'))
        handle.write('\n')
    os.replace(partial, path)
    return path


def write_combined_timings(out_dir, index_path=None):
    """Merge existing timings.json and per-hash *.timings.json sidecars into one map."""
    target = index_path or os.path.join(out_dir, 'timings.json')
    combined = {}
    if os.path.exists(target):
        try:
            with open(target, encoding='utf-8') as handle:
                existing = json.load(handle)
            if isinstance(existing, dict):
                for file_hash, spans in existing.items():
                    if re.fullmatch(r'[0-9a-f]{8,128}', str(file_hash)) and isinstance(spans, list) and spans:
                        combined[file_hash] = spans
        except Exception:  # noqa: BLE001 - preserve fresh sidecars if index was corrupt
            pass
    for lang in ('en', 'es'):
        lang_dir = os.path.join(out_dir, lang)
        if not os.path.isdir(lang_dir):
            continue
        for name in sorted(os.listdir(lang_dir)):
            if not name.endswith('.timings.json'):
                continue
            sidecar = os.path.join(lang_dir, name)
            try:
                with open(sidecar, encoding='utf-8') as handle:
                    data = json.load(handle)
                file_hash = data.get('hash') if isinstance(data, dict) else None
                spans = data.get('sentences') if isinstance(data, dict) else None
                if re.fullmatch(r'[0-9a-f]{8,128}', str(file_hash or '')) and isinstance(spans, list) and spans:
                    combined[file_hash] = spans
            except Exception:  # noqa: BLE001 - ignore malformed sidecar
                continue
    if not combined:
        return None
    os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
    partial = target + '.part.json'
    ordered = {key: combined[key] for key in sorted(combined)}
    with open(partial, 'w', encoding='utf-8') as handle:
        json.dump(ordered, handle, separators=(',', ':'))
        handle.write('\n')
    os.replace(partial, target)
    return target


def synthesize_with_timings(text, lang):
    import numpy as np
    import torch
    pipeline, voice_pack = _state['pipelines'][lang]
    speed = float(_state['voice']['speed'])
    sentences = split_sentences(text)
    pieces = [np.zeros(int(EDGE_SILENCE_S * SAMPLE_RATE), dtype=np.float32)]
    chunk_lengths = []
    with torch.inference_mode():
        for sentence in sentences:
            audio = [result.audio.numpy() for result in pipeline(sentence, voice=voice_pack, speed=speed, split_pattern=None)
                     if result.audio is not None]
            if not audio:
                raise RuntimeError('Kokoro produced no audio for: ' + sentence[:80])
            chunk = np.concatenate(audio).astype(np.float32)
            # Trim the model's own near-silent edges so every pause is the one chosen here.
            loud = np.nonzero(np.abs(chunk) > 0.003)[0]
            if loud.size:
                chunk = chunk[max(0, loud[0] - 240):loud[-1] + 480]
            chunk_lengths.append(int(len(chunk)))
            pieces.append(chunk)
            pieces.append(np.zeros(int(pause_after(sentence) * SAMPLE_RATE), dtype=np.float32))
    pieces[-1] = np.zeros(int(EDGE_SILENCE_S * SAMPLE_RATE), dtype=np.float32)
    samples = np.concatenate(pieces)
    timings, _ = compute_sentence_timings(chunk_lengths, sentences)
    return samples, timings


def synthesize(text, lang):
    samples, _ = synthesize_with_timings(text, lang)
    return samples


def run_ffmpeg(args):
    result = subprocess.run(['ffmpeg', '-hide_banner', '-nostdin', '-y'] + args, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError('ffmpeg failed: ' + result.stderr[-800:])
    return result.stderr


def decoded_true_peak(path):
    """Check the actual AAC output, including inter-sample peaks."""
    report = run_ffmpeg(['-i', path, '-af', 'ebur128=peak=true:framelog=verbose', '-f', 'null', '-'])
    match = re.search(r'Peak:\s+(-?[0-9.]+) dBFS', report)
    if not match:
        raise RuntimeError('Missing decoded true peak for ' + path)
    return float(match.group(1))


def encode(samples, out_path):
    """Two-pass EBU R128 normalisation to -16 LUFS, then AAC-LC 48 kHz mono 48 kbps with faststart."""
    import soundfile as sf
    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, 'voice.wav')
        sf.write(wav, samples, SAMPLE_RATE, subtype='FLOAT')
        partial = out_path + '.part.m4a'
        # AAC can overshoot the PCM peak by several dB. Every pass starts
        # from the original waveform, preserving the sentence boundaries.
        for ceiling in (-1.5, -3.5, -5.5, -7.5):
            stderr = run_ffmpeg(['-i', wav, '-af', 'loudnorm=I=%s:TP=%s:LRA=11:print_format=json' % (TARGET_LUFS, ceiling), '-f', 'null', '-'])
            measured = json.loads(stderr[stderr.rindex('{'):stderr.rindex('}') + 1])
            loudnorm = ('loudnorm=I={I}:TP={tp}:LRA=11:measured_I={mi}:measured_TP={mtp}:measured_LRA={mlra}:'
                        'measured_thresh={mt}:offset={off}:linear=true').format(
                I=TARGET_LUFS, tp=ceiling, mi=measured['input_i'], mtp=measured['input_tp'], mlra=measured['input_lra'],
                mt=measured['input_thresh'], off=measured['target_offset'])
            run_ffmpeg(['-i', wav, '-af', loudnorm + ',aresample=48000', '-ac', '1', '-ar', '48000',
                        '-c:a', 'aac', '-profile:a', 'aac_low', '-b:a', '48k', '-movflags', '+faststart',
                        '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', partial])
            if decoded_true_peak(partial) <= -0.5:
                os.replace(partial, out_path)
                return
        os.remove(partial)
        raise RuntimeError('Decoded AAC exceeds true peak limit for ' + out_path)


def published(job):
    """True when the public bucket already serves this recording."""
    import urllib.error
    import urllib.request
    url = '%s/%s/%s.m4a' % (_state['base'].rstrip('/'), job['lang'], job['hash'])
    for attempt in range(3):
        try:
            request = urllib.request.Request(url, method='HEAD')
            with urllib.request.urlopen(request, timeout=20) as response:
                return response.status == 200 and response.headers.get('content-type', '').startswith('audio/mp4')
        except urllib.error.HTTPError as error:
            if error.code in (400, 404):
                return False
        except Exception:  # noqa: BLE001 - network hiccup, try again
            pass
        time.sleep(1 + attempt)
    return False


def render_job(job):
    out_dir = _state['out']
    target = os.path.join(out_dir, job['lang'], job['hash'] + '.m4a')
    if os.path.exists(target) and os.path.getsize(target) > 0:
        return {'hash': job['hash'], 'lang': job['lang'], 'skipped': True}
    if job.get('helping') and published(job):
        return {'hash': job['hash'], 'lang': job['lang'], 'skipped': True, 'helping': True}
    started = time.time()
    samples, timings = synthesize_with_timings(job['text'], job['lang'])
    synth_s = time.time() - started
    os.makedirs(os.path.dirname(target), exist_ok=True)
    encode(samples, target)
    duration_ms = int(round(len(samples) * 1000.0 / SAMPLE_RATE))
    write_timings_sidecar(out_dir, job['lang'], job['hash'], timings, duration_ms)
    return {'hash': job['hash'], 'lang': job['lang'], 'helping': bool(job.get('helping')), 'audio_s': len(samples) / SAMPLE_RATE,
            'synth_s': synth_s, 'total_s': time.time() - started, 'words': len(job['text'].split()), 'timings': timings}


def worker_init(voice, model_dir, out_dir, base):
    init_worker(voice, model_dir)
    _state['out'] = out_dir
    _state['base'] = base


def render_with_retry(job):
    last = None
    for attempt in range(3):
        try:
            return render_job(job)
        except Exception as error:  # noqa: BLE001 - reported with the job
            last = error
            time.sleep(1 + attempt)
    return {'hash': job['hash'], 'lang': job['lang'], 'error': str(last)[:500]}


def helping_jobs(plan_dir, own_file, own_hashes):
    """The other shards' recordings, shortest first, taking turns between shards."""
    if not plan_dir:
        return []
    queues = []
    for name in sorted(os.listdir(plan_dir)):
        path = os.path.join(plan_dir, name)
        if not re.fullmatch(r'shard-\d+\.jsonl', name) or os.path.abspath(path) == os.path.abspath(own_file):
            continue
        with open(path, encoding='utf-8') as handle:
            items = [json.loads(line) for line in handle if line.strip()]
        items = [dict(item, helping=True) for item in items if item['hash'] not in own_hashes]
        items.sort(key=lambda job: len(job['text']))
        queues.append(items)
    ordered = []
    while any(queues):
        for queue in queues:
            if queue:
                ordered.append(queue.pop(0))
    return ordered


def main():
    parser = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    parser.add_argument('--jobs', required=True, help='JSON lines of { hash, lang, text }')
    parser.add_argument('--voice', required=True, help='voice.json (VOICE from narrationScript.mjs)')
    parser.add_argument('--out', required=True)
    parser.add_argument('--workers', type=int, default=os.cpu_count() or 1)
    parser.add_argument('--limit', type=int, default=0)
    parser.add_argument('--stats', default='', help='write per-file timing JSON here')
    parser.add_argument('--timings-out', default='', help='optional path for combined sentence timings JSON')
    parser.add_argument('--help-shards', default='', help='plan directory: after this shard, help with the others')
    parser.add_argument('--base', default='', help='public bucket URL, needed with --help-shards')
    args = parser.parse_args()
    if args.help_shards and not args.base:
        raise SystemExit('--help-shards needs --base')

    with open(args.voice, encoding='utf-8') as handle:
        voice = json.load(handle)
    with open(args.jobs, encoding='utf-8') as handle:
        jobs = [json.loads(line) for line in handle if line.strip()]
    for job in jobs:
        if job['lang'] not in ('en', 'es') or not re.fullmatch(r'[0-9a-f]{64}', job['hash']):
            raise SystemExit('Bad job: %r' % job)
    if args.limit:
        jobs = jobs[:args.limit]
    # Longest first, so the slowest files do not finish last.
    jobs.sort(key=lambda job: -len(job['text']))
    jobs.extend(helping_jobs(args.help_shards, args.jobs, {job['hash'] for job in jobs}))
    model_dir = snapshot(voice)
    started = time.time()
    results = []
    workers = max(1, min(args.workers, len(jobs) or 1))
    print('Rendering %d recordings (%d from other shards if still missing) with %d workers' % (
        len(jobs), sum(1 for job in jobs if job.get('helping')), workers), flush=True)
    context = mp.get_context('spawn')
    with context.Pool(workers, initializer=worker_init, initargs=(voice, model_dir, args.out, args.base)) as pool:
        for index, result in enumerate(pool.imap_unordered(render_with_retry, jobs), 1):
            results.append(result)
            if 'error' in result:
                print('FAILED %s/%s: %s' % (result['lang'], result['hash'], result['error']), flush=True)
            elif index % 25 == 0 or index == len(jobs):
                print('%d/%d rendered (%.0fs)' % (index, len(jobs), time.time() - started), flush=True)
    wall = time.time() - started
    done = [r for r in results if 'audio_s' in r]
    audio = sum(r['audio_s'] for r in done)
    words = sum(r['words'] for r in done)
    summary = {'files': len(done), 'helped': sum(1 for r in done if r.get('helping')),
               'skipped': sum(1 for r in results if r.get('skipped')),
               'failed': sum(1 for r in results if 'error' in r), 'audio_s': round(audio, 1),
               'wall_s': round(wall, 1), 'workers': workers,
               'realtime_x': round(audio / wall, 2) if wall else 0,
               'words_per_s': round(words / audio, 2) if audio else 0}
    print(json.dumps(summary), flush=True)
    write_combined_timings(args.out, args.timings_out or None)
    if args.stats:
        with open(args.stats, 'w', encoding='utf-8') as handle:
            json.dump({'summary': summary, 'files': results}, handle, indent=1)
    if summary['failed']:
        sys.exit(1)


if __name__ == '__main__':
    main()
