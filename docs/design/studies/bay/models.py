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
        if b[1]<-284:
            # Pier 1 stands on the low bank by the ferry gates.
            for i in range(start,len(verts)): verts[i]=(*verts[i][:2],verts[i][2]-(1.5-BANK)*.001)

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
    ferry_building(ground)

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

def hornet():
    # USS Hornet (CV-12) in metres: x runs to the bow, y to port, z up from the
    # water. Taller than the map's scale, like the skyline.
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
        verts[i]=(u/36,v/36,WATER*.001+h*METRE)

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
    bohol_circle()
    jack_london_square()
    seaplane_lagoon()
    maintenance_docks()


BANK=1.32  # the ground beside the water shuttle's docks: `dip` in coast.py

@contextmanager
def metres(x,y,angle=0,k=TALL,z=BANK):
    # Draw a model in metres about its own origin, then put it on the table, k times the map's scale.
    start=len(verts)
    yield
    for i in range(start,len(verts)): verts[i]=tuple(v*k/36 for v in verts[i])
    turn(start,x,y,angle)
    for i in range(start,len(verts)): verts[i]=(*verts[i][:2],verts[i][2]+z*.001)

def beside_shuttle(x,y):
    # Where a rider of the water shuttle looks from close by. In metres.
    return min(math.dist((x,y),p) for p in ((.1738,-.3035),(.1750,-.2945))) < .0075

def beside_alameda(x,y):
    # The same around Alameda's other terminals: `ALAMEDA` in landscape.py.
    return min(math.dist((x,y),p) for p in ((.1257,-.3485),(.2275,-.4740),(.1365,-.3075))) < .0075

def inside(x,y,ring):
    return sum((a[1]>y)!=(b[1]>y) and x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0] for a,b in zip(ring,ring[1:]+ring[:1]))%2

def flat(ring,color,lift):
    # Paving, grass or sand on the bank. Each sheet is at its own height, in metres.
    poly([(x*.001,y*.001,(BANK+lift/36)*.001) for x,y in ring],color)

def prism(ring,low,high,wall,roof):
    # A building on its mapped outline, in millimetres, with its foot and top in metres.
    a,b=[(BANK+v*METRE)*.001 for v in (low,high)]
    if sum(p[0]*q[1]-q[0]*p[1] for p,q in zip(ring,ring[1:]+ring[:1]))<0: ring=ring[::-1]
    for p,q in zip(ring,ring[1:]+ring[:1]):
        poly([(p[0]*.001,p[1]*.001,a),(q[0]*.001,q[1]*.001,a),(q[0]*.001,q[1]*.001,b),(p[0]*.001,p[1]*.001,b)],wall)
    poly([(x*.001,y*.001,b) for x,y in ring],roof)

def windows(ring,floors,color=None,first=1.1,storey=3.6,wide=2.6,gap=4.2,tall=1.7,foot=BANK):
    # Panes a hand's width off the walls. Two in three light up after dark. Sizes are in metres.
    if sum(p[0]*q[1]-q[0]*p[1] for p,q in zip(ring,ring[1:]+ring[:1]))<0: ring=ring[::-1]
    for p,q in zip(ring,ring[1:]+ring[:1]):
        long=math.dist(p,q)*36
        if long<gap: continue
        ux,uy=(q[0]-p[0])/long,(q[1]-p[1])/long
        n=int(long/gap)
        for floor in range(floors):
            a,b=[(foot+v*METRE)*.001 for v in (first+floor*storey,first+floor*storey+tall)]
            for j in range(n):
                at=long*(j+.5)/n
                u,v=[((p[0]+ux*t+uy*.25)*.001,(p[1]+uy*t-ux*.25)*.001) for t in (at-wide/2,at+wide/2)]
                lit=(round(p[0]*97+q[1]*61)+floor*5+j*7+j*j)%3
                poly([(*u,a),(*v,a),(*v,b),(*u,b)],color or (glass if lit else "2c4a5c"))

def along(path,gap,ends=True):
    # Places at even steps along a path, each with its direction.
    total=sum(math.dist(a,b) for a,b in zip(path,path[1:]))
    n=max(1,round(total/gap))
    for i in range(n+1 if ends else n):
        left=total*(i if ends else i+.5)/n
        for a,b in zip(path,path[1:]):
            d=math.dist(a,b)
            if left<=d+1e-9 or b==path[-1]:
                yield a[0]+(b[0]-a[0])*left/d,a[1]+(b[1]-a[1])*left/d,math.atan2(b[1]-a[1],b[0]-a[0])
                break
            left-=d

def strip(path,width,low,high,color):
    # A level band along a path in millimetres. Its heights are on the table.
    for a,b in zip(path,path[1:]):
        start=len(verts)
        long=math.dist(a,b)
        block(long/2,0,low,long+width*.6,width,high-low,color)
        turn(start,*a,math.atan2(b[1]-a[1],b[0]-a[0]))

def railing(path,z,color,high=1.1,gap=2.4,k=TALL):
    # Posts, a top rail and two wires, in metres above z.
    unit=k/36
    for x,y,_ in along(path,gap*unit): rod((x,y,z),(x,y,z+high*unit),.05*unit,color,3)
    for a,b in zip(path,path[1:]):
        for h in (high,high*.66,high*.33): wire((*a,z+h*unit),(*b,z+h*unit),(.06 if h==high else .03)*unit,color)

def shade_tree(x,y,h,color=leaf):
    # A trunk under a rounded crown, h metres tall.
    with metres(x,y,x*7+y*3):
        rod((0,0,0),(0,0,h*.4),h*.025,"86694c",4,False)
        rows=[(h*.28,h*.16),(h*.45,h*.3),(h*.72,h*.27),(h*.98,h*.07)]
        ring=lambda z,r,turned:[(r*math.cos((i+turned)*math.tau/7)*.001,r*math.sin((i+turned)*math.tau/7)*.001,z*.001) for i in range(7)]
        for i,((z,r),(w,s)) in enumerate(zip(rows,rows[1:])): loft(ring(z,r,0),ring(w,s,0),color,i==2)

def palm(x,y,h):
    with metres(x,y,x*9):
        rod((0,0,0),(0,0,h),.22,"a08a6a",5,False)
        for i in range(9):
            a=i*math.tau/9
            c,s=math.cos(a),math.sin(a)
            tip=lambda r,z,w:[((c*r-k*s*w)*.001,(s*r+k*c*w)*.001,z*.001) for k in (-1,1)]
            for p,q in ((tip(.1,h,.15),tip(1.5,h+.75,.5)),(tip(1.5,h+.75,.5),tip(2.9,h-.5,.06))):
                poly([p[0],q[0],q[1],p[1]],"5f8a4a")
                poly([p[1],q[1],q[0],p[0]],"4c7a42")

def piling(x,y,top,r=.2,color="8a8f90"):
    # A guide pile with a white cone, in metres.
    rod((x,y,-3),(x,y,top),r,color,8,False)
    taper(x,y,top,r*2.3,r*2.3,.04,.04,.45,white,8)

def truss_ramp(a,b,width,color,high=1.35,deck="b4babb",roof=None):
    # An aluminium gangway from a to b, in metres: a deck between two trusses.
    start=len(verts)
    long=math.hypot(b[0]-a[0],b[1]-a[1])
    at=lambda t:a[2]+(b[2]-a[2])*t/long
    def cross(t,shape): return [(t*.001,v*.001,(at(t)+h)*.001) for v,h in shape]
    w=width/2
    loft(cross(0,[(-w,-.22),(w,-.22),(w,0),(-w,0)]),cross(long,[(-w,-.22),(w,-.22),(w,0),(-w,0)]),deck)
    n=max(4,round(long/1.6))
    for k in (-1,1):
        for h,r in ((high,.075),(high*.5,.035),(.02,.06)): wire((0,k*w,at(0)+h),(long,k*w,at(long)+h),r,color,4)
        for i in range(n+1):
            t=long*i/n
            wire((t,k*w,at(t)-.1),(t,k*w,at(t)+(2.5 if roof else high)),.05,color)
            if i<n:
                u=long*(i+1)/n
                wire((t,k*w,at(t)+high*(i%2)),(u,k*w,at(u)+high*(1-i%2)),.04,color)
    if roof:
        r=w+.35
        shape=[(-r,2.45),(r,2.45),(r,2.6),(0,3.35),(-r,2.6)]
        loft(cross(-.4,shape),cross(long+.4,shape),roof)
    string("walk",(0,0,at(0)+2.2),(long,0,at(long)+2.2),9)
    turn(start,0,0,math.atan2(b[1]-a[1],b[0]-a[0]))
    for i in range(start,len(verts)):
        x,y,z=verts[i]
        verts[i]=(x+a[0]*.001,y+a[1]*.001,z)

FREE=.9  # a shuttle float's deck above the water, in metres: level with the boat's
WHARF=(BANK-WATER)*36/DOCK_SCALE  # the bank above the water, in a dock's metres

# Mapped docks and buildings that the models below stand in for, by a place on each.
OWN_FLOATS=[(173.2,-297.8,176.2,-294.2),(170.25,-293.1,171.4,-291.2),(-107.6,-299,-96,-286.5),
            (116.4,-354.4,123.2,-352.95),(106.5,-359,119.8,-357),(109,-365.3,121.8,-362.7),(122.4,-365,123,-364.2),(130.4,-308.6,137.42,-305.2),
            (-389.2,165.7,-386.5,172.1)]
OWN_BUILDINGS=[(174.7,-304.5),(174.8,-306.2),(174.3,-304.47),(173.0,-292.5),(174.2,-294.2),(176.4,-294.6),(171.43,-293.17),
               (124.98,-350.8),(124.05,-351.5),(122.75,-364.05),(226.22,-472.2),(227.43,-474.08),(136.7,-306.9)]

def ferry_building(ground):
    # Drawn in metres about the middle of the hall: x runs south along the
    # Embarcadero and y toward the Bay. The hall is 201 by 47 metres.
    T=TALL
    stone,shade,roofing,trim="dcd9cf","c9c5b9","8d9296","eceae2"
    def wall_arch(x,y,z,w,h,out,color=glass):
        # A round-headed window on a long side of the hall.
        rim=[(x-w/2,z),(x+w/2,z)]+[(x+w/2*math.cos(i*math.pi/6),z+h-w/2*T+w/2*T*math.sin(i*math.pi/6)) for i in range(7)]
        poly([(u*.001,y*.001,v*.001) for u,v in rim][::-out],color)
    with metres(-105.96,-291.89,-.942,1):
        half,long=23.4,100.6
        # The two low halls, and the taller nave with its band of windows between them.
        section=[(-half,-1),(half,-1),(half,12*T),(9,13.6*T),(9,16*T),(0,17.4*T),(-9,16*T),(-9,13.6*T),(-half,12*T)]
        ends=[[(x*.001,y*.001,z*.001) for y,z in section] for x in (-long,long)]
        paints=[shade,stone,roofing,"5b6f7c",roofing,roofing,"5b6f7c",roofing,stone]
        for i,c in enumerate(paints):
            j=(i+1)%len(section)
            poly([ends[0][i],ends[0][j],ends[1][j],ends[1][i]],c)
        poly(ends[0][::-1],stone)
        poly(ends[1],stone)
        # The middle of the front stands forward, with three tall arches.
        block(0,-28,-1,43,9.6,13.4*T+1,stone)
        block(0,-28,13.4*T,44,10.6,.9*T,trim)
        block(0,-28,14.3*T,41,8.4,.3*T,roofing)
        for k in (-1,1): block(0,k*(half+.2),11.4*T,2*long+.8,.9,.9*T,trim)
        with detail("buildings"):
            for i in range(-17,18):
                x=i*5.7
                wall_arch(x,half+.15,1.2*T,3.5,5.6*T,1)
                block(x,half+.1,8.2*T,2.2,.3,1.9*T,glass)
                if abs(x)>23:
                    wall_arch(x,-half-.15,1.2*T,3.5,5.6*T,-1)
                    block(x,-half-.1,8.2*T,2.2,.3,1.9*T,glass)
            for x in (-14,-7,7,14):
                wall_arch(x,-32.95,1*T,5,10.4*T,-1)
            for k in (-1,1):
                for i in range(5):
                    block(k*(long+.1),(i-2)*8.2,1.2*T,.3,3.6,5.2*T,glass)
                # Glass along the ridge, and the plant on the flat halls.
                for i in range(16): 
                    if i not in (7,8): 
                        a=(i-7.5)*12
                        poly([(u*.001,v*.001,(17.4-abs(v)*1.4/9)*T*.001+.00009) for u,v in ((a-4.6,k*1),(a+4.6,k*1),(a+4.6,k*5.6),(a-4.6,k*5.6))][::k],"b9cbd3")
                for i in range(7): block((i-3)*27+k*6,k*16,12.6*T,5+i%3*2,2.6,1.7*T,"b5b9b8")
            # The covered walk along the Bay side.
            block(0,half+2.2,4.2*T,2*long-4,3.6,.35*T,"7f8d92")
            for i in range(-16,17): rod((i*6,half+3.7,0),(i*6,half+3.7,4.2*T),.14,"6f7a7e",4)
        # The clock tower: a plain shaft, then steps that get slimmer to the flagpole.
        y=-19
        stages=[(0,43.5,11.2,stone),(43.5,45,12.2,trim),(45,50.5,9.2,stone),(50.5,51.4,10.4,trim),(51.4,54.8,7.6,stone),
                (54.8,60.5,5.8,trim),(60.5,64.5,4.6,stone)]
        for low,high,w,c in stages: block(0,y,low*T,w,w,(high-low)*T,c)
        taper(0,y,64.5*T,4,4,3.4,3.4,3.7*T,trim,12)
        taper(0,y,68.2*T,3.4,3.4,.5,.5,2.6*T,"9aa8a2",12)
        rod((0,y,70*T),(0,y,83*T),.22,"d9d5c6",5)
        with detail("blocks"):
            for i in range(4):
                a=i*math.pi/2
                c,s=math.cos(a),math.sin(a)
                at=lambda u,v,z:(u*c-v*s,y+u*s+v*c,z*T)
                face=lambda r,out,color:poly([tuple(p*.001 for p in at(r*math.cos(j*math.tau/20),out,37.2+r/T*math.sin(j*math.tau/20))) for j in range(20)][::-1],color)
                face(4.3,5.68,trim)
                face(3.8,5.76,navy)
                face(3.35,5.84,white)
                lamp("clock",*at(0,8.4,37.2))
                for dx,dz in ((1.5,1.0),(-.8,2.2)): rod(at(0,6,37.2),at(dx,6,37.2+dz),.22,navy,4)
                # Tall slots up the shaft, and the open arches of the belfry.
                for u in (-2.4,0,2.4):
                    for low,high in ((17,30),): 
                        poly([tuple(p*.001 for p in at(u+q,5.66,z)) for q,z in ((.55,low),(-.55,low),(-.55,high),(.55,high))],glass)
                for u in (-2.6,0,2.6):
                    poly([tuple(p*.001 for p in at(u+q,4.66,z)) for q,z in ((.8,45.6),(-.8,45.6),(-.8,49.8),(.8,49.8))],glass)
                for u in (-1.2,1.2):
                    poly([tuple(p*.001 for p in at(u+q,2.96,z)) for q,z in ((.55,55.4),(-.55,55.4),(-.55,59.6),(.55,59.6))],glass)
                for u in (-1,1): block(*at(u*4.6,4.6,0)[:2],45*T,1,1,6.4*T,trim)
    ferry_piers()
    ferry_plaza()
    ferry_gates()
    golden_gate_gates()
    agriculture_building()
    embarcadero_front(ground)

def deck_on_piles(ring,top="d9d4c8",gap=.24,dry=()):
    # A concrete deck level with the bank, on piles over dark water. `dry` are its sides ashore.
    if sum(p[0]*q[1]-q[0]*p[1] for p,q in zip(ring,ring[1:]+ring[:1]))<0: ring=ring[::-1]
    level=lambda z:[(x*.001,y*.001,z*.001) for x,y in ring]
    high,low=BANK+.014,BANK-.036
    poly(level(high),top)
    poly(level(low)[::-1],"4c5558")
    for a,b,c,d in zip(level(low),level(low)[1:]+level(low)[:1],level(high)[1:]+level(high)[:1],level(high)): poly([a,b,c,d],"c4beb1")
    with detail("buildings"):
        for i,(p,q) in enumerate(zip(ring,ring[1:]+ring[:1])):
            long=math.dist(p,q)
            if long<.2 or any(math.dist(((p[0]+q[0])/2,(p[1]+q[1])/2),d)<.35 for d in dry): continue
            u,v=(q[0]-p[0])/long,(q[1]-p[1])/long
            for x,y,_ in along([p,q],gap,False): rod((x-v*.03,y+u*.03,WATER-.05),(x-v*.03,y+u*.03,low),.013,"5d6462",4,False)

