"""Use the pinned Academy model, one WAV per lesson with aligned dialogue."""
from pathlib import Path
import re, json, os, sys, wave, multiprocessing as mp
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'academy-voice'))
import renderNarration as voice

CARD = r'\b([2-9TJQKA])([hdsc])\b'

def spoken_cards(s,lang):
    es=lang=='es'
    ranks=('dos tres cuatro cinco seis siete ocho nueve diez jota reina rey as' if es else 'two three four five six seven eight nine ten jack queen king ace').split()
    suits=('corazones diamantes picas tréboles' if es else 'hearts diamonds spades clubs').split()
    if lang == 'pt':
        ranks='dois três quatro cinco seis sete oito nove dez valete dama rei ás'.split()
        suits='copas ouros espadas paus'.split()
    def card(m):
        # "As" is also English prose and a Spanish rank without a suit.
        # Only assign spades in a list of cards or an explicit card label.
        if m[0]=='As':
            before, after = s[:m.start()], s[m.end():]
            listed = re.search(CARD+r'[\s,]+$',before) or re.match(r'[\s,]+'+CARD,after)
            labelled = re.search(r'\b(?:card|carta)\s*:?\s*$',before,re.I)
            if not (listed or labelled):
                return m[0]
        return ranks['23456789TJQKA'.index(m[1])] + (' de ' if es or lang == 'pt' else ' of ') + suits['hdsc'.index(m[2])]
    return re.sub(CARD,card,s)

def spoken(s,lang):
    from num2words import num2words
    es=lang=='es'
    s=spoken_cards(s,lang)
    def number(m):
        whole,frac=re.split(r'[.,]',m[0])[0],re.split(r'[.,]',m[0])[1:]
        text=num2words(int(whole),lang=lang)
        if frac: text+=(' vírgula ' if lang == 'pt' else ' coma ' if es else ' point ')+' '.join(num2words(int(c),lang=lang) for c in frac[0])
        return text
    s=re.sub(r'\d+(?:[.,]\d+)?',number,s)
    if lang == 'pt':
        for symbol, word in [('%',' por cento'),('×',' vezes '),('−',' menos '),('+',' mais '),('=',' igual a '),('/',' por '),('÷',' dividido por '),('ICM','i cê eme'),('SPR','ésse pê érre'),('EV','ê vê')]:
            s=s.replace(symbol,word)
        return ' '.join(s.split())
    for sym,en,sp in [('%',' percent',' por ciento'),('×',' times ',' por '),('−',' minus ',' menos '),('+',' plus ',' más '),('=',' equals ',' es igual a '),('/',' and ',' y '),('ICM','I C M','i ce eme')]:
        s=s.replace(sym,sp if es else en)
    return ' '.join(s.split())

def init(model, portuguese=False):
    if portuguese:
        import hashlib, torch
        from kokoro import KModel, KPipeline
        torch.set_num_threads(1)
        # Brazilian voice from the same pinned hexgrad/Kokoro-82M revision.
        pack=Path(os.environ['TRAINING_PT_VOICE'])
        if hashlib.sha256(pack.read_bytes()).hexdigest() != '07e4ff987c5d5a8c3995efd15cc4f0db7c4c15e881b198d8ab7f67ecf51f5eb7':
            raise ValueError('Expected pinned pf_dora.pt')
        repo='hexgrad/Kokoro-82M'
        net=KModel(repo_id=repo, config=os.path.join(model,'config.json'),model=os.path.join(model,'kokoro-v1_0.pth')).eval()
        pipe=KPipeline(lang_code='p',repo_id=repo,model=net)
        voice._state.update(voice=dict(model=repo,speed=.94), pipelines={'pt':(pipe,pipe.load_voice(str(pack)))})
        return
    voice.init_worker(dict(model='hexgrad/Kokoro-82M',en='af_heart',es='ef_dora',speed=.94),model)

def render(item):
    import numpy as np
    row,lang,out=item
    data=row[lang]
    key=row['id']+'-'+lang
    out=Path(out)
    cues=[('chapter',t) for t in data['transcript']] if 'transcript' in data else [('idea',data['principle']),('scene','. '.join(data['facts'])+'.'),('ask',data['question']),('answer',('Resposta. ' if lang=='pt' else 'Respuesta. ' if lang=='es' else 'The answer is ')+data['answer']+'.'),('why',data['why'])]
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
    tasks=[(json.loads(line),lang,out) for line in open(sys.argv[1]) for lang in ('en','es','pt') if lang in json.loads(line)]
    portuguese=any(lang=='pt' for _,lang,_ in tasks)
    if portuguese and any(lang!='pt' for _,lang,_ in tasks):raise ValueError('Render Portuguese separately with lessons.mjs --pt')
    model=Path(os.environ['MODEL']).resolve()
    if model.name!='f3ff3571791e39611d31c381e3a41a3af07b4987':raise ValueError('Use pinned Academy model')
    from concurrent.futures import ProcessPoolExecutor, as_completed
    with ProcessPoolExecutor(max_workers=int(sys.argv[3]),mp_context=mp.get_context('spawn'),initializer=init,initargs=(str(model),portuguese)) as pool:
        for result in as_completed([pool.submit(render,t) for t in tasks]):print(result.result(),flush=True)
