"""Square mobile film renderer. Run from the repository with Python, Pillow and ffmpeg.
    python3 scripts/training-films/film.py lessons.jsonl voice films 4
Each cut is timed against its own localized Academy voice master.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from functools import lru_cache
import json, os, subprocess, sys, hashlib
from concurrent.futures import ProcessPoolExecutor

ROOT=Path(__file__).resolve().parents[2]
FPS=24
S=1080
ICE='#94e2ff'
WHITE='#f4faff'
METAL='#b0cce0'
FONT=os.getenv('FILM_FONT','/System/Library/Fonts/Supplemental/Arial Bold.ttf')

@lru_cache(None)
def font(size):
    return ImageFont.truetype(FONT,size)

def typeset(text,size,width,limit):
    for s in range(size,23,-2):
        f=font(s)
        lines=['']
        for word in text.split():
            test=(lines[-1]+' '+word).strip()
            if f.getlength(test)>width and lines[-1]:lines.append(word)
            else:lines[-1]=test
        if len(lines)<=limit and max(map(f.getlength,lines))<=width:return f,lines
    raise ValueError(text)

def label(d,x,y,text,size,width=948,limit=2,color=WHITE):
    f,lines=typeset(text,size,width,limit)
    for i,line in enumerate(lines):
        d.text((x,y+(i-(len(lines)-1)/2)*f.size*1.14),line,font=f,fill=color,anchor='mm',stroke_width=1,stroke_fill='#02152d')

def chips(d,x,y,count,tint):
    for k in range(count):
        cy=y-k*10
        for dy,fill in [(5,'#06172c'),(2,tint),(0,'#d2e4f6')]:
            d.ellipse((x-66,cy-22+dy,x+66,cy+22+dy),fill=fill)
        d.ellipse((x-63,cy-20,x+63,cy+20),fill=tint)
        for a in range(0,360,45):
            d.pieslice((x-63,cy-20,x+63,cy+20),a,a+9,fill='#e2f1ff')
        d.ellipse((x-48,cy-16,x+48,cy+16),fill=tint,outline=WHITE,width=2)

def frame(row,lang,stage,caption,i,art):
    es=lang=='es'
    data=row[lang]
    im=Image.new('RGB',(S,S),'#031327')
    d=ImageDraw.Draw(im)
    for y in range(795):
        strength=max(0,1-abs(y-420)/435)
        d.line((0,y,S,y),fill=(6,int(19+40*strength),int(38+59*strength)))
    im.paste(art,(0,0))
    d.rectangle((0,0,S,82),fill='#041429')
    d.text((45,44),'SMARTER.POKER',font=font(34),fill=WHITE,anchor='lm')
    headings={'idea':('The Idea','La idea'),'scene':('The Spot','La situación'),'ask':('Your Turn','Tu turno'),'answer':('The Answer','La respuesta'),'why':('Review','Repaso'),'chapter':('Poker Academy','Academia de póker')}
    pt={'idea':'Conceito','scene':'Situação','ask':'Sua vez','answer':'Resposta','why':'Revisão','chapter':'Academia de poker'}
    d.text((1032,44),pt[stage] if lang=='pt' else headings[stage][int(es)],font=font(34),fill=ICE,anchor='rm')
    d.line((0,81,S,81),fill=METAL,width=3)
    d.line((0,373,S,373),fill=METAL,width=4)
    d.ellipse((-152,399,1232,995),fill='#041526',outline='#a8c6dd',width=8)
    d.ellipse((-131,415,1211,979),fill='#0e4275',outline='#4179a7',width=4)
    d.ellipse((-112,432,1192,963),fill='#082c51',outline='#528db9',width=2)
    if stage in ('idea','why','chapter'):
        title=row.get('title') or (data['answer'] if stage=='why' else data['question'] if es else row['name'])
        label(d,540,551,title,60,906,3)
        for x,n,c in [(380,3,'#187cce'),(540,6,'#0b57b0'),(700,4,'#4b89ae')]:chips(d,x,748,n,c)
    if stage=='scene':
        facts=data['facts']
        h=min(90,310//len(facts))
        for k,fact in enumerate(facts):
            y=624+int((k-(len(facts)-1)/2)*(h+7))
            d.rounded_rectangle((88,y-h//2,992,y+h//2),radius=20,fill='#051d3a',outline='#7ea9cb',width=3)
            label(d,540,y,fact,48,874,1,ICE)
    if stage=='ask':
        label(d,540,560,data['question'],52,903,3)
        for j,choice in enumerate(data['choices']):
            x=304+j*472
            d.rounded_rectangle((x-223,671,x+223,775),radius=22,fill='#06224a',outline=METAL,width=3)
            label(d,x,723,choice,46,414,2)
    if stage=='answer':
        d.rounded_rectangle((106,526,974,727),radius=40,fill='#0759af',outline=ICE,width=5)
        label(d,540,625,data['answer'],90,812,2)
    d.rectangle((0,801,1080,1080),fill='#031226')
    d.line((32,803,1048,803),fill='#4888ba',width=3)
    label(d,540,931,caption,54,986,4)
    return im

def pages(text):
    # Balance lines at caption boundaries instead of shrinking long narration.
    words=text.split()
    groups=[]
    while words:
        length=min(16,len(words))
        if 0<len(words)-length<5:length-=4
        groups.append(' '.join(words[:length]))
        words=words[length:]
    return groups

def render(job):
    row,lang,folder,out=job
    key=row['id']+'-'+lang
    track=folder/(key+'.wav')
    marks=json.loads((folder/(key+'.json')).read_text())
    target=out/(key+'.mp4')
    art_id=row.get('art') or row['id']
    artfile=ROOT/'public/images/training/approved-chrome/640'/(art_id+'.webp')
    art=Image.open(artfile).convert('RGB').resize((1080,608),Image.Resampling.LANCZOS).crop((0,83,1080,456))
    cmd=['ffmpeg','-nostdin','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','1080x1080','-r',str(FPS),'-i','pipe:0','-i',str(track),'-c:v','libx264','-preset','veryfast','-threads','3','-crf','19','-pix_fmt','yuv420p','-g','48','-c:a','aac','-b:a','96k','-ar','48000','-af','loudnorm=I=-16:TP=-1.5:LRA=8','-movflags','+faststart',str(target)]
    digest=hashlib.sha256()
    for p in (Path(__file__),artfile,track):digest.update(p.read_bytes())
    digest.update(json.dumps([row,lang,marks],sort_keys=True).encode())
    stamp=out/(key+'.json')
    if stamp.exists() and target.exists() and json.loads(stamp.read_text())['inputs']==digest.hexdigest():return key
    captions=[]
    n=0
    total=round(marks[-1][-1]*FPS)
    with subprocess.Popen(cmd,stdin=subprocess.PIPE) as proc:
        try:
            last=None
            for i,(stage,text,start,end) in enumerate(marks):
                stage_start=n
                parts=pages(text)
                consumed=0
                for j,part in enumerate(parts):
                    consumed+=len(part.split())
                    until=round(FPS*(start+(end-start)*consumed/len(text.split())))
                    captions.append([round(n/FPS,3),round(until/FPS,3),part])
                    shot=frame(row,lang,stage,part,i,art)
                    base=bytearray(shot.tobytes())
                    while n<until:
                        age=n-stage_start
                        if age<7 and last is not None:
                            pixels=bytearray(Image.blend(last,shot,(age+1)/7).tobytes())
                        else:pixels=base.copy() if age<35 else base
                        # Deal the stacks onto the felt in sequence.
                        if stage in ('idea','why','chapter') and 7<=age<34:
                            animation=shot.crop((300,658,780,794))
                            draw=ImageDraw.Draw(animation)
                            draw.rectangle((0,0,480,136),fill='#082c51')
                            for a,(count,tint) in enumerate([(3,'#187cce'),(6,'#0b57b0'),(4,'#4b89ae')]):
                                chips(draw,80+a*160,90,min(count,max(0,(age-6-a*6)//2)),tint)
                            buf=animation.tobytes()
                            for line in range(136):
                                idx=(658+line)*3240+900
                                pixels[idx:idx+1440]=buf[line*1440:(line+1)*1440]
                        # Elapsed rail and the decision countdown are part of the film.
                        x=int(1079*(n+1)/total)
                        bar=b'\x56\xcc\xff'*x+b'\x16\x3f\x61'*(1080-x)
                        pixels[-32400:]=bar*10
                        if stage=='ask':
                            left=max(0,min(1,(end-n/FPS)/1.8))
                            w=int(900*left)
                            pixels[785*3240:791*3240]=(b'\x08\x2c\x51'*90+b'\xb7\xec\xff'*w+b'\x08\x2c\x51'*(990-w))*6
                        proc.stdin.write(pixels)
                        n+=1
                    last=shot
        finally:proc.stdin.close()
        if proc.wait():raise RuntimeError(key)
    meta=dict(inputs=digest.hexdigest(),file=hashlib.sha256(target.read_bytes()).hexdigest(),size=target.stat().st_size,seconds=round(n/FPS,3),captions=captions)
    if lang=='pt':
        if [m[0] for m in marks] != ['idea','scene','ask','answer','why']:
            raise ValueError('Missing decision chapter: '+key)
        meta['stages']=[round(round(m[2]*FPS)/FPS,3) for m in marks[1:]]
    stamp.write_text(json.dumps(meta,ensure_ascii=False))
    return key

if __name__=='__main__':
    folder,out=map(Path,sys.argv[2:4])
    out.mkdir(exist_ok=True,parents=True)
    jobs=[(json.loads(line),l,folder,out) for line in open(sys.argv[1]) for l in ('en','es','pt') if l in json.loads(line)]
    with ProcessPoolExecutor(max_workers=int(sys.argv[4])) as pool:
        for result in pool.map(render,jobs):print(result,flush=True)
