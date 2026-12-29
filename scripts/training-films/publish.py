"""Validate before upload, then explicitly --publish and --verify.
Use a fresh output folder per edition. Content-addressed files are never replaced.
"""
import hashlib, json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[2]
BUCKET = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/'
MANIFEST = ROOT / 'src/lib/training/trainingFilms.json'

def validate(path):
    meta = json.loads(path.read_text())
    movie = path.with_suffix('.mp4')
    digest = hashlib.sha256(movie.read_bytes()).hexdigest()
    if digest != meta['file'] or movie.stat().st_size != meta['size']:
        raise ValueError(movie)
    streams = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-show_streams', '-of', 'json', str(movie)]))['streams']
    video, audio = streams
    if (video['codec_name'], video['width'], video['height'], audio['codec_name']) != ('h264',1080,1080,'aac'):
        raise ValueError(movie)
    if any(abs(float(track['duration']) - meta['seconds']) > .12 for track in streams):
        raise ValueError(movie)
    subprocess.run(['ffmpeg','-nostdin','-xerror','-v','error','-threads','2','-i',str(movie),'-f','null','-'],check=True)
    entry = [digest, meta['seconds']]
    if path.stem.endswith('-pt'):
        scene, ask, answer, review = meta['stages']
        if not 0 < scene < ask < answer - 1.2 < answer < review < meta['seconds']:
            raise ValueError('Invalid chapters: ' + path.stem)
        entry.append(meta['stages'])
    return path.stem, entry

def publish(item):
    key, entry = item
    digest, seconds = entry[:2]
    movie = folder / (key + '.mp4')
    name = 'academy-films/training/' + digest + '.mp4'
    data = movie.read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(key)
    if '--publish' in sys.argv:
        secret = os.environ['SUPABASE_SERVICE_ROLE_KEY']
        headers = {'apikey':secret, 'Authorization':'Bearer '+secret, 'Content-Type':'video/mp4',
                   'Cache-Control':'public, max-age=31536000, immutable','x-upsert':'false'}
        try:
            with urlopen(Request(BUCKET + name, data=data, headers=headers), timeout=90) as response:
                if response.status not in (200,201): raise ValueError(key)
        except HTTPError as error:
            if error.code not in (400,409) or b'Duplicate' not in error.read(): raise
    with urlopen(BUCKET + 'public/' + name, timeout=90) as response:
        if response.headers.get_content_type() != 'video/mp4' or hashlib.sha256(response.read()).hexdigest() != digest:
            raise ValueError(key)
    print(key, digest, seconds, flush=True)

if __name__ == '__main__':
    folder = Path(sys.argv[1])
    pt = '--pt' in sys.argv
    manifest = MANIFEST.with_name('trainingFilmsPt.json') if pt else MANIFEST
    def check(entries):
        count = 107 if pt else 229
        if len(entries) != count or len(set(v[0] for v in entries.values())) != count:
            raise ValueError('Incomplete edition')
        if any(k.endswith('-pt') != pt for k in entries):
            raise ValueError('Incorrect edition')
        if pt:
            originals = json.loads(MANIFEST.read_text())
            if set(entries) != {k[:-3]+'-pt' for k in originals if k.endswith('-en')}:
                raise ValueError('Unexpected Portuguese catalog')
    with ThreadPoolExecutor(max_workers=5) as pool:
        if '--publish' in sys.argv or '--verify' in sys.argv:
            entries = json.loads((folder/'validated').read_text())
            check(entries)
            list(pool.map(publish, entries.items()))
            manifest.write_text('{\n' + ',\n'.join('  '+json.dumps(k)+': '+json.dumps(v) for k,v in entries.items()) + '\n}\n')
        else:
            entries = dict(pool.map(validate, sorted(folder.glob('*.json'))))
            check(entries)
            (folder/'validated').write_text(json.dumps(entries))
            print(len(entries), sum(v[1] for v in entries.values()))
