"""Blender batch export of the Bay and its markers. +Y is north, +Z up. The boats are in boats.py."""
import json
import math
import random
import struct
import sys
from contextlib import contextmanager
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

land, output = map(Path, sys.argv[sys.argv.index("--") + 1:])
output.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
verts, layers = [], {}
layer = None
lamps = {}
WATER = 1.2

@contextmanager
def detail(name):
    # Keep one vertex list until export so rotations can span several layers.
    global layer
    previous, layer = layer, name
    try:
        yield
    finally:
        layer = previous

navy, white, blue, cyan = "102c48", "f5fbfc", "1762aa", "51c2d4"
glass, gold, rubber, metal = "19455e", "ffbc14", "152638", "a1bbcb"

def poly(points, color):
    i = len(verts)
    verts.extend(points)
    layers.setdefault(layer, []).append((range(i, len(verts)), color))

def surface(points, faces, color):
    # Faces that share corners export at a fraction of the size. They are lit
    # as one smooth shape, for things too small or too flat to show an edge.
    i = len(verts)
    verts.extend(points)
    layers.setdefault(layer, []).extend(([i+j for j in f], "~"+color) for f in faces)

def loft(a, b, color, capped=True):
    if capped:
        # Nothing sees an underside that rests on the ground or in the water.
        if max(p[2] for p in a) > .00152:
            poly(a[::-1], color)
        poly(b, color)
    for i in range(len(a)):
        poly([a[i-1], a[i], b[i], b[i-1]], color)

def box(x,y,z,w,d,h,color):
    def ring(alt):
        return [(x+i*w/2,y+j*d/2,alt) for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    loft(ring(z-h/2),ring(z+h/2),color)

def post(a,b,r,c,n=8,capped=True):
    axis=(Vector(b)-Vector(a)).normalized()
    x=axis.orthogonal().normalized()*r
    y=axis.cross(x)
    points=[x*math.cos(i*math.tau/n)+y*math.sin(i*math.tau/n) for i in range(n)]
    loft([Vector(a)+v for v in points],[Vector(b)+v for v in points],c,capped)

def linear(c): return c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4

def part(name, polygons, water=0):
    points, faces = [], []
    # Share vertices across the land surface for smooth lighting. Keep
    # crisp edges on the cliffs, buildings and the rest of the models.
    shared = {}
    for indices, _ in polygons:
        for i in indices:
            if i not in shared:
                shared[i] = len(points)
                x,y,z = verts[i]
                points.append((x,y,z-water*.001))
        faces.append(tuple(shared[i] for i in indices))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    rgb = mesh.color_attributes.new(name="Color",type="FLOAT_COLOR",domain="CORNER")
    for face, (indices, color) in zip(mesh.polygons, polygons):
        face.use_smooth = isinstance(color, int) or color[0] == "~"
        for i, index in zip(face.loop_indices, indices):
            paint,_,own = (grass(verts[index][2]-.0015, color) if isinstance(color, int) else color.lstrip("~")).partition("+")
            red,green,blue = [linear(b/255) for b in bytes.fromhex(paint)]
            rgb.data[i].color = (red,green,blue+int(own or 0)*.001,1)
    obj = bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    attr = nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Color"
    mat.node_tree.links.new(attr.outputs["Color"], nodes.get("Principled BSDF").inputs["Base Color"])
    mesh.materials.append(mat)
    return obj

def compact(path):
    # Pack each vertex into 24 bytes in place of 36: float positions, rounded to
    # a thousandth of a millimetre so that they compress well, normals as bytes
    # and colours as 16-bit fractions. Vertices that come out equal are shared.
    data = path.read_bytes()
    size = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20+size])
    views, accessors, body = [], [], bytearray()
    kinds = {np.dtype(np.float32): 5126, np.dtype(np.int8): 5120, np.dtype(np.uint16): 5123, np.dtype(np.uint32): 5125}
    def read(index, kind, width):
        accessor = doc["accessors"][index]
        start = 28+size+doc["bufferViews"][accessor["bufferView"]].get("byteOffset", 0)+accessor.get("byteOffset", 0)
        return np.frombuffer(data, kind, accessor["count"]*width, start).reshape(-1, width)
    def write(values, **more):
        # Rows of three small numbers are padded to whole words.
        rows = np.pad(values, ((0,0),(0,1))) if values.shape[1] == 3 and values.itemsize < 4 else values
        view = {"buffer": 0, "byteOffset": len(body), "byteLength": rows.nbytes, "target": 34962 if values.shape[1] == 3 else 34963}
        if rows is not values:
            view["byteStride"] = rows.shape[1]*rows.itemsize
        views.append(view)
        accessors.append({"bufferView": len(views)-1, "componentType": kinds[values.dtype], "count": len(values),
                          "type": "VEC3" if values.shape[1] == 3 else "SCALAR", **more})
        body.extend(rows.tobytes()+b"\0"*(-rows.nbytes % 4))
        return len(accessors)-1
    for mesh in doc["meshes"]:
        for primitive in mesh["primitives"]:
            attributes = primitive["attributes"]
            wide = doc["accessors"][primitive["indices"]]["componentType"] == 5125
            corners = read(primitive["indices"], np.uint32 if wide else np.uint16, 1)
            position = (np.round(read(attributes["POSITION"], np.float32, 3)*2**20)/2**20+0.0).astype(np.float32)
            normal = np.round(read(attributes["NORMAL"], np.float32, 3)*127).astype(np.int8)
            color = np.round(np.clip(read(attributes["COLOR_0"], np.float32, 3), 0, 1)*65535).astype(np.uint16)
            _, first, same = np.unique(np.hstack((position, normal, color)).astype(np.float64), axis=0, return_index=True, return_inverse=True)
            order = np.argsort(first)
            place = np.empty(len(order), np.uint32)
            place[order] = np.arange(len(order))
            keep, corners = first[order], place[same.ravel()][corners]
            position = position[keep]
            primitive["attributes"] = {
                "POSITION": write(position, min=position.min(axis=0).tolist(), max=position.max(axis=0).tolist()),
                "NORMAL": write(normal[keep], normalized=True), "COLOR_0": write(color[keep], normalized=True)}
            primitive["indices"] = write(corners if len(keep) > 65535 else corners.astype(np.uint16))
    doc.update(accessors=accessors, bufferViews=views, buffers=[{"byteLength": len(body)}],
               extensionsUsed=["KHR_mesh_quantization"], extensionsRequired=["KHR_mesh_quantization"])
    head = json.dumps(doc, separators=(",", ":")).encode()
    head += b" "*(-len(head) % 4)
    path.write_bytes(struct.pack("<4sIIII", b"glTF", 2, 28+len(head)+len(body), len(head), 0x4E4F534A)+head
                     +struct.pack("<II", len(body), 0x004E4942)+body)

def export(name, water=0):
    objects = [part(key or name, layers[key], water) for key in (None,"blocks","buildings","trees") if key in layers]
    bpy.ops.export_scene.gltf(filepath=str(output/(name+".glb")),export_format="GLB",
                              use_selection=True,export_vertex_color="MATERIAL")
    if name == "bay": compact(output/"bay.glb")
    for obj in objects:
        print(obj.name, len(obj.data.loop_triangles), "triangles")
        obj.select_set(False)
    verts.clear()
    layers.clear()

# Local landmark dimensions are in millimetres on the tabletop, with level
# land at 1.5 and the water at WATER, so the shore is a low bank. Piles, piers
# and walls start lower and go under. The export puts the water at 0. The anchor
# positions follow the map. Taller silhouettes keep their shape at arm's length.
def block(x,y,z,w,d,h,c):
    box(x*.001,y*.001,(z+h/2)*.001,w*.001,d*.001,h*.001,c)

def rod(a,b,r,c,n=6,capped=True):
    post(Vector(a)*.001,Vector(b)*.001,r*.001,c,n,capped)

def wire(a,b,r,c,n=3):
    # A thin member whose ends are inside what it joins.
    rod(a,b,r,c,n,False)

def lamp(kind,x,y,z):
    # A light that comes on after dark. It is a loose vertex, so it moves with what it stands on.
    lamps.setdefault(kind,[]).append(len(verts))
    verts.append((x*.001,y*.001,z*.001))

def string(kind,a,b,gap,ends=False):
    # Lights at even steps along a line.
    n=max(1,round(math.dist(a,b)/gap))
    for i in range(n+1 if ends else n):
        t=i/n if ends else (i+.5)/n
        lamp(kind,*(p+(q-p)*t for p,q in zip(a,b)))

def turn(start,x,y,angle):
    cs,sn=math.cos(angle),math.sin(angle)
    for i in range(start,len(verts)):
        u,v,h=verts[i]
        verts[i]=(x*.001+u*cs-v*sn,y*.001+u*sn+v*cs,h)

def shrink(start,x,y,z,k,angle=0,tall=None):
    # Scale a finished model about its base, its height by 'tall' when that differs.
    cs,sn=k*math.cos(angle),k*math.sin(angle)
    for i in range(start,len(verts)):
        u,v,h=verts[i]
        u,v=u-x*.001,v-y*.001
        verts[i]=(x*.001+u*cs-v*sn,y*.001+u*sn+v*cs,z*.001+(h-z*.001)*(tall or k))

def taper(x,y,z,w,d,topw,topd,h,c,n=4):
    def ring(alt,a,b):
        half=math.pi/n
        return [((x+a*.5*math.cos(i*2*half+half)/math.cos(half))*.001,
                 (y+b*.5*math.sin(i*2*half+half)/math.cos(half))*.001,alt*.001) for i in range(n)]
    loft(ring(z,w,d),ring(z+h,topw,topd),c)

TALL=1.25  # how much taller than the ground's scale a building stands
METRE=TALL/36  # a metre of height, in millimetres

steel,ice,slate,concrete="7795a8","e4f3f7","405e76","bbcbd0"
PAVED="3e6074"  # a bridge's pavement, which look.json lights after dark
terra,teal,cream,ochre="cd6244","26858c","fff0cf","edaa59"
leaf,pine="599c65","307f67"

def road(a,b,width=3.1,gap=2.2):
    x,y,z=a
    u,v,h=b
    # Join adjacent deck sections with a slight overlap at each bend.
    start=len(verts)
    length=math.hypot(x-u,y-v)
    def cross(t,e):
        return [(t*.001,s*.001,(e+dz)*.001) for s,dz in
                [(-width/2,-.65),(width/2,-.65),(width/2,0),(-width/2,0)]]
    loft(cross(-.12,z),cross(length+.12,h),PAVED)
    for k in (-1,1):
        rod((0,k*width/2,z),(length,k*width/2,h),.135,ice,4)
    rod((0,0,z),(length,0,h),.065,cream,4)
    for k in (-1,1): string("deck",(0,k*width/2,z+.35),(length,k*width/2,h+.35),gap)
    turn(start,x,y,math.atan2(v-y,u-x))

BRIDGE=5  # the road deck of the Bay Bridge

def truss(xs,half,high,low,c,r=.07):
    """Two braced sides along x. `high` and `low` give the heights of their edges."""
    for k in (-1,1):
        for i,(p,q) in enumerate(zip(xs,xs[1:])):
            a,b,d,e=(p,k*half,high(p)),(q,k*half,high(q)),(p,k*half,low(p)),(q,k*half,low(q))
            wire(a,b,r*1.25,c,4)
            wire(d,e,r*1.25,c,4)
            wire(*((d,b) if i%2 else (a,e)),r*.8,c,4)
            if i: wire(a,d,r*.7,c,4)

def suspended(cable,x0,x1,n,half,z,r,c,gap=.8):
    """Two cables from x0 to x1, with a hanger down to the deck at every step."""
    for k in (-1,1):
        for i in range(n):
            u,v=x0+(x1-x0)*i/n,x0+(x1-x0)*(i+1)/n
            a,b=(u,k*half,cable(u)),(v,k*half,cable(v))
            wire(a,b,r,c,5)
            string("cable",a,b,gap)
            if i: wire((u,k*half,z),a,r*.36,c)

def suspension(a,b):
    """The Bay Bridge's west span: two suspension bridges end to end, with one road over the other."""
    x,y=a
    dx,dy=b[0]-x,b[1]-y
    length=math.hypot(dx,dy)
    start=len(verts)
    paint,silver="a3b2ba","d5e1e6"
    top,z,w=12.8,BRIDGE,1.75
    under=z-1.6
    road((0,0,z),(length,0,z),w*2,1.1)
    block(length/2,0,under-.12,length,2*w,.24,PAVED)
    panels=48
    truss([i*length/panels for i in range(panels+1)],w,lambda _:z-.3,lambda _:under,paint)
    seg=length/2
    for j in range(2):
        towers=[seg*(j+t) for t in (.225,.775)]
        for t in towers:
            for k in (-1,1):
                block(t,k*w,0,1.9,1.35,1.5,concrete)
                taper(t,k*w,1.5,.98,.74,.6,.5,top-1.5,paint)
                block(t,k*w,top,.4,.4,.3,cream)
                lamp("beacon",t,k*w,top+.6)
                for u in (-1,1): string("dock",(t+u*.75,k*w-.8,1.6),(t+u*.75,k*w+.8,1.6),.8,True)
            # One crossed brace stands under the roads and three above them, between struts at the deck and the top.
            for h in (under-.35,z+1.35,top-.25): block(t,0,h-.2,.46,2*w,.4,paint)
            rise=(top-.45-z-1.35)/3
            for lo,hi in [(1.7,under-.5),*((z+1.35+rise*i,z+1.35+rise*(i+1)) for i in range(3))]:
                for k in (-1,1): rod((t,k*w,lo),(t,-k*w,hi),.17,paint,4)
        def cable(u):
            t=u/seg-j
            if t<.225: rise=t/.225
            elif t>.775: rise=(1-t)/.225
            else: return z+.55+(top-z-.7)*((t-.5)/.275)**2
            return z+.1+(top-z-.25)*(rise-.22*rise*(1-rise))
        for u,v,n in [(seg*j,towers[0],8),(*towers,20),(towers[1],seg*(j+1),8)]:
            suspended(cable,u,v,n,w,z,.11,silver)
    # The anchorage between the two bridges, and the piers at the ends.
    taper(seg,0,0,3.4,2*w+1.5,2.5,2*w+.5,under-.12,concrete)
    for k in (-1,1): string("dock",(seg-1.8,k*(w+.85),1.6),(seg+1.8,k*(w+.85),1.6),.9,True)
    for t in (0,length): taper(t,0,0,1.6,2*w+.9,1.2,2*w+.2,under-.12,concrete)
    turn(start,x,y,math.atan2(dy,dx))

def causeway(path,width):
    """One deck through several bends, mitred so its edges stay joined."""
    sides=[]
    for i,(x,y,z) in enumerate(path):
        before,after=path[max(i-1,0)],path[min(i+1,len(path)-1)]
        a,b=math.atan2(y-before[1],x-before[0]),math.atan2(after[1]-y,after[0]-x)
        if i==0: a=b
        if i==len(path)-1: b=a
        half=math.remainder(b-a,math.tau)/2
        t,reach=a+half,1/math.cos(half)
        sides.append((x,y,z,-math.sin(t)*reach,math.cos(t)*reach))
    def at(p,k,dz): return (p[0]+p[3]*k,p[1]+p[4]*k,p[2]+dz)
    for p,q in zip(sides,sides[1:]):
        def cross(e): return [Vector(at(e,k*width/2,dz))*.001 for k,dz in [(-1,-.45),(1,-.45),(1,0),(-1,0)]]
        loft(cross(p),cross(q),PAVED)
        for k in (-1,1): rod(at(p,k*width/2,0),at(q,k*width/2,0),.1,ice,4)
        rod(at(p,0,0),at(q,0,0),.065,cream,4)
        for k in (-1,1): string("deck",at(p,k*width/2,.35),at(q,k*width/2,.35),1.1)

GATE=4.7  # the road deck of the Golden Gate Bridge
orange,cable_red="cf4a30","dc5638"

def golden_gate(ground):
    """The mapped line, spans and towers. Heights follow the hills' 1.65, with taller towers."""
    def lie(x,y): return ground.ray_cast((x*.001,y*.001,.1),(0,0,-1))[0].z*1000
    south,north=(-310.6,-244.3),(-316.2,-189.8)
    dx,dy=north[0]-south[0],north[1]-south[1]
    length=math.hypot(dx,dy)
    angle=math.atan2(dy,dx)
    top,w=14,1.05
    towers=[length*.174,length*.826]
    start=len(verts)
    road((0,0,GATE),(length,0,GATE),w*2-.1)
    # The stiffening truss under the deck.
    for k in (-1,1):
        rod((0,k*w,GATE-.62),(length,k*w,GATE-.62),.06,orange,4)
        rod((0,k*w,GATE-.08),(length,k*w,GATE-.08),.075,orange,4)
        for i in range(56):
            low,high=((i+.5*j)*length/56 for j in (0,1))
            rod((low,k*w,GATE-.6),(high,k*w,GATE-.1),.035,orange,4)
            rod((high,k*w,GATE-.1),(low+length/56,k*w,GATE-.6),.035,orange,4)
    for t in towers:
        taper(t,0,0,2.1,3.7,1.9,3.4,1.75,concrete,8)
        # Each leg steps in at the cross struts on the way up.
        levels=[1.75,GATE+.1,GATE+3,GATE+5.4,GATE+7.5,top]
        for i,(lo,hi) in enumerate(zip(levels,levels[1:])):
            a,b=.92-.1*i,.6-.055*i
            for k in (-1,1):
                block(t,k*(w+.12),lo,a,b,hi-lo,orange)
                block(t,k*(w+.12),lo,a*.62,b+.09,hi-lo-.12,cable_red)
            if i:
                block(t,0,hi-.62+.06*i,.5-.04*i,2*w,.62-.06*i,orange)
                block(t,0,hi-.8+.06*i,.36-.03*i,2*w-.55,.2,cable_red)
        for k in (-1,1):
            block(t,k*(w+.12),top,.34,.3,.16,cream)
        lamp("beacon",t,0,top+.45)
        rod((t,-w,2),(t,w,GATE-.7),.09,orange,4)
        rod((t,w,2),(t,-w,GATE-.7),.09,orange,4)
    ends=(0,*towers,length)
    for k in (-1,1):
        def cable(x):
            if towers[0]<=x<=towers[1]:
                rise=((x-length/2)/(towers[1]-length/2))**2
                return GATE+.32+(top-GATE-.4)*rise
            t=x/towers[0] if x<towers[0] else (length-x)/towers[0]
            return GATE+.2+(top-GATE-.28)*(t-.32*t*(1-t))
        for (a,b),n in zip(zip(ends,ends[1:]),(8,30,8)):
            for i in range(n):
                p,q=a+(b-a)*i/n,a+(b-a)*(i+1)/n
                rod((p,k*w,cable(p)),(q,k*w,cable(q)),.095,cable_red,5)
                if i: rod((p,k*w,GATE),(p,k*w,cable(p)),.03,cable_red,3)
        # The cables pass the end pylons and go down to the anchorages.
        rod((0,k*w,GATE+.2),(-4.9,k*w,GATE-.75),.095,cable_red,5)
        rod((length,k*w,GATE+.2),(length+2.9,k*w,GATE-.75),.095,cable_red,5)
    # Concrete pylons stand at both ends and on the far side of Fort Point.
    for t in (0,-2.75,length):
        for k in (-1,1):
            taper(t,k*(w+.1),1.2,.85,.72,.62,.5,GATE+.15,concrete)
        block(t,0,1.2,.5,2*w,GATE-1.9,concrete)
    # The steel arch over the fort.
    last=None
    for i in range(11):
        t=i/10
        p=(-.3-2.15*t,GATE-2.3+1.6*(1-(2*t-1)**2))
        for k in (-1,1):
            if last: rod((last[0],k*.8,last[1]),(p[0],k*.8,p[1]),.075,orange,4)
            rod((p[0],k*.8,p[1]),(p[0],k*.8,GATE-.5),.035,orange,3)
        last=p
    road((-2.75,0,GATE),(0,0,GATE),w*2-.1)
    turn(start,*south,angle)
    # Fort Point, a brick square around a yard.
    start=len(verts)
    for x,y,a,b in [(0,.62,1.75,.36),(0,-.62,1.75,.36),(-.7,0,.36,.9),(.7,0,.36,.9)]:
        block(x,y,1.45,a,b,.72,"a65a45")
        block(x,y,2.17,a+.05,b+.05,.06,"c9b9a4")
    turn(start,-310.15,-245.65,angle)
    # The approaches follow the freeway onto the bluffs.
    at=(-2.75*math.cos(angle)+south[0],-2.75*math.sin(angle)+south[1])
    for path in ([(*at,GATE),(-310.1,-249.3,4.6),(-309.4,-251.7,4.4),(-308.3,-253.9),(-306.7,-255.9),(-305.7,-256.9)],
                 [(*north,GATE),(-316.5,-186.9,GATE),(-316.7,-184,GATE),(-317.2,-181.5,GATE),(-318.4,-179.3,GATE),
                  (-319.6,-178.1),(-320.6,-177.3),(-321.3,-176.7)]):
        ground_level=[p for p in path if len(p)==2]
        path=[p if len(p)==3 else (*p,lie(*p)+(.2,.12,-.12)[ground_level.index(p)]) for p in path]
        causeway(path,w*2-.1)
        for p,q in zip(path,path[1:]):
            n=max(1,round(math.dist(p[:2],q[:2])/1.4))
            for j in range(1,n+1):
                x,y,z=(p[m]+(q[m]-p[m])*j/n for m in range(3))
                if z-.7>lie(x,y): block(x,y,1.2,.42,.42,z-1.6,orange)
    # The anchorages, under the deck where the cables end.
    for x,y in [(-310.1,-249.2),(-316.5,-186.9)]:
        start=len(verts)
        block(0,0,1.2,1.7,2.7,GATE-1.8,concrete)
        turn(start,x,y,angle)
    # The old toll plaza's booths across the road.
    start=len(verts)
    x,y=-305,-257.6
    z=lie(x,y)
    block(0,0,z+.42,.5,2.7,.12,terra)
    for i in range(5): block(0,-1.1+i*.55,z-.1,.32,.12,.55,cream)
    turn(start,x,y,-.86)