def ferry_piers():
    # The deck under the hall and its walk on the Bay side.
    deck_on_piles([(-103.34,-293.88),(-104.94,-291.72),(-106.02,-290.24),(-105.85,-290.12),(-105.77,-290.0),(-105.87,-289.88),
                   (-106.17,-290.04),(-106.89,-289.04),(-106.72,-288.92),(-106.86,-288.73),(-108.33,-289.82),(-108.75,-290.1),
                   (-105.3,-294.9),(-104.2,-296.15),(-103.69,-295.76),(-102.77,-295.09),(-102.17,-295.9),(-102.1,-295.59),(-101.86,-295.33),(-101.98,-295.16),
                   (-102.26,-295.37),(-102.96,-294.42),(-102.67,-294.2),(-102.8,-294.02),(-103.1,-294.24)],
                  dry=((-107,-292.5),(-104.75,-295.5),(-108.5,-289.96)))
    rail="7e8a8f"
    with detail("buildings"):
        for path in ([(-103.36,-293.84),(-104.92,-291.74)],[(-104.96,-291.7),(-106.0,-290.26)],[(-106.19,-290.0),(-106.87,-289.06)],
                     [(-102.94,-294.42),(-102.3,-295.28)],[(-103.32,-293.92),(-103.12,-294.2)]):
            railing(path,BANK+.014,rail,gap=3.4)
        string("walk",(-103.6,-293.62,BANK+.2),(-106.8,-289.2,BANK+.2),.75)
    # The stepped square south of the hall, striped with granite.
    square=[(-104.42,-294.82),(-103.58,-294.24),(-102.98,-295.0),(-103.72,-295.56)]
    flat(square,"e9e5da",.8)
    with detail("buildings"):
        for i in range(1,9):
            t=i/9
            a,b=[(p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t) for p,q in ((square[0],square[3]),(square[1],square[2]))]
            strip([a,b],.03,BANK+.02,BANK+.026+.002*(i%2),"b9b4a8" if i%2 else "cfcabd")
        # Glass canopies over the way to gates E, F and G.
        for a,b in (((-102.98,-294.5),(-102.36,-295.36)),((-102.15,-295.64),(-101.53,-296.5))):
            start=len(verts)
            long=math.dist(a,b)*36
            with metres(0,0,0,1):
                block(long/2,0,5.2,long,4.6,.35,"9fc3d6")
                block(long/2,0,5.55,long,.5,.25,"e8eef0")
                for i in range(6):
                    for k in (-1,1): rod((long*(i+.5)/6,k*1.7,0),(long*(i+.5)/6,k*1.7,5.2),.13,"eef1f1",4)
            turn(start,*a,math.atan2(b[1]-a[1],b[0]-a[0]))
            string("walk",(*a,BANK+.13),(*b,BANK+.13),.4)
    # Pier 14 is 194 metres long and under 6 wide, with a round end.
    path=[(-101.5,-298.33),(-97.06,-295.12)]
    way=math.atan2(path[1][1]-path[0][1],path[1][0]-path[0][0])
    left,right=[[(x-k*.082*math.sin(way),y+k*.082*math.cos(way)) for x,y in path] for k in (1,-1)]
    head=[(-96.98+.14*math.cos(way+t),-295.1+.14*math.sin(way+t)) for t in (-1.9,-1.2,-.5,.2,.9,1.6,2.1)]
    deck_on_piles([right[0],right[1],*head,left[1],left[0]],"ded9cd",.3,dry=((-101.5,-298.33),))
    with detail("buildings"):
        railing([right[0],right[1],*head,left[1],left[0]],BANK+.014,"8b979b",gap=4)
        string("walk",(*path[0],BANK+.13),(*path[1],BANK+.13),.6)

