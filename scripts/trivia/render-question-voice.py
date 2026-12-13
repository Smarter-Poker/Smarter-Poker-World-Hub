"""Build the public quiz voice pack with kokoro-onnx 0.4.9, ffmpeg and
thewh1teagle/kokoro-onnx model-files-v1.0. Run from repo root with the
directory containing the ONNX model and voice bank as the first argument.
Independent MP3 ranges let a player request just one question at a time.
"""
import hashlib
import json
from pathlib import Path
import subprocess
import sys

from kokoro_onnx import Kokoro

base = Path(sys.argv[1])
def asset(name, digest):
    file = base / name
    if hashlib.sha256(file.read_bytes()).hexdigest() != digest:
        raise ValueError(name)
    return str(file)

model = Kokoro(asset('kokoro-v1.0.onnx', '7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5'),
               asset('voices-v1.0.bin', 'bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d'))
questions = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', """
import {listPublicQuizTopics} from './src/lib/trivia/publicQuizTopics.mjs';
import {speakable} from './src/lib/academy/narrationScript.mjs';
console.log(JSON.stringify(listPublicQuizTopics().flatMap(t=>t.questions.map(q=>[q.question,speakable(q.question)]))));
"""]))
pack = bytearray()
index = {}
for question, script in questions:
    key = hashlib.sha256(question.encode()).hexdigest()
    if key in index:
        continue
    samples, rate = model.create(script, voice='am_michael', speed=1.08, lang='en-us')
    if len(samples) < rate:
        raise ValueError(script)
    audio = subprocess.check_output(['ffmpeg', '-loglevel','error','-f','f32le','-ar',str(rate),'-ac','1','-i','-', '-b:a','48k','-f','mp3','-'], input=samples.astype('<f4').tobytes())
    index[key] = [len(pack),len(pack)+len(audio)-1]
    pack.extend(audio)
    print(len(index),len(pack),flush=True)
folder = Path('public/trivia-voice')
folder.mkdir(exist_ok=True)
(folder / 'questions.mp3').write_bytes(pack)
(folder / 'index.json').write_text(json.dumps(dict(version=hashlib.sha256(pack).hexdigest()[:16], clips=index)))
