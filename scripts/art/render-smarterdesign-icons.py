"""The #SmarterDesign control icons.

Dan, 2026-12-31: no icon in a heavy metal frame, and no generic icon either. Where the
approved artwork already has the object, that artwork is the icon. The rest are modelled
in 3D here, in polished steel with domed cobalt enamel under studio light, so they sit
beside it. Do not replace these with flat vector drawings; that was tried and refused.

  pip install bpy shapely pillow
  python scripts/art/render-smarterdesign-icons.py public/images/smarterdesign/icons-v2 [name ...]
"""
import math
import os
import re
import sys
import tempfile

import bpy
from mathutils import Vector
from PIL import Image
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

OUT, ONLY = sys.argv[1], sys.argv[2:]
RENDER, SAMPLES, SIZE = 384, 200, 192

# Cells of the approved sheet (4 by 4), as column, row.
SHEET = 'public/images/pnm-redesign/controls.webp'
APPROVED = {
    'live-games': (0, 0), 'trophy': (1, 0), 'home': (3, 0), 'calendar': (2, 1),
    'more': (0, 2), 'event-ticket': (1, 2), 'globe': (3, 2), 'roadtrip': (0, 3),
    'alert': (1, 3), 'search': (2, 3), 'directions': (3, 3),
}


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
    slab(affinity.translate(affinity.scale(SPADE, 1.25, 1.25, origin=(0, 0)), 48, 41), STEEL, .27, .16, .045)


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
    framed(path('M27 7L40 28C42 31 42 34 39 37L32 44C37 54 43 60 53 65L60 58C63 55 66 55 69 57L89 69C92 71 93 74 92 77C88 88 79 93 69 92C36 88 8 60 4 27C3 17 8 8 19 4C22 3 25 4 27 7Z'), 5.2, .13, .12)


def menu():
    for y in (20, 48, 76):
        framed(bar([(17, y), (79, y)], 10.5), 4.6)


def edit():
    tilt = bpy.data.objects.new('p', None)
    bpy.context.collection.objects.link(tilt)
    tilt.parent = ROOT
    for y0, y1, r0, r1, m, sides in ((-54, -28, 1.2, 13, STEEL, 64), (-28, 26, 14, 14, BLUE, 6), (26, 36, 15, 15, STEEL, 64), (36, 50, 13.5, 13.5, BLUE, 64)):
        bpy.ops.mesh.primitive_cone_add(vertices=sides, radius1=r0 / 48, radius2=r1 / 48, depth=abs(y1 - y0) / 48, location=(0, (y0 + y1) / 96, 0), rotation=(-math.pi / 2, 0, 0))
        md = bpy.context.object.modifiers.new('b', 'BEVEL')
        md.width, md.segments = .025, 5
        if sides > 12:
            bpy.ops.object.shade_smooth_by_angle()
        finish(m, tilt)
    tilt.rotation_euler.z = -math.radians(45)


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


MODELS = {
    'location': location, 'fullscreen': fullscreen, 'back': back, 'close': close, 'saved': saved,
    'share': share, 'phone': phone, 'menu': menu, 'edit': edit, 'filter': filters,
    'community': community, 'info': info, 'review': review,
}


def studio():
    global ROOT, STEEL, BLUE
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    ROOT = bpy.data.objects.new('root', None)
    bpy.context.collection.objects.link(ROOT)
    STEEL = mat('steel', (.80, .84, .90), 1, .13)
    BLUE = mat('cobalt', (.010, .060, .47), .86, .24, 1)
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
    e[0].position, e[0].color = 0, (.010, .018, .040, 1)
    e[1].position, e[1].color = 1, (.75, .85, 1, 1)
    for pos, col in ((.40, (.03, .05, .10, 1)), (.50, (.02, .03, .06, 1)), (.56, (.45, .55, .70, 1)), (.72, (.16, .21, .30, 1))):
        e.new(pos).color = col
    for loc, wide, high, power, color in (((-2.4, 3.0, 3.4), 2.6, .8, 170, (1, 1, 1)), ((3.2, 1.0, 2.4), .5, 3.2, 60, (.8, .9, 1)), ((0, -3.2, 1.8), 3.0, .7, 45, (.25, .5, 1)), ((-3.4, -.6, 2.0), .5, 2.6, 45, (.6, .8, 1))):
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
    sc.view_settings.view_transform, sc.view_settings.look, sc.view_settings.exposure = 'AgX', 'AgX - High Contrast', .7
    return sc


def save(image, name):
    image.save(os.path.join(OUT, name + '.webp'), quality=88, method=6)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    sheet = Image.open(SHEET).convert('RGBA')
    cell = sheet.width / 4
    for name, (col, row) in APPROVED.items():
        if ONLY and name not in ONLY:
            continue
        art = sheet.crop((round(col * cell), round(row * cell), round((col + 1) * cell), round((row + 1) * cell)))
        art = art.crop(art.getchannel('A').point(lambda a: 255 if a > 12 else 0).getbbox())
        art.thumbnail((156, 156), Image.LANCZOS)
        canvas = Image.new('RGBA', (SIZE, SIZE))
        canvas.paste(art, ((SIZE - art.width) // 2, (SIZE - art.height) // 2))
        save(canvas, name)
    for name, build in MODELS.items():
        if ONLY and name not in ONLY:
            continue
        scene = studio()
        build()
        ROOT.rotation_euler = (math.radians(-17), math.radians(21), 0)
        with tempfile.TemporaryDirectory() as tmp:
            scene.render.filepath = os.path.join(tmp, 'i.png')
            bpy.ops.render.render(write_still=True)
            save(Image.open(scene.render.filepath).convert('RGBA').resize((SIZE, SIZE), Image.LANCZOS), name)
