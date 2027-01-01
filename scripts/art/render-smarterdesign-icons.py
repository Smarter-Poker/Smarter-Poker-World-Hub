"""The #SmarterDesign control icons.

Dan, 2026-12-31: no icon in a heavy metal frame, and no generic icon either. Where the
approved artwork already has the object, that artwork is the icon. The rest are modelled
in 3D here, in polished steel with domed cobalt enamel under studio light, so they sit
beside it. Do not replace these with flat vector drawings; that was tried and refused.

  pip install bpy shapely pillow
  python scripts/art/render-smarterdesign-icons.py public/images/smarterdesign/icons-v3 [name ...]

land-110m.json is Natural Earth's public-domain coastline, from the world-atlas package.
"""
import math
import os
import re
import sys
import tempfile

import bpy
from mathutils import Vector
from PIL import Image, ImageDraw
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

OUT, ONLY = sys.argv[1], sys.argv[2:]
RENDER, SAMPLES, SIZE, CELL = 512, 200, 192, 256
GLOBE_TURN = float(os.environ.get('GLOBE_TURN', 0))
if os.environ.get('DRAFT'):
    RENDER, SAMPLES = 256, 20

# Dan, same day: "they all need to be forward facing, not weirdly on an angle". Nothing
# here is turned or tilted. Approved art that already faces forward is used as it is;
# the rest of the sheet's objects are modelled below, square to the viewer.
APPROVED_SHEET = 'scripts/art/approved-controls.webp'
NAV_SHEET = 'public/images/pnm-redesign/controls-v3.webp'
# The sheet is 4 by 4 and read by position, so the order cannot change.
CELLS = (
    ('live-games', 'trophy', 'casino', 'home'),
    ('compass', 'map', 'calendar', 'bookmark'),
    ('more', 'event-ticket', 'trophies', 'globe'),
    ('roadtrip', 'alert', 'search', 'directions'),
)
FORWARD_ALREADY = ('trophy', 'casino', 'home', 'more', 'trophies', 'alert')
SHEET_ONLY = ('casino', 'compass', 'map', 'bookmark', 'trophies')


def P(x, y):
    """Outlines are drawn on a 96 grid, y down."""
    return ((x - 48) / 48, (48 - y) / 48)


def path(d, n=28):
    """Absolute M L H V C Z path to a polygon."""
    pts, cur = [], (0, 0)
    for cmd, args in re.findall(r'([MLHVC])([^MLHVCZ]*)', d):
        v = [float(a) for a in re.findall(r'-?[\d.]+', args)]
        if cmd in 'ML':
            for i in range(0, len(v), 2):
                cur = (v[i], v[i + 1])
                pts.append(cur)
        elif cmd in 'HV':
            cur = (v[0], cur[1]) if cmd == 'H' else (cur[0], v[0])
            pts.append(cur)
        else:
            for i in range(0, len(v), 6):
                a, b, c, e = cur, v[i:i + 2], v[i + 2:i + 4], v[i + 4:i + 6]
                for k in range(1, n + 1):
                    t = k / n
                    u = 1 - t
                    pts.append(tuple(u**3 * a[j] + 3 * u * u * t * b[j] + 3 * u * t * t * c[j] + t**3 * e[j] for j in (0, 1)))
                cur = tuple(e)
    return Polygon(pts).buffer(0)


def bar(points, r):
    return LineString(points).buffer(r, quad_segs=16)


