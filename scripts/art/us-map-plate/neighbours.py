import json
from shapely.geometry import shape,box,mapping
from shapely.ops import linemerge
c=box(-131,20,-60,53.5)
f=shape(json.load(open('foreign.json'))).buffer(0).intersection(c).simplify(.0035)
polys=[p for p in f.geoms if p.area>.0015]
l=shape(json.load(open('usline.json'))).intersection(box(-129,24,-65,49.9))
l=linemerge([g for g in l.geoms if g.geom_type=='LineString']).simplify(.0035)
ls=[x for x in l.geoms if x.length>.12]
json.dump({'foreign':[list(p.exterior.coords) for p in polys],'near':[list(x.coords) for x in ls]},open('near.json','w'))
print(len(polys),sum(len(p.exterior.coords) for p in polys),len(ls),sum(len(x.coords) for x in ls))
