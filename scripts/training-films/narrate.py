"""Use the pinned Academy model, one WAV per lesson with aligned dialogue."""
from pathlib import Path
import re, json, os, sys, wave, multiprocessing as mp
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'academy-voice'))
import renderNarration as voice
from num2words import num2words

def spoken(s,lang):
    es=lang=='es'
    ranks=('dos tres cuatro cinco seis siete ocho nueve diez jota reina rey as' if es else 'two three four five six seven eight nine ten jack queen king ace').split()
    suits=('corazones diamantes picas tréboles' if es else 'hearts diamonds spades clubs').split()
    def card(m):
        return ranks['23456789TJQKA'.index(m[1])] + (' de ' if es else ' of ') + suits['hdsc'.index(m[2])]
    s=re.sub(r'\b([2-9TJQKA])([hdsc])\b',card,s)
    def number(m):
        whole,frac=re.split(r'[.,]',m[0])[0],re.split(r'[.,]',m[0])[1:]
        text=num2words(int(whole),lang=lang)
        if frac: text+=(' coma ' if es else ' point ')+' '.join(num2words(int(c),lang=lang) for c in frac[0])
        return text
    s=re.sub(r'\d+(?:[.,]\d+)?',number,s)
    for sym,en,sp in [('%',' percent',' por ciento'),('×',' times ',' por '),('−',' minus ',' menos '),('+',' plus ',' más '),('=',' equals ',' es igual a '),('/',' and ',' y '),('ICM','I C M','i ce eme')]:
        s=s.replace(sym,sp if es else en)
    return ' '.join(s.split())

def init(model):
    voice.init_worker(dict(model='hexgrad/Kokoro-82M',en='af_heart',es='ef_dora',speed=.94),model)

def render(item):
    import numpy as np
    row,lang,out=item
    data=row[lang]
    key=row['id']+'-'+lang
    out=Path(out)
    cues=[('chapter',t) for t in data['transcript']] if 'transcript' in data else [('idea',data['principle']),('scene','. '.join(data['facts'])+'.'),('ask',data['question']),('answer',('Respuesta. ' if lang=='es' else 'The answer is ')+data['answer']+'.'),('why',data['why'])]
    rate=voice.SAMPLE_RATE
    chunks=[]
    start=0
    marks=[]
    for stage,caption in cues:
        sentence=spoken(caption,lang)
        wave_data=voice.synthesize(sentence,lang)
        if not np.isfinite(wave_data).all() or np.max(np.abs(wave_data))<.01:raise ValueError(key)
        chunks.extend([wave_data,np.zeros(round(rate*(1.8 if stage=='ask' else .23)))])
        end=start+len(chunks[-2])+len(chunks[-1])
        marks.append([stage,caption,round(start/rate,3),round(end/rate,3)])
        start=end
    samples=np.concatenate(chunks)
    with wave.open(str(out/(key+'.wav')),'wb') as f:
        f.setparams((1,2,rate,0,'NONE','NONE'))
        f.writeframes((samples*(30000/np.max(abs(samples)))).astype('<i2').tobytes())
    (out/(key+'.json')).write_text(json.dumps(marks,ensure_ascii=False))
    return key

if __name__=='__main__':
    out=Path(sys.argv[2])
    out.mkdir(exist_ok=True,parents=True)
    tasks=[(json.loads(line),lang,out) for line in open(sys.argv[1]) for lang in ('en','es') if lang in json.loads(line)]
    model=Path(os.environ['MODEL']).resolve()
    if model.name!='f3ff3571791e39611d31c381e3a41a3af07b4987':raise ValueError('Use pinned Academy model')
    from concurrent.futures import ProcessPoolExecutor, as_completed
    with ProcessPoolExecutor(max_workers=int(sys.argv[3]),mp_context=mp.get_context('spawn'),initializer=init,initargs=(str(model),)) as pool:
        for result in as_completed([pool.submit(render,t) for t in tasks]):print(result.result(),flush=True)