def mat(name, color, metallic, rough, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    for key, value in (('Base Color', (*color, 1)), ('Metallic', metallic), ('Roughness', rough), ('Coat Weight', coat), ('Coat Roughness', 0.03)):
        b.inputs[key].default_value = value
    return m


def slab(geom, material, z=0.0, depth=0.12, bevel=0.05):
    """An extruded, round-edged solid. `geom` is the finished outline."""
    cu = bpy.data.curves.new('s', 'CURVE')
    cu.dimensions, cu.fill_mode = '2D', 'BOTH'
    cu.extrude, cu.bevel_depth, cu.bevel_resolution, cu.offset = depth, bevel, 8, -bevel
    for g in (geom.geoms if hasattr(geom, 'geoms') else [geom]):
        for ring_ in [g.exterior, *g.interiors]:
            c = list(ring_.simplify(0.05).coords)[:-1]
            sp = cu.splines.new('POLY')
            sp.points.add(len(c) - 1)
            for p, (x, y) in zip(sp.points, c):
                p.co = (*P(x, y), 0, 1)
            sp.use_cyclic_u = True
    o = bpy.data.objects.new('s', cu)
    o.location.z, o.parent = z, ROOT
    cu.materials.append(material)
    bpy.context.collection.objects.link(o)


def finish(material, parent=None):
    o = bpy.context.object
    o.data.materials.append(material)
    o.parent = parent or ROOT
    return o


def ball(x, y, r, material, z=0.0, squash=1.0):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r / 48, segments=72, ring_count=40, location=(*P(x, y), z))
    bpy.context.object.scale.z = squash
    bpy.ops.object.shade_smooth()
    finish(material)


def rod(a, b, r, material, z=0.0):
    A, B = Vector((*P(*a), z)), Vector((*P(*b), z))
    d = B - A
    bpy.ops.mesh.primitive_cylinder_add(radius=r / 48, depth=d.length, vertices=64, location=(A + B) / 2)
    o = bpy.context.object
    o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    m = o.modifiers.new('b', 'BEVEL')
    m.width, m.segments = r / 48 * .45, 6
    bpy.ops.object.shade_smooth_by_angle()
    finish(material)


def ring(x, y, r, t, material, z=0.0):
    bpy.ops.mesh.primitive_torus_add(major_radius=r / 48, minor_radius=t / 48, major_segments=120, minor_segments=32, location=(*P(x, y), z))
    bpy.ops.object.shade_smooth()
    finish(material)


def soften(g, dome):
    """Round the outline to the dome's radius, or the dome folds over itself in a corner."""
    r = dome * 48 * 1.02
    rounded = g.buffer(-r).buffer(r)
    return g if rounded.is_empty or rounded.area < g.area * .8 else rounded


def framed(g, rim=5.0, depth=.13, dome=.105):
    """Steel body, with cobalt enamel domed above it so light rolls across the face."""
    slab(g, STEEL, 0, depth, .06)
    slab(soften(g.buffer(-rim), dome), BLUE, depth + .06 - dome * .55, .012, dome)


SPADE = path('M0 -15C5 -8 14 -3 14 5C14 11 6 13 2.5 8.5C3 12 4.5 14.5 7 16.5L-7 16.5C-4.5 14.5 -3 12 -2.5 8.5C-6 13 -14 11 -14 5C-14 -3 -5 -8 0 -15Z')


def location():
    framed(path('M48 5C27 5 12 21 12 41C12 64 38 80 48 93C58 80 84 64 84 41C84 21 69 5 48 5Z'), 6.5, .14, .22)
    spade(48, 41, 1.3, .36)


def fullscreen():
    for corner in ([(12, 36), (12, 12), (36, 12)], [(60, 12), (84, 12), (84, 36)], [(84, 60), (84, 84), (60, 84)], [(36, 84), (12, 84), (12, 60)]):
        framed(bar(corner, 9), 4.6)
    framed(Polygon([(48, 30), (66, 48), (48, 66), (30, 48)]).buffer(2), 4, dome=.13)


def back():
    framed(bar([(64, 12), (28, 48), (64, 84)], 12), 5.2)


def close():
    framed(unary_union([bar([(17, 17), (79, 79)], 11), bar([(79, 17), (17, 79)], 11)]), 5)


def saved():
    framed(path('M48 89C28 71 6 55 6 33C6 18 17 9 29 9C38 9 45 14 48 22C51 14 58 9 67 9C79 9 90 18 90 33C90 55 68 71 48 89Z'), 6.5, .13, .26)


def share():
    rod((24, 48), (73, 21), 5, STEEL)
    rod((24, 48), (73, 75), 5, STEEL)
    for x, y in ((23, 48), (73, 20), (73, 76)):
        ball(x, y, 15.5, BLUE, .05)
        ring(x, y, 16.2, 3, STEEL, .05)