def grass(height, zone):
    if zone == 3:
        return "a6b3bb"
    if zone == 2:
        return "ebe9e4"
    if zone == 4:
        return "cfc4a8"
    # Blend from the flat shore into sage slopes and sunlit grass.
    stops = [(0, "acd8bb"), (.005, "84bc98"), (.013, "a4c983"), (.026, "dcd498")]
    if zone == 1:
        stops = [(0, "a3d68b"), (.009, "68a983"), (.019, "95bb7c"), (.026, "c8cc8e")]
    for (a, low), (b, high) in zip(stops, stops[1:]):
        if height <= b:
            t = max(0, (height-a)/(b-a))
            return bytes(round(x+(y-x)*t) for x,y in zip(bytes.fromhex(low),bytes.fromhex(high))).hex()
    return stops[-1][1]

def beside(path,shift):
    """The path moved sideways, with its bends still joined."""
    moved=[]
    for i,(x,y,z) in enumerate(path):
        before,after=path[max(i-1,0)],path[min(i+1,len(path)-1)]
        a,b=math.atan2(y-before[1],x-before[0]),math.atan2(after[1]-y,after[0]-x)
        if i==0: a=b
        if i==len(path)-1: b=a
        turned=math.remainder(b-a,math.tau)/2
        reach=shift/math.cos(turned)
        moved.append((x-math.sin(a+turned)*reach,y+math.cos(a+turned)*reach,z))
    return moved

def yerba_buena():
    # The bridge crosses the island through its summit. A stone wall with one
    # arch frames both decks where the road meets the hill at either end.
    start=len(verts)
    length=math.hypot(10,11)
    road((0,0,BRIDGE),(length,0,BRIDGE),3.6)
    block(3.75,0,BRIDGE-1.8,7.5,3.6,.43,steel)
    def arc(x,r,rise,foot):
        curve=[(r*math.cos(i*math.pi/8),BRIDGE+.3+rise*math.sin(i*math.pi/8)) for i in range(9)]
        return [(x*.001,y*.001,z*.001) for y,z in [(r,foot),*curve,(-r,foot)]]
    for x,sign in [(1.6,-1),(7.75,1)]:
        back,front=[arc(x+d*sign,2.45,1.75,BRIDGE-2) for d in (-.5,.12)]
        loft(back,front,"c9cdc4")
        a,b=[arc(x+d*sign,1.9,1.25,BRIDGE-1.4) for d in (.1,.15)]
        loft(a,b,navy)
    turn(start,-41,-252,math.atan2(11,10))

def alcatraz(ground):
    # The mapped buildings, a little enlarged, on the slopes of the rock.
    def base(x,y):
        return ground.ray_cast((x*.001,y*.001,.1),(0,0,-1))[0].z*1000
    for x,y,w,d,h,angle,wall,roof in [
        (-177.85,-195.9,3.1,1.35,.78,-.72,cream,"d9d5c6"),   # cellhouse
        (-176.75,-196.75,.5,1,.55,-.72,cream,"d9d5c6"),      # its offices
        (-182.15,-193.19,2.6,.6,.5,-1.07,"e0d6bd","c9c6b8"),  # industries
        (-174.95,-195.5,2.4,.75,.75,-.63,"dccfae","c2835f"),  # barracks
        (-179.1,-194.75,1.3,.5,.3,-.8,"cfc7b0","bdb9aa"),     # yard
        (-181.95,-191.2,1.1,.6,.42,.03,"e0d6bd","c9c6b8"),    # powerhouse
        (-183.6,-191.8,.95,.65,.4,-.64,"cfc7b0","bdb9aa"),
    ]:
        c,s=math.cos(angle),math.sin(angle)
        corners=[base(x+u*w/2*c-v*d/2*s,y+u*w/2*s+v*d/2*c) for u in (-1,1) for v in (-1,1)]
        low,top=min(corners)-.1,max(corners)+h
        start=len(verts)
        block(0,0,low,w,d,top-low,wall)
        block(0,0,top,w+.06,d+.06,.06,roof)
        if h>.7:
            with detail("buildings"):
                for k in (-1,1):
                    for i in range(8):
                        block((i-3.5)*w/8.6,k*d/2,top-h*.72,w*.05,.03,h*.5,slate)
        turn(start,x,y,angle)
    # The lighthouse, slim beside the cellhouse, and the water tower.
    x,y=-175.95,-197.2
    z=base(x,y)-.05
    taper(x,y,z,.34,.34,.24,.24,1.72,"efece0",8)
    taper(x,y,z+1.72,.36,.36,.36,.36,.05,slate,8)
    taper(x,y,z+1.77,.2,.2,.2,.2,.16,glass,8)
    taper(x,y,z+1.93,.25,.25,.03,.03,.1,slate,8)
    lamp("lighthouse",x,y,z+1.85)
    x,y=-181.45,-190.95
    z=base(x,y)-.05
    for i in (-1,1):
        for j in (-1,1):
            rod((x+i*.2,y+j*.2,z),(x+i*.13,y+j*.13,z+1.05),.035,white,4)
    taper(x,y,z+1.05,.42,.42,.42,.42,.34,white,10)
    taper(x,y,z+1.39,.44,.44,.04,.04,.14,"d9d5c6",10)
    # The dock below the barracks.
    block(-173.3,-194.6,1.1,1.9,.42,.44,"b9b4a6")


def bridges(ground):
    golden_gate(ground)
    # West span to Yerba Buena Island. The eastern skyway curves into Oakland.
    road((-109,-330,1.8),(-94,-315,BRIDGE),3.6)
    suspension((-94,-315),(-41,-252))
    yerba_buena()
    path=[(-31,-241,BRIDGE),(-26,-236,BRIDGE),(-10,-223,4.9),(-5,-220.6,4.8),(0,-219.1,4.7),
          (8,-217.5,4.5),(20,-215.6,4.1),(32,-213.6,3.8),(44,-211.6,3.5),(54,-210,3.1),(61,-209,1.8)]
    # Two roads side by side, with the tower in the gap between them.
    side,wide=1.32,1.86
    for k in (-1,1): causeway(beside(path,k*side),wide)
    walked=0
    for p,q in zip(path[2:],path[3:]):
        gap=math.dist(p[:2],q[:2])
        while walked<gap:
            x,y,z=(u+(v-u)*walked/gap for u,v in zip(p,q))
            start=len(verts)
            for k in (-1,1):
                taper(0,k*side,0,1.05,1.3,.72,.8,z-.8,concrete)
                block(0,k*side,z-.8,1.5,wide*.8,.36,ice)
            turn(start,x,y,math.atan2(q[1]-p[1],q[0]-p[0]))
            walked+=4.4
        walked-=gap
    # The east span's one white tower is four legs tied together. Its cables spread to the outer edges.
    x,y=-24,-234.375
    top,edge,turned=13.4,side+wide/2,math.atan2(13,16)
    start=len(verts)
    taper(0,0,0,3,3,2.5,2.5,1.7,concrete,8)
    for u in (-1,1):
        for v in (-1,1): taper(u*.25,v*.23,1.7,.42,.38,.26,.24,top-1.7,white)
    for i in range(11): block(0,0,2.6+i*.98,.42,.38,.17,ice)
    block(0,0,top-.12,.9,.84,.34,white)
    lamp("beacon",0,0,top+.7)
    for far in (-9.67,19.1):
        for k in (-1,1):
            last=(0,k*.2,top)
            for i in range(1,17):
                t=i/16
                p=(far*t,k*(.2+(edge-.2)*t**.8),BRIDGE+.12+(top-BRIDGE-.12)*(1-t)**1.75)
                wire(last,p,.12,white,5)
                string("cable",last,p,.8)
                if i<16: wire(p,(p[0],k*edge,BRIDGE-.05),.04,white)
                last=p
    turn(start,x,y,turned)

# Index the mapped roofs once. Leave space for the widest part of each crown.
roof_bounds = {}

def roof_cells(left,bottom,right,top):
    return [(i,j) for i in range(math.floor(left/4),math.floor(right/4)+1)
            for j in range(math.floor(bottom/4),math.floor(top/4)+1)]

def clear_of_roofs(x,y,r):
    return not any(left-r < x < right+r and bottom-r < y < top+r
                   for cell in roof_cells(x-r,y-r,x+r,y+r)
                   for left,bottom,right,top in roof_bounds.get(cell,()))

@detail("trees")
def tree(x,y,h=.8):
    # A street tree on level ground, 12 metres tall in the buildings' relief.
    if clear_of_roofs(x,y,h*.3):
        taper(x,y,1.5,h*.12,h*.12,h*.12,h*.12,h*.3,"86694c",3)
        taper(x,y,1.5+h*.25,h*.6,h*.6,h*.2,h*.2,h*.75,leaf,5)

def conifer(x,y,z,h):
    taper(x,y,z-.1,h*.62,h*.62,.05,.05,h,pine if int(x*7)%2 else "458e69",6)

def ferry_building():
    start=len(verts)
    # Long arcade, copper roofs and a clock on each side of the campanile.
    block(0,0,1.43,15,3.45,.69,"d6ba8b")
    block(0,0,2,13.9,2.8,2.41,cream)
    for i in range(-7,8):
        if i==0:continue
        for k in (-1,1):
            block(i*.88,k*1.411,2.16,.55,.06,1.38,glass)
            rod((i*.88,k*1.39,3.54),(i*.88,k*1.46,3.54),.276,glass,9)
    taper(0,0,4.41,14.45,3.29,13.72,.36,.86,teal)
    block(0,0,2,2.35,3.1,3.92,"e4bc86")
    block(0,0,5.85,1.87,1.87,2.84,cream)
    for i in range(4):
        a=i*math.pi/2
        def clock(u,v,z):
            return (u*math.cos(a)-v*math.sin(a),u*math.sin(a)+v*math.cos(a),z)
        rod(clock(0,.93,7.43),clock(0,.99,7.43),.76,navy,16)
        rod(clock(0,.99,7.43),clock(0,1.02,7.43),.64,white,16)
        lamp("clock",*clock(0,1.3,7.43))
        rod(clock(0,1.05,7.43),clock(.32,1.05,7.64),.065,navy)
        rod(clock(0,1.05,7.43),clock(-.18,1.05,7.85),.065,navy)
    for z in [5.83,8.58,10.44]:block(0,0,z,2.28,2.28,.34,cream)
    block(0,0,8.9,1.55,1.55,1.54,glass)
    for u in (-.82,.82):
        for v in (-.82,.82):block(u,v,8.9,.29,.29,1.55,cream)
    taper(0,0,10.78,2,2,.23,.23,2.1,teal)
    rod((0,0,12.8),(0,0,14.16),.085,ochre)
    # The arcade measures 5.6 mm along the Embarcadero. The clock
    # stands a little taller than scale so it reads across the Bay.
    scale_tower(start,0,0,.403,.22)
    block(1.23,-.1,.02,11.3,2.01,1.51,"d5c7ac")
    block(1.23,-.1,1.53,11.3,2.04,.09,"efdfc3")
    with detail("blocks"):
        # From north to south: gates B, E, F and G.
        for x,y in [(-2.96,2.56),(3.46,2.86),(5.1,2.84),(6.74,2.85)]:
            # Gates E, F and G stand close: slimmer floats, a little apart, leave room for a boat on each side.
            dock((x,y),math.pi/2,1.14,.44 if x<0 else .27,[(x,.9),(x,y-.42)],canopy="arch",piles=3,cover=white)
            gatehouse(x,.86,math.pi/2)
        for x in (4.28,5.92):
            for u in (-.3,0,.3):
                rod((x+u,.72,1.6),(x+u,.72,1.96),.025,white,4)
            block(x,.7,1.96,.74,.24,.04,"a5cddd")
        block(1.55,1.84,.02,1.78,2.14,1.47,concrete)
        block(1.55,1.84,1.49,1.81,2.17,.08,cream)
        block(7.91,2.25,.03,.29,6.88,1.49,concrete)
        block(7.91,2.25,1.52,.33,6.88,.06,cream)
    turn(start,-105.99,-291.9,-.94)
    with detail("blocks"):
        # Gates C and D: ramps to narrow berths at the plaza's north edge.
        for head,end in [((-103.6,-290.95),(-104.02,-290.5)),((-102.5,-290.3),(-102.38,-289.7))]:
            first=len(verts)
            walkway([(*head,1.5),(*end,DECK)],width=.3,cover="cfe0ea")
            angle=math.atan2(end[1]-head[1],end[0]-head[0])
            start=len(verts)
            block(0,0,-.1,.3,.8,DECK+.08,slate)
            for k in (-1,1):
                rod((.1,k*.48,-.1),(.1,k*.48,DECK+.5),.06,slate,6)
            turn(start,*end,angle)
            grow(first,*head)
        # Gate D stands off the plaza, at the end of a short deck.
        walkway([(-103.25,-291.05,1.5),(-102.48,-290.28,1.5)],width=.42)

@detail("buildings")
def lane(a,b,w=1.2,paint="c2c9ca"):
    start=len(verts)
    dx,dy=b[0]-a[0],b[1]-a[1]
    length=math.hypot(dx,dy)
    block(length/2,0,1.51,length,w,.06,paint)
    turn(start,*a,math.atan2(dy,dx))

def seating(outer, inner, z, height, wall, seats):
    # Each cross-section runs from field level up the decks, across
    # the rim, then back down the outside wall.
    profile=[(0,.05),(.42,.43),(.42,.51),(.52,.51),(.88,.92),
             (.88,1),(1,1),(1,.81),(1,.68),(1,-.15)]
    colors=[seats,cream,concrete,seats,cream,ice,wall,glass,wall]
    def section(a,b):
        return [((a[0]*t+b[0]*(1-t))*.001,(a[1]*t+b[1]*(1-t))*.001,
                 (z+h*height)*.001) for t,h in profile]
    rows=[section(a,b) for a,b in zip(outer,inner)]
    for left,right in zip(rows,rows[1:]):
        for i,c in enumerate(colors):
            poly([left[i],left[i+1],right[i+1],right[i]],c)
    # Pale aisles divide the seating into sections.
    with detail("buildings"):
        for row in rows[1:-1]:
            for i in (0,3):
                a,b=[(x*1000,y*1000,h*1000+.012) for x,y,h in row[i:i+2]]
                rod(a,b,.021,concrete,4)
    if outer[0]!=outer[-1]:
        for row in [rows[0],rows[-1][::-1]]:
            poly(row,wall)


def diamond(x,y,z,angle):
    start=len(verts)
    for radius,c,h in [(1.17,"d99b6b",0),(.86,"75b764",.025)]:
        j=len(verts)
        block(0,0,z+h,radius,radius,.025,c)
        turn(j,.77,0,math.pi/4)
    taper(.52,0,z+.05,.29,.29,.29,.29,.02,"da9d73",12)
    for u,v in [(0,0),(.77,.77),(1.54,0),(.77,-.77)]:
        block(u,v,z+.05,.125,.125,.033,white)
    for k in (-1,1):
        j=len(verts)
        block(1.46,0,z+.04,2.92,.039,.022,cream)
        turn(j,0,0,k*math.pi/4)
    turn(start,x,y,angle)


def floodlight(x,y,z,angle):
    start=len(verts)
    for side in (-1,1):
        rod((0,.11*side,z),(0,.24*side,z+1.02),.033,slate,4)
    block(0,0,z+1,.13,.81,.33,slate)
    for k in range(5):
        block(.074,.15*(k-2),z+1.04,.04,.115,.24,white)
    lamp("flood",.12,0,z+1.16)
    turn(start,x,y,angle)


def event_landings():
    # Oracle Park: a platform on the promenade with a gangway to a float on
    # each side, behind the breakwater of the marina next door.
    start=len(verts)
    block(0,0,1.38,.34,.52,.13,concrete)
    for x in (-.12,.12):
        rod((x,-.2,-.1),(x,-.2,1.4),.04,concrete,5)
    with detail("buildings"):
        for x in (-.15,.15):
            rod((x,-.24,1.51),(x,-.24,1.8),.016,white,3)
        rod((-.15,-.24,1.8),(.15,-.24,1.8),.016,white,3)
    turn(start,-91.68,-345.52,.4)
    dock((-90.56,-345.45),.1,.66,.32,[(-91.5,-345.52),(-90.78,-345.46)])
    dock((-92.68,-346.12),.4,.66,.32,[(-91.86,-345.68),(-92.46,-346.02)])
    start=len(verts)
    block(0,0,-.1,5.2,.14,1.55,concrete)
    turn(start,-88.8,-344.82,.072)
    # The plaza's palms, behind center field.
    with detail("trees"):
        for x,y in [(-92.2,-344.35),(-91.85,-344.3),(-92.3,-344.8),(-91.95,-344.75),(-92.05,-345.15)]:
            rod((x,y,1.5),(x,y,2.05),.025,"86694c",5)
            taper(x,y,1.98,.34,.34,.05,.05,.16,leaf,7)
    # Pier 48: one long float in the slip south of the pier. The gangway runs
    # out from the seawall in line with it.
    dock((-89.12,-355.35),.13,1.2,.42,[(-90.32,-355.5),(-89.62,-355.42)],piles=3)

