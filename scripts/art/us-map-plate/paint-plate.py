import json,numpy as np,math
from PIL import Image,ImageDraw,ImageFilter
from scipy.ndimage import distance_transform_edt as edt, gaussian_filter as G
rng=np.random.default_rng(7)
W0,E0,S0,N0=-128.0,-64.0,22.5,51.0
my=lambda la:math.degrees(math.log(math.tan(math.pi/4+math.radians(la)/2)))
W=3072;k=W/(E0-W0);H=round((my(N0)-my(S0))*k)
P=lambda x,y:((x-W0)*k,(my(N0)-my(y))*k)
st=json.load(open('states.geojson'))
idx=Image.new('L',(W,H),0)
d=ImageDraw.Draw(idx)
for i,f in enumerate(st['features'],1):
  g=f['geometry'];ps=[g['coordinates']] if g['type']=='Polygon' else g['coordinates']
  for p in ps:d.polygon([P(*c) for c in p[0]],fill=i)
idx=np.array(idx);land=idx>0
e=np.zeros_like(land)
e[:,1:]|=idx[:,1:]!=idx[:,:-1];e[1:]|=idx[1:]!=idx[:-1]
din=edt(~e);dout=edt(~land)
yy,xx=np.mgrid[0:H,0:W].astype(np.float32);u=xx/W;v=yy/H
# machined plates: gunmetal with a per-state tone, brushed grain, one overhead light
tone=np.r_[0,rng.uniform(.86,1.16,60)][idx]
grain=G(rng.normal(size=(H,W)),(0.6,16));grain/=grain.std()
fine=G(rng.normal(size=(H,W)),.7);fine/=fine.std()
light=.62+.75*np.exp(-(((u-.60)/.42)**2+((v-.30)/.5)**2))
# bevel: height rises from each seam; light from the upper left
h=np.minimum(din,13.)/13.;h=G(h*h*(3-2*h),1.6)
gy,gx=np.gradient(h*13);bev=-(gx*.55+gy*.85)
# the sheen that makes metal read as metal
sheen=np.exp(-(((u*.82+v*.57)-.66)/.10)**2)*.22+np.exp(-(((u*.82+v*.57)-1.02)/.07)**2)*.12
lum=(23*tone+1.5*grain+.9*fine)*light*(1+sheen*1.5)
lum=lum*(.62+.38*np.clip(din/46,0,1))+np.clip(bev,0,1)*62-np.clip(-bev,0,1)*16
rgb=np.stack([lum*.86,lum*1.0,lum*1.22],-1)
rgb+=np.array([2,7,18])*light[...,None]
# blue light leaking in from the lit border
rim=np.exp(-edt(land)/20)[...,None]*land[...,None]
rgb+=rim*np.array([10,52,128])*.95
# city light, from real places
pool=np.zeros((H,W),np.float32);core=np.zeros((H,W),np.float32)
for i,(n,la,lo,p) in enumerate(json.load(open('cities.json'))):
  x,y=P(lo,la);x=int(x);y=int(y)
  if not(0<=x<W and 0<=y<H):continue
  a=min(1.,(p/2.5e6)**.5)
  core[y,x]+=.10+a*1.0
  if i<46:pool[y,x]+=.35+a*.65
def n(a):return a
c1=G(core,1.5)*2*np.pi*1.5**2;c2=G(core,5)*2*np.pi*25
p1=G(pool,15)*2*np.pi*225;p2=G(pool,42)*2*np.pi*42**2
fl=G(pool,(1.0,24))*2*np.pi*24+G(pool,(15,1.0))*2*np.pi*15*.8
add=np.clip(c1,0,1.3)[...,None]*np.array([150,205,255])*.9+np.clip(c2,0,1.3)[...,None]*np.array([20,92,235])*.45
add+=np.clip(p1,0,1.2)[...,None]*np.array([16,92,255])*.62+np.clip(p2,0,1.2)[...,None]*np.array([8,48,170])*.34
add+=np.clip(fl,0,1)[...,None]*np.array([80,160,255])*.5
rgb+=add*land[...,None]
# outside: glow off the edge, and a slab of thickness with its shadow under the plate
T=26
slab=np.zeros((H,W),np.float32)
for s in range(T,0,-1):
  sh=np.zeros_like(land);sh[s:]=land[:-s];slab=np.where(sh,s/T,slab)
slab=np.where(land,0,slab);sl=(slab>0)
glow=np.exp(-dout/9)*.85+np.exp(-dout/34)*.42+np.exp(-dout/90)*.2
var=.6+.55*G(rng.normal(size=(H//48+1,W//48+1)),1.6).repeat(48,0).repeat(48,1)[:H,:W]/.18*.5
var=G(np.clip(var,.45,1.5),30)
glow=np.clip(glow*var*light*.95,0,1)
al=np.where(land,1.,glow*.8)
out=np.where(land[...,None],rgb,np.array([28,112,255])*1.0)
sc=np.array([22,58,118])*(1-slab[...,None])**1.4+np.array([3,8,18])
ss=np.clip(edt(sl)/1.5,0,1)
out=np.where(sl[...,None],sc*ss[...,None]+out*.35*(1-ss[...,None]),out);al=np.where(sl,np.maximum(al,.55+.45*ss),al)
# fade to nothing before the picture ends
edge=np.minimum.reduce([xx,W-1-xx,yy,H-1-yy])/60;al*=np.clip(edge,0,1)
im=Image.fromarray(np.dstack([np.clip(out,0,255),al*255]).astype('uint8'),'RGBA')
import os;D=os.environ['OUT']+'/public/images/pnm-redesign/'
im.save(D+'us-map-plate-v1.webp',quality=84,method=6,alpha_quality=80)
im.resize((1536,round(H/2)),Image.LANCZOS).save(D+'us-map-plate-v1-sm.webp',quality=84,method=6,alpha_quality=80)
bg=Image.new('RGBA',im.size,(4,9,18,255));bg.alpha_composite(im);bg.convert('RGB').resize((1536,round(H/2)),3).save('/tmp/plate.png');print(im.size)