def phone():
    framed(affinity.rotate(path('M27 7L40 28C42 31 42 34 39 37L32 44C37 54 43 60 53 65L60 58C63 55 66 55 69 57L89 69C92 71 93 74 92 77C88 88 79 93 69 92C36 88 8 60 4 27C3 17 8 8 19 4C22 3 25 4 27 7Z'), 45), 5.2, .13, .12)


def menu():
    for y in (20, 48, 76):
        framed(bar([(17, y), (79, y)], 10.5), 4.6)


def turned(profile, x, parent=None):
    """A solid of revolution standing upright: (y0, y1, r0, r1, material, sides) per part."""
    for y0, y1, r0, r1, m, sides in profile:
        bpy.ops.mesh.primitive_cone_add(vertices=sides, radius1=r1 / 48, radius2=r0 / 48, depth=abs(y1 - y0) / 48, location=(*P(x, (y0 + y1) / 2), 0), rotation=(-math.pi / 2, 0, 0))
        o = bpy.context.object
        md = o.modifiers.new('b', 'BEVEL')
        md.width, md.segments = .025, 5
        if sides > 12:
            bpy.ops.object.shade_smooth_by_angle()
        finish(m, parent)


def edit():
    turned(((2, 13, 13, 13, BLUE, 64), (13, 22, 14.5, 14.5, STEEL, 64), (22, 62, 14, 14, BLUE, 6), (62, 84, 13, 1.2, STEEL, 64)), 48)
    framed(bar([(20, 92), (76, 92)], 4.5), 2.2, .06, .05)


def filters():
    for y, x in ((18, 64), (48, 31), (78, 60)):
        rod((7, y), (89, y), 4.6, STEEL)
        ball(x, y, 13.5, BLUE, .02)
        ring(x, y, 14.2, 3, STEEL, .02)


def community():
    for x, y, s, z in ((22, 31, .8, -.22), (74, 31, .8, -.22), (48, 30, 1.06, .14)):
        ball(x, y, 15 * s, STEEL, z)
        g = path(f'M{x-25*s} {y+54*s}C{x-26*s} {y+30*s} {x-15*s} {y+20*s} {x} {y+20*s}C{x+15*s} {y+20*s} {x+26*s} {y+30*s} {x+25*s} {y+54*s}Z')
        slab(g, STEEL, z, .14 * s, .07)
        slab(soften(g.buffer(-4.2 * s), .13 * s), BLUE, z + .11, .02, .13 * s)


def info():
    framed(Point(48, 48).buffer(43, quad_segs=48), 6.5, .10, .30)
    ball(48, 27, 7.4, STEEL, .27, .8)
    slab(path('M39 41H54V67H60V75H36V67H42V49H39Z'), STEEL, .22, .1, .045)


def review():
    import bmesh
    for R, r, h, m, z in ((1.04, .47, .2, STEEL, 0), (.80, .36, .34, BLUE, .06)):
        me = bpy.data.meshes.new('st')
        bm = bmesh.new()
        top, bot = bm.verts.new((0, 0, h)), bm.verts.new((0, 0, -h))
        vs = [bm.verts.new((math.sin(k * math.pi / 5) * (r if k % 2 else R), math.cos(k * math.pi / 5) * (r if k % 2 else R) - .06, 0)) for k in range(10)]
        for k in range(10):
            bm.faces.new((top, vs[(k + 1) % 10], vs[k]))
            bm.faces.new((bot, vs[k], vs[(k + 1) % 10]))
        bm.to_mesh(me)
        o = bpy.data.objects.new('st', me)
        o.location.z, o.parent = z, ROOT
        me.materials.append(m)
        bpy.context.collection.objects.link(o)
        md = o.modifiers.new('b', 'BEVEL')
        md.width, md.segments = .02, 4


def facets(outline, peak, height, material, z):
    """Cut-gem faces from an outline up to one peak."""
    me = bpy.data.meshes.new('f')
    top = len(outline)
    me.from_pydata([(*P(x, y), 0) for x, y in outline] + [(*P(*peak), height)], [], [(i, top, (i + 1) % top) for i in range(top)])
    o = bpy.data.objects.new('f', me)
    o.location.z, o.parent = z, ROOT
    me.materials.append(material)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')