def ballpark():
    # Oracle Park. The long brick wall follows the edge of McCovey Cove.
    start=len(verts)
    outer=[(1.24,3.15),(.18,3.15),(-.72,2.66),(-3.45,-.07),
           (-3.57,-.92),(-3.29,-1.77),(-2.55,-2.74),(-1.65,-3.14),
           (-.72,-3.1),(2.2,-1.84),(3.53,-1.22),(3.76,.12),(3.47,.84),(2.34,2.05)]
    inner=[(.85,1.79),(.36,1.83),(-.12,1.55),(-1.96,-.17),
           (-2.08,-.67),(-1.99,-1.14),(-1.55,-1.59),(-1.04,-1.83),
           (-.43,-2.06),(1.07,-2.11),(1.98,-1.58),(2.24,-.16),(2.15,.45),(1.58,1.11)]
    def pad(points,z,c):
        poly([(x*.001,y*.001,z*.001) for x,y in points],c)
    pad(outer,1.63,"bd7957")
    pad(inner,1.66,"69ac5a")
    seating(outer[:9],inner[:9],1.64,1.25,"ae533c","275962")
    seating(outer[9:]+outer[:1],inner[9:]+inner[:1],1.64,.52,terra,teal)
    # Right field has a short arcade and a tall yellow foul pole.
    j=len(verts)
    block(0,0,1.48,4.62,.31,.66,"b05137")
    block(0,0,2.14,4.66,.39,.08,cream)
    for i in range(10):
        block(-2.03+.45*i,-.16,1.55,.25,.03,.4,navy)
    turn(j,1.37,-2.2,.416)
    with detail("buildings"):
        for i,length in enumerate([1.3,2.22,2.91,3.13,2.83,2.14]):
            block(-.73+i*.46,-.21,1.661,.23,length,.006,"78b765")
        for i in range(3):
            x,y=2.65+i*.23,.46-i*.31
            rod((x,y,1.67),(x,y,2.98),.022,ice)
            block(x+.14,y,2.8,.28,.032,.18,terra if i==1 else cream)
    diamond(-1.43,-.68,1.67,.15)
    for x,y in [(.28,1.99),(.82,-2.41)]:
        rod((x,y,1.64),(x,y,2.97),.041,gold)
    for x,y,a in [(-.54,2.38,-1),(-2.94,.03,-.3),(-2.58,-2.21,.66),(-.87,-2.86,1.27)]:
        floodlight(x,y,2.76,a)
    j=len(verts)
    block(0,0,1.71,.23,1.89,1.59,navy)
    block(-.12,0,2.19,.04,1.67,.89,"3f8586")
    block(0,0,3.3,.3,2.04,.1,cream)
    turn(j,2.41,.92,.59)
    turn(start,-96.31,-344.21,0)
    event_landings()
    road((-109,-354,2.32),(-103,-360,2.32),1.37)
    # Chase Center has a broad glazed entrance and overlapping silver bands.
    start=len(verts)
    taper(0,0,1.47,4.48,4.22,4.82,4.61,.67,glass,32)
    for i in range(3):
        w=5.23-.21*i
        taper(i*.06,0,2.14+.23*i,w,w*.93,w-.1,w*.93-.1,.18,ice,32)
        taper(i*.06,0,2.32+.23*i,w-.1,w*.93-.1,w-.15,w*.93-.15,.05,steel,32)
    taper(.12,0,2.83,4.61,4.23,3.65,3.32,.23,white,32)
    taper(.12,0,3.06,3.24,2.94,3.18,2.9,.05,"c7d7df",32)
    block(-2.08,0,1.55,1.16,2.78,.11,concrete)
    block(-2.26,0,2.12,1.09,2.97,.09,white)
    for i in range(9):
        block(-2.53,-1.27+i*.316,1.66,.06,.06,.46,ice)
    shrink(start,0,0,1.47,.82,tall=.77)
    turn(start,-91.31,-377.29,.09)


def oakland_venues():
    # The two concourses meet between the venues. The footbridge
    # crosses the tracks to Coliseum station.
    for x,y,w in [(358.85,-431.76,5.51),(364.84,-427.56,9.28)]:
        taper(x,y,1.49,w,w,w,w,.065,"d2d4ce",32)
    lane((359,-431.8),(365,-427.5),1.42,"d2d4ce")
    start=len(verts)
    block(2.63,0,1.92,5.26,.42,.13,steel)
    for k in (-1,1):
        block(2.63,k*.19,2.05,5.26,.05,.14,ice)
    for i in range(1,5):
        block(i*1.2,0,1.49,.14,.28,.43,concrete)
    turn(start,367.88,-425.24,.73)
    # The Coliseum's upper deck rises above the outfield in the northeast.
    start=len(verts)
    def oval(w,d,first,last):
        return [(w*math.cos(i*math.pi/16),d*math.sin(i*math.pi/16)) for i in range(first,last+1)]
    taper(0,0,1.45,7.38,7.21,7.38,7.21,.24,concrete,32)
    taper(0,0,1.69,5.12,4.69,5.12,4.69,.06,"72b461",32)
    seating(oval(3.77,3.66,0,32),oval(2.31,2.16,0,32),1.69,1,concrete,"306860")
    seating(oval(3.84,3.74,0,9),oval(3.08,3,0,9),2.58,.64,steel,"306860")
    with detail("buildings"):
        for i in range(-4,5):
            block(.45*i,0,1.751,.22,2*math.sqrt(4.5-(.45*i)**2),.005,"7fbc67")
    diamond(-.88,-1.02,1.76,.86)
    for i in [10,15,20,25,30]:
        a=i*math.pi/16
        floodlight(3.54*math.cos(a),3.42*math.sin(a),2.62,a+math.pi)
    for i in range(16):
        j=len(verts)
        block(3.72,0,1.5,.32,.21,1.09,cream)
        turn(j,0,0,i*math.pi/8)
    turn(start,364.84,-427.56,0)
    # The arena has a shallow faceted dome over a ring of glass and braces.
    start=len(verts)
    taper(0,0,1.46,3.56,3.56,4.16,4.16,.89,glass,24)
    for i in range(24):
        j=len(verts)
        for side in (-1,1):
            rod((1.82,0,1.5),(2.09,.26*side,2.35),.048,ice,4)
        turn(j,0,0,i*math.pi/12)
    for z,w,v,h,c in [(2.35,4.38,4.38,.16,steel),(2.51,4.36,3.41,.24,cream),
                      (2.75,3.41,1.8,.15,white),(2.9,1.8,1.77,.035,ice)]:
        taper(0,0,z,w,w,v,v,h,c,24)
    shrink(start,0,0,1.46,.83,tall=.77)
    turn(start,358.85,-431.76,0)

def oyster_point():
    # The walk has an arched roof and green glass sides. An open truss
    # drops to the float and its arched canopy.
    block(-66.52,-702.75,1.38,1.3,.7,.16,concrete)
    walkway([(-66.52,-702.6,1.5),(-66.52,-700.75,1.5)],width=.4,truss=False,sides="4f9c92")
    start=len(verts)
    arch(1.95,.54,1.84,.24,ice)
    turn(start,-66.52,-701.7,math.pi/2)
    dock((-66.57,-699.45),math.pi/2,1.14,.46,[(-66.52,-700.75),(-66.55,-699.8)],canopy="arch",piles=3)

def scale_tower(start,x,y,width,height,turn=0):
    c,s=math.cos(turn)*width,math.sin(turn)*width
    for i in range(start,len(verts)):
        u,v,z=verts[i]
        u,v=u-x*.001,v-y*.001
        verts[i]=(x*.001+u*c-v*s,y*.001+u*s+v*c,.0015+(z-.0015)*height)

@detail("blocks")
def embarcadero_piers():
    # The decks are part of the shoreline. Each shed follows its own
    # pier from the street end to the bay, leaving a path on both sides.
    for a,b,width,roof in [
        ((-109.53,-287.32),(-105.35,-284.17),.78,"729696"),
        ((-116.63,-277.92),(-111.65,-274.22),.90,teal),
        ((-117.90,-274.85),(-113.45,-271.75),1.23,"758b99"),
        ((-119.52,-272.71),(-115.06,-269.64),1.03,"829f9d"),
    ]:
        start=len(verts)
        dx,dy=b[0]-a[0],b[1]-a[1]
        length=math.hypot(dx,dy)
        block(length/2,0,1.49,length-.08,width-.1,.48,"eadbc0")
        taper(length/2,0,1.97,length,width,length-.06,.06,.18,roof)
        with detail("buildings"):
            for side in (-1,1):
                for i in range(7):
                    block((i+.5)*length/7,side*(width-.1)/2,1.62,length*.1,.025,.22,slate)
            block(length-.04,0,1.55,.025,width*.58,.32,glass)
            if width>1:
                block(length/2,0,2.12,length*.82,.19,.09,ice)
        turn(start,*a,math.atan2(dy,dx))

    # Pier 7 is a narrow open promenade, absent from the simplified shore.
    start=len(verts)
    dx,dy=5.55,4.11
    length=math.hypot(dx,dy)
    block((length-.21)/2,0,1.38,length-.21,.34,.14,"dcba8c")
    block(length,0,1.38,.42,.65,.14,"dcba8c")
    for side in (-1,1):
        block(length/2,side*.16,1.52,length,.035,.08,cream)
        for i in range(1,9):
            x=length*i/8
            block(x,side*.13,0,.08,.08,1.38,slate)
    turn(start,-113.99,-282.05,math.atan2(dy,dx))


def coit_tower(ground):
    """A slim fluted shaft with an open arcade at the top, on Telegraph Hill."""
    def lie(x,y): return ground.ray_cast((x*.001,y*.001,.1),(0,0,-1))[0].z*1000
    x,y=-136.24,-270.76
    foot=len(verts)
    z=min(lie(x+i,y+j) for i in (-.7,0,.7) for j in (-.7,0,.7))-.1
    high=lie(x,y)
    shade="d8cdb4"
    block(x,y,z,1.75,1.5,high-z+.3,cream)
    block(x,y,high+.3,1.4,1.2,.22,cream)
    z=high+.5
    taper(x,y,z,.84,.84,.74,.74,3.2,shade,16)
    for i in range(12):
        t=i*math.tau/12
        rod((x+.42*math.cos(t),y+.42*math.sin(t),z),(x+.37*math.cos(t),y+.37*math.sin(t),z+3.2),.066,cream,4)
    taper(x,y,z+3.2,.9,.9,.9,.9,.09,cream,16)
    taper(x,y,z+3.29,.58,.58,.58,.58,.62,slate,12)
    for i in range(8):
        t=(i+.5)*math.tau/8
        start=len(verts)
        block(0,0,z+3.29,.16,.15,.62,cream)
        turn(start,x+.37*math.cos(t),y+.37*math.sin(t),t)
    taper(x,y,z+3.83,.94,.94,.94,.94,.16,cream,16)
    taper(x,y,z+3.99,.66,.66,.62,.62,.2,cream,16)
    for i in range(4):
        t=i*math.tau/4
        lamp("walk",x+.55*math.cos(t),y+.55*math.sin(t),z+3.6)
    shrink(foot,x,y,high,.4375,tall=.473)
    with detail("trees"):
        for i in range(60):
            t=i*2.4
            d=.6+2.9*i/60
            u,v=x+d*math.cos(t),y+d*math.sin(t)
            if clear_of_roofs(u,v,.35): conifer(u,v,lie(u,v),.6+.3*(i%3)/2)

def salesforce_tower():
    # A broad square with round corners, 326 metres tall, drawn 60 across (55 on the map), turned to the
    # streets south of Market. The body keeps its width for 60% of the height, then
    # curves in to a flat top 57% as wide. Pale sunshades ring the floors, and
    # the top eighth is a pale lantern with a bright slot down the middle of each side.
    x,y,wide,high=-114.5,-309.7,60*METRE,326*METRE
    shape=[(0,.97),(.15,.99),(.35,1),(.5,.99),(.6,.965),(.7,.92),(.79,.855),(.88,.75),(.94,.665),(1,.57)]
    def width(t):
        k=next(k for k in range(1,len(shape)) if t<=shape[k][0])
        # A smooth curve through the points, not a bend at each.
        (a,p),(b,q)=shape[k-1],shape[k]
        def slope(m):
            lo,hi=max(0,m-1),min(len(shape)-1,m+1)
            return (shape[hi][1]-shape[lo][1])/(shape[hi][0]-shape[lo][0])
        u,d=(t-a)/(b-a),b-a
        return ((2*u**3-3*u*u+1)*p+(u**3-2*u*u+u)*d*slope(k-1)+(3*u*u-2*u**3)*q+(u**3-u*u)*d*slope(k))*wide
    def ring(t,out=0):
        half=width(t)/2+out
        r=half*.42
        points=[]
        for corner in range(4):
            a=corner*math.pi/2
            u,v=((half-r)*sx for sx in ((1,1),(-1,1),(-1,-1),(1,-1))[corner])
            points+=[((x+u+r*math.cos(a+k*math.pi/10))*.001,(y+v+r*math.sin(a+k*math.pi/10))*.001,(1.5+high*t)*.001) for k in range(6)]
        return points
    start=len(verts)
    floors,lantern=44,.88
    for i in range(floors):
        a,b=lantern*i/floors,lantern*(i+1)/floors
        loft(ring(a),ring(a+(b-a)*.74),"619aba",False)
        loft(ring(a+(b-a)*.74,.008),ring(b,.008),"c9dce6",False)
    for i in range(6):
        a,b=lantern+(1-lantern)*i/6,lantern+(1-lantern)*(i+1)/6
        loft(ring(a),ring(b),"b2deea",i==5)
    # The slot starts a little below the lantern, between two fins.
    steps=[.83+.17*k/6 for k in range(7)]
    for side in range(4):
        begin=len(verts)
        for a,b in zip(steps,steps[1:]):
            for u,half,out,c in ((0,.05,.02,"fffcf0"),(-.065,.012,.045,white),(.065,.012,.045,white)):
                loft(*([((x+u+i*half)*.001,(y+width(t)/2+j)*.001,(1.5+high*t)*.001) for i,j in ((-1,-.05),(1,-.05),(1,out),(-1,out))] for t in (a,b)),c,b==1)
        turn_about(begin,x,y,side*math.pi/2)
    turn_about(start,x,y,math.radians(41))

def turn_about(start,x,y,angle):
    shrink(start,x,y,0,1,angle)

def san_francisco(ground):
    ballpark()
    oyster_point()
    embarcadero_piers()

    # The plaza on the city side of the Embarcadero.
    start=len(verts)
    block(0,0,1.51,3.51,1.88,.04,"91ca85")
    turn(start,-112.25,-290.22,-.94)
    for i in range(5):
        tree(-113.72+i*.57,-288.95-i*.79)
    # Transamerica Pyramid with two projecting elevator wings and a bright spire.
    start=len(verts)
    x,y=-128.8,-293
    taper(x,y,1.5,9.7,9.7,.22,.22,32.5,"fffcf0")
    for k in (-1,1):
        block(x+k*2.17,y,13.7,1.35,2.25,10.1,"fffcf0")
        block(x+k*2.17,y,22.8,1.42,2.28,.48,white)
    for i in range(10):
        w=9.7-(2.6+i*1.64)*9.48/32.5
        block(x,y,4.1+i*1.64,w+.03,w+.03,.21,"91abb7")
    rod((x,y,32.9),(x,y,35.4),.16,white)
    lamp("flood",x,y,35.5)
    # Its mapped width, height and turn.
    scale_tower(start,x,y,.19,.266,math.radians(9))
    salesforce_tower()
    coit_tower(ground)
    ferry_building()

CRANE=.066  # mm a metre, about 2.4 times the map's scale

def crane(x, raised=False):
    # A ship-to-shore crane on the wharf, in metres: x runs along the quay, y
    # inland from the water's edge. The boom reaches out over the water, or
    # stands up when no ship is alongside.
    paint,shade="f1f4f3","c3cfd4"
    start=len(verts)
    def beam(a,b,w,c=paint):
        rod([v*CRANE for v in a],[v*CRANE for v in b],w*CRANE*.71,c,4)
    def cab(x,y,z,w,d,h,c):
        block(x*CRANE,y*CRANE,z*CRANE,w*CRANE,d*CRANE,h*CRANE,c)
    front,back,hinge=4,34,(1,45)
    for k in (-1,1):
        for y in (front,back):
            cab(9*k,y,0,5,3.4,2.6,slate)
            beam((9*k,y,2),(9*k,y,46),2.6)
        # Each side is braced from the portal up to the waterside leg's head.
        beam((9*k,front,14),(9*k,back,14),2.4)
        beam((9*k,back,15),(9*k,front,43),1.6,shade)
        beam((9*k,front,45),(3.4*k,front+4,76),2)
        beam((3.4*k,front+4,76),(9*k,back,46),1.3)
        beam((3.6*k,hinge[0],hinge[1]),(3.6*k,56,45),2.6)
    for y in (front,back):
        beam((-9,y,14),(9,y,14),2.4)
        beam((-9,y,43),(9,y,43),2.4)
    beam((-4.4,front+4,76),(4.4,front+4,76),2.4)
    cab(0,45,46.4,11,15,7.5,paint)
    cab(0,45,53.9,11.8,15.8,.9,shade)
    # The boom turns about its hinge at the water's edge.
    lift=1.31 if raised else 0
    def out(d,up=0):
        return (hinge[0]-d*math.cos(lift)+up*math.sin(lift),hinge[1]+d*math.sin(lift)+up*math.cos(lift))
    for k in (-1,1):
        beam((3.6*k,*out(0)),(3.6*k,*out(60)),2.4)
        for d in () if raised else (27,53):
            beam((3.4*k,front+4,76),(3.6*k,*out(d,1)),.9,shade)
        if raised:
            beam((3.4*k,front+4,76),(3.6*k,*out(34,1)),.9,shade)
    for d in (15,30,45,59):
        beam((-3.6,*out(d)),(3.6,*out(d)),1.8,terra if d==59 else paint)
    # The trolley carries the operator's cab and a container.
    y=24 if raised else -26
    cab(0,y,41.6,8,6,2.2,slate)
    if not raised:
        cab(4.6,y+4,38,2.6,3,3.4,glass)
        for k in (-1,1):
            beam((3*k,y,42),(3*k,y,29.6),.5,slate)
        cab(0,y,28.6,12.4,2.8,1.1,gold)
        cab(0,y,25.8,12.2,2.7,2.8,blue)
    for i in range(start,len(verts)):
        u,v,h=verts[i]
        verts[i]=(u+x*.001,v+.0003,h+.00154)

def container_yard(length, depth, left=1.2):
    # Rows of stacks lie along the quay, up to five high, with lanes between.
    rng=random.Random(length)
    paints=[terra,teal,ice,ochre,blue,"a63d3a","d9dfe0","39664f"]
    def stack(x,y,z,h,c):
        # Nothing sees the underside.
        low,high=[[((x+u*.4)*.001,(y+v*.09)*.001,t*.001) for u,v in
                   [(-1,-1),(1,-1),(1,1),(-1,1)]] for t in (z,z+h)]
        poly(high,c)
        for i in range(4):
            poly([low[i-1],low[i],high[i],high[i-1]],c)
    y=4.1
    while y+.7<depth:
        for i in range(int((length-left-.6)/.9)):
            if rng.random()<.2 or i%9==8:continue
            tall=rng.choice((1,2,3,3,4))
            for row in range(4):
                tiers=max(1,tall-rng.randint(0,2))
                low=rng.randint(1,tiers)
                stack(left+.4+i*.9,y+row*.195,1.54,low*.18,rng.choice(paints))
                if tiers>low:
                    stack(left+.4+i*.9,y+row*.195,1.54+low*.18,(tiers-low)*.18,rng.choice(paints))
        y+=1.4