def ferry_plaza():
    # The wedge-shaped pier behind the hall, 100 metres out into the Bay.
    edge=[(-103.34,-293.88),(-100.57,-291.11),(-101.54,-289.79),(-102.37,-290.28),(-102.66,-290.43),(-103.9,-291.13),(-104.94,-291.72)]
    deck_on_piles(edge,"d6d0c3",dry=((-104.14,-292.8),))
    with detail("buildings"):
        railing([(-103.28,-293.78),(-100.61,-291.11),(-101.55,-289.84),(-102.35,-290.31)],BANK+.014,"7e8a8f",gap=3.4)
        for a,b in (((-103.1,-293.52),(-100.75,-291.17)),((-100.75,-291.0),(-101.5,-289.98))): string("walk",(*a,BANK+.13),(*b,BANK+.13),.55)
        # Paving joints, and the market's umbrellas.
        for i in range(5): strip([(-103.9+i*.27,-292.95+i*.27),(-104.43+i*.27+.1,-292.27+i*.25)],.014,BANK+.015,BANK+.0165,"bdb7aa")
        for i in range(10):
            x,y=-103.98+.21*(i%5)-.12*(i//5),-292.86+.13*(i%5)+.24*(i//5)
            with metres(x,y,0,1):
                rod((0,0,0),(0,0,2.6),.07,"8a7a63",4)
                taper(0,0,2.5,3.6,3.6,.2,.2,1.1,("f6f4ee","f6f4ee","dfe7e6")[i%3],6)
        for x,y in ((-104.4,-292.3),(-104.3,-292.18),(-104.1,-292.08),(-103.3,-291.7)): shade_tree(x,y,6)
    # The old restaurant over the transit tube's vent: dark walls, a shingled skirt and a flat gray roof.
    vent=[(-101.27,-290.99),(-101.62,-290.36),(-102.36,-290.77),(-102.42,-290.68),(-102.72,-290.84),(-102.31,-291.58)]
    middle=(-101.98,-290.98)
    inset=lambda ring,t:[(x+(middle[0]-x)*t,y+(middle[1]-y)*t) for x,y in ring]
    prism(vent,0,8,"625a52","7a4f41")
    low,high=[[(x*.001,y*.001,(BANK+z*METRE)*.001) for x,y in inset(vent,t)[::-1]] for t,z in ((-.05,8),(.13,12))]
    loft(low,high,"7a5145")
    poly([(x,y,z+.000002) for x,y,z in high],"a7a9a5")
    with detail("buildings"):
        windows(vent,2,first=1,storey=3.6,wide=4,gap=5.2,tall=2.2)
        for i in range(6):
            with metres(-102.2+.13*i,-290.95+.05*(i%3),.51,1,BANK+12*METRE): block(0,0,0,2.4+i%2,3.2,2+i%3*.5,"c9cbc6" if i%2 else "8f9490")
    yard=[(-101.62,-291.81),(-102.07,-292.07),(-102.29,-291.68),(-101.74,-291.26),(-101.57,-291.63)]
    prism(yard,0,4.5,"7b7167","8d8a82")
    # The Golden Gate ferries' hall: a long shed roof on posts, and a lower one out to gate D.
    way=math.atan2(.74,1.32)
    with metres(-103.86,-291.5,way,1):
        long=54
        cross=lambda x:[(x*.001,y*.001,z*.001) for y,z in ((-8.5,7.2*TALL),(7.5,9.8*TALL),(7.5,10.4*TALL),(-8.5,7.8*TALL))]
        loft(cross(-long/2),cross(long/2),"c3c7c5")
        block(2,1.2,0,long*.74,8.4,5.6*TALL,"e0dcd0")
        with detail("buildings"):
            for i in range(8): block(-15.5+i*5,-3.05,1*TALL,3.6,.2,3.4*TALL,glass)
            for i in range(8): block(-15.5+i*5,5.45,1*TALL,3.6,.2,3.4*TALL,glass)
            for i in range(9):
                for y,z in ((-7.6,7.2),(6.6,9.6)): rod((-25+i*6.25,y,0),(-25+i*6.25,y,z*TALL),.24,"6d777b",5)
            for i in range(4): block(-19.5+i*13,-.5,8.7*TALL+.7,6,9,.25,"dfe6e8")
    with metres(-102.84,-290.72,way,1):
        block(0,0,0,20,5.4,4.2*TALL,"d8d3c6")
        block(0,0,4.2*TALL,22,7.2,.5*TALL,"b9c0c0")
        with detail("buildings"):
            for i in range(4): block(-7.2+i*4.8,2.75,1*TALL,3.4,.2,2.4*TALL,glass)

DOCKED=1.6  # a ferry float's deck above the water, in a dock's metres: level with the main decks

def ferry_gates():
    # San Francisco Bay Ferry's four gates: a white covered ramp and a float under one long arched roof.
    # Floats, ramps and boats share the docks' scale. The width is the real one, so a boat fits on each side.
    for x,y,way,reach in ((-105.55,-287.91,53.4,41.2),(-101.38,-293.13,53.8,44.6),(-100.57,-294.25,53.8,44.6),(-99.75,-295.38,53.8,44.6)):
        with metres(x,y,math.radians(90-way),DOCK_SCALE,WATER):
            block(0,0,-.8,37.3,9.4,DOCKED+.55,"59666c")
            block(0,0,DOCKED-.25,37.5,9.6,.25,"d5dad8")
            arch(33,8,DOCKED+3.6,1.7,"f3f5f4")
            for end in (-19.4,19.4):
                for k in (-3.4,3.4): piling(end,k,6.4,.38,"4d585d")
            for u in (-14,8): lamp("dock",u,0,DOCKED+3.2)
            for k in (-1,1): lamp("dock",19.4,k*3.4,7.4)
            with detail("buildings"):
                block(0,0,DOCKED,36.6,8.9,.02,"b7c1c2")
                for k in (-1,1):
                    block(0,k*4.72,DOCKED,36,.18,.05,"f0c43c")
                    for i in range(9): block(-16+i*4,k*4.85,DOCKED-1.1,1.1,.22,1,"2b3742")
                    for i in range(8): rod((-15.4+i*4.4,k*3.75,DOCKED),(-15.4+i*4.4,k*3.75,DOCKED+3.7),.12,"eef1f1",4)
                    # The rails open where the boats' doors are.
                    for a,b in ((-15.4,-5.5),(3.5,15.4)):
                        for h in (.55,1.1): wire((a,k*4.1,DOCKED+h),(b,k*4.1,DOCKED+h),.05,"eef1f1")
                    ramp=[(-3.4,k*1.4,DOCKED+.02),(1.4,k*1.4,DOCKED+.02),(1.4,k*4.5,DOCKED+.7),(-3.4,k*4.5,DOCKED+.7)][::k]
                    poly([tuple(v*.001 for v in p) for p in ramp],"8f9ba0")
                for i in range(5): block(-13+i*6.4,0,DOCKED,2.6,.6,.5,"8d9a9d")
            truss_ramp((-reach,0,WHARF),(-13.5,0,DOCKED+.1),3.2,"eceff0",1.35,roof="f3f5f4")
            # The gate and its sign at the head of the ramp.
            for k in (-1,1): block(-reach-.6,k*2.3,WHARF,1,.7,4.4,"b9bdb6")
            block(-reach-.6,0,WHARF+4,1.2,6,.9,"1762aa")

def car(x,y,angle,color):
    with metres(x,y,angle):
        block(0,0,.25,4.5,1.8,.75,color)
        taper(-.2,0,1,2.7,1.7,1.7,1.4,.6,"33424e")

def lot(ring,rows,base,fill=.3):
    # A car park: asphalt, painted stalls on both sides of each row, and some cars, on a building's scale.
    # Rows are lines in millimetres and `base` is the ground's height there.
    rng=random.Random(round(ring[0][0]*10))
    sheet=lambda points,color,lift:poly([(x*.001,y*.001,(base+lift/36)*.001) for x,y in points],color)
    sheet(ring,"767c84",.5)
    with detail("buildings"):
        for a,b in rows:
            long=math.dist(a,b)
            u,v=(b[0]-a[0])/long,(b[1]-a[1])/long
            way=math.atan2(v,u)
            put=lambda t,d:(a[0]+u*t-v*d,a[1]+v*t+u*d)
            line=lambda t,s,d,e:sheet([put(t,d),put(s,d),put(s,e),put(t,e)],"d9dcdb",.9)
            line(0,long,-.004,.004)
            for i in range(int(long/.096)+1):
                t=i*.096
                line(t,t+.007,-.165,.165)
                for k in (-1,1):
                    if rng.random()<fill and t+.096<long:
                        x,y=put(t+.05,k*.088)
                        with raised(base-BANK): car(x,y,way+k*math.pi/2,rng.choice(["f1f2f0","c7ccd0","3c444c","20262c","8d2f2c","2f4f78","9aa1a5","e4e1d8"]))
        for a,b in rows:
            # A light at the middle of the row.
            x,y=(a[0]+b[0])/2,(a[1]+b[1])/2
            with raised(base-BANK), metres(x,y):
                rod((0,0,0),(0,0,8),.11,"5d666c",4,False)
                block(0,0,8,1.6,.4,.15,"5d666c")
                lamp("walk",0,0,7.8)

@contextmanager
def raised(by):
    # Lift what is drawn on the bank's level, in millimetres.
    start=len(verts)
    yield
    for i in range(start,len(verts)): verts[i]=(*verts[i][:2],verts[i][2]+by*.001)

def breakwater(line,wide=.27,top=.1):
    # A mound of rock in the water, in millimetres. Its sides are uneven.
    rng=random.Random(5)
    shades=("8d8c84","9a988e","82827b")
    before=None
    places=list(along(line,.3))
    for x,y,way in places:
        c,s=math.cos(way),math.sin(way)
        ring=[]
        for d,h in ((-wide/2,-.04),(-wide*.24,top*.62),(-wide*.1,top),(wide*.12,top),(wide*.26,top*.55),(wide/2,-.04)):
            d+=rng.uniform(-.025,.025)
            h+=rng.uniform(-.018,.018) if h>0 else 0
            t=rng.uniform(-.05,.05)
            ring.append(((x+c*t-s*d)*.001,(y+s*t+c*d)*.001,(WATER+h)*.001))
        if before:
            for i in range(5): poly([before[i+1],before[i],ring[i],ring[i+1]],shades[rng.randrange(3)])
        else: poly(ring,shades[0])
        before=ring
    poly(before[::-1],shades[0])

def big_float(long,wide,ramps,sides=(-1,1)):
    # A ferry terminal's float in a dock's metres: a steel barge with guide piles at its corners,
    # fender piles along the sides, rails, and ramps up to the boats' doors.
    # `ramps` are the places along it where they stand.
    u,w=long/2,wide/2
    block(0,0,-.8,long-.2,wide-.2,DOCKED+.55,"59666c")
    block(0,0,DOCKED-.25,long,wide,.25,"d5dad8")
    for x in (-u+1,u-1):
        for k in (-1,1):
            piling(x,k*(w-.55),6.6,.42,"e3e6e4")
            lamp("dock",x,k*(w-.55),7.6)
    with detail("buildings"):
        block(0,0,DOCKED,long-.8,wide-.8,.02,"b7c1c2")
        for k in (-1,1):
            block(0,k*(w-.1),DOCKED,long-.6,.18,.05,"f0c43c")
            n=round(long/5)
            for i in range(n):
                x=-u+(i+.5)*long/n
                block(x,k*(w+.12),DOCKED-1.15,1.1,.24,1.05,"2b3742")
            if k not in sides: continue
            for i in range(n-1): piling(-u+(i+1)*long/n,k*(w-.45),DOCKED+1.5,.24,"8a9294")
            # The rails open at each ramp.
            stops=[-u+1.6,*(v for x in ramps for v in (x-2.2,x+2.2)),u-1.6]
            for a,b in zip(stops[::2],stops[1::2]):
                if b-a<1: continue
                for h in (.55,1.1): wire((a,k*(w-1),DOCKED+h),(b,k*(w-1),DOCKED+h),.05,"eef1f1")
                m=max(1,round((b-a)/2.6))
                for i in range(m+1):
                    x=a+(b-a)*i/m
                    rod((x,k*(w-1),DOCKED),(x,k*(w-1),DOCKED+1.1),.05,"eef1f1",3)
            for x in ramps:
                slope=[(x-1.7,k*1.5,DOCKED+.03),(x+1.7,k*1.5,DOCKED+.03),(x+1.7,k*(w-.3),DOCKED+.75),(x-1.7,k*(w-.3),DOCKED+.75)][::k]
                poly([tuple(v*.001 for v in p) for p in slope],"8f9ba0")
                for e in (-1.7,1.7):
                    poly([tuple(v*.001 for v in p) for p in ((x+e,k*1.5,DOCKED),(x+e,k*(w-.3),DOCKED),(x+e,k*(w-.3),DOCKED+.75))][::(1 if e*k>0 else -1)],"6e7a7f")
                    wire((x+e,k*1.5,DOCKED+1.1),(x+e,k*(w-.3),DOCKED+1.85),.06,"eef1f1")
                    for y,h in ((1.5,0),(w-.3,.75)): wire((x+e,k*y,DOCKED+h),(x+e,k*y,DOCKED+h+1.1),.06,"eef1f1")
        for x in (-u+3,u-3): block(x,0,DOCKED,2.2,.7,1,"8d9a9d")

def tent(long,wide,tops,low,colors):
    # A stretched fabric roof in metres: a peak between each pair of posts, valleys at the posts and a wing at each end.
    n,m=len(tops)*8+8,8
    span=long/(len(tops)+1)
    def height(t,v):
        x=t*long
        if x<span/2: return low+(1-x/(span/2))**1.4*2.3*(1-.35*v*v)
        if x>long-span/2: return low+(1-(long-x)/(span/2))**1.4*2.3*(1-.35*v*v)
        i,f=divmod((x-span/2)/span,1)
        if i>=len(tops): i,f=len(tops)-1,1
        s=math.sin(math.pi*f)
        # Low at the middle of a valley, where the post holds it, and arched along the edges.
        return low+tops[int(i)]*s**.85*(1-.42*v*v)+.75*v*v*(1-s)
    def side(t):
        x=t*long
        return wide/2*min(1,.25+min(x,long-x)/(span*.5)*.75)
    grid=[[((t/n-.5)*long*.001,(2*j/m-1)*side(t/n)*.001,height(t/n,2*j/m-1)*.001) for j in range(m+1)] for t in range(n+1)]
    points=[p for row in grid for p in row]
    at=lambda i,j:i*(m+1)+j
    faces=[f for i in range(n) for j in range(m) for f in ([at(i,j),at(i+1,j),at(i+1,j+1)],[at(i,j),at(i+1,j+1),at(i,j+1)])]
    surface(points,faces,colors[0])
    surface([(x,y,z-.00012) for x,y,z in points],[f[::-1] for f in faces],colors[1])

def seaplane_lagoon():
    # The float lies end on to the shore, a boat on each side. Its long ramp leads to a pier under a white tent.
    with metres(123.84,-348.5,math.radians(90-273),DOCK_SCALE,WATER):
        big_float(41,13,(-6,3,12))
        truss_ramp((-37.6,0,WHARF),(-11.5,0,DOCKED+.1),3.4,"eceff0",1.5)
        block(-10.2,0,DOCKED,2.8,3.8,.12,"9aa3a5")
    deck_on_piles([(125.2,-348.47),(126.16,-348.53),(126.16,-348.79),(125.2,-348.72)],dry=((126.16,-348.66),))
    with metres(125.73,-348.62,-.06):
        for x,h in ((-7.2,3.5),(0,3.4),(7.2,3.5)):
            rod((x,0,0),(x,0,h),.2,"dfe3e2",8,False)
            with detail("buildings"):
                for u,v in ((-1,-1),(1,-1),(1,1),(-1,1)): wire((x,0,h-1),(x+u*1.6,v*1.8,h+.2),.1,"dfe3e2",4)
            lamp("walk",x,0,h-.3)
        tent(28,8.2,(3.4,4.4),3.4,("f7f7f3","e9dfc4"))
        with detail("buildings"):
            for k in (-1,1):
                # Glass rails with a steel top.
                poly([tuple(v*.001 for v in p) for p in ((-15,k*3.6,.1),(8,k*3.6,.1),(8,k*3.6,1.2),(-15,k*3.6,1.2))][::-k],"b9d2da")
                poly([tuple(v*.001 for v in p) for p in ((-15,k*3.55,.1),(8,k*3.55,.1),(8,k*3.55,1.2),(-15,k*3.55,1.2))][::k],"b9d2da")
                wire((-15,k*3.6,1.22),(8,k*3.6,1.22),.06,"8d999c",4)
            for x in (-4,3.4): block(x,1.6,.4,2.6,.6,.45,"8b6f50")
            # The gate to the ramp.
            for y in (-1.7,1.7): block(-14.4,y,0,.25,.25,2.7,"dfe3e2")
            block(-14.4,0,2.5,.3,3.6,.5,"1762aa")
            # The low concrete wall that carries the terminal's name.
            block(13.2,-3.9,0,11,.5,1.15,"cfc8b8")
            block(13.2,-4.18,.25,7,.04,.5,"8f8877")
            string("walk",(8.5,-4.6,.5),(18,-4.6,.5),2.4)
    grass,dirt="b9b27a","cbb48a"
    flat([(126.9,-348.62),(128.35,-348.72),(129.3,-348.0),(129.25,-348.9),(127.2,-350.2),(126.5,-350.4),(126.72,-348.95)],dirt,.35)
    flat([(127.05,-343.7),(129.9,-343.85),(129.85,-344.5),(127.0,-344.4)],grass,.35)
    lot([(126.79,-348.46),(128.33,-348.55),(129.93,-346.95),(130.05,-344.73),(127.02,-344.55)],
        [((x,a),(x-.22,b)) for x,a,b in ((127.42,-344.85,-348.2),(127.9,-344.88,-348.2),(128.38,-344.9,-348.1),(128.86,-344.93,-347.6),(129.34,-344.95,-347.1),(129.8,-344.98,-346.6))],BANK,.13)
    with detail("buildings"):
        for i in range(7):
            with metres(126.86,-348.6-i*.05): block(0,0,0,2,1.5,1.7,"3f7fb5")
        shade_tree(128.2,-348.8,7)
        # The yard south of the road: containers and trailers behind a fence.
        rng=random.Random(8)
        for i in range(8):
            for j in range(9):
                x,y=126.6+i*.36+rng.uniform(-.05,.05),-350.0-j*.34+rng.uniform(-.05,.05)
                if rng.random()<.25 or x+y*.66<126.6-350.6*.66+max(0,-350.6-y)*.1 or y>-349.6-(129.2-x)*.42: continue
                with metres(x,y,rng.choice([0,.05,math.pi/2,math.pi/2+.06])):
                    block(0,0,.2,rng.choice([6,9,12]),2.5,2.6,rng.choice(["dfe2df","dfe2df","c9cfd1","4d7ba6","a9533f","6f8f6a","d9b25a"]))
    # Two white buildings on piles beside the shore: the old boathouse and its neighbor.
    for ring,floors,h in (([(125.02,-350.61),(125.18,-350.77),(124.96,-351.0),(124.8,-350.84)],2,8.5),
                          ([(124.37,-350.78),(124.78,-351.19),(123.73,-352.24),(123.32,-351.84)],2,9.5)):
        deck_on_piles(ring,"cfcac0",.16)
        prism(ring,.3,h,"f1f0ea","d9d6cc")
        prism([(x+(sum(p[0] for p in ring)/4-x)*.08,y+(sum(p[1] for p in ring)/4-y)*.08) for x,y in ring],h-.2,h+.5,"f1f0ea","b9b5aa")
        with detail("buildings"): windows(ring,floors,first=1.6,storey=3.9,wide=1.9,gap=5,tall=2)
    with metres((124.37+123.32)/2-.01,(-350.78-351.84)/2+.01,math.atan2(1.06,1.05)):
        # Its boat doors face the lagoon.
        for x in (-11,-3.6,3.8): block(x,.1,0,5.4,.5,4.6,"3b444a")
    riprap([(125.63,-348.46),(125.95,-344.67),(126.0,-344.0)],.19,.1)
    riprap([(124.95,-351.05),(125.49,-350.46),(125.61,-348.78)],.19,.1)

def crane_barge(x,y,angle,long,wide,color,boom=None,seed=1):
    # A work barge with gear on deck, and a lattice crane if it has a boom: its length and slope.
    rng=random.Random(seed)
    with metres(x,y,angle,TALL,WATER):
        block(0,0,-.5,long,wide,2.2,"5c4a42")
        block(0,0,1.7,long,wide,.12,color)
        with detail("buildings"):
            for _ in range(9):
                u,v=rng.uniform(-.42,.42)*long,rng.uniform(-.38,.38)*wide
                block(u,v,1.8,rng.uniform(2,6),rng.uniform(1.6,3),rng.uniform(.6,2.6),rng.choice(["8b6a4f","b9b2a4","c8a24a","59707c","7d5d49","dfe0da"]))
        if boom:
            length,slope,way=boom
            c,s=math.cos(way),math.sin(way)
            rod((0,0,1.8),(0,0,3.2),2.4,"4c5358",8)
            start=len(verts)
            block(-1.2,0,3.2,7,3.4,3.2,"d9d4c8")
            block(2.4,1.2,3.2,1.8,1.3,2.6,"7da0b4")
            foot,tip=(2.6,0,3.8),(2.6+length*math.cos(slope),0,3.8+length*math.sin(slope))
            at=lambda t:tuple(p+(q-p)*t for p,q in zip(foot,tip))
            for k in (-1,1):
                for h in (0,1.3): wire((foot[0],k*.7,foot[2]+h),(tip[0],k*.2,tip[2]),.13,"d8d3c6")
            with detail("buildings"):
                n=round(length/3)
                for i in range(n):
                    (a,_,b),(p,_,q)=at(i/n),at((i+1)/n)
                    w=.7-.5*i/n
                    for k in (-1,1): wire((a,k*w,b+(1.3*(1-i/n) if i%2 else 0)),(p,k*w,q+(0 if i%2 else 1.3*(1-i/n))),.07,"d8d3c6")
            rod((-3.6,0,6.4),(-1.6,0,11.5),.14,"d8d3c6",4)
            wire((-1.6,0,11.5),tip,.05,"4c5358")
            wire(tip,(tip[0],0,tip[2]*.45),.05,"4c5358")
            turn(start,0,0,way)

def alameda_point():
    airfield()
    pale,edge="d3cab6","c4beb1"
    # Piers 1, 2 and 3 on their mapped outlines.
    deck_on_piles([(122.95,-353.98),(122.28,-354.01),(116.92,-353.65),(116.79,-353.49),(116.8,-353.35),(116.96,-353.2),(122.44,-353.57)],pale,.3,((122.7,-353.78),))
    deck_on_piles([(108.51,-357.36),(108.47,-358.03),(119.3,-358.69),(119.35,-357.64),(119.02,-357.8),(118.49,-357.94)],pale,.3,((119.32,-358.1),))
    three=[(109.88,-363.0),(109.8,-364.15),(109.86,-364.22),(121.35,-364.97),(121.45,-364.36),(120.2,-363.0),(119.51,-363.52),(119.16,-363.56),(109.94,-362.95)]
    deck_on_piles(three,pale,.3,((120.8,-363.7),(119.85,-363.2),(121.4,-364.66)))
    deck_on_piles([(106.76,-357.28),(107.23,-357.28),(107.23,-357.76),(106.76,-357.76)],"e6e2d8")
    # Rock breakwaters shelter the lagoon and the ferries' yard.
    for line in ([(109.45,-352.42),(116.2,-352.84),(117.08,-353.05)],[(100.3,-351.75),(102.05,-351.78),(103.75,-351.94)],
                 [(78.63,-365.25),(95.6,-375.42),(99.43,-375.66)],[(101.0,-375.78),(101.95,-375.85),(141.95,-378.5),(142.8,-376.55),(142.6,-375.3)],
                 [(102.1,-375.95),(101.95,-379.15)]): breakwater(line)
    # The antenna pier: a thin trestle.
    for a,b in (((87.29,-350.93),(88.66,-353.11)),((88.22,-353.41),(90.05,-352.15))): strip([a,b],.07,1.4,1.45,"b9b2a2")
    for i,(x,y,a,l,w,c,boom) in enumerate((
            (117.25,-351.6,.08,22,8,"b99f83",None),(117.65,-351.55,.08,24,8,"c9bfae",None),(118.05,-351.5,.08,24,8,"b99f83",None),
            (118.95,-352.0,1.5,30,13,"a98f74",(36,.85,.7)),(118.95,-352.75,.02,30,11,"b3a48e",(26,.6,2.5)),
            (119.75,-351.9,1.55,28,12,"9d8a78",None),(120.0,-352.8,.02,18,11,"b3a48e",(40,1.12,-.5)),
            (120.95,-352.35,1.52,26,13,"a98f74",(42,1.16,.4)),(121.5,-352.75,1.5,20,9,"8f8576",None))): crane_barge(x,y,a,l,w,c,boom,i)
    with detail("buildings"):
        # What stands on the piers: sheds, vans and light poles.
        rng=random.Random(3)
        for (a,b),n in ((((109.4,-357.75),(118.6,-358.3)),16),(((110.6,-363.75),(120.2,-364.35)),24),(((117.3,-353.45),(122.2,-353.77)),11)):
            for i in range(n):
                t=(i+rng.random()*.8)/n
                x,y=a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t+rng.uniform(-.2,.25)*(1 if n!=11 else .4)
                if rng.random()<.6: car(x,y,rng.choice([-.06,1.5]),rng.choice(["f1f2f0","c7ccd0","3c444c","8d2f2c","2f4f78"]))
                else:
                    with metres(x,y,-.06): block(0,0,0,rng.uniform(3,8),rng.uniform(2.4,4),2.8,rng.choice(["dfe2df","b9c2c4","c8a24a","7a8f9c"]))
        for a,b in (((109.2,-357.6),(118.4,-358.15)),((110.4,-363.35),(119.2,-363.85))):
            for x,y,_ in along([a,b],1.5):
                with metres(x,y):
                    rod((0,0,0),(0,0,9),.12,"5d666c",4,False)
                    lamp("walk",0,0,9)
    # Where the piers' visitors park.
    lot([(120.95,-358.75),(122.4,-358.85),(122.3,-361.9),(120.75,-361.8)],[((121.27,-359.0),(121.1,-361.6)),((121.97,-359.05),(121.8,-361.65))],BANK,.4)
    gray_ship(113.6,-358.36,-.061,84)
    white_ship(116.4,-364.95,-.066)
    # The museum carrier lies along the north side of Pier 3, her bow to the shore.
    start=len(verts)
    hornet()
    turn(start,114.97,-362.3,-.064)
    for x,h in ((112.4,3.6),(115.2,3.6)):
        # The visitors' stairs and gangways up to the hangar deck.
        y=-362.98-(x-112.4)*.064
        with metres(x,y-.12,-.064):
            for u in (-1.6,1.6):
                for v in (-1.6,1.6): rod((u,v,0),(u,v,8),.12,"dfe3e2",4,False)
            block(0,0,7.6,3.6,3.6,.2,"b4babb")
            wire((-1.6,-1.6,.2),(1.6,1.6,4),.25,"b4babb",4)
            wire((1.6,1.6,4),(-1.6,-1.6,7.6),.25,"b4babb",4)
            truss_ramp((0,1.6,7.7),(0,9.5,8.2),1.8,"dfe3e2",1.2)

def gray_ship(x,y,angle,long):
    # A laid-up naval vessel, in metres.
    with metres(x,y,angle,TALL,WATER):
        k=long/100*.8
        plan=[(-46,-5),(-30,-6.6),(20,-6.6),(38,-3.6),(50,0),(38,3.6),(20,6.6),(-30,6.6),(-46,5)]
        loft([(u*k*.96*.001,v*k*.86*.001,-.001) for u,v in plan],[(u*k*.001,v*k*.001,(5+max(0,u-10)*.07)*.001) for u,v in plan],"98a3a9")
        for u,w,d,z,h,c in ((-6,34,9,5,3.4,"a9b3b8"),(-1,20,8,8.4,3,"9ea9af"),(4,9,8,11.4,2.6,"a9b3b8"),(-14,6,4.5,8.4,6,"8b969c"),(22,5,4,5.6,2.4,"8b969c")): block(u*k,0,z,w*k,d*k,h,c)
        block(4.2*k,0,12,8*k,8.15*k,1.1,glass)
        rod((0,0,14),(0,0,24),.25,"6d7a82",4)
        block(0,0,20,.6,5,.4,"6d7a82")

def white_ship(x,y,angle):
    with metres(x,y,angle,TALL,WATER):
        plan=[(-15,-3.4),(6,-3.6),(12,-2),(16,0),(12,2),(6,3.6),(-15,3.4)]
        loft([(u*.00095,v*.00086,-.001) for u,v in plan],[(u*.001,v*.001,.0026) for u,v in plan],"f1f2ef")
        block(-2.5,0,2.6,19,6,2.3,"f4f5f2")
        block(-2.5,0,3.3,19.1,6.1,.9,glass)
        block(0,0,4.9,13,5.4,2.1,"f4f5f2")
        block(0,0,5.4,13.1,5.5,.8,glass)
        rod((-1,0,7),(-1,0,11),.15,"dfe3e2",4)

def maintenance_docks():
    # One spine and three cross floats, where the fleet ties up.
    first=start=len(verts)
    low=WATER+DOCKED*DOCK_SCALE/36
    block(0,.02,0,.12,3.5,low,"c4cac9")
    for y in (-1.3,-.15,1):
        block(0,y,0,2.45,.15,low+.004,"cfd5d3")
        for x in (-1.15,-.62,.62,1.15):
            rod((x,y+.1,-.1),(x,y+.1,low+.22),.022,"5d676c",8)
            taper(x,y+.1,low+.22,.055,.055,.008,.008,.045,white,8)
            lamp("dock",x,y+.1,low+.26)
        with detail("buildings"):
            for k in (-1,1):
                block(0,y+k*.068,low+.004,2.4,.007,.002,"f0c43c")
                for i in range(9): block(-1.12+i*.28,y+k*.078,low-.045,.035,.01,.04,"2b3742")
            for x in (-.95,-.4,.4,.95): block(x,y,low+.004,.07,.02,.03,"dfe3e2")
    turn(start,122.54,-367.38,-.06)
    grow(first,122.71,-364.3)
    deck_on_piles([(122.64,-364.35),(122.82,-364.35),(122.81,-364.81),(122.62,-364.8)],dry=((122.73,-364.35),))
    with metres(122.72,-364.78,math.atan2(-1.6,-.1),DOCK_SCALE,WATER): truss_ramp((0,0,WHARF+.3),(39,0,DOCKED+.2),2.8,"dfe3e2",1.5)
    # The yard's building: white bands and blue glass, four floors, with solar panels on the roof.
    ring=[(122.0,-364.15),(123.5,-364.29),(123.48,-363.93),(122.02,-363.84)]
    prism(ring,0,17.5,"e6eaec","d5dadc")
    centre=(122.75,-364.05)
    grown=lambda k:[(centre[0]+(x-centre[0])*(1+k*.25),centre[1]+(y-centre[1])*(1+k)) for x,y in ring]
    for i in range(4): prism(grown(.05),1.2+i*4.3,3.6+i*4.3,"5b86a3" if i else "7b97a8","dfe6ea")
    prism(grown(.06),17,18.1,"f4f5f4","dfe3e4")
    with metres(122.75,-364.05,-.075):
        for i in range(5): block(-15+i*7,0,18.2,5.6,5,.5,"2f4560")
        block(20,0,17.5,5,5,4,"cfd6d9")
    with detail("buildings"):
        for i in range(4):
            x,y=122.74+i*.13,-363.12
            with metres(x,y): rod((0,0,0),(0,0,7),1.7,"eef0ee",10)

def harbor_bay():
    # The float lies end on to the shore. A short fixed pier leads to the blue roof of its ramp.
    way=math.radians(90-229.3)
    with metres(226.08,-474.94,way,DOCK_SCALE,WATER):
        big_float(31,10,(-1.5,9))
        block(-31.5,0,WHARF-.35,9.5,3.4,.35,"cfcac0")
        for x in (-34,-28):
            for k in (-1.3,1.3): rod((x,k,-3),(x,k,WHARF-.3),.25,"8a8f90",6,False)
        for k in (-1,1):
            for h in (.55,1.1): wire((-36,k*1.6,WHARF+h),(-26.8,k*1.6,WHARF+h),.05,"eef1f1")
            for i in range(5): wire((-36+i*2.3,k*1.6,WHARF),(-36+i*2.3,k*1.6,WHARF+1.1),.05,"eef1f1")
        truss_ramp((-26.8,0,WHARF),(-5.5,0,DOCKED+.1),3,"eef1f1",1.35,roof="5ea2d6")
        for k in (-1,1): block(-26.6,k*1.7,WHARF,.5,.5,3,"dfe3e2")
        block(-26.6,0,WHARF+2.7,.6,4,.6,"dfe3e2")
        for k in (-3,0,3): piling(16.2,k,6.6,.42,"e3e6e4")
    # Paving, the shore path and the rock below it.
    flat([(227.0,-474.1),(226.92,-473.95),(227.2,-473.6),(227.45,-473.45),(228.1,-474.2),(227.72,-474.72),(227.55,-474.75)],"d8d1c1",.45)
    shore=[(224.3,-468.95),(225.25,-470.65),(226.1,-472.3),(226.92,-473.98)]
    south=[(227.18,-474.28),(228.6,-475.93),(230.2,-477.8),(231.0,-478.72)]
    for line in (shore,south): strip([(x+.17,y+.12) for x,y in line],.09,BANK-.02,BANK+.016,"dccfb0")
    riprap([(226.88,-473.96),(225.57,-471.46),(225.1,-470.55)],.2,.105)
    riprap([(229.55,-477.1),(227.1,-474.28)],.2,.105)
    # The shelter: a flat white roof on round columns, the ferry's name on its edge.
    with metres(227.43,-474.06,-.84):
        for x in (-6.4,-2.1,2.1,6.4):
            for y in (-2.1,2.1): rod((x,y,0),(x,y,3),.33,"f1f1ec",10,False)
        block(0,0,3,16.6,7.4,1.15,"f4f4f0")
        block(0,0,2.9,15.6,6.4,.12,"9c8a6c")
        for k in (-1,1):
            block(-2,k*3.72,3.35,7.4,.05,.5,"5a5a9c")
            block(-6.8,k*3.72,3.3,1.7,.05,.55,"3c8fc4")
        for x in (-4.2,4.2): lamp("walk",x,0,2.8)
        with detail("buildings"):
            for x in (-4.2,0,4.2): block(x,0,.35,2.6,1.4,.45,"54473a")
            for x in (-6.4,-2.1,2.1): wire((x,-2.9,1.1),(x+4.2,-2.9,1.1),.05,"4c5358")
            block(10.6,-.8,0,4,3,2.1,"b9b4a6")
            block(1,-8.5,0,.2,.2,8,"cfd4d4")
    with detail("buildings"):
        for i in range(5):
            with metres(227.0-i*.045,-473.5+i*.05,-.84): block(0,0,0,1.8,1.4,1.7,"5a93c4")
    prism([(226.27,-472.07),(226.12,-472.11),(226.17,-472.36),(226.32,-472.33)],0,3.4,"efece2","c9c5b9")
    flat([(228.11,-474.74),(229.45,-473.62),(229.7,-473.6),(231.24,-475.02),(231.95,-475.81),(232.35,-476.81),(233.11,-477.87),(233.74,-478.36),(232.49,-479.53),(231.6,-478.75)],"d6b97c",1.3)
    ring=[(228.24,-474.26),(229.58,-473.06),(227.77,-471.12),(226.63,-471.64),(226.81,-472.62)]
    rows=[((226.98+i*.35,-472.55-i*.4),(226.98+i*.35+1.0,-472.55-i*.4+.9)) for i in range(4)]
    lot(ring,rows,BANK,.16)
    with detail("buildings"):
        for x,y,h in ((226.35,-471.8,9),(226.45,-472.75,8),(226.62,-473.15,8),(228.0,-474.5,8),(228.3,-475.0,10),(228.62,-475.32,8),(229.1,-475.75,7),(229.5,-476.15,8),
                      (230.0,-476.72,10),(230.3,-477.0,8),(230.7,-477.5,9),(231.05,-477.9,9),(227.1,-470.95,9),(227.55,-470.85,10),(227.95,-471.1,9),(228.4,-471.65,8),(229.0,-472.3,8),
                      (229.75,-472.95,10),(230.2,-473.55,9),(230.75,-474.2,8),(231.15,-474.6,9),(231.6,-475.1,8),(226.0,-470.6,9),(226.7,-470.9,9)): shade_tree(x,y,h,"6f8a5c" if round(x*10)%3 else "5f7a52")

def estuary_docks():
    # Alameda Main Street. The float lies along the shore, boats on its outer side.
    with metres(135.375,-305.68,math.radians(90-260),DOCK_SCALE,WATER):
        big_float(33.6,9.5,(-8,0,8),(-1,))
        # The blue roof goes out over the water, turns, and comes down beside the float.
        start=len(verts)
        for a,b in (((-31,24,WHARF),(-30,7.4,WHARF)),((-31.6,6.7,WHARF),(6,6.7,DOCKED+.1))): truss_ramp(a,b,3,"dfe6ec",1.35,roof="4a86dc")
        block(7.6,5.6,DOCKED-.1,3.4,4.6,.2,"9aa3a5")
        for x,y in ((-32.2,7),(-28.4,7),(-31.6,15),(-29.4,15)): rod((x,y,-3),(x,y,WHARF-.2),.3,"8a8f90",6,False)
    # The old rail pier's open frame.
    for a,b in (((130.8,-306.74),(134.2,-306.05)),((136.75,-305.56),(137.45,-305.42))):
        long=math.dist(a,b)
        start=len(verts)
        for y,z in ((.05,1.36),(-.07,1.36)): block(long/2,y,z,long,.045,.04,"b3a48e")
        n=round(long/.24)
        for i in range(n+1):
            block(i*long/n,-.01,1.33,.035,.2,.03,"a39479")
            for y in (.05,-.07): rod((i*long/n,y,WATER-.05),(i*long/n,y,1.34),.018,"8d8272",5,False)
        turn(start,*a,math.atan2(b[1]-a[1],b[0]-a[0]))
    # The shelter ashore.
    flat([(136.2,-306.5),(137.15,-306.45),(137.3,-307.3),(136.1,-307.3)],"d8d1c1",.4)
    with metres(136.7,-306.91):
        for x in (-6.4,0,6.4):
            for y in (-4.4,4.4): rod((x,y,0),(x,y,3.2),.25,"f1f1ec",8,False)
        taper(0,0,3.2,15.4,11.6,9,5,1.8,"f4f5f2")
        block(0,0,3,15.4,11.6,.35,"f4f5f2")
        block(0,2.6,0,9,.2,2.4,glass)
        for x in (-4,4): lamp("walk",x,0,3)
        with detail("buildings"):
            for x in (-3.4,3.4): block(x,.6,.35,3,.6,.45,"8b6f50")
    lot([(134.15,-309.17),(134.15,-307.98),(134.77,-307.96),(135.07,-307.75),(136.03,-307.73),(136.03,-307.38),(137.45,-307.38),(137.46,-307.8),(137.64,-307.79),(137.63,-309.78),(136.36,-309.75),(135.82,-309.44),(134.6,-309.3)],
        [((x,a),(x,b)) for x,a,b in ((134.62,-309.0,-308.15),(135.1,-309.05,-308.0),(135.58,-309.1,-307.95),(136.3,-309.4,-307.6),(136.78,-309.5,-307.6),(137.26,-309.5,-307.6))],BANK,.3)
    with detail("buildings"):
        for x in (134.62,135.1,135.58,136.3,136.78,137.26):
            for i in range(3): shade_tree(x,-308.15-i*.45,5.5)
    riprap([(133.5,-307.12),(134.11,-306.88),(135.11,-306.5),(136.6,-306.28)],.17,.1)
    riprap([(136.95,-306.34),(137.13,-306.38),(137.84,-306.87)],.17,.1)
    dry_dock([(137.49,-305.34),(139.91,-304.88),(139.73,-303.91),(137.31,-304.37)])

def dry_dock(ring):
    # A floating dry dock on its mapped outline: a pontoon between two tall walls.
    a,b,c,d=ring
    long,wide=math.dist(a,b)*36/TALL,math.dist(b,c)*36/TALL
    with metres((a[0]+c[0])/2,(a[1]+c[1])/2,math.atan2(b[1]-a[1],b[0]-a[0]),TALL,WATER):
        block(0,0,-.5,long,wide,2.4,"6b6f70")
        block(0,0,1.9,long-.5,wide-6,.1,"a5988a")
        for k in (-1,1):
            block(0,k*(wide/2-1.8),1.9,long*.92,3.4,11,"c9c6bb")
            block(0,k*(wide/2-1.8),12.9,long*.92,3.6,.2,"8f8c82")
            block(-long*.2,k*(wide/2-1.8),13.1,6,3,2.6,"e3e0d6")
            with detail("buildings"):
                for i in range(12): block((i/11-.5)*long*.88,k*(wide/2-3.55),1.9,.4,.15,11,"a9a69b")
        with detail("buildings"):
            for i in range(12): block((i/11-.5)*long*.7,0,2,1.2,4,1.1,"7a5b43")

def gable(ring,eaves,rise,roof,wall):
    # A ridged roof over a mapped outline of many corners, along its longer side. In metres, heights on the table.
    cx,cy=(sum(p[i] for p in ring)/len(ring) for i in (0,1))
    way=max(((math.dist(a,b),math.atan2(b[1]-a[1],b[0]-a[0])) for a,b in zip(ring,ring[1:]+ring[:1])))[1]
    c,s=math.cos(way),math.sin(way)
    us,vs=[(p[0]-cx)*c+(p[1]-cy)*s for p in ring],[(p[1]-cy)*c-(p[0]-cx)*s for p in ring]
    a,b,p,q=min(us),max(us),min(vs),max(vs)
    if b-a<q-p: us,vs,a,b,p,q,c,s=vs,[-u for u in us],p,q,-b,-a,-s,c
    trim=lambda low,high,k:(low+(high-low)*k,high-(high-low)*k)
    (a,b),(p,q)=trim(a,b,.05),trim(p,q,.09)
    put=lambda u,v,z:(cx+u*c-v*s,cy+u*s+v*c,z)
    pitched([put(a,p,0)[:2],put(b,p,0)[:2],put(b,q,0)[:2],put(a,q,0)[:2]],eaves,eaves+rise,"gabled",roof,wall)

def golden_gate_gates():
    # Gates C and D: a narrow float along the boat, at the end of a wide covered ramp from the plaza.
    for (x,y),way,long,root,land in (((-103.9,-290.25),41,36,(-103.99,-291.12),(-104.12,-290.56)),((-102.37,-289.7),58.7,40,(-102.55,-290.36),(-102.42,-289.76))):
        with metres(x,y,math.radians(90-way),1,WATER):
            block(0,0,-.8,long,5.4,DOCKED+1.1,"515e64")
            block(0,0,DOCKED+.3,long,5.5,.25,"aab3b4")
            for u in (-.46,-.1,.25,.48): piling(u*long,-3.1,6.6,.5,"465157")
            for u in (-.4,.4): lamp("dock",u*long,-2,7)
            with detail("buildings"):
                for i in range(8): block((i-3.5)*long/8.4,2.72,DOCKED-.9,1,.2,1.2,"2b3742")
                for h in (.55,1.1): wire((-.46*long,-2.4,DOCKED+.55+h),(.46*long,-2.4,DOCKED+.55+h),.05,"dfe4e4")
                block(.2*long,-.6,DOCKED+.55,4,2,2.4,"e6eaea")
        a,b=(BANK-WATER)*36,DOCKED+.6
        width=8 if way<50 else 5.5
        with metres(*root,math.atan2(land[1]-root[1],land[0]-root[0]),1,WATER):
            truss_ramp((0,0,a),(math.dist(root,land)*36,0,b),width,"dfe5e7",1.5,"a5adae","cfe0ea")

def agriculture_building():
    # Three storeys of pale brick around a yard that opens to the Bay, under tiled hip roofs.
    deck_on_piles([(-104.25,-296.2),(-103.05,-297.6),(-102.29,-297.25),(-101.53,-296.77),(-101.35,-296.97),(-101.21,-296.86),(-101.31,-296.67),(-101.04,-296.46),
                   (-101.16,-296.29),(-101.44,-296.5),(-102.17,-295.5),(-102.77,-295.09),(-103.69,-295.76)],
                  dry=((-103.65,-296.9),(-102.67,-297.42),(-103.23,-295.42),(-103.97,-295.98)))
    ring=[(-102.91,-295.33),(-103.79,-295.96),(-102.97,-297.11),(-101.9,-296.34),(-102.08,-296.09),(-102.27,-296.22)]
    prism(ring,0,10.5,"c8a993","b3aca0")
    with detail("buildings"): windows(ring,3,first=1.3,storey=3.3,wide=1.7,gap=3.6,tall=1.9)
    for a,b,w in (((-102.86,-295.52),(-103.62,-296.06),.3),((-103.62,-295.98),(-102.94,-296.93),.3),((-102.99,-296.9),(-102.06,-296.24),.3)):
        long=math.dist(a,b)
        start=len(verts)
        taper(long/2,0,BANK+10.5*METRE,long+.3,w+.05,long,.02,3.4*METRE,"a85c43")
        turn(start,*a,math.atan2(b[1]-a[1],b[0]-a[0]))

# The blocks that face the Embarcadero, from OpenStreetMap: outline, height in metres, wall, roof, floors with panes.
CITY_FRONT=[
    ([(-104.1,-298.19),(-103.82,-298.46),(-104.64,-299.29),(-104.92,-299.01)],14,"a9654f","6d6a66",3),
    ([(-103.55,-298.74),(-104.37,-299.56),(-104.64,-299.29),(-103.82,-298.46)],16,"d3cbbd","edf1f0",4),
    ([(-104.37,-299.56),(-104.1,-299.83),(-103.27,-298.98),(-103.53,-298.72)],25,"b98272","d9d5cb",7),
    ([(-104.1,-299.83),(-103.82,-300.11),(-103.0,-299.28),(-103.28,-299.0)],25,"c6bba9","edf1f0",7),
    ([(-103.82,-300.11),(-103.55,-300.38),(-102.72,-299.56),(-103.0,-299.28)],11,"d6c8b2","f4f5f1",3),
    ([(-103.28,-300.66),(-102.45,-299.83),(-102.72,-299.56),(-103.55,-300.38)],18,"b9a694","edf1f0",5),
    ([(-103.28,-300.66),(-102.72,-301.22),(-102.4,-300.91),(-102.86,-300.51),(-102.78,-300.32),(-102.86,-300.24)],28,"9c5f4c","a65f47",8),
    ([(-102.45,-299.83),(-101.62,-300.65),(-101.82,-300.85),(-102.39,-300.28),(-102.89,-300.43)],33,"9c5f4c","a65f47",9),
    ([(-105.28,-298.38),(-104.76,-297.87),(-104.64,-297.67),(-105.41,-296.82),(-105.89,-297.29),(-106.29,-296.88),(-106.64,-297.23),(-105.51,-298.39)],25,"8d7466","8fa07c",7),
    ([(-105.34,-299.55),(-103.62,-301.37),(-104.32,-301.97),(-105.22,-302.96),(-106.98,-301.16)],33,"d3cbbd","edf1f0",0),
    ([(-107.87,-297.06),(-106.22,-298.73),(-107.14,-299.65),(-106.96,-299.84),(-107.66,-300.53),(-109.5,-298.67)],28,"a4b2b8","edf1f0",0),
    ([(-107.06,-297.88),(-106.22,-298.73),(-106.89,-299.39),(-107.73,-298.54)],111,"a3b7bd","dbe8ed",0),
    ([(-108.82,-297.99),(-109.5,-298.67),(-108.48,-299.7),(-107.81,-299.01)],172,"a3b7bd","dbe8ed",0),
    ([(-109.5,-298.67),(-110.82,-297.33),(-109.2,-295.72),(-107.87,-297.06)],60,"b98272","d9d5cb",0),
    ([(-111.93,-296.02),(-111.83,-296.73),(-109.93,-294.88),(-110.39,-294.41)],60,"cfc8ba","dbe8ed",0),
    ([(-111.8,-296.92),(-111.93,-296.02),(-111.0,-295.05),(-110.39,-294.41),(-113.19,-294.84),(-112.85,-297.08)],83,"cfc8ba","dbe8ed",0),
    ([(-110.37,-298.82),(-109.41,-299.81),(-111.02,-301.39),(-111.98,-300.4)],18,"c6bba9","edf1f0",0),
    ([(-112.73,-299.64),(-111.12,-298.06),(-110.37,-298.82),(-111.98,-300.4)],66,"bdb4a4","dbe8ed",0),
    ([(-108.87,-300.37),(-108.08,-301.16),(-108.7,-301.78),(-109.5,-300.99)],60,"99a9a4","dbe8ed",0),
]

def embarcadero_front(ground):
    def rise(x,y):
        hit=ground.ray_cast((x*.001,y*.001,.1),(0,0,-1))[0]
        return hit.z*1000-BANK if hit else 0
    @contextmanager
    def ashore(x,y):
        start=len(verts)
        yield
        by=rise(x,y)*.001
        for i in range(start,len(verts)): verts[i]=(*verts[i][:2],verts[i][2]+by)
    for i,(ring,high,wall,roof,floors) in enumerate(CITY_FRONT):
        x,y=(sum(p[k] for p in ring)/len(ring) for k in (0,1))
        with ashore(x,y),detail("blocks" if high>30 else "buildings"):
            prism(ring,-3,high,f"{wall}+{i%7-3}",roof)
            if floors: windows(ring,floors,first=1.2,storey=high/floors,wide=2,gap=3.8,tall=1.9)
            else:
                # Plant on the roof.
                with metres(x,y,.785,1,BANK+high*METRE): block(0,0,0,12,9,4*TALL,"aab2b2")
    # Lawns and brick under the trees across the road.
    with detail("blocks"):
        for ring,color in (([(-109.0,-290.75),(-107.3,-293.05),(-105.75,-295.15),(-106.15,-295.45),(-107.75,-293.4),(-109.45,-291.05)],"d3cabb"),
                           ([(-109.05,-292.95),(-108.5,-293.8),(-107.85,-294.5),(-107.05,-295.15),(-107.4,-295.6),(-108.3,-294.95),(-109.0,-294.2),(-109.4,-293.6)],"9dbb82"),
                           ([(-106.9,-295.25),(-106.12,-295.88),(-106.45,-296.3),(-107.25,-295.7)],"9dbb82"),
                           ([(-109.7,-291.5),(-109.2,-292.6),(-109.5,-293.4),(-110.6,-293.6),(-111.4,-293.0),(-111.5,-292.1),(-110.6,-291.5)],"c99a83")):
            x,y=(sum(p[k] for p in ring)/len(ring) for k in (0,1))
            poly([(u*.001,v*.001,(BANK+rise(u,v)+.012)*.001) for u,v in ring],color)
    with detail("trees"):
        for x,y in PALMS:
            with ashore(x,y): palm(x,y,10.5+(x*7+y*3)%3)
        for x,y in PLANES:
            with ashore(x,y): shade_tree(x,y,8+(x*5+y*3)%3)

PALMS=[(-108.4,-290.5),(-108.1,-290.9),(-107.8,-291.3),(-107.5,-291.7),(-106.1,-293.6),(-105.8,-294.0),(-105.5,-294.4),(-105.1,-295.6),(-104.6,-296.2),
       (-104.1,-296.8),(-110.6,-289.1),(-110.2,-289.7),(-109.7,-290.3),(-111.3,-287.3),(-111.8,-286.7),(-110.1,-290.5),(-110.5,-289.9),(-111.0,-289.3),
       (-103.2,-297.9),(-102.7,-298.4),(-102.1,-298.9),(-101.6,-299.5),(-104.7,-296.9),(-105.5,-296.3)]
PLANES=[(-106.3,-296.0),(-109.2,-292.3),(-108.6,-295.1),(-108.6,-293.4),(-109.5,-291.6),(-108.0,-294.5),(-109.1,-294.5),(-106.7,-295.7),(-109.4,-294.4),
        (-109.3,-292.1),(-109.1,-293.1),(-109.1,-294.1),(-108.7,-294.9),(-109.2,-292.9),(-108.7,-293.7),(-109.8,-290.9),(-107.5,-294.7),(-108.9,-293.3),
        (-109.4,-292.4),(-108.3,-294.5),(-106.9,-295.2),(-107.9,-294.3),(-109.9,-291.3),(-108.7,-294.1),(-107.1,-295.4),(-106.5,-295.5),(-107.8,-294.7),
        (-107.3,-295.2),(-111.2,-290.1),(-110.5,-290.9),(-111.3,-290.6),(-112.6,-291.4),(-111.3,-291.3),(-112.2,-291.0),(-112.9,-291.3)]

def bohol_circle():
    # Alameda's float: 60 metres long, wide at the end where the boat lies and
    # narrow at the other. The gangway runs beside the wharf to its middle.
    pale,seam="e9ebe8","cfd4d2"
    with metres(173.863,-302.678,-.162,DOCK_SCALE,WATER):
        for x,y,w,d in ((13,0,34,7.3),(-17,1.65,26,4)):
            block(x,y,-.6,w,d,.6+FREE-.18,"7d8688")
            block(x,y,FREE-.18,w+.1,d+.1,.18,pale)
        with detail("buildings"):
            for i in range(11): block(-30+i*5.5,3.65-(3.65 if i>4 else 2),FREE,.07,7.2 if i>4 else 3.9,.012,seam)
            # Timber along the edge, rubber where the boat lies, and cleats.
            block(0,3.72,FREE-.42,60,.1,.24,"a38b68")
            for i in range(16): rod((-26+i*3.6,3.8,-.1),(-26+i*3.6,3.8,FREE-.1),.11,"2b3742",6)
            for i in range(9):
                block(-26+i*6.6,3.35,FREE,.5,.09,.16,"4a5358")
                if i>4: block(-26+i*6.6,-3.35,FREE,.5,.09,.16,"4a5358")
            for y,u,v in ((-3.55,4,29.5),(-.25,-29.5,-9)):
                for h in (.55,1.05): wire((u,y,FREE+h),(v,y,FREE+h),.035,"dfe4e4")
                for i in range(12): rod((u+(v-u)*i/11,y,FREE),(u+(v-u)*i/11,y,FREE+1.05),.035,"dfe4e4",3)
            block(14,-2.9,FREE,2.4,.5,.45,"8f7a5c")
            block(20,-2.9,FREE,2.4,.5,.45,"8f7a5c")
            block(-1.5,-3.3,FREE,.12,.9,2.1,blue)
        for x,y in ((30.4,-1.5),(12,-4.1),(-30.4,1.6),(-14,-.75)):
            piling(x,y,4.4)
        lamp("dock",29.5,-3.2,4)
        lamp("dock",5,-3.2,4)
        lamp("dock",-29.5,0,4)
        # The way down: a landing off the wharf, then one long truss.
        block(-29.3,-12.6,WHARF-.25,3.2,4.6,.25,"b4babb")
        for x in (-30.7,-27.9): rod((x,-10.6,-3),(x,-10.6,WHARF-.2),.18,"8a8f90",6,False)
        truss_ramp((-28.4,-11.6,WHARF),(-3.2,-2.7,FREE+.12),2.1,"c9d1d4")
        block(-1.9,-2.2,FREE,3.2,2.1,.1,"9aa3a5")
        with detail("buildings"):
            for x in (-30.9,-27.7): wire((x,-14.8,WHARF+1.1),(x,-10.4,WHARF+1.1),.05,"c9d1d4",4)
            wire((-30.9,-10.4,WHARF+1.1),(-28.9,-10.4,WHARF+1.1),.05,"c9d1d4",4)
            for y in (-14.6,-13.2,-11.8,-10.4): rod((-30.9,y,WHARF),(-30.9,y,WHARF+1.1),.05,"c9d1d4",4)
            # The gate and the sign at the head of the ramp.
            for x in (-30.7,-27.9): rod((x,-15.1,WHARF),(x,-15.1,WHARF+2.5),.08,"dfe4e4",4)
            block(-29.3,-15.1,WHARF+2.1,2.9,.1,.5,"1f5f95")
    bohol_wharf()
    bohol_park()
    mariner_square()

WHARF_EDGE=[(166.2,-302.42),(169.46,-302.42),(174.79,-303.375),(174.67,-304.16)]

def bohol_wharf():
    # The old Navy wharf: a thick concrete deck on piles, dark underneath.
    inner=[(166.2,-302.6),(169.44,-302.6),(174.58,-303.52),(174.49,-304.16)]
    top,face="ded8cb","c9c3b6"
    for a,b,c,d in zip(WHARF_EDGE,WHARF_EDGE[1:],inner[1:],inner):
        poly([(x*.001,y*.001,(BANK+.012)*.001) for x,y in (d,c,b,a)],top)
        poly([(x*.001,y*.001,z*.001) for x,y,z in ((*a,BANK-.034),(*b,BANK-.034),(*b,BANK+.012),(*a,BANK+.012))][::-1],face)
        poly([(x*.001,y*.001,(BANK-.034)*.001) for x,y in (a,b,c,d)],"4c5558")
    recess=[(166.2,-302.45),(169.455,-302.45),(174.755,-303.4),(174.64,-304.16)]
    for a,b in zip(recess,recess[1:]):
        poly([(x*.001,y*.001,z*.001) for x,y,z in ((*a,1),(*b,1),(*b,BANK-.034),(*a,BANK-.034))][::-1],"39444a")
    with detail("buildings"):
        front=[(166.2,-302.432),(169.457,-302.432),(174.776,-303.387),(174.655,-304.16)]
        for x,y,_ in along(front,.115): rod((x,y,1.05),(x,y,BANK-.03),.011,"8f8a7e",5,False)
        # A curb in long pieces along the edge, a rail, and the ships' old bollards.
        for x,y,way in along(front,.13,False):
            with metres(x,y,way,TALL,BANK+.012): block(0,-.35,0,3.4,.45,.5,"efeae0")
        back=[(166.2,-302.47),(169.45,-302.47),(174.73,-303.415),(174.61,-304.16)]
        gap=[p[:2] for p in along(back[1:3],.02) if p[0]<172.62]
        railing([*back[:2],gap[-1]],BANK+.012,"6f7b80")
        railing([next(p[:2] for p in along(back[1:3],.02) if p[0]>172.86),*back[2:]],BANK+.012,"6f7b80")
        for x,y,way in along([(170,-302.6),(174.6,-303.43)],.42):
            with metres(x,y,way,TALL,BANK+.012):
                rod((-.5,-1.2,0),(-.5,-1.2,.55),.28,"394349",7)
                rod((.5,-1.2,0),(.5,-1.2,.55),.28,"394349",7)
                block(0,-1.2,0,1.9,.8,.15,"394349")

def trellis(path,high=4.2,reach=4):
    # White steel ribs that rise from the back, lean over the bench and rise and fall along the row like a wave.
    spots=list(along(path,.052))
    last=None
    for i,(x,y,way) in enumerate(spots):
        wave=.75+.25*math.sin(i*math.tau/len(spots)*1.5+.6)
        curve=[(0,0),(-.35,high*.55),(.1,high*.92),(reach*.45,high*1.04),(reach,high*.94)]
        curve=[(v,h*(wave if h else 1)) for v,h in curve]
        with metres(x,y,way,TALL,BANK):
            for p,q in zip(curve,curve[1:]): wire((0,*p),(0,*q),.13,"f3f4f1",4)
        points=[]
        for v,h in curve[2:]+[(curve[1][0],curve[1][1])]:
            points.append((x-math.sin(way)*v*TALL/36,y+math.cos(way)*v*TALL/36,BANK+h*TALL/36))
        if last:
            for p,q in zip(last,points): wire(p,q,.07*TALL/36,"f3f4f1")
        last=points

def bohol_park():
    # Paving, lawns, sand and play around the plaza, on the paths' mapped lines.
    paving,band,grass_,bed="e4dccb","c9c6bc","7fae62","93a06a"
    flat([(169.45,-302.6),(174.6,-303.5),(174.5,-304.2),(174.36,-304.9),(173.7,-304.62),(173.05,-304.5),(172.45,-304.68),
          (171.92,-304.45),(171.92,-303.62),(169.39,-303.17),(166.2,-303.17),(166.2,-302.6)],paving,.35)
    with detail("buildings"):
        # Joints in the paving.
        for i in range(15):
            x=171.95+i*.185
            y=-303.05-(x-171.9)*.1805
            if not 172.95<x<173.45: flat([(x,y),(x+.012,y-.002),(x-.07,y-.5),(x-.082,y-.498)],"cfc7b6",.6)
    flat([(171.9,-303.05),(174.55,-303.53),(174.54,-303.6),(171.9,-303.12)],band,.7)
    # The broad walk south between the homes, in long slabs.
    walk=[(172.52,-303.78),(172.92,-303.98),(172.2,-305.42),(171.9,-305.28)]
    flat(walk,"d6d2c7",.7)
    with detail("buildings"):
        for i in range(1,8):
            t=i/8
            a,b=[(p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t) for p,q in ((walk[0],walk[3]),(walk[1],walk[2]))]
            flat([a,b,(b[0]-.01,b[1]-.02),(a[0]-.01,a[1]-.02)],"b9b6ac",1.05)
    for ring in ([(172.0,-303.75),(172.42,-303.86),(172.05,-304.6),(171.98,-304.4)],
                 [(173.4,-304.28),(174.08,-304.42),(174.02,-304.66),(173.72,-304.56),(173.52,-304.4)],
                 [(171.9,-304.75),(172.0,-304.75),(171.85,-305.1),(171.75,-305.05)]): flat(ring,grass_,.7)
    for ring in ([(173.2,-304.16),(173.3,-304.12),(173.5,-304.42),(173.38,-304.52)],
                 [(172.58,-304.95),(172.86,-305.06),(172.7,-305.35),(172.45,-305.2)],
                 [(174.12,-304.68),(174.38,-304.76),(174.36,-304.84),(174.1,-304.76)]): flat(ring,bed,.7)
    # Beach sand beside the middle shelter, and a rock mound.
    flat([(172.88,-304.12),(173.2,-304.18),(173.1,-304.42),(172.74,-304.3)],"e8c98c",.7)
    with metres(173.24,-304.27): taper(0,0,0,5.4,4.2,3,2.2,1.9,"9b8468",8)
    # The round stage.
    with metres(173.2,-303.62):
        taper(0,0,0,13.4,13.4,13.2,13.2,.55,"8f949a",32)
        taper(0,0,.55,12,12,11.9,11.9,.06,"efebe2",32)
    bohol_playground()
    trellis([(173.4,-303.98),(173.56,-303.84),(173.66,-303.66),(173.7,-303.5)][::-1])
    trellis([(173.28,-304.02),(173.05,-304.02),(172.87,-303.93)],3.8)
    trellis([(172.74,-303.84),(172.64,-303.62),(172.58,-303.4)],4)
    # The way round the old boat hoist, and the hoist.
    outer=[(173.36,-304.97),(173.41,-304.93),(174.04,-304.94),(174.1,-304.98),(174.1,-305.49),(174.05,-305.54),(173.86,-305.58),(173.43,-305.53),(173.37,-305.49),(173.35,-305.43)]
    x0,y0=173.73,-305.25
    ring=lambda k:[(x0+(x-x0)*k,y0+(y-y0)*k) for x,y in outer]
    flat(ring(1.12),"8d959a",.7)
    flat(ring(.72),"c9ab82",1.05)
    with metres(x0,y0,-.17):
        rust="8c8177"
        for h in (0,4,8,12):
            s=lambda z:2.7-z*.055
            for i,j in ((-1,-1),(1,-1),(1,1),(-1,1)):
                rod((i*s(h),j*s(h),h),(i*s(h+4),j*s(h+4),h+4),.22,rust,4,False)
                u,v=(-j,i)
                wire((i*s(h),j*s(h),h),(u*s(h+4),v*s(h+4),h+4),.11,rust)
                wire((i*s(h+4),j*s(h+4),h+4),(u*s(h+4),v*s(h+4),h+4),.13,rust)
        block(0,0,16,4.6,4.6,.4,rust)
        block(0,0,16.4,3.1,3.1,2.6,"a9a096")
        block(0,0,19,3.8,3.8,.35,rust)
        with detail("buildings"):
            # What is left of its frame on the ground.
            for i,j in ((-9,-7),(9,-7),(9,7),(-9,7)): rod((i,j,0),(i,j,3.4),.2,white,4)
            for a,b in (((-9,-7),(9,-7)),((-9,7),(9,7)),((-9,-7),(-9,7)),((9,-7),(9,7))): wire((*a,3.4),(*b,3.4),.16,white,4)
    # The picnic shelter: a slatted white roof on posts.
    with metres(172.95,-304.66,-.45):
        for u in (-5.4,0,5.4):
            for v in (-2.6,2.6): rod((u,v,0),(u,v,3.1),.12,white,4)
        for i in range(9): block(-6+i*1.5,0,3.1+.22*(i%2),1.3,7.4,.14,"f1f2ee")
        for u in (-3.5,1,4.5): block(u,0,0,1.9,.8,.75,"a98f6b")
    with detail("trees"):
        for path,gap,h in (([(173.27,-304.86),(173.24,-305.5)],.2,6.5),([(173.5,-304.8),(174.2,-304.86)],.19,6),
                           ([(173.42,-305.74),(174.02,-305.72)],.2,6.5),([(174.24,-305),(174.12,-305.6)],.2,6),
                           ([(173.45,-304.2),(174.05,-304.33)],.2,3.6)):
            for x,y,_ in along(path,gap): shade_tree(x,y,h,"6d9a55" if round(x*50)%2 else leaf)
        # The dark row along the boat storage.
        for i in range(9): conifer(174.44-i*.045,-305.2-i*.19,BANK+.1,.34+.05*(i%3))
        for path in ([(172.42,-303.98),(171.86,-305.1)],[(172.98,-304.02),(172.36,-305.3)]):
            for x,y,_ in along(path,.23): palm(x,y,8)
        for x,y in ((172.1,-303.95),(172.15,-304.25),(171.95,-304.95)): shade_tree(x,y,5.5)
    with detail("buildings"):
        for x,y,way in [*along([(169.6,-303.0),(171.8,-303.4)],.4)]:
            with metres(x,y,way): block(0,0,0,2,.55,.5,"a98f6b")
        for x,y,_ in along([(169.5,-302.86),(172.2,-303.35)],.45): shade_tree(x,y-.16,5)
        # Lamp posts.
        for x,y,_ in along([(169.6,-302.75),(174.5,-303.63)],.55):
            with metres(x,y):
                rod((0,0,0),(0,0,4.6),.07,"4a5358",4)
                block(0,0,4.6,.5,.5,.16,"4a5358")
                lamp("walk",0,0,4.5)

def bohol_playground():
    ring=[(174.37,-304.32),(174.42,-304.1),(174.35,-303.8),(174.09,-303.72),(173.85,-303.77),(173.72,-303.95),(173.55,-304.11),(173.57,-304.16)]
    x0,y0=174.08,-304.0
    flat([(x0+(x-x0)*1.05,y0+(y-y0)*1.05) for x,y in ring],"efebe2",.9)
    flat(ring,"3f86c9",1.2)
    # Stripes of a lighter blue, like shallows.
    for a in ([(173.62,-304.09),(173.74,-303.97),(174.0,-304.2),(173.88,-304.2)],[(173.86,-303.8),(173.98,-303.76),(174.3,-304.02),(174.2,-304.08)],
              [(174.2,-303.77),(174.32,-303.82),(174.38,-304.02),(174.34,-303.98)]): flat(a,"8cc3e6",1.55)
    with metres(173.76,-304.08):
        taper(0,0,0,8.5,7.5,1.4,1.4,2.1,"3fae8e",12)
        with detail("buildings"): loft([(-.0008,-.0036,.0003),(.0008,-.0036,.0003),(.0008,-.0032,.0003),(-.0008,-.0032,.0003)],
                                       [(-.0008,-.0009,.0022),(.0008,-.0009,.0022),(.0008,-.0005,.0022),(-.0008,-.0005,.0022)],"e8edf0")
    # A play ship: a hull, a mast house and slides.
    with metres(174.12,-303.95,-.3):
        taper(0,0,0,3.6,3.6,3.2,3.2,3.4,"26547c",8)
        taper(0,0,3.4,4.2,4.2,.3,.3,1.8,"e8edf0",8)
        with detail("buildings"):
            rod((1.4,0,2.6),(5.2,1.2,.3),.4,"8cc3e6",6)
            rod((-1.2,.8,2.6),(-4.4,2.6,.3),.4,"f0c43c",6)
            for u,v in ((-5,-2),(-6.6,-.5),(5,-2.6)):
                rod((u,v,0),(u,v,2.4),.09,white,4)
                taper(u,v,2.4,1.9,1.9,.1,.1,.6,"26547c",7)
    # The restrooms: white and blue under a tilted roof.
    with metres(174.325,-304.475,-.18):
        block(0,0,0,7,6.2,3,"eef3f4")
        block(0,0,3,8.4,7.4,.35,"5d97c4")
        for u in (-2.2,0,2.2): block(u,3.13,0,1.2,.06,2.3,"2f6da3")
    with detail("buildings"):
        with metres(174.5,-303.72,-.18): block(0,0,0,4.6,2.6,2.4,"f0f1ec")
        with metres(173.98,-303.62,-.18): block(0,0,0,3.4,2.4,1.1,"d9d3c5")

def mariner_square():
    # The dry stack: rows of boats in one tall shed with a teal eave and a door as high as a crane.
    shed=[(174.52,-305.03),(175.62,-305.31),(175.03,-307.7),(173.92,-307.42)]
    prism(shed,0,12.5,"949ca1","c9cdc9")
    middle=(174.77,-306.365)
    grown=[(middle[0]+(x-middle[0])*1.03,middle[1]+(y-middle[1])*1.015) for x,y in shed]
    prism(grown,12.5,15,"5f9d92","c9cdc9")
    with metres(175.07,-305.17,-.25):
        block(0,.15,0,11,.3,10.2,"1c262c")
        for u,w in ((-12.8,8.6),(12.8,8.6)):
            block(u,.2,7.4,w,.25,3.4,"f7f7f3")
            for h in (8.4,9.7): block(u,.36,h,w*.74,.06,.62,"39434a")
        with detail("buildings"):
            for u in range(-19,20,2):
                if abs(u)>6: block(u,.05,0,.12,.12,12.4,"868f95")
    # The office, on piles over the water beside it.
    with metres(174.76,-304.57,-.25):
        block(0,0,-5,12.6,19.6,5.4,"3f3a36")
        block(0,0,.4,12.6,19.6,4.4,"77828a")
        roof=lambda y:[(-.0070,y*.001,.0048),(.0070,y*.001,.0048),(0,y*.001,.0083)]
        loft(roof(-10.6),roof(10.6),"6aa79b")
        for u in (-3.6,0,3.6): block(u,9.85,1.6,2.4,.1,1.9,"d9e6ea")
        with detail("buildings"):
            block(0,11,.2,12.6,2.6,.25,"8a7a63")
            for h in (.8,1.3): wire((-6.2,12.2,h),(6.2,12.2,h),.05,white)
    flat([(174.68,-304.24),(175.82,-304.51),(176.28,-304.7),(176.12,-305.12),(175.7,-305.24),(174.5,-304.98)],"dcd7cb",.35)
    with detail("buildings"):
        # Boats ashore on the apron.
        for x,y,a in ((175.25,-304.62,1.2),(175.5,-304.72,1.1),(175.75,-304.86,1.3),(175.95,-304.95,1)):
            start=len(verts)
            yacht(0,0,0,.24,False)
            turn(start,x,y,a)
            for i in range(start,len(verts)): verts[i]=(*verts[i][:2],verts[i][2]+(BANK-WATER+.02)*.001)

def jack_london_square():
    # Oakland's float for the shuttle: 28 metres, end on to the shore, with one steep ramp.
    way=math.radians(90-205.9)
    with metres(176.06,-296.377,way,DOCK_SCALE,WATER):
        # Along local X the float runs from the ramp out to the water.
        block(0,0,-.6,28.5,4.7,.6+FREE-.2,"6f7a7e")
        block(0,0,FREE-.2,28.6,4.8,.2,"d9dbd5")
        with detail("buildings"):
            for i in range(8): block(-12.5+i*3.57,0,FREE,.07,4.6,.012,"b7bbb5")
            for k in (-1,1):
                block(0,k*2.42,FREE-.45,28.4,.1,.26,"a38b68")
                for i in range(7): block(-12+i*4,k*2.1,FREE,.5,.09,.16,"4a5358")
            for i in range(8): rod((-12+i*3.4,2.5,-.1),(-12+i*3.4,2.5,FREE-.1),.11,"2b3742",6)
            for i in range(8): rod((-13.4+i*3,-2.15,FREE),(-13.4+i*3,-2.15,FREE+1.05),.04,"c9d1d4",4)
            for h in (.55,1.05): wire((-13.4,-2.15,FREE+h),(7.6,-2.15,FREE+h),.04,"c9d1d4")
            block(4.5,-1.4,FREE,2.2,.5,.45,"8f7a5c")
            block(11.6,-1.5,FREE,.12,.9,2.1,blue)
        for x in (-10.5,10.5): piling(x,-2.75,4.6)
        lamp("dock",13.5,-1.9,4)
        lamp("dock",-1,-1.9,4)
        truss_ramp((-25.4,0,WHARF),(-12.4,0,FREE+.12),1.9,"c9d1d4",1.2)
        block(-11.8,0,FREE,1.6,1.9,.1,"9aa3a5")
        with detail("buildings"):
            for k in (-1,1): rod((-25.4,k*1.05,WHARF),(-25.4,k*1.05,WHARF+2.5),.08,"dfe4e4",4)
            block(-25.4,0,WHARF+2.1,.1,2.2,.5,"1f5f95")
    jack_london_shore()
    jack_london_marina()
    waterfront_hotel()
    potomac()

def riprap(line,reach,gap=.05):
    # Loose rock from the walk down into the water, on the left of a line.
    rng=random.Random(11)
    def out(i,d):
        a,b=line[max(0,i-1)],line[min(len(line)-1,i+1)]
        long=math.dist(a,b)
        return line[i][0]-(b[1]-a[1])/long*d,line[i][1]+(b[0]-a[0])/long*d
    for i in range(len(line)-1):
        a,b,c,d=(*line[i],BANK+.004),(*line[i+1],BANK+.004),(*out(i+1,reach),WATER-.02),(*out(i,reach),WATER-.02)
        poly([tuple(v*.001 for v in p) for p in (a,b,c,d)],"8a8a82")
    with detail("buildings"):
        for x,y,way in along(line,gap):
            for d in (.2,.5,.8):
                u=d*reach+rng.uniform(-.02,.02)
                s=rng.uniform(1.1,2.1)
                with metres(x-math.sin(way)*u+rng.uniform(-.02,.02),y+math.cos(way)*u,rng.random()*3,1,BANK-(BANK-WATER+.02)*d):
                    taper(0,0,-.5,s*1.2,s,s*.6,s*.55,s*.62+.4,rng.choice(["9c9c93","86877f","a9a89e","77786f"]),5)

def jack_london_shore():
    paving,grass_="ddd6c8","7fae62"
    # The walk along the water, the ferry lawn and the lawns beside the hotel.
    flat([(171.28,-293.22),(171.6,-292.62),(174.0,-293.72),(173.72,-294.3),(173.52,-294.36)],paving,.35)
    flat([(173.65,-294.15),(171.62,-293.12),(171.85,-292.67),(173.86,-293.67)],grass_,.7)
    flat([(176.62,-295.36),(176.98,-294.62),(177.15,-294.3),(177.62,-294.5),(178.25,-294.88),(177.95,-295.66),(177.12,-295.98),(176.68,-295.6)],paving,.35)
    for ring in ([(177.7,-294.68),(177.4,-295.31),(177.01,-295.13),(177.31,-294.5)],[(177.46,-295.33),(177.67,-295.43),(177.97,-294.81),(177.76,-294.71)]): flat(ring,grass_,.7)
    riprap([(171.26,-293.25),(172.4,-293.81),(173.5,-294.36)][::-1],.2)
    riprap([(175.86,-295.12),(176.3,-295.4),(176.5,-295.5),(177.12,-295.82)][::-1],.2)
    # Seats in steps down to the rocks.
    with detail("buildings"):
        for i in range(5):
            with metres(177.02-i*.045,-295.33-i*.075+.02,-.46): block(0,0,0,15-i*1.2,1,1.5-i*.28,"cfc6b4" if i%2 else "c2a98a")
        # Two tall beacons mark the way to the dock.
        for x,y in ((177.31,-295.46),(176.87,-295.24)):
            with metres(x,y):
                taper(0,0,0,1.2,1.2,.8,.8,7.5,"5b6469",4)
                block(0,0,7.5,1.3,1.3,.4,"e8edf0")
                lamp("walk",0,0,8.2)
        for x,y,_ in along([(171.45,-293.2),(173.55,-294.2)],.5):
            with metres(x,y):
                rod((0,0,0),(0,0,4.6),.07,"4a5358",4)
                lamp("walk",0,0,4.6)
    with detail("trees"):
        for a,b in (((177.02,-295.06),(177.29,-294.5)),((177.4,-295.24),(177.68,-294.66)),((177.68,-295.36),(177.94,-294.82))):
            for x,y,_ in along([a,b],.155): palm(x,y,11)
        for x,y in ((174.0,-293.5),(173.92,-293.72),(174.08,-293.62),(173.75,-293.62)): palm(x,y,9)
        for x,y in ((178.2,-294.5),(178.3,-294.2),(174.35,-293.1),(174.7,-293.15),(175.0,-292.9)): shade_tree(x,y,8)
    # The restaurant behind the lawn: glass under a broad white roof.
    hall=[(171.91,-292.57),(172.27,-291.83),(172.44,-291.91),(172.62,-292.0),(173.96,-292.68),(173.68,-293.3)]
    prism(hall,0,8.6,glass,"f7f7f3")
    centre=(172.9,-292.56)
    prism([(centre[0]+(x-centre[0])*1.05,centre[1]+(y-centre[1])*1.05) for x,y in hall],8.6,9.7,"f3f4f1","f7f7f3")
    with detail("buildings"):
        front=[(171.93,-292.6),(173.68,-293.33)]
        for x,y,way in along(front,.17):
            with metres(x,y,way): rod((0,-.5,0),(0,-.5,8.6),.16,"e8edf0",4)
        strip([(171.95,-292.61),(173.67,-293.325)],.02,BANK+4.2*METRE,BANK+4.7*METRE,"e8edf0")
        for i,(x,y,way) in enumerate(along([(172.0,-292.7),(173.7,-293.42)],.115)):
            with metres(x,y,way):
                rod((0,0,0),(0,0,2.5),.06,white,3)
                taper(0,0,2.3,3.2,3.2,.1,.1,.8,["f7f7f3","e2703a","f7f7f3","3f86c9"][i%4],8)
        for x,y,w in ((172.5,-292.3,6),(173.1,-292.6,9),(173.5,-292.85,4)):
            with metres(x,y,-.46,TALL,BANK+9.7*METRE): block(0,0,0,w,3,1.3,"b98d7c")
    # The big ferries' dock: a blue-roofed gate, a covered ramp and a float.
    with metres(171.44,-293.15,1.108,DOCK_SCALE):
        for i in (-1,1):
            for j in (-1,1): block(i*3.6,j*3.6,0,1.1,1.1,4.6,"b9c4cb")
            block(i*3.6,0,0,.5,6.4,1.1,"b9c4cb")
        block(0,0,4.6,9,9,.8,"dfe6ec")
        taper(0,0,5.4,10.4,10.4,3,3,2.6,"6ba3d8")
        block(0,0,8,2.4,2.4,1.2,"dfe6ec")
        taper(0,0,9.2,3.4,3.4,.1,.1,1.5,"6ba3d8")
        lamp("dock",0,0,4.3)
    dock_way=1.108
    with metres(170.276,-295.477,dock_way,DOCK_SCALE,WATER):
        deck=2.1
        block(0,0,-1,23,10,deck+.8,"6f7a7e")
        block(0,0,deck-.2,23.2,10.2,.2,"c5cbca")
        for k in (-1,1):
            for x in (-9,0,9): piling(x,k*5.5,7,.38)
            lamp("dock",-10,k*4.6,6)
            with detail("buildings"):
                for i in range(6): block(-9.6+i*3.8,k*5.14,.3,.7,.16,1.6,"2b3742")
                # Raised landings with gray rails, a ramp to each side.
                block(-2,k*3.1,deck,9,2.6,1,"9aa3a5")
                loft([(-.0072,k*.0018,.0021),(-.0072,k*.0044,.0021),(-.0070,k*.0044,.0021),(-.0070,k*.0018,.0021)][::k],
                     [(-.0067,k*.0018,.0031),(-.0067,k*.0044,.0031),(-.0065,k*.0044,.0031),(-.0065,k*.0018,.0031)][::k],"9aa3a5")
                for y in (1.8,4.4):
                    for h in (1.5,2.1): wire((-6.5,k*y,deck+h),(2.5,k*y,deck+h),.05,"c9d1d4")
                    for i in range(6): rod((-6.5+i*1.8,k*y,deck),(-6.5+i*1.8,k*y,deck+2.1),.05,"c9d1d4",3)
                for h in (.55,1.1): wire((-11.3,k*4.8,deck+h),(-7,k*4.8,deck+h),.05,"c9d1d4")
        for x in (-6,2): block(x,0,deck,3,1.6,2.6,"b3bcc0")
        truss_ramp((58.2,0,WHARF),(11.6,0,deck+.1),3.2,"dfe6ec",1.2,roof="4a86cf")

def jack_london_marina():
    # Two rows of small boats on a dock that turns out from the boardwalk.
    low,high,plank=WATER-.02,WATER+.034,"cfc3aa"
    stem=[(173.95,-295.0),(173.33,-296.41)]
    rows=[([(173.86,-295.25),(175.36,-295.965)],(-1,1)),([(173.33,-296.41),(175.38,-297.385)],(1,))]
    strip(stem,.085,low,high,plank)
    n=0
    for path,sides in rows:
        strip(path,.07,low,high,plank)
        spots=list(along(path,.165))
        for i,(x,y,way) in enumerate(spots):
            for side in sides:
                u,v=-math.sin(way)*side,math.cos(way)*side
                if i>1 or side>0 and i: strip([(x+u*.03,y+v*.03),(x+u*.29,y+v*.29)],.026,low,high-.004,plank)
                n+=1
                if i in (0,len(spots)-1) or n%7==3: continue
                hx,hy=x+u*.19+math.cos(way)*.0825,y+v*.19+math.sin(way)*.0825
                yacht(hx,hy,math.atan2(-v,-u) if n%3 else math.atan2(v,u),.24+.03*(n%3),n%5 in (1,3))
    with detail("buildings"):
        for path,_ in rows:
            for x,y,_ in along(path,.33): rod((x,y,1.1),(x,y,WATER+.13),.008,"8a7a63",5)
    # A floating shed at the corner, and the old tug at the end of the outer row.
    way=math.atan2(-1.08,2.27)
    with metres(173.72,-296.78,way,TALL,WATER):
        block(0,0,-.5,19,6.4,1.1,"dfe3e0")
        block(-1,0,.6,15.5,5.4,3.9,"56636a")
        block(-1,0,4.5,16.6,6.2,.4,"f3f4f1")
        with detail("buildings"):
            for u in range(-7,6,2): block(u,-2.75,1.9,1.4,.08,1.3,"b7ccd6")
    with metres(174.95,-297.363,way,TALL,WATER):
        # A white house and red decks on a black hull.
        plan=[(-15.5,0),(-14.6,2.3),(-11,3.5),(4,3.6),(10.5,2.5),(15.6,0),(10.5,-2.5),(4,-3.6),(-11,-3.5),(-14.6,-2.3)][::-1]
        rise=lambda x:1.8+max(0,x)*.09+max(0,-x-9)*.04
        water=[(x*.00095,y*.00088,-.0004) for x,y in plan]
        deck=[(x*.001,y*.001,rise(x)*.001) for x,y in plan]
        loft(water,deck,"2a3238")
        loft(deck,[(x*1.01,y*1.02,z+.0005) for x,y,z in deck],"efeeea",False)
        poly([(x*.99,y*.98,z+.0002) for x,y,z in deck],"a5543f")
        block(-1.5,0,2,17,4.6,2.5,"f3f2ee")
        block(-1.5,0,4.5,18.4,5.6,.25,"b45a45")
        block(3,0,4.75,8,3.8,2.3,"f3f2ee")
        block(3,0,7.05,9,4.6,.25,"b45a45")
        block(5,0,7.3,3.4,2.8,1.9,"f3f2ee")
        block(5,0,9.2,4,3.4,.2,"b45a45")
        rod((-2.6,0,4.7),(-2.9,0,9.6),.85,"2a3238",10)
        rod((-2.7,0,7.6),(-2.8,0,8.6),.9,"c9503a",10)
        rod((1.2,0,7.2),(1.2,0,14),.11,"b98d5c",4)
        with detail("buildings"):
            for k in (-1,1):
                for i in range(6): block(-8+i*2.6,k*2.33,2.9,1,.06,.9,"3b5270")
                for i in range(4): block(.4+i*1.8,k*1.93,5.5,1,.06,.9,"3b5270")
            for i in range(7): rod((-12+i*3.6,-3.75,.9),(-12+i*3.6,-3.75,1.9),.28,"15191c",6)

def waterfront_hotel():
    # Three wings around a pool terrace, white with blue roofs, over a boardwalk on piles.
    pale,blue_roof,gray_roof="f5f3ef","86b6de","949a9b"
    west=[(173.78,-294.49),(174.22,-293.62),(174.39,-293.7),(174.56,-293.37),(174.82,-293.5),(174.63,-293.86),(175.34,-294.23),(175.17,-294.58),(174.44,-294.24),(174.24,-294.94),(173.88,-294.76),(173.97,-294.58)]
    prism(west,0,10.8,pale,gray_roof)
    windows(west,3,storey=3.5)
    east=[(175.17,-294.58),(175.34,-294.23),(175.76,-294.44),(175.88,-294.38),(176.04,-294.46),(176.33,-293.91),(176.94,-294.22),(177.05,-294.5),(176.94,-294.72),(176.78,-294.78),(176.6,-295.13),(176.4,-295.19),(175.58,-294.78),(175.4,-294.7)]
    prism(east,0,17,pale,"c6c8c4")
    windows(east,4,first=4.6,storey=3.3)
    windows(east,1,"6d5546",first=.3,tall=3,wide=3.4)
    with detail("buildings"):
        # Blue canopies over the balconies, floor by floor.
        for a,b in (((175.42,-294.72),(176.4,-295.2)),((176.61,-295.13),(176.79,-294.78))):
            for x,y,way in along([a,b],.14,False):
                with metres(x,y,way):
                    for floor in range(4):
                        block(0,-.55,4.1+floor*3.3,3.3,1.1,.18,"e2e6e6")
                        block(0,-.6,6.6+floor*3.3,2.6,.9,.16,"4f7fae")
        for ring in (west,east):
            top=10.8 if ring is west else 17
            for a,b in zip(ring,ring[1:]+ring[:1]):
                if math.dist(a,b)>.15: strip([a,b],.02,BANK+top*METRE,BANK+(top+.7)*METRE,"e9ecea")
    with metres(176.72,-294.5,-.46,TALL,BANK+17*METRE):
        taper(0,0,0,19,19,7,7,3.4,blue_roof,8)
        taper(0,0,3.4,4.6,4.6,4.6,4.6,3,"f0eeea",8)
        taper(0,0,6.4,6,6,.2,.2,2.4,blue_roof,8)
    with metres(174.5,-293.72,-.46,TALL,BANK+10.8*METRE):
        block(0,0,0,11,10,1.2,"f0eeea")
        taper(0,0,1.2,14,13,3.4,3.4,3,blue_roof)
        block(0,0,4.2,2.6,2.6,1.2,"f0eeea")
        taper(0,0,5.4,3.8,3.8,.1,.1,1.5,blue_roof)
    with metres(175.42,-294.42,-.46,TALL,BANK+17*METRE): block(0,0,0,9,8,.5,blue_roof)
    with metres(175.9,-294.75,-.46,TALL,BANK+17*METRE):
        block(0,0,0,5,3,1.6,"b7bcba")
        block(6,2,0,3,3,1.1,"d9dcd9")
    flat([(174.5,-294.42),(175.12,-294.7),(175.05,-294.83),(174.72,-294.9),(174.34,-294.73)],"d9b48c",.7)
    flat([(174.68,-294.56),(174.94,-294.69),(174.88,-294.79),(174.62,-294.67)],"4fb4d6",1.05)
    with detail("buildings"):
        for i,(x,y,_) in enumerate(along([(174.42,-294.72),(174.7,-294.85),(175.02,-294.8)],.09)):
            with metres(x,y):
                rod((0,0,0),(0,0,2.4),.06,white,3)
                taper(0,0,2.2,2.6,2.6,.1,.1,.7,["e2703a","f7f7f3","e9c04a"][i%3],8)
    # The boardwalk curves around it.
    walk=[(173.62,-294.42),(173.6,-294.66),(173.98,-294.95),(174.42,-295.13),(175.28,-294.96),(175.86,-295.2),(176.32,-295.4)]
    strip(walk,.17,BANK-.016,BANK+.014,"a57f5d")
    strip([(173.68,-294.62),(173.62,-294.68)],.3,BANK-.016,BANK+.0135,"a57f5d")
    with detail("buildings"):
        edge=[(173.5,-294.8),(173.9,-295.02),(174.42,-295.22),(175.28,-295.05),(175.83,-295.28),(176.28,-295.48)]
        for x,y,_ in along(edge,.085): rod((x,y+.02,1.05),(x,y+.02,BANK-.01),.012,"6e5a48",5,False)
        railing(edge,BANK+.014,"8a7260")
    # The round deck by the pavilion.
    with metres(177.0,-296.62,-.46):
        taper(0,0,-.9,13.5,13.5,13.5,13.5,1.2,"a57f5d",14)
        for i in range(8): rod((5.6*math.cos(i*.785),5.6*math.sin(i*.785),-7),(5.6*math.cos(i*.785),5.6*math.sin(i*.785),-.8),.25,"6e5a48",5,False)

def potomac():
    # USS Potomac, 50 metres, white with one buff funnel, and her dock.
    strip([(170.9,-292.2),(170.62,-292.82)],.11,WATER-.02,WATER+.05,"b9b19f")
    strip([(171.2,-291.75),(170.92,-292.27)],.06,WATER,WATER+.06,"b9b19f")
    with metres(170.54,-292.5,math.atan2(-.62,-.31),1.1,WATER):
        plan=[(-24.5,0),(-23.6,1.7),(-18,3.4),(0,3.75),(12,3),(20,1.3),(25,0),(20,-1.3),(12,-3),(0,-3.75),(-18,-3.4),(-23.6,-1.7)][::-1]
        sheer=lambda x:2.6+max(0,x)*.055
        loft([(x*.00093,y*.00085,-.0004) for x,y in plan],[(x*.001,y*.001,sheer(x)*.001) for x,y in plan],"f7f7f3")
        block(-3,0,2.6,34,5.4,2.4,"f3f4f1")
        poly([(x*.00098,y*.00096,(sheer(x)+.03)*.001) for x,y in plan],"d8c7a4")
        block(-3,0,5,35,5.9,.2,"e4e6e3")
        block(3,0,5.2,17,4,2.2,"f3f4f1")
        block(3,0,7.4,18.4,4.8,.18,"f7f7f3")
        block(8.6,0,7.5,4,3.4,1.9,"f3f4f1")
        rod((-1,0,7.4),(-1.7,0,12.6),1.05,"d9b36c",10)
        for x,h in ((13.5,17),(-13,14)): rod((x,0,5),(x-.6,0,h),.12,"c9a467",4)
        with detail("buildings"):
            for k in (-1,1):
                for i in range(12): block(-18+i*2.75,k*2.73,3.5,1.3,.06,1,"3b5270")
                for i in range(6): block(-4+i*2.75,k*2.03,5.9,1.3,.06,.9,"3b5270")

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


def larkspur():
    # Three triangles beside a sheltered basin: the space frame over the waiting area, the deck
    # it stands on, and the service building. Heights are in metres, places in millimetres.
    level=BANK+.014
    up=lambda h:level+h*METRE
    pier=[(-387.23,166.06),(-388.04,166.89),(-387.84,167.57),(-385.87,168.07),(-387.29,169.54),(-387.13,170.13),(-387.67,170.69),
          (-387.99,171.0),(-388.83,170.79),(-388.3,170.38),(-387.7,169.78),(-387.75,169.0),(-388.42,166.7),(-387.95,165.87)]
    deck_on_piles(pier,"d3cec3",.26,[(-388.56,170.58),(-388.0,170.08),(-387.72,169.39),(-388.08,167.85),(-388.18,166.28),(-387.59,165.96)])

    # The space frame: two layers of small triangles joined by struts, under fabric roof panels.
    top=[(-387.37,169.34),(-387.8,167.76),(-386.21,168.17)]
    middle=tuple(sum(p[i] for p in top)/3 for i in (0,1))
    n=10
    def at(i,j,h):
        a,b=i/n,j/n
        return tuple(p+(q-p)*a+(r-p)*b for p,q,r in zip(*top))+(up(h),)
    high,low=11.6,9.3
    upper={(i,j):at(i,j,high) for i in range(n+1) for j in range(n+1-i)}
    lower={(i,j):at(i+1/3,j+1/3,low) for i in range(n) for j in range(n-i)}
    pipe="f3efe4"
    small=lambda p:tuple(v*.001 for v in p)
    for (i,j) in lower:
        cells=[(upper[i,j],upper[i+1,j],upper[i,j+1])]
        if i+j<n-1: cells.append((upper[i+1,j],upper[i+1,j+1],upper[i,j+1]))
        for up_,cell in zip((1,0),cells):
            tip=tuple(sum(p[k] for p in cell)/3 for k in (0,1))+(up(high+.75),)
            for k,(a,b) in enumerate(zip(cell,cell[1:]+cell[:1])): poly([small(a),small(b),small(tip)],("faf8f1","efece2","e4e1d6")[k])
            poly([small((*p[:2],p[2]-.002)) for p in cell][::-1],"e6dcbf" if up_ else "ddd2b3")
    with detail("buildings"):
        for (i,j),p in upper.items():
            for d in ((1,0),(0,1),(1,-1)):
                q=upper.get((i+d[0],j+d[1]))
                if q: wire(p,q,.0055 if 0 in (i,j) and 0 in (i+d[0],j+d[1]) else .004,pipe)
        for (i,j),p in lower.items():
            for d in ((1,0),(0,1),(1,-1)):
                q=lower.get((i+d[0],j+d[1]))
                if q: wire(p,q,.005,pipe)
            for d in ((0,0),(1,0),(0,1)): wire(p,upper[i+d[0],j+d[1]],.004,pipe)
    for corner in top:
        # Each leg narrows to a point on top of a concrete pyramid.
        x,y=(m+(c-m)*.46 for m,c in zip(middle,corner))
        foot=(x,y,up(2.7))
        with metres(x,y,.3,TALL,level): taper(0,0,-.2,5.4,5.4,.5,.5,2.95,"c3beb2",3)
        ends=[p for _,p in sorted((math.dist(p[:2],(x,y)),p) for p in lower.values())[:12]]
        ends=[ends[0]]+[max(ends,key=lambda p:(p[0]-x)*math.cos(a)+(p[1]-y)*math.sin(a)) for a in (.3+k*math.tau/3 for k in range(3))]
        rim=ends[1:]
        for p in rim: wire(foot,p,.0095,pipe,4)
        wire(foot,ends[0],.007,pipe,4)
        for t in (.36,.68):
            ring=[tuple(f+(v-f)*t for f,v in zip(foot,p)) for p in rim]
            over=[tuple(f+(v-f)*min(1,t+.32) for f,v in zip(foot,p)) for p in rim]
            for k in range(3):
                wire(ring[k],ring[k-1],.006,pipe,4)
                wire(ring[k],over[k-1],.005,pipe)
                wire(ring[k-1],over[k],.005,pipe)
    # Under it: white ticket and snack kiosks with blue trim, benches, and the glass along the west side.
    way=math.atan2(top[2][1]-top[1][1],top[2][0]-top[1][0])
    for x,y,w,d,turned in ((-387.47,168.52,8,5.5,1.05),(-387.13,168.22,9,6,0),(-386.86,168.52,7,5,-1.05),(-387.13,168.62,6,5,-1.05)):
        with metres(x,y,way+turned,TALL,level):
            block(0,0,0,w,d,3,"eef0ec")
            block(0,0,2.75,w+.5,d+.5,.45,"2d62a8")
            for k in (-1,1):
                block(-w*.22,k*d/2,.9,w*.34,.12,1.35,glass)
                block(w*.28,k*d/2,0,1.4,.12,2.3,"2d62a8")
            lamp("walk",0,d/2+1,2.6)
            lamp("walk",0,-d/2-1,2.6)
    with detail("buildings"):
        for i in range(4):
            with metres(-387.44+i*.05,168.1-i*.05,way,TALL,level): block(0,0,0,5,.7,.5,"b9b4a8")
        a,b=(-387.5,169.2),(-387.82,168.02)
        for t,u in ((0,.4),(.56,1)):
            p,q=[(a[0]+(b[0]-a[0])*v,a[1]+(b[1]-a[1])*v) for v in (t,u)]
            strip([p,q],.012,level,up(1),"bdb8ac")
            strip([p,q],.005,up(1),up(2.5),"c3dade")
            for x,y,_ in along([p,q],.09): rod((x,y,up(1)),(x,y,up(2.6)),.004,white,3)
        # Blue rails along the water, open at the gates.
        for path in ([(-387.8,167.545),(-387.12,167.72)],[(-386.5,167.88),(-385.93,168.09),(-386.33,168.51)],[(-386.86,169.05),(-387.26,169.51),(-387.16,169.8)],
                     [(-387.3,170.25),(-387.18,170.12),(-387.24,169.9)],[(-387.75,170.7),(-388.0,170.96),(-388.7,170.79)],[(-387.87,167.5),(-388.01,166.93),(-387.29,166.18)]):
            railing(path,level,"3f74b5")
        # Lamps on poles with flared caps.
        for x,y in ((-387.88,167.75),(-387.3,167.66),(-386.05,168.06),(-386.45,168.6),(-387.0,169.17),(-387.45,169.6),(-387.27,170.1),(-387.75,170.55),(-388.3,170.68),(-388.0,167.2)):
            with metres(x,y,0,TALL,level):
                rod((0,0,0),(0,0,4.2),.09,"6d7478",4,False)
                taper(0,0,4.2,.3,.3,1.1,1.1,.5,"dfe3e1",6)
                lamp("walk",0,0,4.1)
    # The low awning on the way in from the buses.
    with metres(-388.02,168.72,-.17,TALL,level):
        block(0,0,3.6,13,5,.5,"f1efe6")
        for x in (-5,0,5): rod((x,0,0),(x,0,3.6),.4,"c3beb2",8,False)
        lamp("walk",0,0,3.3)

    # The service building: two storeys of concrete and dark glass under a deep white edge.
    roof=[(-388.12,166.96),(-388.45,165.77),(-387.25,166.07)]
    cx,cy=(sum(p[i] for p in roof)/3 for i in (0,1))
    inner=lambda k:[(cx+(x-cx)*k,cy+(y-cy)*k) for x,y in roof]
    walls,edge=inner(.74),inner(.9)
    prism(walls,0,6.9,"c9c4b8","b4b8b7")
    prism(roof,6.6,8.1,"f3f3ee","b9bcba")
    poly([(x*.001,y*.001,(BANK+6.6*METRE)*.001) for x,y in roof],"d9d8d2")
    windows(walls,1,"2a3d49",.6,3.5,3.4,4,2.4)
    windows(walls,1,None,4,3.5,3.4,3.7,2.3)
    for a,b in zip(edge,edge[1:]+edge[:1]):
        for x,y,_ in along([a,b],.2,False): rod((x,y,BANK),(x,y,BANK+6.6*METRE),.007,"eeeee9",5,False)
    with detail("buildings"):
        for x,y,w in ((-387.95,166.4,3),(-387.75,166.22,2.2),(-388.15,166.15,2.6)):
            with metres(x,y,.3,TALL,BANK+8.1*METRE): block(0,0,0,w,1.8,1.1,"8f9695")
        rod((-388.2,166.1,BANK+8.1*METRE),(-388.2,166.1,BANK+16*METRE),.005,"aab0b1",3)
    shed=[(-388.18,170.57),(-388.05,170.71),(-387.8,170.46),(-387.93,170.33)]
    prism(shed,0,3.9,"edf0ee","d6dad8")
    windows(shed,1,"2d62a8",.35,3,1.7,3.4,2.2)

    # Each float lies along its boats: the gates beside the shelter, then the two layover berths in the basin.
    # Places are measured along the north-east edge of the deck and out from it.
    def spot(out,on): return .72*out-.694*on,.694*out+.72*on
    def gate(place,way,long,ramps,start,side,roofed=None):
        # `start` is where its gangway leaves the deck, in the float's metres.
        with metres(*place,way,DOCK_SCALE,WATER):
            big_float(long,8.6,ramps,(side,))
            if start: truss_ramp((*start[0],WHARF+.2),(*start[1],DOCKED+.15),2.6,"3f74b5",1.35,roof=roofed)
    seaward=math.atan2(.72,-.694)
    gate((-386.72,167.545),math.atan2(-.5,-1.97),29,(-6,6),((8.2,-5.6),(-4,-2)),1)
    gate(spot(-160.77,389.75),seaward,30,(-7,7),((-6,7.4),(5,1.8)),-1)
    gate(spot(-160.38,391.8),seaward,30,(-5,8),((-9,7.6),(3,1.8)),-1)
    gate(spot(-160.76,393.95),seaward+math.radians(6),28,(-6,6),None,-1)
    # The fixed platforms the gangways leave from, and the long footway out to the last float.
    for ring in ([(-387.2,167.73),(-386.95,167.8),(-386.915,167.67),(-387.165,167.605)],[(-386.55,168.77),(-386.33,168.55),(-386.24,168.64),(-386.46,168.86)]):
        deck_on_piles(ring,"cbc6bb",.12)
    a,b=spot(-160.68,392.2),spot(-160.78,393.55)
    with metres(*a,math.atan2(b[1]-a[1],b[0]-a[0]),DOCK_SCALE,WATER):
        long=math.dist(a,b)*36/DOCK_SCALE
        truss_ramp((0,0,WHARF+.4),(long,0,DOCKED+.1),2.2,"dfe4e4")
        for i in range(1,6):
            for k in (-1,1): rod((long*i/6,k*.9,-3),(long*i/6,k*.9,WHARF-.6),.22,"7f8788",5,False)

    # The main lot inside its ring road, the short one beside the shelter, and the yard with four fuel tanks.
    ring=[(-391.75,171.75),(-393.3,171.45),(-394.1,169.55),(-394.05,168.4),(-391.7,165.95),(-391.2,165.65),(-389.0,166.2),(-388.95,166.65),(-388.62,168.2),(-389.1,169.2)]
    rows=[]
    c,s=math.cos(.17),math.sin(.17)
    for i in range(12):
        # Each row runs across the lot, clipped to its outline.
        x,y=-391.4-s*(i*.53-2.9),168.7+c*(i*.53-2.9)
        on=[t*.05 for t in range(-70,71) if all(inside(x+t*.05*c-s*k,y+t*.05*s+c*k,ring) for k in (-.2,.2))]
        if on and on[-1]-on[0]>.8: rows.append(((x+on[0]*c,y+on[0]*s),(x+on[-1]*c,y+on[-1]*s)))
    # No cars: the clients park their own here (lots.md), and the second lot goes without.
    lot(ring,rows,BANK,0)
    flat([(-388.95,170.72),(-388.3,170.45),(-387.65,169.85),(-387.8,169.0),(-388.42,166.75),(-388.55,166.0),(-388.95,166.15),(-388.88,166.65),(-388.52,168.2),(-388.72,168.65),(-388.95,169.45),(-389.15,170.3)],"c9c9c3",.35)
    lot([(-388.85,170.55),(-388.62,170.55),(-387.75,169.65),(-387.85,169.25),(-388.0,169.25),(-389.02,170.3)],[((-388.78,170.38),(-387.98,169.55))],BANK,0)
    for x,y in ((-393.62,166.5),(-393.67,166.12),(-393.73,165.72),(-393.79,165.32)):
        with metres(x,y): taper(0,0,0,8.8,8.8,8.8,8.8,6.1,"dfe3e0",14)
    pitched([(-393.33,165.1),(-392.98,165.04),(-393.03,164.74),(-393.38,164.8)],BANK+4.2*METRE,BANK+5.6*METRE,"gabled","dfe2e0","eff1ef")

    # The marsh south of the lot, with its sloughs, and rock where the basin meets the deck.
    flat([(-394.2,164.5),(-393.0,164.12),(-391.45,163.56),(-388.79,163.46),(-386.44,163.64),(-385.02,164.14),(-384.3,164.18),(-384.2,164.5),(-384.6,165.05),(-385.52,166.24),(-386.4,166.05),
          (-387.2,165.8),(-388.6,165.55),(-390.0,165.2),(-391.4,165.15),(-392.6,164.85)],"9aa56c",.5)
    with detail("buildings"):
        for path in ([(-384.9,164.75),(-385.4,164.9),(-385.7,164.65),(-386.2,164.75),(-386.45,165.15),(-386.9,165.55),(-387.35,165.5),(-387.7,165.1),(-388.1,164.85),(-388.6,164.75),(-389.1,164.5),(-389.7,164.6),(-390.3,164.85),(-391.2,164.75),(-392.0,164.45)],
                     [(-386.9,165.55),(-387.05,165.1),(-387.35,164.7),(-387.2,164.25),(-387.4,163.8)],[(-389.1,164.5),(-389.35,164.15),(-389.2,163.85)]):
            strip(path,.065,BANK+.012,BANK+.019,"6d8a83")
        rng=random.Random(5)
        for _ in range(60):
            x,y=rng.uniform(-392,-385.4),rng.uniform(164.1,165.3)
            with metres(x,y,rng.random()*3): taper(0,0,0,5,3,2,1,rng.uniform(.5,1),rng.choice(["a8a862","8a9a5c","b0a66e"]),5)
    riprap([(-390.45,172.8),(-388.95,170.92)],.14,.1)

    # The footbridge over Sir Francis Drake Boulevard.
    a,b,c,d=(-390.75,171.95),(-390.2,173.5),(-389.62,175.35),(-389.2,176.0)
    over=up(5.6)
    for p,q,h,g in ((a,b,level,over),(b,c,over,over),(c,d,over,BANK+.2)):
        long=math.dist(p,q)
        start=len(verts)
        cross=lambda x,z:[(x*.001,v*.001,(z+w)*.001) for v,w in ((-.045,-.02),(.045,-.02),(.045,.0),(-.045,.0))]
        loft(cross(0,h),cross(long,g),"cfcabd")
        with detail("buildings"):
            for k in (-1,1):
                wire((0,k*.042,h+.04),(long,k*.042,g+.04),.004,"8b9296")
                for i in range(round(long/.12)+1):
                    t=i*.12/long
                    if t<=1: wire((t*long,k*.042,h+(g-h)*t),(t*long,k*.042,h+(g-h)*t+.04),.003,"8b9296")
        turn(start,*p,math.atan2(q[1]-p[1],q[0]-p[0]))
    for x,y in (b,c,((a[0]+b[0])/2,(a[1]+b[1])/2)):
        rod((x,y,BANK),(x,y,over-.02 if (x,y) in (b,c) else (level+over)/2-.02),.022,"c3beb2",8,False)
    with detail("buildings"):
        for x,y,h in ((-388.75,169.05,6),(-388.95,166.0,5),(-389.7,165.75,7),(-390.1,165.62,6),(-390.6,165.45,8),(-391.1,165.35,7),(-392.1,165.9,9),(-392.6,166.5,8),(-393.4,167.4,9),
                      (-394.45,168.9,9),(-394.4,169.7,8),(-393.75,171.5,8),(-389.55,171.35,7),(-389.95,171.85,8),(-390.35,172.3,7),(-390.95,172.9,9),(-389.2,170.95,5),
                      (-385.6,171.3,7),(-385.1,170.75,6),(-386.1,172.2,8),(-387.2,173.1,7),(-388.3,173.6,8),(-384.2,169.4,7),(-383.6,168.7,6)): shade_tree(x,y,h,"6f8a5c" if round(x*10)%3 else "5f7a52")

@detail("blocks")
def golden_gate_landings():
    larkspur()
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
        if any(inside(u*.001,v*.001,ring) for u,v in OWN_BUILDINGS): continue
        length = sum(math.dist(a,b) for a,b in zip(ring,ring[1:]+ring[:1]))
        size = abs(sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(ring,ring[1:]+ring[:1])))/2
        # A round footprint without a height is a storage tank.
        tank = not height and len(ring) >= 7 and size*4*math.pi > .9*length**2
        # Beside the shuttle's docks and Alameda's terminals a low building is as low as it is.
        close = beside_shuttle(x,y) or beside_alameda(x,y)
        h = max(5 if close else 12,height or (15 if tank else 6.4 if beside_alameda(x,y) else 12))*METRE*.001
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
            if beside_shuttle(x,y) and y < -.3: wall = ("43566e","f5f3ef","808b96")[pick//7%3]
        # The homes behind Harbor Bay's terminal.
        house = beside_alameda(x,y) and y < -.45 and size < 6e-7 and not pieces
        if house: wall,roof = ("e9e6de","dcd6ca","e4e2dd")[pick%3]+mark,("8d8b88","7f7e7d","9a958e")[pick//3%3]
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
                elif house:
                    poly([(u,v,high) for u,v in outline],cover)
                    gable(outline,high,2.4*METRE*.001,cover,side)
                else: poly([(u,v,high) for u,v in outline],cover)
                # A few of the tallest have a band of light around the top after dark.
                band = high-(.00016 if not pieces and not shape and h >= 115*METRE*.001 and round(x*1e5)%7 == 0 else 0)
                for (a,b),(u,v) in zip(outline[-1:]+outline,outline):
                    poly([(a,b,low),(u,v,low),(u,v,band),(a,b,band)],side)
                    if band < high: poly([(a,b,band),(u,v,band),(u,v,high),(a,b,high)],CROWN)
        if close and not pieces and not tank and size < 3e-6:
            storeys = max(1,round(h*1000/METRE/3.3))
            with detail("buildings"):
                windows([(u*1000,v*1000) for u,v in ring],storeys,
                        first=1.1,storey=h*1000/METRE/storeys,wide=2.2,gap=4.6,tall=1.6,foot=z*1000)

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
    def own(x,y): return any(a < x*1000 < c and b < y*1000 < d for a,b,c,d in OWN_FLOATS)
    for pier in data["piers"]:
        if all(own(*p) for ring in pier["sides"] for p in ring): continue
        size = sum(abs((b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]))/2 for a,b,c in pier["top"])
        with detail(None if size > 5e-6 else "blocks"):
            solid(pier,.00131,.00144,"d8cdb8","a39a88")
        with detail("blocks"):
            for ring in pier["sides"]: piles(ring)
    with detail("blocks"):
        for dock in data["floats"]:
            if all(own(*p) for ring in dock["sides"] for p in ring): continue
            near = beside_shuttle(*dock["sides"][0][0])
            solid(dock,.00119,.00123 if near else .00127,"dfcba6","a39a88")
        for x,y,angle,size,mast in data["boats"]:
            if not own(x,y): (yacht if beside_shuttle(x,y) else boat)(x*1000,y*1000,angle,size*1000,mast)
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

@detail("buildings")
def yacht(x,y,angle,length,mast):
    # A boat seen from close by: a flared hull, a cockpit and a cabin with a dark band of glass.
    start=len(verts)
    k=length/10
    plan=[(-5,-1.45),(-2,-1.65),(1.5,-1.5),(3.8,-.75),(5,0),(3.8,.75),(1.5,1.5),(-2,1.65),(-5,1.45)]
    ring=lambda s,z,rise=0:[(u*k*s*.001,v*k*s*.001,(WATER+z*k+max(0,u)*rise*k)*.001) for u,v in plan]
    low,rail=ring(.86,-.1),ring(1,1,.09)
    paint=(white,"e9edf0","2f4d6b","f3efe2")[round(x*37+y*53)%4]
    loft(low,rail,paint)
    poly(ring(.9,1.03,.09),"d9cbaa")
    z=WATER+k*1.05
    if mast:
        taper(.6*k,0,z,4.4*k,1.9*k,3.4*k,1.3*k,.7*k,white)
        rod((1.1*k,0,z),(1.1*k,0,z+length*1.2),.055*k,"dfe4e6",4,False)
        rod((1.1*k,0,z+1.5*k),(-3.4*k,0,z+1.4*k),.16*k,"33597e",5)
        wire((5*k,0,z+.4*k),(1.1*k,0,z+length*1.17),.018*k,"b9c2c6")
        wire((-5*k,0,z),(1.1*k,0,z+length*1.17),.018*k,"b9c2c6")
    else:
        taper(.4*k,0,z,5.4*k,2.5*k,4.6*k,2.2*k,.75*k,white)
        taper(-.1*k,0,z+.75*k,4*k,2.1*k,3*k,1.8*k,.7*k,"2c4354")
        taper(-.4*k,0,z+1.45*k,3.7*k,2.1*k,3.6*k,2*k,.14*k,white)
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