def spade(x, y, size, z):
    edge = .026 * size
    g = affinity.translate(affinity.scale(SPADE, size, size, origin=(0, 0)), x, y)
    slab(soften(g, edge), STEEL, z, .05, edge)


def rect(x0, y0, x1, y1, r):
    return box(x0 + r, y0 + r, x1 - r, y1 - r).buffer(r, quad_segs=16)


class group:
    """Build a part in place, then move, size or fold it as one."""
    def __init__(self, x=48, y=48, z=0.0, size=1.0, fold=0.0):
        self.at = (x, y, z, size, fold)

    def __enter__(self):
        global ROOT
        x, y, z, size, fold = self.at
        self.outer, o = ROOT, bpy.data.objects.new('g', None)
        bpy.context.collection.objects.link(o)
        o.parent, o.location, o.scale = ROOT, (*P(x, y), z), (size,) * 3
        o.rotation_euler.y = math.radians(fold)
        ROOT = o

    def __exit__(self, *_):
        global ROOT
        ROOT = self.outer


def chip():
    slab(Point(48, 48).buffer(47, quad_segs=48), BLUE, 0, .10, .07)
    for k in range(8):
        a = math.radians(k * 45 + 22.5)
        wedge = Polygon([(48, 48)] + [(48 + 80 * math.cos(a + t), 48 + 80 * math.sin(a + t)) for t in (-.2, 0, .2)])
        edge = Point(48, 48).buffer(47.6, quad_segs=48).difference(Point(48, 48).buffer(34.5, quad_segs=48))
        slab(wedge.intersection(edge), STEEL, .03, .11, .05)
    ring(48, 48, 32, 2.6, STEEL, .17)
    slab(Point(48, 48).buffer(30, quad_segs=48), BLUE, .12, .02, .12)
    spade(48, 46.5, 1.25, .25)


def compass():
    ring(48, 8, 7, 2.6, STEEL)
    turned(((13, 20, 5, 6, STEEL, 64),), 48)
    slab(Point(48, 55).buffer(36, quad_segs=48), BLUE, -.02, .05, .05)
    ring(48, 55, 36, 5.2, STEEL, .05)
    ring(48, 55, 28.5, .7, STEEL, .09)
    for k in range(24):
        a = math.radians(k * 15)
        rod((48 + 25 * math.cos(a), 55 + 25 * math.sin(a)), (48 + 27.5 * math.cos(a), 55 + 27.5 * math.sin(a)), .5, STEEL, .09)
    for count, long, short, turn, h, z in ((4, 19, 5, 45, .08, .09), (4, 29, 6.5, 0, .16, .1)):
        pts = []
        for k in range(count * 2):
            a, r = math.radians(turn - 90 + k * 180 / count), short if k % 2 else long
            pts.append((48 + r * math.cos(a), 55 + r * math.sin(a)))
        facets(pts, (48, 55), h, STEEL, z)
    facets([(48, 24), (55, 55), (41, 55)], (48, 52), .2, BLUE, .15)
    ball(48, 55, 4.6, STEEL, .3)


def town_map():
    roads = (
        ((-20, 34), (20, 30)), ((-4, 8), (-4, 32)), ((-20, 62), (0, 58), (20, 64)), ((2, 60), (2, 88)),
    ), (((-20, 30), (20, 34)), ((-20, 64), (20, 60)), ((-8, 62), (-8, 88))), (
        ((-20, 34), (20, 28)), ((4, 8), (4, 31)), ((-20, 60), (20, 66)), ((-3, 62), (-3, 88)))
    for k, (x, fold) in enumerate(((19, 20), (48, -20), (77, 20))):
        with group(x, 48, 0, 1, fold):
            sheet = rect(32.5, 10, 63.5, 86, 1.5)
            slab(sheet, STEEL, 0, .03, .025)
            inner = sheet.buffer(-3)
            lines = unary_union([bar([(48 + a, b) for a, b in road], 1.3) for road in roads[k]])
            slab(inner.difference(lines).buffer(-.2), BLUE, .05, .015, .022)
    with group(48, 40, .42, .46):
        location()