def quay(a, b, depth, cranes):
    # A container berth from a to b, with the water on its right.
    start=len(verts)
    length=math.dist(a,b)
    def slab(x,y,w,d,z,c):
        poly([(u*.001,v*.001,z*.001) for u,v in [(x,y),(x+w,y),(x+w,y+d),(x,y+d)]],c)
    slab(0,.1,length,depth-.1,1.53,"ccd2d1")
    block(length/2,.07,.9,length,.26,.64,concrete)
    for y in (.56,2.54):
        slab(0,y-.04,length,.08,1.545,"8f9ca2")
    for x,raised in cranes:
        crane(x,raised)
    with detail("buildings"):
        container_yard(length,depth)
    turn(start,*a,math.atan2(b[1]-a[1],b[0]-a[0]))

DECK=WATER+.16  # the top of a float
# Docks are drawn a third larger than scale, like the boats, so that they read
# from afar and their ramps stay gentle.
DOCK_SCALE=1.35

def grow(start, x, y):
    # Enlarge what was built since start about its shore end.
    for i in range(start,len(verts)):
        u,v,h=verts[i]
        verts[i]=(x*.001+(u-x*.001)*DOCK_SCALE,y*.001+(v-y*.001)*DOCK_SCALE,h)

def arch(length, width, z, rise, color):
    # A thin barrel roof along local X, open underneath.
    def ring(x):
        curve=[(math.cos(i*math.pi/6),math.sin(i*math.pi/6)) for i in range(7)]
        return [(x*.001,c*width*.0005,(z+t*rise)*.001) for c,t in curve]+[
            (x*.001,c*(width*.5-.035)*.001,(z+t*(rise-.035))*.001) for c,t in curve[::-1]]
    loft(ring(-length/2),ring(length/2),color)

def walkway(path, width=.26, cover=None, truss=True, sides=None, deck=concrete):
    # Each step runs from the shore to the float. Level steps stand on piles.
    for (x,y,z),(u,v,h) in zip(path,path[1:]):
        start=len(verts)
        length=math.hypot(u-x,v-y)
        def ring(t,alt,points):
            return [(t*.001,a*.001,(alt+b)*.001) for a,b in points]
        w=width/2
        floor=[(-w,-.08),(w,-.08),(w,0),(-w,0)]
        loft(ring(-.03,z,floor),ring(length+.03,h,floor),deck)
        if cover:
            gable=[(-w-.06,.52),(w+.06,.52),(0,.7)]
            loft(ring(0,z,gable),ring(length,h,gable),cover)
        if sides:
            for k in (-1,1):
                wall=sorted([(k*w,.05),(k*(w+.03),.05)])
                wall=wall+[(a,.5) for a,_ in wall[::-1]]
                loft(ring(0,z,wall),ring(length,h,wall),sides)
        if z==h:
            for i in range(max(2,round(length/.7)+1)):
                t=.06+(length-.12)*i/max(1,round(length/.7))
                for k in (-1,1):
                    rod((t,k*w*.75,-.1),(t,k*w*.75,z-.07),.04,deck,5)
        string("walk",(0,0,z+.3),(length,0,h+.3),.6)
        with detail("buildings"):
            top=.52 if cover else .34
            n=max(2,round(length/.3))
            for k in (-1,1):
                if not sides:
                    rod((0,k*w,z+top),(length,k*w,h+top),.02,white,3)
                for i in range(n):
                    a,b=length*i/n,length*(i+1)/n
                    alt=lambda t:z+(h-z)*t/length
                    if truss:
                        rod((a,k*w,alt(a)+top*(i%2)),(b,k*w,alt(b)+top*(1-i%2)),.016,white,3)
                    elif not sides:
                        rod((a,k*w,alt(a)),(a,k*w,alt(a)+top),.016,white,3)
        turn(start,x,y,math.atan2(v-y,u-x))

def dock(at, angle, length, width, path, canopy=None, roof=white, pile=white, piles=2, pens=True, shore=None, **walk):
    # A float on the water. Its long side points along the angle. The path
    # starts ashore and ends on the deck.
    first=start=len(verts)
    block(0,0,-.1,length,width,DECK,slate)
    block(0,0,DECK-.1,length+.03,width+.03,.1,"d5dcda")
    with detail("buildings"): block(0,0,DECK,length*.92,width*.74,.004,"bcc6c6")
    for k in (-1,1):
        for i in range(piles):
            x=(length-.16)*(i/(piles-1)-.5)
            y=k*(width/2+.04)
            rod((x,y,-.1),(x,y,DECK+.42),.024,pile,6)
            taper(x,y,DECK+.42,.06,.06,.01,.01,.07,white,6)
            lamp("dock",x,y,DECK+.54)
        with detail("buildings"):
            # Rubber fenders, a yellow edge and mooring cleats.
            n=max(3,round(length/.2))
            for i in range(n):
                block(length*((i+.5)/n-.5),k*(width/2+.018),DECK-.13,.045,.016,.12,"2b3742")
            block(0,k*(width/2-.012),DECK,length*.96,.024,.005,"f0c43c")
            for x in (-length*.44,length*.44): block(x,k*(width/2-.05),DECK,.07,.022,.03,"2b3742")
            if pens:
                # The rails open in the middle, where a small ramp leads up to the boat.
                y,gap=k*(width/2-.045),min(.13,length*.16)
                for u in (-1,1):
                    for h in (.12,.24): rod((u*gap,y,DECK+h),(u*length*.4,y,DECK+h),.011,white,3)
                    for i in range(3):
                        x=u*(gap+(length*.4-gap)*i/2)
                        rod((x,y,DECK),(x,y,DECK+.26),.015,white,3)
                    rod((u*gap,y,DECK+.24),(u*gap,k*width*.2,DECK+.12),.011,white,3)
                def cross(x): return [(x*.001,k*v*.001,(DECK+h)*.001) for v,h in [(width*.16,0),(width/2-.01,0),(width/2-.01,.085)]]
                loft(cross(-gap*.8*k),cross(gap*.8*k),"8f9ba0")
    if canopy:
        for x in (-length*.36,0,length*.36):
            for k in (-1,1):
                rod((x,k*width*.36,DECK),(x,k*width*.36,DECK+.68),.022,white,3)
        if canopy=="arch":
            arch(length*.86,width*1.02,DECK+.64,.32,roof)
        else:
            taper(0,0,DECK+.66,length*.88,width*1.08,length*.88,.03,.26,roof)
    turn(start,*at,angle)
    walkway([(p[0],p[1],p[2] if len(p)>2 else 1.5) for p in path[:-1]]+[(*path[-1][:2],DECK)],**walk)
    grow(first,*(shore or path[0][:2]))

def gatehouse(x,y,angle):
    # The stone gate at the head of a Ferry Building gangway.
    start=len(verts)
    for k in (-1,1):
        block(0,k*.21,1.52,.32,.12,.64,"b9bdb6")
    block(0,0,2.16,.4,.62,.11,"d3d5cd")
    taper(0,0,2.27,.42,.64,.42,.03,.17,"b9bdb6")
    turn(start,x,y,angle)


@detail("blocks")
def airfield():
    # Former NAS Alameda. The diagonal strip meets the east-west runway
    # near the bay. Faded crosses mark the closed ends.
    def strip(a,b,width,z,color):
        start=len(verts)
        dx,dy=b[0]-a[0],b[1]-a[1]
        length=math.hypot(dx,dy)
        poly([(u*.001,v*.001,z*.001) for u,v in
              [(0,-width/2),(length,-width/2),(length,width/2),(0,width/2)]],color)
        turn(start,*a,math.atan2(dy,dx))

    poly([(x*.001,y*.001,.00152) for x,y in [
        (47,-332),(81,-341),(86,-349),(99,-348),(100,-337),(112,-333),
        (112,-315),(98,-308),(48,-304)]],"c4d59f")
    strip((91,-326),(125,-326),16,1.54,"d0d1ca")
    paths=[((49,-322),(111,-318)),((52,-307),(94,-347))]
    for i,(a,b) in enumerate([((49,-328),(111,-324)),((61,-307),(99,-343)),
                              ((49,-322),(49,-328)),((72,-321),(72,-326)),
                              ((52,-307),(61,-307)),((94,-347),(99,-343))]):
        strip(a,b,1.2,1.55+i*.01,"b7c0bb")
    for i,(a,b) in enumerate(paths):
        strip(a,b,3.75,1.62+i*.01,"e3e4dd")
        strip(a,b,3.14,1.65+i*.01,"9eaaae")
        with detail("buildings"):
            for end,other in ((a,b),(b,a)):
                start=len(verts)
                for sign in (-1,1):
                    strip((1,sign*.95),(3.4,-sign*.95),.32,1.7,"f4edc9")
                turn(start,*end,math.atan2(other[1]-end[1],other[0]-end[0]))

def alameda_point():
    airfield()
    # The museum carrier at Pier 3.
    # Pier 3 lies along the carrier's starboard side.
    start=len(verts)
    block(-6.95,0,0,13.9,2.1,1.56,"d6d0c2")
    for i in range(7):
        block(-12.9+i*1.9,1.08,1.2,.2,.1,.3,slate)
    # The visitors' gangways climb to the hangar deck beside the island.
    for x in (-8.1,-5.6):
        rod((x-.7,.62,1.6),(x,.62,2.02),.045,ice,4)
        rod((x,.62,2.02),(x,1.75,2.02),.045,ice,4)
        block(x,.62,1.56,.09,.09,.44,steel)
    turn(start,121.1,-364.25,-.055)
    start=len(verts)
    hornet()
    turn(start,113.75,-361.72,-.064)

def hornet():
    # USS Hornet (CV-12) in metres: x runs to the bow, y to port, z up from the
    # water. Drawn 1.5 times the map's scale, and taller like the skyline.
    start=len(verts)
    hull,shadow,deck="93a2ab","75858f","5b6972"
    def ship(points):
        return [tuple(v*.001 for v in p) for p in points]
    def section(x,rake,keel,knuckle,top):
        # Straight at the waterline, flaring out to the flight deck.
        side=[(x,keel,-4),(x+rake*.35,knuckle,8),(x+rake,top,15.6)]
        return ship(side+[(a,-b,c) for a,b,c in side[::-1]])
    ribs=[section(*r) for r in [
        (-131,-3,9,12.5,14),(-112,0,14,15,15.5),(-60,0,15.5,16,17),(48,0,15.5,16,17),
        (88,3,10,13.5,16.5),(110,11,4.5,9,15.5),(121,14,.5,2.6,13.5)]]
    for a,b in zip(ribs,ribs[1:]):
        loft(a,b,hull)
    # The flight deck: square ends, an angled landing deck to port that stops
    # short of the bow, and the starboard elevator behind the island.
    outline=[(-136,-15.4),(-62,-18),(-61,-26),(-39,-26),(-38,-18.5),(-10,-19),(34,-19),
             (46,-17),(132,-16),(136,-13),(136,12),(132,14.5),(74,14.5),(66,17),(28.6,17),
             (28.6,27.5),(-18,29.5),(-52,25),(-92,20.5),(-136,15.4)]
    def plate(points,z,h,c):
        # Fan from the middle, since the outline isn't convex.
        low,high=ship([(x,y,z) for x,y in points]),ship([(x,y,z+h) for x,y in points])
        for i in range(len(points)):
            poly([low[i-1],low[i],high[i],high[i-1]],shadow)
        faces=[(0,1,18,19),(1,4,17,18),(4,5,16,17),(5,6,14,15,16),(6,7,13,14),(7,8,11,12,13),(8,9,10,11),(1,2,3,4)]
        for f in faces:
            poly([high[i] for i in f],c)
            poly([low[i] for i in f[::-1]],shadow)
    plate(outline,15.4,2.2,deck)
    # The sponson under the angled deck slopes back into the hull.
    loft(ship([(-60,15,8),(-60,16,8),(-92,20,15.4),(-92,15,15.4)]),
         ship([(16,15,8),(16,16,8),(28,27,15.4),(28,15,15.4)]),shadow)
    def paint(points,c,z=17.75):
        poly(ship([(x,y,z) for x,y in points]),c)
    def line(a,b,w,c="e9eeee",z=17.9):
        dx,dy=b[0]-a[0],b[1]-a[1]
        n=w/2/math.hypot(dx,dy)
        paint([(a[0]+dy*n,a[1]-dx*n),(b[0]+dy*n,b[1]-dx*n),(b[0]-dy*n,b[1]+dx*n),(a[0]-dy*n,a[1]+dx*n)],c,z)
    paint([(16,-7),(50,-7),(50,16.5),(16,16.5)],"a4584f")
    line((-134,-9.5),(12,7.5),1.5)
    line((-134,10.5),(27,26),1.5)
    for i in range(6):
        t=i/6
        line((-130+150*t,1+16*t),(-130+150*(t+.09),1+16*(t+.09)),1.3)
    for y in (-8,8):
        line((62,y*.9),(132,y),1)
    # The island stands to starboard: stepped decks, a bridge with windows,
    # the raked funnel, then the lattice mast and its radars.
    def house(x,z,w,d,h,c,y=-14):
        block(x,y,z,w,d,h,c)
    house(8,17.6,44,10,6.5,hull)
    house(9,24.1,34,9,5,"a3b0b8")
    house(17,29.1,17,8.4,3.2,hull)
    house(17.4,32.3,17.6,9,2.4,glass)
    house(17,34.7,18.6,9.8,1.2,"c2ccd1")
    house(15,35.9,9,6,5,hull)
    loft(ship([(x,y,29.1) for x,y in [(-7,-17.6),(6,-17.6),(6,-10.4),(-7,-10.4)]]),
         ship([(x,y,43) for x,y in [(-10,-16.8),(1,-16.8),(1,-11.2),(-10,-11.2)]]),hull)
    house(-4.5,43,11.6,6.2,1.6,slate)
    for y in (-16,-12):
        rod((10,y,36),(8,-14,56),.7,slate,4)
    rod((3,-14,42),(8,-14,56),.7,slate,4)
    rod((8,-14,52),(8,-14,70),.75,slate,4)
    house(8,55,9,8,1.1,slate)
    house(8,62.5,2,13,1,slate)
    house(1,46.5,1.4,13,5.5,"6d7f8b")
    rod((17,-14,40.9),(17,-14,49),.6,slate,4)
    rod((17.4,-14,49),(18.6,-14,49.8),3.4,"6d7f8b",8)
    # Two jets on the bow and a yellow helicopter.
    for x,y,a in [(108,-6,.5),(94,7,-.35),(-20,-9,.2)]:
        first=len(verts)
        rod((-7,0,19.8),(4,0,19.8),1.5,white,5)
        rod((4,0,19.8),(8,0,19.4),.7,ice,5)
        poly(ship([(-5,-7,20),(-2,-7,20),(2.6,0,20),(-2,7,20),(-5,7,20),(-3.6,0,20)]),white)
        poly(ship([(-8,0,20),(-3.6,0,20),(-6.6,0,25),(-8.4,0,25)]),blue)
        poly(ship([(-8,0,20),(-8.4,0,25),(-6.6,0,25),(-3.6,0,20)]),blue)
        cs,sn=math.cos(a),math.sin(a)
        for i in range(first,len(verts)):
            u,v,h=verts[i]
            verts[i]=(x*.001+u*cs-v*sn,y*.001+u*sn+v*cs,h)
    rod((64,0,20.4),(72,2,20.4),2.4,gold,6)
    rod((56,-2,21.4),(65,0,21),.8,gold,4)
    for a,b in [((62,-6),(74,8)),((75,-5),(61,7))]:
        line(a,b,1.2,slate,23.6)
    for i in range(start,len(verts)):
        u,v,h=verts[i]
        verts[i]=(u*.0417,v*.0417,WATER*.001+h*.066)

def harbor_bay():
    # A blue covered gangway beside the shoreline path, and its float.
    start=len(verts)
    block(0,.42,1.4,1.5,1.1,.14,concrete)
    block(-.5,.72,1.54,.6,.22,.3,glass)
    block(-.5,.7,1.84,.8,.36,.06,white)
    turn(start,227.4,-473.65,-.938)
    dock((226.2,-474.84),.711,.98,.42,[(227.9,-473.38),(227.36,-473.84),(226.42,-474.65)],cover="4983bb",pile=slate)


def arched(x,y,z,w,h,c,n=6):
    # A thin pane with a round head, on a wall that faces -y.
    ring=lambda d: [((x+u)*.001,d*.001,(z+v)*.001) for u,v in
                    [(-w/2,0),(w/2,0),*((w/2*math.cos(i*math.pi/n),h-w*.3+w*.3*math.sin(i*math.pi/n)) for i in range(n+1))]]
    loft(ring(y),ring(y-.025),c)

def alameda_portal():
    # The Posey Tube's Alameda end: two short towers with red roofs either side of a tall arched window,
    # over the mouth of the tube. The road runs down to it between stone walls.
    start=len(verts)
    wall,trim,tile="dcc4aa","ebdcc6","b4513c"
    block(0,.62,1.5,1.5,1.1,1.55,wall)
    block(0,.62,3.05,1.54,1.14,.06,trim)
    for k in (-1,1):
        block(k*.98,.66,1.5,.5,.8,1.15,wall)
        block(k*.98,.66,2.65,.54,.84,.06,trim)
        arched(k*.98,.25,1.7,.13,.75,"52727b")
        block(k*.56,.2,1.5,.46,.5,2.05,wall)
        block(k*.56,.2,3.55,.5,.54,.06,trim)
        taper(k*.56,.2,3.61,.52,.56,.04,.04,.3,tile)
        for z in (2.45,3): block(k*.56,-.06,z,.05,.03,.2,navy)
    arched(0,.06,2.35,.56,.72,"52727b")
    for u in (-.14,0,.14): block(u,.03,2.35,.018,.02,.68,trim)
    block(0,-.12,1.5,1.62,.3,.78,wall)
    block(0,-.12,2.28,1.68,.36,.05,trim)
    for u in (-.5,0,.5): arched(u,-.27,2.03,.12,.19,"52727b")
    arched(0,-.275,1.5,.86,.46,navy,10)
    block(0,-1.7,1.51,.86,2.85,.03,slate)
    for i in range(7): block(0,-.55-i*.4,1.54,.025,.18,.01,cream)
    for k in (-1,1):
        def cross(y,h): return [((k*.52+u)*.001,y*.001,z*.001) for u,z in [(-.05,1.5),(.05,1.5),(.05,1.5+h),(-.05,1.5+h)]]
        loft(cross(-.27,.42),cross(-3.1,.14),wall)
        for i in range(4):
            y=-.5-i*.8
            h=1.92-.1*(i+.3)
            wire((k*.52,y,h),(k*.52,y,h+.3),.022,"4b7a68",4)
            lamp("walk",k*.52,y,h+.36)
    turn(start,179,-316.91,.03)

@detail("buildings")
def tube_portals():
    # The front faces down the approach. Posey has a stepped facade and
    # tall ventilation grilles. Webster has a low, flat concrete canopy.
    for x,y,angle,posey in [(175.11,-314.88,-.21,False),
                            (187.18,-288.32,math.pi-.50,False),
                            (190.95,-289.52,math.pi-.46,True)]:
        start=len(verts)
        wall = "e3cba6" if posey else "cad1ce"
        height = 1.93 if posey else .96
        block(0,.75,1.5,1.86,1.6,height,wall)
        block(0,.75,1.5+height,1.96,1.69,.11,"eae7df")
        block(0,-.07,1.51,1.21,.08,.62,navy)
        block(0,-.86,1.53,1.08,1.51,.05,slate)
        for k in (-1,1):
            block(.64*k,-.79,1.51,.12,1.55,.25,wall)
            if posey:
                block(.8*k,-.08,1.5,.26,.25,2.09,cream)
                block(.8*k,-.08,3.59,.29,.29,.09,wall)
        if posey:
            block(0,-.1,2.25,1.62,.19,.13,cream)
            for i in range(-2,3):
                block(i*.25,-.06,2.5,.15,.05,.73,"52727b")
            block(0,-.1,3.39,1.35,.18,.23,cream)
        else:
            block(0,-.17,2.15,1.95,.45,.12,ice)
            for i in range(4):
                block(0,.25+i*.33,2.57,1.45,.17,.07,steel)
        turn(start,x,y,angle)


leaf_green,silver_gray,tan,rust,rail_blue="3f9f84","c6cfd1","d3c69f","b0683f","4f8fc4"

def approaches(span,width,high=1.99):
    """Ramps from the streets up to the deck, over solid abutments."""
    for k in (-1,1):
        def cross(x,z): return [(k*x*.001,y*.001,h*.001) for y,h in [(-width/2,1.4),(width/2,1.4),(width/2,z),(-width/2,z)]]
        a,b=cross(span/2-.3,high),cross(span/2+.95,1.55)
        loft(*((a,b) if k>0 else (b,a)),"a1b1b8")
        block(k*(span/2-.2),0,0,.5,width+.1,high-.12,concrete)

def fender(x,y,reach,k,c=concrete):
    # A low wall that curves around a pier and points along the channel.
    curve=[(x-k*.1,y),(x-k*.16,y+reach*.45),(x-k*.06,y+reach*.8),(x+k*.16,y+reach)]
    for a,b in zip(curve,curve[1:]): rod((*a,WATER+.12),(*b,WATER+.12),.1,c,4)

def bascule(span,width,paint,house,roof):
    """Two leaves that meet at mid-channel. Each side truss rises in an arc at the shore and dips to the middle."""
    half=span*.46
    # Heights above the deck, by distance from the middle.
    shape=[(0,.27),(.14,.28),(.28,.33),(.42,.42),(.56,.52),(.7,.58),(.82,.57)]
    arc=[(.82,.57),(.89,.52),(.95,.4),(.985,.23),(1,0)]
    base,side=1.95,width/2+.04
    block(0,0,1.8,2*half,width,.12,slate)
    block(0,0,1.92,2*half,width-.1,.07,"8d9ca4")
    for i in range(-4,5): block(i*half*.21,0,1.985,.2,.03,.012,cream)
    for v in (-1,1):
        block(0,v*side,1.78,2*half,.07,.2,paint)
        # The walkway hangs outside each truss.
        block(0,v*(side+.12),1.86,2*half,.18,.05,"a1b1b8")
        wire((-half,v*(side+.2),2.1),(half,v*(side+.2),2.1),.018,paint,4)
        for k in (-1,1):
            spot=lambda u,h: (k*u*half,v*side,base+h)
            for (a,b),(c,d) in zip(shape,shape[1:]): wire(spot(a,b),spot(c,d),.045,paint,4)
            for (a,b),(c,d) in zip(arc,arc[1:]): rod(spot(a,b),spot(c,d),.062,paint,4)
            for i,(u,h) in enumerate(shape): wire(spot(u,0),spot(u,h),.04 if u==.82 else .024,paint,4)
            for (a,_),(c,d) in zip(shape,shape[1:]): wire(spot(a,0),spot(c,d),.026,paint,4)
            for u,h in arc[1:3]: wire(spot(.82,0),spot(u,h),.026,paint,4)
    for k in (-1,1):
        # Struts and crossed braces join the tall ends overhead.
        for u,h in ((.56,.52),(.7,.58),(.82,.57),(.92,.47)):
            wire((k*u*half,-side,base+h),(k*u*half,side,base+h),.035,paint,4)
        for (a,b),(c,d) in [((.56,.52),(.7,.58)),((.7,.58),(.82,.57)),((.82,.57),(.92,.47))]:
            for v in (-1,1): wire((k*a*half,-v*side,base+b),(k*c*half,v*side,base+d),.022,paint,4)
        block(k*half*.82,0,0,.62,width+.34,1.8,concrete)
        for v in (-1,1): fender(k*half*.68,v*(width/2+.1),.62*v,k)
        # The control house stands on its own pier beside the truss.
        x,y=k*half*.76,-k*(side+.38)
        block(x,y,0,.42,.4,1.25,concrete)
        block(x,y,1.25,.28,.28,.95,house)
        block(x,y,2.2,.36,.36,.05,house)
        block(x,y,2.25,.31,.31,.17,glass)
        for u in (-1,1):
            for v in (-1,1): block(x+u*.15,y+v*.15,2.25,.04,.04,.17,house)
        taper(x,y,2.42,.44,.44,.1,.1,.13,roof)
        for v in (-1,1): string("walk",(k*.2,v*(side+.2),2.2),(k*half,v*(side+.2),2.2),.7)

def lift_bridge(span,y):
    """Fruitvale's railroad bridge: its span is held up between two latticed towers."""
    foot,top,x0=1.5,4.15,1.28
    for k in (-1,1):
        block(k*x0,y,0,.62,.8,foot,concrete)
        fender(k*(x0-.2),y+.3,.75,k,white)
        # Low concrete spans carry the track to the shore.
        length=span/2-x0+.35
        block(k*(x0+length/2),y,1.55,length,.4,.2,"c9c4b2")
        block(k*(x0+length*.95),y,0,.2,.44,1.55,concrete)
        a,b=.17,.24
        steps=[foot+(top-foot)*i/7 for i in range(8)]
        legs=[(k*x0+u*a,y+v*b) for u,v in ((-1,-1),(1,-1),(1,1),(-1,1))]
        for q in legs: wire((*q,foot),(*q,top),.036,tan,4)
        for i,(lo,hi) in enumerate(zip(steps,steps[1:])):
            for n in range(4):
                p,q=legs[n-1],legs[n]
                wire((*p,hi),(*q,hi),.02,tan)
                wire((*(p if i%2 else q),lo),(*(q if i%2 else p),hi),.018,tan)
        # The machinery room on top.
        block(k*x0,y,top,.46,.62,.13,tan)
        block(k*x0,y,top+.13,.42,.58,.09,glass)
        block(k*x0,y,top+.22,.5,.66,.06,cream)
        lamp("beacon",k*x0,y,top+.42)
    low,high,end=2.92,3.36,x0-.17
    xs=[-end+2*end*i/8 for i in range(9)]
    block(0,y,low-.05,2*end,.4,.06,"8c7f63")
    for v in (-1,1):
        w=y+v*.21
        wire((-end,w,low),(end,w,low),.034,tan,4)
        wire((-end,w,high),(end,w,high),.034,tan,4)
        for i in range(1,8): wire((xs[i],w,low),(xs[i],w,high),.018,tan)
        for i in range(8): wire((xs[i],w,low if i%2==0 else high),(xs[i+1],w,high if i%2==0 else low),.027,tan,4)
    for i in range(1,8,2): wire((xs[i],y-.21,high),(xs[i],y+.21,high),.02,tan)

@detail("blocks")
def estuary_bridges():
    # The road decks run from Alameda to Oakland, then south to Bay Farm.
    def place(a,b): turn(start,(a[0]+b[0])/2,(a[1]+b[1])/2,math.atan2(b[1]-a[1],b[0]-a[0]))
    # Park Street and High Street are the same kind of drawbridge, in different paint.
    for a,b,width,paint,house,roof in [
        ((275.5,-367.6),(278.2,-363.5),1,leaf_green,leaf_green,"6f8f86"),
        ((303.21,-389.73),(306.72,-385.78),.8,silver_gray,cream,teal),
    ]:
        start,span=len(verts),math.dist(a,b)
        bascule(span,width,paint,house,roof)
        approaches(span,width)
        place(a,b)
    # Fruitvale's road is a low steel girder bridge, southeast of the tall railroad bridge.
    a,b=(290.9,-375.95),(293.45,-372.13)
    start,span=len(verts),math.dist(a,b)
    block(0,0,1.86,span,1.08,.13,"98a5ab")
    for v in (-1,1):
        block(0,v*.5,1.66,span-.6,.07,.24,rust)
        wire((-span/2,v*.53,2.1),(span/2,v*.53,2.1),.022,ice,4)
        string("walk",(-span/2,v*.53,2.2),(span/2,v*.53,2.2),.7)
    for i in range(-4,5): block(i*.5,0,1.985,.22,.03,.012,cream)
    for k in (-1,1): block(k*1.28,-.02,0,.36,1.2,1.68,concrete)
    approaches(span,1.08)
    lift_bridge(span,1.04)
    place(a,b)
    # Bay Farm Island: a long low road on piles, with one leaf near Alameda. The blue bicycle
    # bridge runs beside it over the channel, then turns away to its own landing.
    a,b=(277.7,-431.48),(277.32,-440.35)
    start,span=len(verts),math.dist(a,b)
    width,leaf=.96,-span*.27
    block(0,0,1.8,span,width,.19,"98a5ab")
    for v in (-1,1):
        wire((-span/2,v*.47,2.1),(span/2,v*.47,2.1),.025,ice,4)
        block(leaf,v*.42,1.62,1.35,.08,.2,teal)
        string("walk",(-span/2,v*.47,2.2),(span/2,v*.47,2.2),.9)
    for i in range(-9,10): block(i*.46,0,1.985,.2,.03,.012,cream)
    for i in range(17):
        x=-span/2+.3+i*(span-.6)/16
        if abs(x-leaf)<.6: continue
        block(x,0,1.68,.14,width,.12,concrete)
        for y in (-.38,-.13,.13,.38): wire((x,y,0),(x,y,1.7),.045,ice,5)
    for k in (-1,1): block(leaf+k*.72,0,0,.34,width+.3,1.75,concrete)
    x,y=leaf-.72,-width/2-.3
    block(x,y,0,.5,.44,1.8,concrete)
    block(x,y,1.8,.44,.38,.55,cream)
    block(x,y,2.35,.4,.34,.17,glass)
    block(x,y,2.52,.54,.48,.06,teal)
    approaches(span,width)
    path=[(-span/2-.35,.86,1.56),(-span/2+.35,.86,1.95),(leaf+1.1,.86,1.95),(span/2-.5,2.02,1.95),(span/2+.1,2.17,1.56)]
    for p,q in zip(path,path[1:]):
        near=len(verts)
        length=math.dist(p[:2],q[:2])
        def cross(t,z): return [(t*.001,y*.001,(z+h)*.001) for y,h in [(-.15,-.09),(.15,-.09),(.15,0),(-.15,0)]]
        loft(cross(-.03,p[2]),cross(length+.03,q[2]),"a9b5b9")
        for v in (-1,1):
            wire((0,v*.15,p[2]+.17),(length,v*.15,q[2]+.17),.028,rail_blue,4)
            wire((0,v*.15,p[2]+.02),(length,v*.15,q[2]+.02),.028,rail_blue,4)
            n=max(2,round(length/.24))
            for i in range(n+1):
                t=i/n
                z=p[2]+(q[2]-p[2])*t
                wire((t*length,v*.15,z),(t*length,v*.15,z+.17),.014,rail_blue)
        if p[2]==q[2]:
            n=max(1,round(length/.7))
            for i in range(n+1):
                for v in (-1,1): wire((length*i/n,v*.1,0),(length*i/n,v*.1,p[2]-.05),.035,ice,5)
        turn(near,p[0],p[1],math.atan2(q[1]-p[1],q[0]-p[0]))
    place(a,b)



@detail("blocks")
def coast_guard_island():
    # Two National Security Cutters on the wharf, 127 metres long, nose to nose.
    a=-.621
    for along,angle in [(2.75,a),(7.95,a+math.pi)]:
        start=len(verts)
        cutter()
        turn(start,240.17+along*math.cos(a)+.4*math.sin(a),-336.41+along*math.sin(a)-.4*math.cos(a),angle)
    island_bridge()

def cutter():
    # In metres: x runs to the bow, y to port, z up from the water. Drawn 1.35
    # times the map's scale, as the ferries are, and taller like the skyline.
    start=len(verts)
    hull,house,shade,deck="f7faf9","eef3f3","c9d3d6","8a959b"
    # Each rib: x at the water, how far the deck leans forward of it, half widths and the deck's height.
    ribs=[(-63,-.7,7,7.7,6.2),(-34,0,7.8,8.2,6.4),(20,0,7.6,8.2,8.2),(29,1,6.4,8,8.6),(47,3.5,2.9,5.4,9.6),(56.5,7,.3,.6,10.4)]
    # The bow twists, so it is cut finer where the mark is painted.
    aft,fore=ribs[3:5]
    ribs[4:4]=[tuple(p+(q-p)*i/6 for p,q in zip(aft,fore)) for i in range(1,6)]
    def ring(x,lean,low,high,top):
        side=[(x-lean*.4,low*.9,-3),(x,low,0),(x+lean,high,top)]
        return [tuple(v*.001 for v in p) for p in side+[(u,-v,h) for u,v,h in side[::-1]]]
    for a,b in zip(ribs,ribs[1:]):
        loft(ring(*a),ring(*b),hull)
    def side(x,t,k):
        # A point on the bow's side, t of the way up from the water, just proud of it.
        (x0,l0,a0,b0,h0),(x1,l1,a1,b1,h1)=aft,fore
        f=(x-x0)/(x1-x0)
        mix=lambda p,q: p+(q-p)*f
        return ((x+mix(l0,l1)*t)*.001,k*(mix(a0,a1)*(1-t)+mix(b0,b1)*t+.2)*.001,mix(h0,h1)*t*.001)
    # The service mark: a wide red slash, then a narrow blue one.
    for x,w,c in [(37,5.6,"d8432b"),(34.2,1.7,blue)]:
        for k in (-1,1):
            for i in range(4):
                low,high=.02+i*.24,.26+i*.24
                q=[side(x,low,k),side(x+w,low,k),side(x+w,high,k),side(x,high,k)]
                poly(q if k<0 else q[::-1],c)
    def plate(points,z,c):
        poly([(x*.001,y*.001,z*.001) for x,y in points],c)
    plate([(-62,-7),(-34,-7.6),(-34,7.6),(-62,7)],6.75,deck)
    plate([(28,-7.2),(49,-4.4),(60,0),(49,4.4),(28,7.2)],10.2,"b9c4c8")
    # The flight deck's landing circle and the ramp for the small boats.
    for r,c in [(5,white),(4.2,deck)]:
        plate([(-43+r*math.cos(i*math.tau/12),r*math.sin(i*math.tau/12)) for i in range(12)],6.95+(5-r)*.2,c)
    block(-62.9,0,1,1.8,5,5.2,slate)
    # Hangar, stepped house, bridge windows and funnel.
    block(-24,0,6.3,20,14.6,7.2,house)
    for y in (-3.6,3.6):
        block(-34,y,6.7,.5,5.4,5.4,shade)
    block(4,0,7.4,36,13.4,6.4,house)
    block(8,0,13.8,23,11.6,3,house)
    block(12.4,0,16.8,12.4,12.6,1,house)
    block(12.4,0,17.8,12,12.2,1.7,glass)
    block(12.4,0,19.5,12.6,12.8,.8,house)
    taper(-9,0,13.8,9,7,6.5,5,7.6,shade)
    block(-9,0,21.4,6,4.6,1,slate)
    # The orange boats on either side, the mast and its radars, and the gun.
    for k in (-1,1):
        block(-6,k*7.2,10.2,8,1.8,1.7,"ee7a35")
    taper(7,0,20.3,5,4.4,1.3,1.3,12.5,slate)
    block(7,0,27,1.6,8,.9,slate)
    taper(13.6,0,20.3,3.4,3.4,3,3,3.2,white,8)
    taper(-26,0,13.5,3.6,3.6,3,3,3.6,white,8)
    taper(37,0,10,4,4,2.6,2.6,2.8,shade,8)
    rod((38,0,11.8),(43.5,0,13),.3,slate,4)
    for x,y,z in [(-60,0,9),(-34.5,0,15),(-4,8,14),(-4,-8,14),(20,0,18),(7,0,34),(58,0,12.5)]:
        lamp("dock",x,y,z)
    for i in range(start,len(verts)):
        x,y,z=verts[i]
        verts[i]=(x*.0375,y*.0375,WATER*.001+z*.055)

def island_bridge():
    # Dennison Street, the island's only road, on low concrete bents.
    line=[((lon+122.35)*2440,(lat-37.89)*3090,z) for lon,lat,z in [
        (-122.24645,37.78027,1.56),(-122.24626,37.78013,1.66),(-122.24587,37.77991,1.9),(-122.24565,37.77980,1.98),
        (-122.24541,37.77969,2.04),(-122.24516,37.77959,2.08),(-122.24492,37.77951,2.1),(-122.24454,37.77942,2.08),
        (-122.24414,37.77934,2.02),(-122.24389,37.77931,1.96),(-122.24363,37.77929,1.86),(-122.24338,37.77929,1.72),
        (-122.24306,37.77929,1.56),(-122.24272,37.77932,1.53)]]
    half=.27
    rows=[]
    for i,(x,y,z) in enumerate(line):
        (u0,v0,_),(u1,v1,_)=line[max(i-1,0)],line[min(i+1,len(line)-1)]
        d=math.hypot(u1-u0,v1-v0)
        rows.append((x,y,z,-(v1-v0)/d,(u1-u0)/d))
    def ring(row,left,right,low,high):
        x,y,z,nx,ny=row
        return [((x+nx*s)*.001,(y+ny*s)*.001,(z+h)*.001) for s,h in [(left,low),(right,low),(right,high),(left,high)]]
    for a,b in zip(rows,rows[1:]):
        loft(ring(a,-half,half,-.13,0),ring(b,-half,half,-.13,0),"a1b1b8")
        for k in (-1,1):
            e=sorted((k*half,k*(half-.045)))
            loft(ring(a,*e,0,.07),ring(b,*e,0,.07),white)
        string("deck",(a[0],a[1],a[2]+.3),(b[0],b[1],b[2]+.3),1.1)
    for (x,y,z,nx,ny) in rows[2:-2]:
        start=len(verts)
        block(0,0,.6,.14,half*1.7,z-.73,concrete)
        turn(start,x,y,math.atan2(-nx,ny))

def east_bay():
    alameda_point()
    harbor_bay()
    tube_portals()
    alameda_portal()
    estuary_bridges()
    coast_guard_island()
    # The Outer and Inner Harbor berths, with cranes where they stand.
    quay((60.9,-282),(98.7,-294.3),10.5,[(3.4,True),(13.4,False),(16.4,False),(33.2,False),(36.2,True)])
    quay((102.8,-293.7),(123.2,-296),5.9,[(6.5,False),(9.5,False),(18.4,True)])
    quay((123.2,-296),(133,-295.4),7.2,[(4.2,False)])
    # Tribune Tower, with its clock and stepped crown above Franklin Street.
    x,y = 193.8,-268.6
    start=len(verts)
    block(x,y,1.5,1.55,1.55,7.6,"d99b76")
    for k in (-1,1):
        block(x+.64*k,y,1.5,.23,1.67,7.8,cream)
        rod((x,y+.77*k,8.35),(x,y+.82*k,8.35),.45,navy,10)
        rod((x,y+.82*k,8.35),(x,y+.84*k,8.35),.36,white,10)
    block(x,y,9.1,1.85,1.85,.35,cream)
    taper(x,y,9.45,1.67,1.67,.86,.86,1.5,teal)
    rod((x,y,10.9),(x,y,12.2),.06,slate)
    shrink(start,x,y,1.5,.375,tall=.306)
    estuary_docks()
    seaplane_lagoon()
    maintenance_docks()