def calendar():
    framed(rect(7, 16, 89, 90, 9), 5.5, .1, .09)
    slab(rect(13, 22, 83, 37, 4), STEEL, .24, .03, .035)
    for x in (23, 39.7, 56.3, 73):
        rod((x, 7), (x, 28), 3.6, STEEL, .34)
    for row in range(3):
        for col in range(4):
            x, y = 23 + col * 16.7, 49 + row * 14
            if (col, row) == (2, 1):
                spade(x, y - .5, .46, .25)
            else:
                slab(rect(x - 5, y - 4, x + 5, y + 4, 1.6), STEEL, .24, .02, .03)


def bookmark():
    framed(path('M20 6H76V90L48 68L20 90Z').buffer(-3).buffer(3), 6, .12, .16)
    spade(48, 36, 1.15, .27)


def ticket(z):
    g = rect(2, 24, 94, 76, 4)
    for y in (32, 42.7, 53.3, 64):
        for x in (2, 94):
            g = g.difference(Point(x, y + 2).buffer(3.4))
    with group(48, 48, z):
        framed(g.buffer(-.8).buffer(.8), 4, .07, .07)
        for x in (19, 77):
            for y in range(33, 70, 7):
                slab(rect(x - 1, y - 2.2, x + 1, y + 2.2, .9), STEEL, .17, .02, .018)


def event_ticket():
    with group(48, 31, -.3, .84):
        ticket(0)
    with group(48, 57, .1):
        ticket(0)
        spade(48, 48, 1.15, .17)


def globe():
    import bmesh
    tex = world_picture()
    earth = mat('earth', (1, 1, 1), .35, .25, .7)
    nt = earth.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    img = nt.nodes.new('ShaderNodeTexImage')
    img.image = bpy.data.images.load(tex)
    nt.links.new(img.outputs[0], b.inputs['Base Color'])
    bpy.ops.mesh.primitive_uv_sphere_add(radius=29 / 48, segments=128, ring_count=64, location=(*P(48, 38), 0))
    bpy.ops.object.shade_smooth()
    o = bpy.context.object
    o.rotation_euler = (-math.pi / 2, 0, 0)
    o.rotation_euler.rotate_axis('Z', math.radians(GLOBE_TURN))
    finish(earth)
    ring(48, 38, 33.5, 2.6, STEEL)
    for y in (3, 73):
        ball(48, y, 4, STEEL)
    turned(((74, 82, 3.6, 5, STEEL, 64), (82, 86, 9, 17, STEEL, 96), (86, 91, 23, 24, BLUE, 96), (91, 95, 25.5, 26.5, STEEL, 96)), 48)


def world_picture():
    """The world's land (Natural Earth, public domain) in steel on cobalt, with grid lines."""
    import json
    topo = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'land-110m.json')))
    (sx, sy), (tx, ty) = topo['transform']['scale'], topo['transform']['translate']
    arcs = []
    for arc in topo['arcs']:
        x = y = 0
        pts = []
        for dx, dy in arc:
            x, y = x + dx, y + dy
            pts.append((x * sx + tx, y * sy + ty))
        arcs.append(pts)
    W, H = 4096, 2048
    im = Image.new('RGB', (W, H), (3, 20, 138))
    d = ImageDraw.Draw(im)
    at = lambda p: ((p[0] + 180) / 360 * W, (90 - p[1]) / 180 * H)
    for lon in range(0, 360, 20):
        d.line([(lon / 360 * W, 0), (lon / 360 * W, H)], fill=(120, 140, 190), width=9)
    for lat in range(20, 180, 20):
        d.line([(0, lat / 180 * H), (W, lat / 180 * H)], fill=(120, 140, 190), width=9)
    for shape in topo['objects']['land']['geometries']:
        for poly in shape['arcs'] if shape['type'] == 'MultiPolygon' else [shape['arcs']]:
            outline = [at(p) for a in poly[0] for p in (arcs[a] if a >= 0 else arcs[~a][::-1])]
            d.polygon(outline, fill=(226, 230, 238))
    out = os.path.join(tempfile.gettempdir(), 'smarterdesign-earth.png')
    im.save(out)
    return out