def estuary_docks():
    # Oakland: the white lattice pavilion with a dark blue hip roof stands
    # ashore, and the blue covered walk leads to the float.
    start=len(verts)
    block(0,0,1.5,1.7,1.7,.08,"e3c596")
    for i in (-1,1):
        for j in (-1,1):
            block(i*.66,j*.66,1.58,.17,.17,.72,white)
    block(0,0,2.24,1.5,1.5,.14,white)
    taper(0,0,2.38,1.86,1.86,.5,.5,.42,"5f97cc")
    block(0,0,2.8,.42,.42,.24,white)
    taper(0,0,3.04,.56,.56,.04,.04,.24,"5f97cc")
    turn(start,171.95,-291,1.108)
    dock((170.57,-294.94),1.108,1.0,.52,[(171.7,-292),(171.2,-293.05),(170.76,-294.56)],cover="4a86dc",truss=False)
    # Alameda Main Street: a white shelter ashore and the blue covered gangway.
    start=len(verts)
    for x in (-.55,.55):
        for y in (-.22,.22):
            block(x,y,1.5,.1,.1,.55,white)
    block(0,.24,1.52,1.1,.05,.46,glass)
    block(0,0,2.05,1.7,.8,.1,white)
    turn(start,137.05,-309.35,0)
    dock((135.38,-305.68),.175,1.02,.42,[(136.85,-308.95),(136.62,-305.98),(135.75,-305.84)],cover="4a86dc")
    # The walk's roof carries on along the float's inner side.
    first=start=len(verts)
    for x in (-.42,0,.42):
        rod((x,-.13,DECK),(x,-.13,DECK+.52),.022,white,4)
    taper(0,-.13,DECK+.52,1,.24,1,.03,.18,"3a6fd0")
    turn(start,135.38,-305.68,.175)
    # The old rail pier runs behind the float: a deck and an open frame.
    start=len(verts)
    block(0,.12,1.4,7,.12,.12,"b3a48e")
    block(0,-.14,1.44,7,.06,.08,"b3a48e")
    for i in range(15):
        x=-3.4+i*.486
        block(x,0,1.42,.05,.3,.05,"b3a48e")
        block(x,.1,0,.09,.09,1.4,concrete)
        block(x,-.14,0,.07,.07,1.44,concrete)
    turn(start,136.4,-306.02,.175)
    grow(first,136.85,-308.95)
    # The water shuttle's floats. Oakland's is held by square piles with white
    # caps. Alameda's lies along the wharf, under a gangway beside it.
    dock((176.17,-296.15),1.108,.98,.28,[(177.35,-292.7),(176.62,-294.9),(176.33,-295.83)],pile=concrete,piles=4,pens=False,truss=False)
    dock((173.8,-302.86),-.157,1.7,.26,[(173.05,-305.7),(172.95,-303.9),(173.72,-302.93)],piles=0,pens=False)

def seaplane_lagoon():
    # A folded white canopy ashore, then a long truss to the float.
    dock((124.02,-348.5),-.052,1.14,.46,[(126.35,-348.6),(125.6,-348.6),(124.46,-348.52)])
    start=len(verts)
    for x,z,d in [(-.5,2.02,.62),(0,2.3,.5),(.5,2.02,.62)]:
        for k in (-1,1):
            rod((x,k*d*.36,1.5),(x,k*d*.36,z),.03,white,4)
    for a,b in [((-.62,2.0,.68),(0,2.3,.5)),((0,2.3,.5),(.62,2.0,.68))]:
        def ring(p,dz):
            return [(p[0]*.001,k*p[2]*.0005,(p[1]+dz)*.001) for k in (-1,1)]
        loft(ring(a,0)+ring(b,0)[::-1],ring(a,.07)+ring(b,.07)[::-1],white)
    turn(start,125.95,-348.6,0)

def maintenance_docks():
    # One spine and three cross floats, where the fleet ties up.
    first=start=len(verts)
    block(0,-.15,0,.2,3.3,DECK,concrete)
    for y in (-1.3,-.15,1):
        block(0,y,0,2.45,.2,DECK+.01,concrete)
        for x in (-1.15,-.62,.62,1.15):
            rod((x,y+.13,-.1),(x,y+.13,DECK+.6),.045,white,8)
            taper(x,y+.13,DECK+.6,.11,.11,.02,.02,.1,white,8)
    turn(start,122.54,-367.38,-.06)
    walkway([(122.71,-364.3,1.5),(122.71,-364.8,1.5),(122.65,-365.7,DECK)])
    grow(first,122.71,-364.3)
    start=len(verts)
    block(0,0,-.1,2,.9,1.62,concrete)
    block(0,.04,1.52,1.36,.3,.2,slate)
    block(0,.04,1.72,1.5,.38,.06,"dfe6ec")
    block(0,.04,1.78,1.46,.33,.62,"b7c4d3")
    for x in (-.64,.66):
        block(x,.04,2.4,.17,.33,.14,"dfe6ec")
    with detail("buildings"):
        block(.02,-.13,2.24,1.1,.02,.07,slate)
        block(.02,.04,2.4,1,.2,.03,"3b5270")
    turn(start,122.75,-364.02,-.06)


def mare_island():
    # The dock of the old shipyard. The buildings behind it are the mapped ones.
    dock((197.72,652.5),-.9,1.02,.42,[(196.62,652.72),(197.45,652.83)],pile="c9d3d4")

def shipyard_crane(x,y,angle,color="8d9a8f"):
    # A hammerhead or level-luffing crane on a lattice tower, in metres.
    start=len(verts)
    def beam(a,b,w):
        rod([v*CRANE for v in a],[v*CRANE for v in b],w*CRANE*.71,color,4)
    for i in (-1,1):
        for j in (-1,1):
            beam((i*5,j*5,0),(i*2.6,j*2.6,26),1.3)
        beam((i*5,-5,1),(i*3.2,4,18),.8)
        beam((i*5,5,1),(i*3.2,-4,18),.8)
    block(0,0,26*CRANE,8*CRANE,7*CRANE,6*CRANE,cream)
    beam((2,0,31),(34,0,52),1.8)
    beam((-2,0,31),(-1,0,46),1.4)
    beam((-1,0,46),(34,0,52),.6)
    for i in range(start,len(verts)):
        u,v,h=verts[i]
        verts[i]=(u,v,h+.0015)
    turn(start,x,y,angle)

def vallejo():
    blue_roof="507b9f"
    dock((212.3,648.71),.586,1.06,.5,[(213.3,649.38),(212.62,648.92)],canopy="gable",roof=blue_roof,cover=blue_roof,pile="3f7396",piles=3)

def richmond():
    # The Craneway: the Ford plant's brick front on the channel and the
    # sawtooth roofs behind it, on the mapped footprint.
    start=len(verts)
    brick="b9785a"
    long,wide=8.95,3.44
    block(wide/2,long/2,1.5,wide,long,1.0,brick)
    block(wide/2,-.03,1.62,wide*.92,.05,.72,glass)
    for i in range(9):
        block(.32+i*(wide-.64)/8,-.06,1.5,.1,.06,1.06,"d9a27c")
    block(wide/2,.5,2.5,wide,1.0,.22,brick)
    for i in range(12):
        y=1.35+i*(long-1.5)/12
        d=(long-1.5)/12
        loft([(.0001,y*.001,.0025),((wide-.1)*.001,y*.001,.0025),((wide-.1)*.001,(y+d)*.001,.0025),(.0001,(y+d)*.001,.0025)],
             [(.0001,y*.001,.00285),((wide-.1)*.001,y*.001,.00285),((wide-.1)*.001,(y+d)*.001,.00252),(.0001,(y+d)*.001,.00252)],"e3e4e0")
        with detail("blocks"):
            block(wide/2,y-.012,2.56,wide-.3,.02,.24,steel)
    turn(start,-21.93,59.27,0)
    # The slatted waiting room stands over the head of the gangway.
    block(-22.75,60.05,1.5,.3,.86,.6,"6b5a50")
    block(-22.75,60.05,1.62,.33,.7,.36,"d9a86a")
    block(-22.75,60.05,2.1,.38,.94,.07,slate)
    dock((-22.95,58.75),0,1.06,.42,[(-22.75,59.95),(-22.75,58.85)],piles=3)

def north_bridges():
    # The Richmond–San Rafael Bridge has a road over a road, on a truss that
    # swells over the piers of its two channel spans and dips between them.
    path=[(-315,163,1.7),(-287,156,4),(-268,149,5),(-248,141,4),
          (-217,138.5,3),(-182,135.5,5),(-158,133.5,4),(-139,131,1.75)]
    paint="b9ccd3"
    half=1.3
    for a,b in zip(path,path[1:]): road(a,b,half*2+.1)
    def height(x):
        for a,b in zip(path,path[1:]):
            if x<=b[0]: return a[2]+(b[2]-a[2])*(x-a[0])/(b[0]-a[0])
        return path[-1][2]
    channels=[(-268,149,-.366),(-182,135.5,-.0845)]
    def pier(z,wide=1):
        for k in (-1,1): taper(0,k*half*.8,0,.75*wide,.62*wide,.5*wide,.42*wide,z-.25,concrete)
        block(0,0,z-.3,.62*wide,half*2+.2,.3,concrete)
    for a,b in zip(path,path[1:]):
        reach,way=math.dist(a[:2],b[:2]),math.atan2(b[1]-a[1],b[0]-a[0])
        n=round(reach/3.6)
        for i in range(n):
            t,u=i/n,(i+1)/n
            at=[p+(q-p)*t for p,q in zip(a,b)]
            to=a[2]+(b[2]-a[2])*u
            middle=(at[0]+(b[0]-a[0])/n/2,at[1]+(b[1]-a[1])/n/2)
            if any(math.dist(middle,c[:2])<16.4 for c in channels): continue
            start=len(verts)
            deep=min(at[2],to)>2.6
            step=reach/n
            if deep:
                line=lambda v,h0=at[2],h1=to: h0+(h1-h0)*v/step
                truss([step*m/3 for m in range(4)],half,lambda v:line(v)-.3,lambda v:line(v)-1.15,paint,.09)
                road_under(0,step,lambda v:line(v)-1.15,half)
            if all(math.dist(at[:2],c[:2])>18.5 for c in channels): pier(at[2]-(1.2 if deep else .65))
            turn(start,at[0],at[1],way)
    for x,y,angle in channels:
        start=len(verts)
        deck=lambda u:height(x+u*math.cos(angle))
        def swell(u):
            # Nothing at the ends, all of it over the piers, and some at midspan.
            u=abs(u)
            return ((17-u)/8.5)**1.5 if u>8.5 else .28+.72*(u/8.5)**2
        high=lambda u:deck(u)+1.15+4.6*swell(u)
        low=lambda u:deck(u)-1.15-1.05*max(0,1-abs(abs(u)-8.5)/4.5)**1.5
        xs=[-17+i*34/24 for i in range(25)]
        truss(xs,half,high,low,paint,.15)
        for i,u in enumerate(xs):
            if not i%2: rod((u,-half,high(u)),(u,half,high(u)),.07,paint,4)
        road_under(-17,17,lambda u:deck(u)-1.15,half)
        for u in (-17,-8.5,8.5,17):
            first=len(verts)
            pier(low(u),1.5 if abs(u)<9 else 1.1)
            for v in range(first,len(verts)): verts[v]=(verts[v][0]+u*.001,*verts[v][1:])
            if abs(u)<9: lamp("beacon",u,0,high(u)+.35)
        turn(start,x,y,angle)
    carquinez()

def road_under(a,b,height,half):
    """The lower road of a double deck."""
    n=max(1,round((b-a)/3))
    for i in range(n):
        u,v=a+(b-a)*i/n,a+(b-a)*(i+1)/n
        loft(*([(t*.001,k*half*.001,(height(t)+dz)*.001) for k,dz in [(-1,-.12),(1,-.12),(1,.1),(-1,.1)]]
               for t in (u,v)),slate)

def carquinez():
    """Two bridges between Crockett and Vallejo: a suspension bridge west of a cantilever truss."""
    foot,head=(304,509,1.75),(302,545,1.75)
    south,north=(304,515),(302,539)
    dx,dy=north[0]-south[0],north[1]-south[1]
    length,angle=math.hypot(dx,dy),math.atan2(dy,dx)
    w,z=1,BRIDGE
    for side in (-1.75,1.75):
        a,b=[(x+side*math.sin(angle),y-side*math.cos(angle),z) for x,y in (south,north)]
        near=.55*side*math.sin(angle)
        causeway([(foot[0]+near,*foot[1:]),a,b,(head[0]+near,*head[1:])],w*2)
        start=len(verts)
        if side<0:
            # Slim concrete towers, uneven side spans and a shallow deck.
            top=12.6
            towers=[length*t for t in (.139,.829)]
            block(length/2,0,z-.62,length,w*1.7,.2,ice)
            for t in towers:
                block(t,0,0,1.7,2*w+1.5,1.4,concrete)
                for k in (-1,1): taper(t,k*(w+.12),1.4,.7,.52,.42,.34,top-1.4,cream)
                for h in (z-1.1,top-3.4,top-.6): block(t,0,h,.36,2*w,.42,cream)
                lamp("beacon",t,0,top+.5)
            def cable(u):
                if towers[0]<=u<=towers[1]:
                    t=(u-length*.484)/(length*.345)
                    return z+.5+(top-z-.55)*t*t
                t=u/towers[0] if u<towers[0] else (length-u)/(length-towers[1])
                return z+.1+(top-z-.15)*t
            for u,v,n in [(0,towers[0],3),(*towers,20),(towers[1],length,4)]:
                suspended(cable,u,v,n,w,z,.085,white)
        else:
            # Two long spans meet at a double pier in the strait.
            piers=[length*t for t in (.149,.478,.522,.851)]
            def swell(u):
                if u<piers[0]: return (u/piers[0])**1.4
                if u>piers[3]: return ((length-u)/(length-piers[3]))**1.4
                if piers[1]<=u<=piers[2]: return 1
                a,b=piers[:2] if u<piers[1] else piers[2:]
                return .24+.76*(2*(u-a)/(b-a)-1)**2
            high=lambda u:z+.6+3.7*swell(u)
            low=lambda u:z-.75-1.1*max(0,1-min(abs(u-t) for t in piers)/3)**1.4
            xs=[]
            for u,v,n in zip((0,*piers),(*piers,length),(4,8,1,8,4)): xs+=[u+(v-u)*i/n for i in range(n)]
            truss([*xs,length],w+.06,high,low,"a9bcc4",.1)
            for i,u in enumerate(xs):
                if i%2==0: rod((u,-w,high(u)),(u,w,high(u)),.06,"a9bcc4",4)
            for u in piers:
                taper(u,0,0,1.1,2*w+.9,.75,2*w+.3,low(u),concrete)
                lamp("beacon",u,0,high(u)+.3)
        for t in (0,length): taper(t,0,0,.9,2*w+.2,.7,2*w-.2,z-.5,concrete)
        turn(start,*a[:2],angle)