def roadtrip():
    slab(bar([(34, 26), (34, 11), (62, 11), (62, 26)], 4.4), STEEL, -.05, .06, .05)
    slab(bar([(38, 11), (58, 11)], 5), BLUE, 0, .07, .07)
    framed(rect(3, 23, 93, 88, 9), 3.2, .13, .11)
    for x in (27, 69):
        slab(rect(x - 5, 24, x + 5, 87, 1), BLUE, .24, .03, .03)
        for e in (-4.4, 4.4):
            rod((x + e, 26), (x + e, 85), .7, STEEL, .3)
        frame = rect(x - 8, 46, x + 8, 62, 2.5)
        slab(frame.difference(frame.buffer(-4)), STEEL, .31, .03, .028)
        rod((x, 47), (x, 57), 1.3, STEEL, .36)
    body = rect(3, 23, 93, 88, 9)
    for cx, cy in ((3, 23), (93, 23), (3, 88), (93, 88)):
        slab(body.intersection(Point(cx, cy).buffer(17)).buffer(-.5).buffer(.5), STEEL, .1, .14, .05)
    spade(48, 54, .72, .27)


def search():
    glass = mat('glass', (.50, .66, .90), .35, .12, 1)
    slab(Point(48, 32).buffer(25, quad_segs=48), glass, 0, .01, .16)
    ring(48, 32, 26.5, 4.6, STEEL, .05)
    turned(((60, 65, 5, 5, STEEL, 64), (65, 69, 7.5, 7.5, STEEL, 64), (69, 89, 7, 8, BLUE, 64), (89, 94, 8.8, 8, STEEL, 64)), 48)


def directions():
    outer = Polygon([(48, 3), (90, 91), (48, 73), (6, 91)])
    slab(outer.buffer(-2).buffer(2), STEEL, 0, .11, .06)
    facets([(48, 15), (79, 81), (48, 67.5), (17, 81)], (48, 62), .34, BLUE, .165)


MODELS = {
    'location': location, 'fullscreen': fullscreen, 'back': back, 'close': close, 'saved': saved,
    'share': share, 'phone': phone, 'menu': menu, 'edit': edit, 'filter': filters,
    'community': community, 'info': info, 'review': review,
    'live-games': chip, 'compass': compass, 'map': town_map, 'calendar': calendar,
    'bookmark': bookmark, 'event-ticket': event_ticket, 'globe': globe, 'roadtrip': roadtrip,
    'search': search, 'directions': directions,
}