def landmarks(ground):
    # Local dimensions in millimetres, with the base on the sloping mesh.
    def base(x,y):
        hit = ground.ray_cast((x*.001,y*.001,.1),(0,0,-1))[0]
        return hit.z*1000 if hit else None

    # Sutro Tower. Three trussed legs close to a waist, open again and carry
    # a mast each. Five levels of cross-members join them.
    x,y = -250.8,-416.5
    start = len(verts)
    z = min(base(x+1.5*math.cos(a),y+1.5*math.sin(a)) for a in (0,2.1,4.2))-.1
    def spread(h):
        return 1.45-.9*h/7.8 if h<7.8 else .55+.4*min(1,(h-7.8)/3)
    def leg(i,h,out=0):
        a = .5+i*math.tau/3
        return (x+(spread(h)+out)*math.cos(a),y+(spread(h)+out)*math.sin(a),z+h)
    levels = [0,2.6,5.2,7.8,9.3,10.8]
    for i in range(3):
        for n in range(12):
            lo,hi = n*.9,(n+1)*.9
            rod(leg(i,lo-.02),leg(i,hi+.02),.17,terra if n%2==0 else white,6)
        for h in levels[1:]:
            rod(leg(i,h),leg((i+1)%3,h),.105,terra if h!=7.8 else white,4)
            rod(leg(i,h-.38),leg((i+1)%3,h-.38),.075,terra if h!=7.8 else white,4)
        for lo,hi in zip(levels[1:],levels[2:]):
            # Slender ties cross between the levels.
            rod(leg(i,lo),leg((i+1)%3,hi-.38),.035,white,3)
            rod(leg((i+1)%3,lo),leg(i,hi-.38),.035,white,3)
        u,v,h = leg(i,10.8)
        block(u,v,h-.1,.5,.5,.2,terra)
        lamp("beacon",u,v,h+3.7-.35*i)
        for f in (2.6,5.2,7.8): lamp("beacon",*leg(i,f,.15))
        for n,(lo,hi) in enumerate([(0,.9),(.9,1.8),(1.8,2.7),(2.7,3.6-.35*i)]):
            rod((u,v,h+lo),(u,v,h+hi),.12-.02*n,white if n%2==0 else terra,6)
    block(x,y,z-.2,.9,.7,.62,cream)
    shrink(start,x,y,z,.6,tall=.72)

    # Sather Tower, with the open belfry above the clock.
    x,y = 224.89,-55.44
    z = base(x,y)
    start = len(verts)
    taper(x,y,z-.5,4.7,4.7,3.9,3.9,14,cream)
    block(x,y,z+13.5,4.4,4.4,.6,white)
    for i in (-1,1):
        for j in (-1,1):
            block(x+i*1.65,y+j*1.65,z+14,.64,.64,2.3,cream)
        rod((x,y+i*2,z+12),(x,y+i*2.15,z+12),.93,navy,12)
        rod((x,y+i*2.15,z+12),(x,y+i*2.21,z+12),.74,white,12)
    taper(x,y,z+16.3,4.8,4.8,.24,.24,4.3,teal)
    shrink(start,x,y,z,.0825,.28,.158)

    with detail("blocks"):
        # Palace of Fine Arts rotunda and colonnade.
        x,y = -240.1,-269.1
        z = base(x,y)
        start = len(verts)
        taper(x,y,z-.4,11,11,11,11,.85,cream,12)
        for i in range(8):
            a = i*math.tau/8
            rod((x+3.75*math.cos(a),y+3.75*math.sin(a),z),
                (x+3.75*math.cos(a),y+3.75*math.sin(a),z+5.4),.61,"e8af78",6)
        for h,w,v,d,c in [(5,10,10,.87,cream),(5.87,9.5,7.9,1.9,terra),(7.77,7.9,4.5,1.4,terra),
                          (9.17,4.5,.6,.6,ochre)]:
            taper(x,y,z+h,w,w,v,v,d,c,12)
        for i in (-1,1):
            for j in range(3):
                block(x+i*(6+j*2.3),y,z-.3,.8,.8,3.7,cream)
            block(x+i*8.35,y,z+3.4,5.9,1.36,.54,"d89059")
        shrink(start,x,y,z,.2,-.74,.17)

        oakland_venues()

    with detail("buildings"):
        # Painted Ladies, stepped along Steiner Street and facing the park.
        for i,(c,pale) in enumerate([("e8897b","f6c9bd"),("8fb98a","d3e6c4"),("e3b04f","f6dfa4"),
                                     ("6fa3cf","c3dcf0"),("b586b4","e4cce3"),("5fb0a4","bfe3da")]):
            x,y = -201.8-.034*i,-352.06+.2*i
            z = base(x,y)
            start = len(verts)
            block(0,0,-.55,4.2,2.94,4.9,c)
            taper(0,0,4.35,4.6,3.2,4.6,.09,2.5,slate)
            # The steep front gable, with white trim and an attic window.
            face = [(2.33,-1.5,4.35),(2.33,1.5,4.35),(2.33,0,6.72)]
            poly([tuple(v*.001 for v in p) for p in face],pale)
            for p in face[:2]: rod(p,face[2],.13,white,4)
            block(2.36,0,4.28,.2,3.3,.2,white)
            block(2.38,0,4.85,.1,.6,.8,glass)
            # A two-storey bay on one side, a porch and steps on the other.
            block(2.42,-.6,-.2,.74,1.5,4.4,pale)
            for h in (.75,2.85):
                for k in (-.36,.36): block(2.81,-.6+k,h,.08,.46,1.05,glass)
                block(2.45,-.6,h-.2,.86,1.62,.13,white)
            block(2.13,.86,.95,.1,.62,1.35,navy)
            block(2.13,.86,3.05,.1,.62,.95,glass)
            block(2.45,.86,2.5,.8,1.1,.17,white)
            for k in (.42,1.3): block(2.75,k,.8,.12,.12,1.75,white)
            for j in range(3): block(2.4+.4*j,.86,-.3,.42,1.05,1.15-.33*j,cream)
            turn(start,0,0,math.pi+.12)
            for j in range(start,len(verts)):
                u,v,h = verts[j]
                verts[j] = (x*.001+u*.106,y*.001+v*.075,z*.001+h*.057)

        # The Conservatory of Flowers: a long, low glasshouse with a dome over
        # the middle and a pavilion at each end.
        x,y = -269,-362.7
        z = base(x,y)
        start = len(verts)
        pane = "cfe8e6"
        def vault(cx,cy,w,d,low,high,along):
            # An arched glass roof with white ribs. It runs along X or Y.
            def rib(e):
                pts = [(math.cos(i*math.pi/8)*d/2,low+math.sin(i*math.pi/8)*(high-low)) for i in range(9)]
                return [((cx+e)*.001,(cy+q)*.001,h*.001) if along else ((cx+q)*.001,(cy+e)*.001,h*.001) for q,h in pts]
            a,b = rib(-w/2),rib(w/2)
            if not along: a,b = b,a
            for i in range(8): poly([a[i+1],a[i],b[i],b[i+1]][::-1],pane)
            poly(a,white); poly(b[::-1],white)
            for i in range(int(w/.8)+1):
                e = -w/2+i*w/int(w/.8)
                ps = [Vector(p)*1000 for p in rib(e)]
                for p,q in zip(ps,ps[1:]): rod(p,q,.045,white,3)
        block(0,0,-.5,14.6,4.2,.62,cream)
        for k in (-1,1):
            block(k*4.1,0,.1,5.2,2.5,.75,pane)
            block(k*4.1,0,.8,5.3,2.6,.1,white)
            vault(k*4.1,0,5.2,2.5,.88,2.0,True)
            block(k*6.5,0,.1,2.2,3.9,.95,pane)
            block(k*6.5,0,1.02,2.3,4,.1,white)
            vault(k*6.5,0,3.9,2.2,1.1,2.3,False)
        taper(0,0,.1,4.4,4.4,4.4,4.4,1.3,pane,8)
        for h,w,v,d,c in [(1.35,4.7,4.7,.16,white),(1.5,4.4,3.3,.75,pane),(2.25,3.4,3.4,.14,white),
                          (2.38,3,3,.6,pane),(2.95,3.3,3.3,.13,white)]:
            taper(0,0,h,w,w,v,v,d,c,16 if h>1.4 else 8)
        dome = [(1.5*math.cos(a),3.05+1.5*math.sin(a)) for a in (i*math.pi/10 for i in range(6))]
        for (p,h),(q,j) in zip(dome,dome[1:]): taper(0,0,h,2*p,2*p,max(.1,2*q),max(.1,2*q),j-h,pane if h<4.4 else white,16)
        for i in range(8):
            a = i*math.tau/8
            for (p,h),(q,j) in zip(dome,dome[1:]):
                rod((p*math.cos(a),p*math.sin(a),h),(q*math.cos(a),q*math.sin(a),j),.05,white,3)
        rod((0,0,4.5),(0,0,5.3),.07,white)
        block(0,-2.6,.1,1.3,1.3,1.2,pane)
        taper(0,-2.6,1.3,1.6,1.5,.1,1.5,.6,white)
        block(0,-3.27,.12,.6,.06,.85,slate)
        for j in range(start,len(verts)):
            u,v,h = verts[j]
            verts[j] = (x*.001+u,y*.001+v,z*.001+h)
        shrink(start,x,y,z,.15,.12,.106)
        # Flower beds on the lawn, laid on the slope.
        for k in (-1,1):
            for m in range(4):
                bed = [(x+k*(.2+.2*(m+u)),y-1+v) for u,v in [(0,-.12),(1,-.12),(1,.12),(0,.12)]]
                poly([(u*.001,v*.001,(base(u,v)+.05)*.001) for u,v in bed],"d98fa0")

        # Lakeside Park pergola and the palms along the west bank.
        start = len(verts)
        for i in range(6):
            block(221+i*1.1,-257,1.5,.35,.35,1.85,cream)
        block(223.75,-257,3.35,6.65,1.47,.36,white)
        shrink(start,223.75,-257,1.5,.2)
        for x,y in [(211,-259),(213,-264),(214,-269),(213,-273),(212,-277),(214,-281)]:
            tree(x,y)


def airports():
    # Runway centrelines and tower locations from the airport map tiles.
    # Positive offsets lay the parallel taxiway to the left of the runway.
    strips = [
        ((-105.9,-807.3),(-17.4,-854.3),2.24,0),
        ((-105.2,-814.9),(-20.4,-859.9),2.24,-4.4),
        ((-80.5,-871.9),(-50.3,-814.2),2.1,4.4),
        ((-75.8,-876.5),(-41.8,-811.7),2.1,0),
        ((263.2,-525.1),(331.2,-582.5),2.4,5.4),
        ((302.7,-498.4),(351.3,-518.3),1.72,-3.65),
        ((311.9,-493),(354.2,-510.3),1.72,3.65),
        ((310.3,-462.6),(318,-490.2),1.46,3.1),
    ]
    for i,(a,b,w,offset) in enumerate(strips):
        start=len(verts)
        dx,dy=b[0]-a[0],b[1]-a[1]
        length=math.hypot(dx,dy)
        def paint(u,v,h,width,depth,c):
            poly([((u+j*width/2)*.001,(v+k*depth/2)*.001,h*.001)
                  for j,k in [(-1,-1),(1,-1),(1,1),(-1,1)]],c)
        z=1.57+i*.018
        paint(length/2,0,1.514+i*.004,length+.8,w+2.7,"cadaac")
        paint(length/2,0,z,length,w+.36,"d3d8d6")
        paint(length/2,0,z+.007,length,w,"7f909d")
        with detail("blocks"):
            if offset:
                paint(length/2,offset,1.55,length-3,.85,"b1bbbe")
                for f in (.04,.26,.56,.81,.96):
                    paint(f*length,offset/2,1.558,.72,abs(offset),"b1bbbe")
            for j in range(5,int(length)-4,4):
                paint(j,0,z+.014,1.7,.124,white)
            for k in (-1,1): string("runway",(0,k*w/2,z+.1),(length,k*w/2,z+.1),3,True)
            for x in (1.5,length-1.5):
                for j in (-3,-2,-1,1,2,3):
                    paint(x,j*w/8,z+.014,1.84,w*.064,white)
        turn(start,*a,math.atan2(dy,dx))

    for x,y,sfo in [(-82.49,-846.95,True),(312.53,-526.93,False)]:
        # SFO's flared white shaft has a blue glass spine. The East Bay
        # tower has a straight concrete shaft and a wider octagonal cab.
        start=len(verts)
        taper(x,y,1.5,2.7,2.7,1.8,1.8,1.25,concrete,8)
        taper(x,y,2.75,1.67,1.67,1.42,1.42,4.7,white if sfo else concrete,8)
        taper(x,y,7.45,1.42,1.42,2.98,2.98,1.75 if sfo else .84,white,8)
        h=9.2 if sfo else 8.29
        if sfo:
            block(x,y-.8,2.6,.71,.28,5.74,"488bb9")
        taper(x,y,h,3,3,3.53,3.53,1.22,glass,8)
        taper(x,y,h+1.22,3.77,3.77,3.54,3.54,.32,ice,8)
        rod((x,y,h+1.54),(x,y,h+2.65),.094,slate)
        block(x,y,h+2.65,.25,.25,.24,terra)
        shrink(start,x,y,1.5,.2,tall=.223 if sfo else .255)


@detail("blocks")
def treasure_island():
    # The pier angles out from Waterfront Plaza toward the breakwater.
    dock((-56.27,-228.13),.648,1.14,.42,[(-54.3,-226.62),(-55.3,-227.38),(-55.95,-227.88)])
    start=len(verts)
    for x in (-.5,0,.5):
        for k in (-1,1):
            rod((x,k*.12,1.5),(x,k*.12,2.02),.025,white,4)
    block(0,0,2.02,1.3,.36,.07,white)
    turn(start,-54.82,-227.02,.648)
    grow(start,-54.3,-226.62)
    start=len(verts)
    block(0,0,1.49,1.26,1.68,.14,"e6cfaa")
    block(0,.71,1.63,.97,.19,.12,leaf)
    turn(start,-53.8,-226.13,.48)
    start=len(verts)
    block(0,0,0,5.76,.26,1.42,steel)
    block(0,0,1.42,5.76,.22,.06,ice)
    turn(start,-58.45,-226.93,.869)
    # Cityside Park follows the sloping western seawall.
    start=len(verts)
    block(0,0,1.506,1.32,16.8,.03,"91ca85")
    block(-.43,0,1.54,.32,16.84,.04,"f8ecd6")
    turn(start,-58.15,-216.95,.478)
    for i in range(8):
        tree(-54.83-i*.98,-223.75+i*1.9)
    # Building One curves around its central glazed entrance. The paired
    # hangars have long barrel roofs facing Clipper Cove.
    start=len(verts)
    for k in (-1,1):
        block(k*1.24,0,1.5,1.63,1.12,1.13,"e4d7bb")
        block(k*1.24,-.57,1.89,1.47,.06,.37,"7196a7")
        block(k*1.24,0,2.63,1.73,1.22,.12,cream)
    for h,w,d,c in [(1.5,1.64,.28,cream),(1.78,1.55,1.08,glass),(2.86,1.73,.16,cream)]:
        taper(0,-.27,h,w,w,w,w,d,c,12)
    turn(start,-51.33,-225,.48)
    for x,y in [(-43.46,-221),(-38.77,-218.15)]:
        start=len(verts)
        block(0,0,1.5,3.44,2.7,1.13,"cabda8")
        block(0,-1.36,1.52,2.99,.06,.93,slate)
        for i in range(6):
            a,b=i*math.pi/6,(i+1)*math.pi/6
            poly([(.00174*math.cos(t),v,.00263+.00065*math.sin(t))
                  for t,v in [(a,-.0014),(a,.0014),(b,.0014),(b,-.0014)]],"e8ece9")
        turn(start,x,y,.48)


@detail("blocks")
def golden_gate_landings():
    # Larkspur has a sheltered basin and a white canopy over the gates.
    dock((-386.5,167.75),-.75,.9,.4,[(-387.25,168.05),(-386.62,167.82)],pile=slate)
    start=len(verts)
    block(0,0,1.45,2.26,1.94,.28,concrete)
    # The space frame is a triangle that rises toward the water.
    corners=[(-1.12,-1.1,2.35),(-1.12,1.1,2.35),(1.25,0,3.1)]
    loft([(x*.001,y*.001,z*.001) for x,y,z in corners],
         [(x*.001,y*.001,(z+.12)*.001) for x,y,z in corners],white)
    for x,y,z in [(-.9,-.75,2.4),(-.9,.75,2.4),(.75,0,2.94)]:
        rod((x,y,1.7),(x,y,z),.07,white)
    turn(start,-388.38,168.53,.19)
    for y in (167.13,168.4,169.67):
        block(-391.35,y,1.52,3.49,.81,.05,"c5cccb")
        for i in range(8):
            block(-392.71+i*.39,y,1.57,.044,.62,.035,white)
    for x,y in [(-393.5,166.8),(-393.5,168.4),(-393.5,170.1),(-389.6,166.3)]:
        tree(x,y)

    # Tiburon, the second float toward Angel Island and the shoreline walk.
    dock((-257.88,-53.68),-.639,1.08,.36,[(-258.8,-52.1),(-258.15,-53.45)],pile="7d6a5c",deck="a98d76",truss=False,shore=(-258,-52))
    dock((-257.2,-53.3),1.45,.72,.3,[(-257.3,-51.9),(-257.22,-53.05)],pile="7d6a5c",deck="a98d76",truss=False,shore=(-258,-52))
    lane((-261.16,-52.78),(-257.58,-51.24),.48,"e9d5b5")
    for i in range(4):
        tree(-260.9+i*.84,-52.4+i*.37)
    # Ayala Cove, with the visitor buildings behind the landing.
    timber="b89f86"
    start=len(verts)
    walkway([(-207.0,-66.36,1.5),(-207.62,-66.28,1.46)],truss=False,deck=timber)
    walkway([(-207.66,-66.3,1.46),(-207.99,-65.44,1.46)],width=.24,truss=False,deck=timber)
    grow(start,-207,-66.36)
    dock((-208.22,-65.95),-1.17,.86,.24,[(-207.72,-66.44,1.46),(-208.02,-66.36)],pile=slate,truss=False,shore=(-207,-66.36))
    dock((-207.68,-67.08),1.54,.8,.28,[(-207.64,-66.42,1.46),(-207.68,-66.78)],pile=slate,truss=False,shore=(-207,-66.36))
    lane((-206.42,-66.68),(-205,-69.07),.41,"ebd7b3")
    for x,y,w in [(-205.68,-65.59,1.18),(-204.21,-67.38,1.68),(-203.8,-69.04,1.34)]:
        block(x,y,1.5,w,.78,.67,cream)
        taper(x,y,2.17,w+.12,.91,w+.12,.07,.37,terra)
    for x,y in [(-206.12,-64.52),(-204.41,-65),(-203.27,-66.19),(-203,-68.1),
                (-206.74,-68.1),(-205.81,-70.81),(-207.43,-71.02)]:
        tree(x,y)


@detail("blocks")
def sausalito():
    # Ferry pier off Bridgeway and the yacht harbor to its north.
    # Blue piles lean together in pairs around the float.
    block(-313.6,-104.4,1.38,2.2,.34,.12,"b9b4a6")
    for x in (-314.1,-313.45,-312.8):
        for k in (-1,1):
            rod((x,-104.4+k*.12,-.1),(x,-104.4+k*.12,1.4),.05,concrete,5)
    dock((-311.52,-104.5),-.17,1.14,.44,[(-312.55,-104.4),(-311.75,-104.46)],pile="3d8fc6")
    start=len(verts)
    for x in (-.4,.4):
        for k in (-1,1):
            rod((x-.13,k*.4,1.1),(x,k*.29,DECK+.55),.045,"3d8fc6",6)
            rod((x+.13,k*.4,1.1),(x,k*.29,DECK+.55),.045,"3d8fc6",6)
    turn(start,-311.52,-104.5,-.17)
    # Gabrielson Park and the walk to the pier.
    lane((-315.6,-104.69),(-313.68,-104.54),.48,"e8d4ae")
    for i in range(4):
        tree(-314.4-i*.71,-102.81+i*.98)

def pave(tris,ground,paint):
    # Paving shares its corners and follows the slope.
    junctions = {}
    def lie(p):
        return ground.ray_cast((*p,.1),(0,0,-1))[0].z
    def junction(p):
        if p not in junctions:
            junctions[p] = len(verts)
            verts.append((*p,lie(p)+.00006))
        return junctions[p]
    def drape(a,b,c,depth=0):
        # Split at the longest side until the street follows the slope.
        sides = sorted(((a,b,c),(b,c,a),(c,a,b)), key=lambda t:-math.dist(t[0],t[1]))
        for p,q,r in sides if depth < 4 else ():
            m = ((p[0]+q[0])/2,(p[1]+q[1])/2)
            if abs(lie(m)-(lie(p)+lie(q))/2) > .00007:
                drape(p,m,r,depth+1)
                drape(m,q,r,depth+1)
                return
        layers.setdefault(layer, []).append(([junction(p) for p in (a,b,c)],"~"+paint))
    for tri in tris:
        drape(*[tuple(p) for p in tri])

# The least height, then the walls to pick from and the roof: glass and stone
# towers, offices, and low houses and sheds. Each is in look.json's `glow`.
WALLS = [
    (61*METRE*.001,("86a7bc","7894a6","a3b7bd","bdb4a4","cfc8ba","99a9a4"),"dbe8ed"),
    (30*METRE*.001,("abbeca","c6bba9","b9a694","a4b2b8","d3cbbd"),"edf1f0"),
    (0,("c8bcae","b4bcbf","d6c8b2","c2a896","bfc4bc"),"f4f5f1"),
]
CROWN = "e9e2d2"

def streets_and_buildings(data,ground):
    # Each block follows the mapped footprint. Use a low roof where no
    # height is recorded. Exaggerate height like the skyline landmarks.
    with detail("blocks"):
        pave(data["avenues"],ground,"ccd3d5")
    with detail("buildings"):
        pave(data["streets"],ground,"ccd3d5")
    for ring,height,look,*pieces in data["buildings"]:
        x,y = ring[0]
        length = sum(math.dist(a,b) for a,b in zip(ring,ring[1:]+ring[:1]))
        size = abs(sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(ring,ring[1:]+ring[:1])))/2
        # A round footprint without a height is a storage tank.
        tank = not height and len(ring) >= 7 and size*4*math.pi > .9*length**2
        h = max(12,height or (15 if tank else 12))*METRE*.001
        hit = [ground.ray_cast((u,v,.1),(0,0,-1))[0] for u,v in ring]
        zs = [p.z for p in hit if p]
        if not zs: continue
        z = min(zs)
        h += max(zs)-z
        if tank:
            wall,roof = "dfe3e0","f3f4ef"
        else:
            # Its place picks the wall, so a building keeps its color when others come or go.
            walls,roof = next(row[1:] for row in WALLS if h >= row[0])
            pick = round(x*1e5)*7+round(y*1e5)*13
            # A shade too small to see tells one building from the next: the same floors are lit on all of its walls.
            mark = f"+{pick//len(walls)%7-3}"
            wall = walls[pick%len(walls)]+mark
        for west,south,east,north,own in PAINTED:
            if west < x*1000 < east and south < y*1000 < north: wall,roof = own
        with detail("blocks" if h>=30*METRE*.001 or size>3e-6 else "buildings"):
            for outline,foot,top,own in pieces[0] if pieces else [(ring,0,None,look)]:
                own_wall,own_roof,shape,rise = own or (None,None,None,None)
                side,cover = own_wall+mark if own_wall and not tank else wall,own_roof or roof
                low = z+foot*METRE*.001 if foot else z-.0001
                high = z+h if top is None else max(z+max(.0002,top*METRE*.001),low+.00007)
                if shape:
                    high -= rise*METRE*.001
                    pitched(outline,high,high+rise*METRE*.001,shape,cover,side)
                else: poly([(u,v,high) for u,v in outline],cover)
                # A few of the tallest have a band of light around the top after dark.
                band = high-(.00016 if not pieces and not shape and h >= 115*METRE*.001 and round(x*1e5)%7 == 0 else 0)
                for (a,b),(u,v) in zip(outline[-1:]+outline,outline):
                    poly([(a,b,low),(u,v,low),(u,v,band),(a,b,band)],side)
                    if band < high: poly([(a,b,band),(u,v,band),(u,v,high),(a,b,high)],CROWN)

def pitched(outline,eaves,top,shape,roof,wall):
    # A mapped roof: a ridge along the longer side of four corners, or a point or a dome over the middle.
    x,y = (sum(p[i] for p in outline)/len(outline) for i in (0,1))
    edge = [(u,v,eaves) for u,v in outline]
    if len(outline) == 4 and shape in ("gabled","hipped"):
        if math.dist(outline[0],outline[1]) < math.dist(outline[1],outline[2]): edge = edge[1:]+edge[:1]
        a,b,c,d = edge
        # The ridge runs from the middle of b-c to the middle of d-a, and stops short of both ends of a hipped roof.
        ends = [((p[0]+q[0])/2,(p[1]+q[1])/2) for p,q in ((d,a),(b,c))]
        long,short = math.dist(*ends),math.dist(b[:2],c[:2])
        t = 0 if shape == "gabled" else min(.48,.5*short/long)
        (p,q),(u,v) = ends
        near,far = [(p+(u-p)*k,q+(v-q)*k,top) for k in (t,1-t)]
        poly([a,b,far,near],roof)
        poly([c,d,near,far],roof)
        for gable in ([b,c,far],[d,a,near]): poly(gable,wall if shape == "gabled" else roof)
    elif shape == "dome":
        for k in range(1,5):
            s,c = math.sin(k*math.pi/8),max(.001,math.cos(k*math.pi/8))
            next_ = [(x+(u-x)*c,y+(v-y)*c,eaves+(top-eaves)*s) for u,v in outline]
            for i in range(len(edge)): poly([edge[i-1],edge[i],next_[i],next_[i-1]],roof)
            edge = next_
    else:
        for i in range(len(edge)): poly([edge[i-1],edge[i],(x,y,top)],roof)

# Places known by their color: bounds in millimetres, then walls and roofs.
PAINTED = [
    (-446,326,-436,341,("e6d3b4","5f9ec4")),   # Marin County Civic Center
    (315,512,331,519,("a9604a","c98a72")),     # the sugar refinery at Crockett
    (-345,150,-322,164,("d9c9a3","c7a98c")),   # San Quentin
    (190,636,205,660,("b0705a","cfd2cb")),     # the Mare Island shipyard
    (261,-97,266,-92,("f4f4f0","e9ecee")),     # the Claremont
]

def solid(shape,low,high,top,side=None):
    corners = {tuple(p): i for i,p in enumerate(dict.fromkeys(tuple(p) for tri in shape["top"] for p in tri))}
    surface([(*p,high) for p in corners],[[corners[tuple(p)] for p in tri] for tri in shape["top"]],top)
    if not side: return
    for ring in shape["sides"]:
        for (a,b),(x,y) in zip(ring[-1:]+ring,ring):
            poly([(a,b,low),(x,y,low),(x,y,high),(a,b,high)],side)

def piles(ring):
    # Posts just inside the edge of a pier, about 40 metres apart.
    inward = 1 if sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(ring,ring[1:]+ring[:1]))>0 else -1
    for a,b in zip(ring,ring[1:]+ring[:1]):
        long = math.dist(a,b)
        for i in range(int(long/.0011+.5)):
            t = (i+.5)/int(long/.0011+.5)
            x = (a[0]+(b[0]-a[0])*t-inward*(b[1]-a[1])/long*.00006)*1000
            y = (a[1]+(b[1]-a[1])*t+inward*(b[0]-a[0])/long*.00006)*1000
            rod((x,y,0),(x,y,1.32),.05,"a39a88",3,False)

def waterfront(data):
    # Mapped piers stand just below the bank. Marina docks float, close to the water.
    for pier in data["piers"]:
        size = sum(abs((b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]))/2 for a,b,c in pier["top"])
        with detail(None if size > 5e-6 else "blocks"):
            solid(pier,.00131,.00144,"d8cdb8","a39a88")
        with detail("blocks"):
            for ring in pier["sides"]: piles(ring)
    with detail("blocks"):
        for dock in data["floats"]:
            solid(dock,.00119,.00127,"dfcba6","a39a88")
        for x,y,angle,size,mast in data["boats"]:
            boat(x*1000,y*1000,angle,size*1000,mast)
    # Street lamps along the built-up shore, which streak the water.
    for x,y in data["lights"]: lamp("shore",x*1000,y*1000,2.05)
    # Highways on a low deck between shores.
    for deck in data["decks"]:
        solid(deck,.0010,.0016,"a6b3bb","bbcbd0")

@detail("buildings")
def boat(x,y,angle,length,mast):
    # A yacht at her slip, drawn a little over the map's scale.
    start=len(verts)
    a,b=length/2,length*.16
    low,high=[(-a,-b),(a*.35,-b),(a,0),(a*.35,b),(-a,b)],WATER+.13
    hull=[(u*.001,v*.001,high*.001) for u,v in low]+[(u*.0009,v*.0008,WATER*.001) for u,v in low]
    surface(hull,[[0,1,2,3,4],*([i-1,i-1+5,i+5,i] for i in range(1,5)),[4,9,5,0]],white)
    if mast:
        foot=[(a*.1+.022*math.cos(k*math.tau/3),.022*math.sin(k*math.tau/3),high) for k in range(3)]
        surface([tuple(v*.001 for v in p) for p in [*foot,(a*.1,0,high+length*1.35)]],[[0,1,3],[1,2,3],[2,0,3]],ice)
    else:
        block(-a*.15,0,high,length*.4,b*1.2,.09,steel)
    turn(start,x,y,angle)

def plant(spots,ground):
    # Clumps of trees 14 to 28 metres tall, in the relief of the buildings.
    rng = random.Random(101)
    with detail("trees"):
        for x,y in spots:
            for j in range(rng.randint(2,3)):
                a,h = j*2.4+rng.random(),rng.uniform(14,28)*METRE
                u,v = x*1000+.75*math.cos(a)*(j>0),y*1000+.75*math.sin(a)*(j>0)
                hit = ground.ray_cast((u*.001,v*.001,.1),(0,0,-1))[0]
                if not hit or not clear_of_roofs(u,v,h*.3):
                    continue
                z = hit.z*1000
                crown = [((u+h*.3*math.cos(k*math.tau/4+a))*.001,(v+h*.3*math.sin(k*math.tau/4+a))*.001,(z-.1)*.001) for k in range(4)]
                color = rng.choice([pine,leaf,"458e69"])
                surface([*crown,(u*.001,v*.001,(z+h)*.001)],[[k-1 if k else 3,k,4] for k in range(4)],color)

# Letters on a grid 4 wide and 6 tall.
LETTERS = {
    "A":[[(0,0),(2,6),(4,0)],[(.8,2.2),(3.2,2.2)]], "C":[[(4,5),(3,6),(1,6),(0,5),(0,1),(1,0),(3,0),(4,1)]],
    "D":[[(0,0),(0,6),(2.6,6),(4,4.6),(4,1.4),(2.6,0),(0,0)]], "E":[[(4,0),(0,0),(0,6),(4,6)],[(0,3),(3,3)]],
    "F":[[(0,0),(0,6),(4,6)],[(0,3),(3,3)]], "H":[[(0,0),(0,6)],[(4,0),(4,6)],[(0,3),(4,3)]],
    "I":[[(2,0),(2,6)]], "L":[[(0,6),(0,0),(4,0)]], "N":[[(0,0),(0,6),(4,0),(4,6)]],
    "O":[[(1,0),(0,1),(0,5),(1,6),(3,6),(4,5),(4,1),(3,0),(1,0)]],
    "R":[[(0,0),(0,6),(3,6),(4,5),(4,4),(3,3),(0,3)],[(2,3),(4,0)]],
    "S":[[(4,5),(3,6),(1,6),(0,5),(0,4),(1,3.2),(3,2.8),(4,2),(4,1),(3,0),(1,0),(0,1)]],
    "T":[[(2,0),(2,6)],[(0,6),(4,6)]], "U":[[(0,6),(0,1),(1,0),(3,0),(4,1),(4,6)]],
    "Y":[[(0,6),(2,3),(4,6)],[(2,3),(2,0)]],
}

@detail("blocks")
def sign_hill(ground):
    # The white concrete letters above South San Francisco, close to twice their size.
    x,y,angle,step = -166.3,-701.4,-.42,.14
    cs,sn = math.cos(angle),math.sin(angle)
    def lie(u,v):
        p,q = x+u*cs-v*sn,y+u*sn+v*cs
        return (p*.001,q*.001,ground.ray_cast((p*.001,q*.001,.1),(0,0,-1))[0].z+.00008)
    for row,text in enumerate(["SOUTH","SAN FRANCISCO","THE INDUSTRIAL CITY"]):
        left,base = -(len(text)*5.4-1.4)/2*step,(1-row)*8*step-3*step
        for i,letter in enumerate(text):
            for stroke in LETTERS.get(letter,[]):
                line = [(left+(i*5.4+u)*step,base+v*step) for u,v in stroke]
                for a,b in zip(line,line[1:]):
                    d = math.dist(a,b)
                    e,f = (b[0]-a[0])/d*.075,(b[1]-a[1])/d*.075
                    quad = [lie(a[0]-e+f,a[1]-f-e),lie(b[0]+e+f,b[1]+f-e),lie(b[0]+e-f,b[1]+f+e),lie(a[0]-e-f,a[1]-f+e)]
                    poly(quad if (quad[1][0]-quad[0][0])*(quad[2][1]-quad[1][1]) > (quad[1][1]-quad[0][1])*(quad[2][0]-quad[1][0]) else quad[::-1],white)

def cargo_ship(x,y,angle,k=1.3):
    # A Victory or Liberty ship, 137 metres: gray hull, midship house, masts.
    start=len(verts)
    hull=[(-66,-5),(-60,-9),(48,-9),(62,-5),(69,0),(62,5),(48,9),(-60,9),(-66,5)]
    def at(z,f=1): return [(u*.001,v*f*.001,z*.001) for u,v in hull]
    loft(at(-3,.9),at(9),"6f7d88")
    poly(at(9.05,.93),"8d8478")
    for u,w,z,h,c in [(0,26,9,8,"dfe3e2"),(1,16,17,5,"dfe3e2"),(-1,5,22,8,"6f7d88"),(-60,8,9,3,"dfe3e2")]:
        block(u,0,z,w,14 if z<17 else 9,h,c)
    for u in (-42,-22,24,44):
        rod((u,0,9),(u,0,31),.7,ochre,4)
        rod((u,0,12),(u+13,0,24),.45,ochre,3)
    for i in range(start,len(verts)):
        u,v,h=verts[i]
        verts[i]=(u*k/36,v*k/36,WATER*.001+h*.05)
    turn(start,x,y,angle)

@detail("blocks")
def gantry(x,y,angle):
    # A container crane of the outer berths, simpler than crane().
    start=len(verts)
    c="e8ecea"
    for k in (-1,1):
        rod((k*.6,.27,0),(k*.6,.27,3),.09,c,4)
        rod((k*.6,2.2,0),(k*.6,2.2,3),.09,c,4)
        rod((k*.6,.27,3),(k*.2,.5,5),.07,c,3)
        rod((k*.22,.07,2.97),(k*.22,3.7,2.97),.08,c,4)
        rod((k*.22,.07,2.97),(k*.22,-.95,6.8),.08,c,4)
    for v in (.27,2.2):
        rod((-.6,v,.95),(.6,v,.95),.08,c,4)
        rod((-.6,v,2.85),(.6,v,2.85),.08,c,4)
    rod((0,.5,5),(0,-.45,5.1),.05,c,3)
    block(0,2.9,3.05,.7,1,.5,c)
    for i in range(start,len(verts)):
        u,v,h=verts[i]
        verts[i]=(u,v,h+.0015)
    turn(start,x,y,angle)

def sights(data,ground):
    # Things to spot from the ferry, at their mapped places.
    def base(x,y):
        return ground.ray_cast((x*.001,y*.001,.1),(0,0,-1))[0].z*1000
    sign_hill(ground)
    for x,y,angle in data["cranes"]: gantry(x*1000,y*1000,angle)
    with detail("blocks"):
        cargo_ship(-38.32,48.64,-1.396)   # SS Red Oak Victory
        cargo_ship(-138.73,-251.29,1.628)  # SS Jeremiah O'Brien
        for x,y,a in [(217.5,615.9,2.4),(209.2,632.9,2.2),(198.1,643,2.2),(194.4,654.7,2.2)]:
            shipyard_crane(x,y,a)
    # Hunters Point's gantry crane, 137 metres tall, over the old dry docks.
    start=len(verts)
    c,shade="b9bfbd","98a3a5"
    for k in (-1,1):
        for v in (-.75,.75):
            rod((k*2.2,v,1.4),(k*1.75,v*.8,7.6),.2,c,4)
        for z in (3.2,5.2):
            rod((k*2.05,-.7,z),(k*2.05,.7,z),.12,shade,4)
        rod((k*2.1,-.7,1.6),(k*2,.7,5.2),.08,shade,3)
    for v in (-.55,.55):
        rod((-4.3,v,7.6),(4.3,v,7.6),.17,c,4)
        rod((-3.4,v,8.9),(3.4,v,8.9),.14,c,4)
        rod((-4.3,v,7.6),(-3.4,v,8.9),.12,c,4)
        rod((4.3,v,7.6),(3.4,v,8.9),.12,c,4)
        for i in range(8):
            rod((-3.4+i*.85,v,7.6+1.3*(i%2)),(-3.4+(i+1)*.85,v,8.9-1.3*(i%2)),.07,shade,3)
    for i in range(6): rod((-4.2+i*1.68,-.55,7.6),(-4.2+i*1.68,.55,7.6),.08,shade,3)
    turn(start,-27.4,-525.4,.62)
    # East Brother Light Station on its own small rock.
    x,y=-203.45,226.35
    start=len(verts)
    taper(0,0,.4,3.6,2.2,2.9,1.6,1.5,"b3a68c",9)
    taper(0,0,1.9,2.9,1.6,2.4,1.2,.3,"a9b58a",9)
    turn(start,x,y,.241)
    start=len(verts)
    block(0,0,2.15,.85,.6,.75,cream)
    taper(0,0,2.9,.95,.7,.95,.05,.42,"b5534a")
    block(-.5,0,2.15,.34,.34,1.35,cream)
    taper(-.5,0,3.5,.42,.42,.42,.42,.06,white,8)
    taper(-.5,0,3.56,.26,.26,.26,.26,.24,glass,8)
    taper(-.5,0,3.8,.32,.32,.03,.03,.18,"b5534a",8)
    block(.85,.1,2.15,.4,.35,.38,cream)
    taper(.85,.1,2.53,.46,.41,.46,.04,.2,"b5534a")
    turn(start,x,y,.241)
    # The Civic Center's gold spire, over the mapped wings.
    x,y=-440.9,333.6
    z=base(x,y)
    taper(x,y,z+.5,1.9,1.9,.5,.5,.75,"5f9ec4",16)
    rod((x-1,y,z),(x-1,y,z+3.6),.11,gold,3)
    # The Oakland temple: five gilded spires over a white block.
    x,y=368.2,-253.4
    z=base(x,y)-.3
    start=len(verts)
    block(0,0,z,2.5,1.9,1.1,"f1efe8")
    for u,v,h in [(0,0,2.1),(-.95,-.62,1.2),(.95,-.62,1.2),(-.95,.62,1.2),(.95,.62,1.2)]:
        block(u,v,z+1.1,.46 if h>2 else .36,.46 if h>2 else .36,h*.45,"f1efe8")
        taper(u,v,z+1.1+h*.45,.42 if h>2 else .32,.42 if h>2 else .32,.03,.03,h*.75,gold)
    turn(start,x,y,-.08)


def table():
    edge=[]
    for i,(x,y) in enumerate([(.505,.745),(-.505,.745),(-.505,-.840),(.505,-.840)]):
        for j in range(7):
            angle=(i+j/6)*math.pi/2
            edge.append((x+.055*math.cos(angle),y+.055*math.sin(angle)))
    def slab(z,h,c):
        loft([(x,y,z) for x,y in edge],[(x,y,z+h) for x,y in edge],c)
    water = WATER*.001
    slab(water-.046,.039,navy)
    slab(water-.007,.007,"2e9fce")
    terrain = []
    data = json.loads(land.read_text())
    for ring,*_ in data["buildings"]:
        xs,ys = zip(*ring)
        bounds = (1000*min(xs),1000*min(ys),1000*max(xs),1000*max(ys))
        for cell in roof_cells(*bounds): roof_bounds.setdefault(cell,[]).append(bounds)
    for island in data["islands"]:
        start = len(verts)
        points = island["points"]
        verts.extend(points)
        for tri, zone in zip(island["top"], island["zone"]):
            terrain.append([start+i for i in tri])
            layers[layer].append((terrain[-1], zone))
        for tri in island["lakes"]:
            poly([(x,y,z+water) for x,y,z in tri], "2e9fce")
        for ring in island["edges"]:
            for i,j in enumerate(ring):
                x,y,z = points[j]
                u,v,w = points[ring[i-1]]
                poly([(u,v,water),(x,y,water),(x,y,z),(u,v,w)],"eff3d9")
    ground = BVHTree.FromPolygons(verts, terrain, all_triangles=True)
    streets_and_buildings(data,ground)
    plant(data["trees"],ground)
    waterfront(data)
    sights(data,ground)
    airports()
    sausalito()
    treasure_island()
    golden_gate_landings()
    landmarks(ground)
    alcatraz(ground)
    north_bridges()
    bridges(ground)
    san_francisco(ground)
    east_bay()
    richmond()
    mare_island()
    vallejo()
    # The lights, in the exported model's axes and in millimetres, with the water at 0.
    lines = {kind: [round(v,2) for i in ids for v in (verts[i][0]*1000,verts[i][2]*1000-WATER,-verts[i][1]*1000)]
             for kind, ids in sorted(lamps.items())}
    (output/"lamps.json").write_text(json.dumps(lines,separators=(",",":"))+"\n")
    export("bay", WATER)

table()
post((0,0,0),(0,0,.008),.009,white,16)
post((0,0,.008),(0,0,.009),.006,blue,16)
export("dot")

# Leave the center open so the shore and neighboring reports remain visible.
def rim(radius,z):
    return [(radius*math.cos(i*math.tau/48),radius*math.sin(i*math.tau/48),z) for i in range(48)]

rings = [rim(.021,0),rim(.021,.001),rim(.022,.0015),rim(.027,.0015),rim(.028,.001),rim(.028,0)]
for a,b,c in zip(rings, rings[1:], [navy,navy,gold,navy,navy]):
    for i in range(48):
        poly([a[i-1],b[i-1],b[i],a[i]],c)
export("selection")