def studio():
    global ROOT, STEEL, BLUE
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    ROOT = bpy.data.objects.new('root', None)
    bpy.context.collection.objects.link(ROOT)
    STEEL = mat('steel', (.78, .79, .81), 1, .12)
    BLUE = mat('cobalt', (.003, .020, .40), .80, .22, .7)
    # Dark and bright bands around the object are what polished metal shows.
    sc.world = bpy.data.worlds.new('w')
    sc.world.use_nodes = True
    nt = sc.world.node_tree
    nodes = {n.type: n for n in nt.nodes}
    bg = nodes.get('BACKGROUND') or nt.nodes.new('ShaderNodeBackground')
    out = nodes.get('OUTPUT_WORLD') or nt.nodes.new('ShaderNodeOutputWorld')
    tc, sep, scale, ramp = (nt.nodes.new('ShaderNode' + n) for n in ('TexCoord', 'SeparateXYZ', 'MapRange', 'ValToRGB'))
    scale.inputs[1].default_value, scale.inputs[2].default_value = -1, 1
    for a, b in ((bg.outputs[0], out.inputs[0]), (tc.outputs['Generated'], sep.inputs[0]), (sep.outputs['Y'], scale.inputs[0]), (scale.outputs[0], ramp.inputs[0]), (ramp.outputs[0], bg.inputs[0])):
        nt.links.new(a, b)
    bg.inputs[1].default_value = 1
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0, (.012, .014, .022, 1)
    e[1].position, e[1].color = 1, (.84, .88, 1, 1)
    for pos, col in ((.40, (.10, .11, .14, 1)), (.49, (.03, .032, .045, 1)), (.56, (.50, .53, .60, 1)), (.72, (.13, .14, .18, 1))):
        e.new(pos).color = col
    for loc, wide, high, power, color in (((-2.4, 3.0, 3.4), 2.6, .8, 170, (1, 1, 1)), ((3.2, 1.0, 2.4), .5, 3.2, 60, (.8, .9, 1)), ((0, -3.2, 1.8), 3.0, .7, 45, (.6, .72, 1)), ((-3.4, -.6, 2.0), .5, 2.6, 45, (.6, .8, 1))):
        lamp = bpy.data.lights.new('a', 'AREA')
        lamp.energy, lamp.color, lamp.shape, lamp.size, lamp.size_y = power, color, 'RECTANGLE', wide, high
        o = bpy.data.objects.new('a', lamp)
        o.location, o.rotation_euler = loc, (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.collection.objects.link(o)
    cam = bpy.data.cameras.new('c')
    cam.angle = math.radians(25.5)
    sc.camera = bpy.data.objects.new('c', cam)
    sc.camera.location = (0, 0, 6)
    bpy.context.collection.objects.link(sc.camera)
    sc.render.engine = 'CYCLES'
    sc.cycles.samples, sc.cycles.use_denoising, sc.cycles.max_bounces = SAMPLES, True, 8
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = RENDER
    sc.render.image_settings.file_format, sc.render.image_settings.color_mode = 'PNG', 'RGBA'
    sc.view_settings.view_transform, sc.view_settings.look, sc.view_settings.exposure = 'AgX', 'AgX - Very High Contrast', .75
    return sc


def house_colours(art):
    """No yellow and no green on Smarter.Poker: gold light turns steel blue, plants turn cobalt."""
    alpha = art.getchannel('A')
    h, s, v = art.convert('RGB').convert('HSV').split()
    warm = h.point(lambda x: 255 if 12 < x < 125 else 0)
    h.paste(153, mask=warm)
    s = Image.composite(s.point(lambda x: round(x * .62)), s, warm)
    out = Image.merge('HSV', (h, s, v)).convert('RGB')
    out.putalpha(alpha)
    return out


def fitted(art, space, fill):
    """Every object fills the same share of its space, centred."""
    art = art.crop(art.getchannel('A').point(lambda a: 255 if a > 12 else 0).getbbox())
    k = space * fill / max(art.size)
    art = art.resize((round(art.width * k), round(art.height * k)), Image.LANCZOS)
    canvas = Image.new('RGBA', (space, space))
    canvas.paste(art, ((space - art.width) // 2, (space - art.height) // 2))
    return canvas


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    approved = Image.open(APPROVED_SHEET).convert('RGBA')
    nav = Image.open(NAV_SHEET).convert('RGBA') if ONLY and os.path.exists(NAV_SHEET) else Image.new('RGBA', (CELL * 4, CELL * 4))
    cells = {name: (col, row) for row, names in enumerate(CELLS) for col, name in enumerate(names)}
    for name in sorted({*cells, *MODELS}):
        if ONLY and name not in ONLY:
            continue
        if name in FORWARD_ALREADY:
            size = approved.width / 4
            col, row = cells[name]
            art = approved.crop((round(col * size), round(row * size), round((col + 1) * size), round((row + 1) * size)))
            art = house_colours(art) if name == 'casino' else art
        else:
            scene = studio()
            MODELS[name]()
            with tempfile.TemporaryDirectory() as tmp:
                scene.render.filepath = os.path.join(tmp, 'i.png')
                bpy.ops.render.render(write_still=True)
                art = Image.open(scene.render.filepath).convert('RGBA')
        if name not in SHEET_ONLY:
            fitted(art, SIZE, .81).save(os.path.join(OUT, name + '.webp'), quality=88, method=6)
        if name in cells:
            col, row = cells[name]
            nav.paste(fitted(art, CELL, .88), (col * CELL, row * CELL))
    nav.save(NAV_SHEET, quality=86, method=6)
