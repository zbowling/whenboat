"""Blender batch export. Blender +Y is north, +Z up. Boat length is one unit."""
import json
import math
import sys
from contextlib import contextmanager
from pathlib import Path

import bpy
from mathutils import Vector

land, output = map(Path, sys.argv[sys.argv.index("--") + 1:])
output.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
verts, layers = [], {}
layer = None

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

def loft(a, b, color):
    poly(a[::-1], color)
    poly(b, color)
    for i in range(len(a)):
        poly([a[i-1], a[i], b[i], b[i-1]], color)

def box(x,y,z,w,d,h,color):
    def ring(alt):
        return [(x+i*w/2,y+j*d/2,alt) for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    loft(ring(z-h/2),ring(z+h/2),color)

def post(a,b,r,c,n=8):
    axis=(Vector(b)-Vector(a)).normalized()
    x=axis.orthogonal().normalized()*r
    y=axis.cross(x)
    points=[x*math.cos(i*math.tau/n)+y*math.sin(i*math.tau/n) for i in range(n)]
    loft([Vector(a)+v for v in points],[Vector(b)+v for v in points],c)

def part(name, polygons):
    points, faces = [], []
    for indices, _ in polygons:
        start = len(points)
        points.extend(verts[i] for i in indices)
        faces.append(tuple(range(start, len(points))))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    rgb = mesh.color_attributes.new(name="Color",type="BYTE_COLOR",domain="CORNER")
    for face, (_, color) in zip(mesh.polygons, polygons):
        rgba = [b/255 for b in bytes.fromhex(color)] + [1]
        for i in face.loop_indices:
            rgb.data[i].color_srgb = rgba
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

def export(name):
    objects = [part(key or name, polygons) for key, polygons in layers.items()]
    bpy.ops.export_scene.gltf(filepath=str(output/(name+".glb")),export_format="GLB",
                              use_selection=True,export_vertex_color="MATERIAL")
    for obj in objects:
        print(obj.name, len(obj.data.loop_triangles), "triangles")
        obj.select_set(False)
    verts.clear()
    layers.clear()

def shuttle():
    for s in (-1,1):
        x=s*.124
        post((x,-.47,.015),(x,.47,.015),.045,rubber,12)
        box(x,-.478,.051,.04,.044,.087,navy)
        box(x,-.478,.088,.042,.045,.019,metal)
        box(s*.166,0,.108,.011,.94,.088,gold)
        box(s*.173,0,.077,.008,.96,.014,rubber)
        for i in range(7):
            box(s*.162,-.45+i*.15,.195,.01,.01,.156,gold)
        for z in [.165,.188]:
            box(s*.164,0,z,.009,.91,.007,gold)
        for i in range(4):
            box(s*.176,-.41+i*.27,.096,.012,.022,.104,rubber)
        box(s*.115,-.09,.119,.054,.55,.022,navy)
        box(s*.137,-.09,.14,.012,.55,.059,blue)
        box(s*.082,.367,.197,.009,.165,.112,gold)
        box(s*.087,.368,.216,.005,.134,.057,glass)
    box(0,0,.066,.34,.95,.02,metal)
    box(0,.374,.147,.17,.145,.15,gold)
    box(0,.45,.213,.169,.01,.065,glass)
    box(0,.453,.182,.01,.014,.14,white)
    box(0,0,.273,.357,.97,.021,gold)
    box(0,-.035,.285,.293,.739,.005,"ffcf49")
    box(0,-.13,.304,.112,.128,.035,white)
    post((0,.35,.28),(0,.35,.368),.004,metal)
    box(0,.35,.375,.028,.023,.014,white)
    export("woodstock")

def catamaran(name, width, cabin, upper, accent):
    w=width/2
    for s in (-1,1):
        def hull(z,b):
            return [(s*w*.73+i*w*.265*b,y,z) for i,y in
                    [(-1,-.49),(1,-.49),(1,.29),(.42,.46),(0,.5),(-.65,.403),(-1,.27)]]
        loft(hull(-.018,.76),hull(.05,1),navy)
        loft(hull(.05,1),hull(.058,1),accent)
        loft(hull(.058,1),hull(.075,1),white)
        box(s*w*.96,-.075,.069,.012,.82,.011,rubber)
        for y in [-.44,-.305,.28]:
            box(s*w*.985,y,.063,.009,.025,.045,navy)
        for j in range(5):
            box(s*w*.88,-.455+j*.04,.171,.004,.004,.037,metal)
        box(s*w*.88,-.374,.19,.005,.171,.005,white)
    box(0,-.061,.063,width*.94,.848,.033,white)
    for level,(front,back,half) in enumerate([(cabin,-.39,w*.91),(upper,-.229,w*.84),(.226,.04,w*.55)]):
        z=.079+.075*level
        def rim(alt,t):
            return [(i*half*t,y,alt) for i,y in [(-1,back),(1,back),(1,front-.045),(.65,front),(-.65,front),(-1,front-.045)]]
        loft(rim(z,1),rim(z+.026,1),white)
        loft(rim(z+.026,1),rim(z+.061,.97),glass)
        loft(rim(z+.061,.97),rim(z+.073,1.045),white)
        loft(rim(z+.073,1.045),rim(z+.076,1.045),accent)
        for s in (-1,1):
            for i in range(1,max(2,int((front-back)/.054))):
                box(s*half*.987,back+.05*i,z+.044,.005,.006,.036,white)
            box(s*half*.28,front,z+.043,.006,.004,.036,white)
            if level==1:
                box(s*w*.67,-.194,.247,.044,.062,.046,navy)
                box(s*w*.67,-.194,.269,.045,.063,.009,accent)
    post((0,.101,.301),(0,.101,.401),.005,metal)
    box(0,.101,.362,.102,.012,.008,white)
    box(0,.101,.404,.052,.014,.01,white)
    for x in (-.04,.04):
        post((x,.101,.368),(x,.101,.389),.009,white)
    # The stripe rises towards the bow. The two sides have opposite winding.
    for s in (-1,1):
        def stripe(points, color, offset):
            side=[(s*(w+offset), y, z) for y,z in points]
            poly(side if s==1 else side[::-1],color)
        stripe([(-.47,.013),(.29,.014),(.29,.079),(-.47,.076)],white,.0005)
        stripe([(-.46,.014),(.29,.014),(.29,.086),(.18,.111),(-.07,.045)],"133dba",.001)
        stripe([(-.33,.018),(.03,.028),(.23,.096),(.14,.109)],"00bad6",.0015)
        stripe([(-.43,.018),(-.23,.023),(.19,.114),(.122,.127),(-.125,.047)],"82cb38",.002)
        if name in ("gemini","breeze"):
            box(s*w*.66,-.174,.275,.041,.076,.074,blue)
        if name in ("hydrus","pyxis","intintoli"):
            a=[(s*w*.78,.22,.241),(s*w*.78,.345,.136),(s*w*.78,.283,.127)]
            poly(a if s<0 else a[::-1],white)
    if name in ("hydrus","pyxis","intintoli"):
        poly([(-w*.78,.345,.136),(w*.78,.345,.136),(w*.78,.22,.241),(-w*.78,.22,.241)],white)
    profile={"dorado":.68,"hydrus":.91,"pyxis":.86,"gemini":.87,"intintoli":.97,"peralta":.9,"breeze":1.0}
    verts[:] = [(x,y,z*profile.get(name,.83)) for x,y,z in verts]
    export(name)

# Local landmark dimensions are in millimetres on the tabletop. The anchor
# positions follow the map. Taller silhouettes keep their shape at arm's length.
def block(x,y,z,w,d,h,c):
    box(x*.001,y*.001,(z+h/2)*.001,w*.001,d*.001,h*.001,c)

def rod(a,b,r,c,n=6):
    post(Vector(a)*.001,Vector(b)*.001,r*.001,c,n)

def turn(start,x,y,angle):
    cs,sn=math.cos(angle),math.sin(angle)
    for i in range(start,len(verts)):
        u,v,h=verts[i]
        verts[i]=(x*.001+u*cs-v*sn,y*.001+u*sn+v*cs,h)

def taper(x,y,z,w,d,topw,topd,h,c,n=4):
    def ring(alt,a,b):
        half=math.pi/n
        return [((x+a*.5*math.cos(i*2*half+half)/math.cos(half))*.001,
                 (y+b*.5*math.sin(i*2*half+half)/math.cos(half))*.001,alt*.001) for i in range(n)]
    loft(ring(z,w,d),ring(z+h,topw,topd),c)

steel,ice,slate,concrete="7795a8","e4f3f7","405e76","bbcbd0"
terra,teal,cream,ochre="cd6244","26858c","fff0cf","edaa59"
leaf,pine="599c65","307f67"

def road(a,b,width=3.1):
    x,y,z=a
    u,v,h=b
    # Join adjacent deck sections with a slight overlap at each bend.
    start=len(verts)
    length=math.hypot(x-u,y-v)
    def cross(t,e):
        return [(t*.001,s*.001,(e+dz)*.001) for s,dz in
                [(-width/2,-.65),(width/2,-.65),(width/2,0),(-width/2,0)]]
    loft(cross(-.12,z),cross(length+.12,h),slate)
    for k in (-1,1):
        rod((0,k*width/2,z),(length,k*width/2,h),.135,ice,4)
    rod((0,0,z),(length,0,h),.065,cream,4)
    turn(start,x,y,math.atan2(v-y,u-x))

def suspension(a,b,gate=False):
    x,y=a
    dx,dy=b[0]-x,b[1]-y
    length=math.hypot(dx,dy)
    start=len(verts)
    c="d8492d" if gate else steel
    wire="e7542f" if gate else "c9dfe9"
    top=23 if gate else 16
    z=6.8 if gate else 6
    w=2.05 if gate else 1.8
    road((0,0,z),(length,0,z),w*2)
    if not gate:
        block(length/2,0,z-1.8,length,2*w,.43,steel)
        for i in range(36):
            for k in (-1,1):
                rod((i*length/36,k*w,z-1.45),((i+.5)*length/36,k*w,z-.52),.083,ice,4)
                rod(((i+.5)*length/36,k*w,z-.52),((i+1)*length/36,k*w,z-1.45),.083,ice,4)
    spans=1 if gate else 2
    for j in range(spans):
        seg=length/spans
        l=j*seg
        towers=[l+seg*t for t in (.225,.775)]
        for t in towers:
            block(t,0,0,2.4,2*w+1.65,1.75,concrete)
            block(t,0,1.75,1.65,2*w+1.2,1,c)
            for k in (-1,1):
                taper(t,k*w,2.6,1.35,1.11,.79,.72,top-2.6,c)
                block(t,k*w,top-.32,.93,.84,.54,c)
                block(t,k*w,top+.22,.36,.36,.29,cream)
            for f in (.05,.36,.67,.94):
                block(t,0,z+(top-z)*f,.74,2*w,.54,c)
            if not gate:
                for f in (0,.33,.66):
                    low=z+(top-z)*f
                    for k in (-1,1):
                        rod((t,k*w,low),(t,-k*w,low+.32*(top-z)),.105,c,4)
        for k in (-1,1):
            def cable(t):
                # The parabolic main cable and its two backstays meet at the towers.
                if t < .225: rise=t/.225
                elif t > .775: rise=(1-t)/.225
                else: rise=((t-.5)/.275)**2
                return (l+seg*t,k*w,z+.85+(top-z-1)*rise)
            for ta,tb,n in [(0,.225,4),(.225,.775,16),(.775,1,4)]:
                for i in range(n):
                    p=cable(ta+(tb-ta)*i/n)
                    q=cable(ta+(tb-ta)*(i+1)/n)
                    rod(p,q,.165 if gate else .128,wire,5)
                    if i%2==1: rod((p[0],p[1],z),p,.069,wire,4)
    for i in range(spans+1):
        t=i*length/spans
        taper(t,0,0,2.8,2*w+1.6,2,2*w+.4,z+.9,concrete)
    turn(start,x,y,math.atan2(dy,dx))

def ridge(points):
    # Each cross section shares its shoulders with the next slope.
    sections=[]
    for i,(x,y,w,h) in enumerate(points):
        p,q=points[max(0,i-1)],points[min(i+1,len(points)-1)]
        a=math.atan2(q[1]-p[1],q[0]-p[0])
        def point(t,r):
            return ((x-math.sin(a)*t*w)*.001,(y+math.cos(a)*t*w)*.001,(1.49+h*r)*.001)
        sections.append([point(-1,0),point(-.51,.64),point(.12*(-1)**i,1),
                         point(.53,.63),point(1,0)])
    for i,(p,q) in enumerate(zip(sections,sections[1:])):
        for k,c in enumerate(["89c398","a7cf90","9fcb89","80b994"]):
            poly([p[k],q[k],q[k+1]],c)
            poly([p[k],q[k+1],p[k+1]],c)

def hills():
    # A handful of ridgelines leave the shore and its place names clear.
    ridge([(-324,-176,3,0),(-339,-172,18,9),(-351,-161,21,6),(-370,-143,29,12),
           (-394,-125,35,8),(-418,-106,39,16),(-439,-87,32,10),(-469,-64,32,17),
           (-475,-43,29,9),(-473,-25,24,13),(-459,-4,4,0)])
    ridge([(-307,-268,2,0),(-297,-276,10,4),(-282,-282,13,6),(-263,-284,3,0)])
    ridge([(-273,-368,2,0),(-253,-391,19,8),(-235,-403,19,13),(-242,-427,16,10),(-231,-446,3,0)])
    ridge([(-252,-551,3,0),(-216,-560,34,10),(-188,-573,38,16),(-161,-602,30,11),(-162,-632,4,0)])
    ridge([(207,24,2,0),(244,3,19,7),(263,-12,23,11),(293,-51,28,9),(311,-90,35,15),
           (350,-143,38,12),(373,-178,41,18),(408,-210,44,9),(437,-259,41,16),
           (453,-280,36,13),(475,-311,33,17),(491,-346,30,9),(506,-392,3,0)])

def bridges():
    for i in range(8):
        tree(-308+i*2.31,-262+2*math.sin(i),3.7+i%3)
    for i in range(5):
        tree(-337+i*2.22,-189,3.6+i%2)
    house(-306,-253,4.25,2.49,1.9,cream,terra)
    block(-311,-248,1.52,4.86,3.52,2.1,"ae624d")
    road((-308,-258,1.8),(-311,-248,6.8),4.1)
    suspension((-311,-248),(-316.4,-188),True)
    road((-316.4,-188,6.8),(-320,-172,1.8),4.1)
    # West span to Yerba Buena Island. The eastern skyway curves into Oakland.
    road((-109,-330,1.8),(-94,-315,6),3.6)
    suspension((-94,-315),(-41,-252))
    road((-41,-252,6),(-37,-247,2.05),3.6)
    road((-37,-247,2.05),(-31,-241,6),3.6)
    a=(-31,-241,6)
    path=[a,(-26,-236,6),(-10,-223,5.6),(-5,-220.6,5.4),(0,-219.1,5.1),
          (8,-217.5,4.85),(20,-215.6,4.4),(32,-213.6,4.1),(44,-211.6,3.8),(54,-210,3.35),(61,-209,1.8)]
    for i,(p,q) in enumerate(zip(path,path[1:])):
        road(p,q,4.2)
        if i>=2:
            block(p[0],p[1],0,1.15,2.35,p[2]-.55,concrete)
            block(p[0],p[1],p[2]-1.3,1.5,4,.72,ice)
    # The east span has one split white tower and asymmetric cable runs.
    x,y=-24,-234.35
    block(x,y,0,4,4,2.25,concrete)
    for k in (-1,1):
        rod((x+k*1.45,y-k*1.7,1.95),(x+k*.21,y-k*.24,18.8),.5,ice)
    for end in (a,path[2]):
        for k in (-1,1):
            last=(x,y,18.65)
            for i in range(1,10):
                t=i/9
                p=(x+(end[0]-x)*t+k*1.31*t,y+(end[1]-y)*t-k*1.6*t,6.25+12.4*(1-t)**1.72)
                rod(last,p,.131,ice,5)
                if i%2:rod(p,(p[0],p[1],5.95),.071,ice,4)
                last=p

@detail("trees")
def tree(x,y,h=2.8):
    taper(x+.2,y+.12,1.51,h*.59,h*.46,h*.59,h*.46,.045,"7ebc93",8)
    rod((x,y,1.5),(x,y,1.5+h*.7),.16,"86694c")
    taper(x,y,1.5+h*.35,h*.58,h*.58,h*.45,h*.45,h*.41,pine,7)
    taper(x,y,1.5+h*.76,h*.45,h*.45,.25,.25,h*.32,leaf,7)

@detail("buildings")
def house(x,y,w,d,h,base,roof):
    block(x,y,1.5,w,d,h,base)
    block(x,y,1.5+h,w+.17,d+.17,.29,roof)
    block(x-w*.19,y+d*.16,h+1.79,w*.32,d*.34,.43,cream)
    for side in (-1,1):
        block(x+side*w*.5,y,1.5+h*.47,.052,d*.64,h*.27,slate)
        block(x,y+side*d*.5,1.5+h*.47,w*.71,.052,h*.27,slate)

@detail("blocks")
def city_block(x,y,w,d,h,col):
    block(x,y,1.5,w,d,h,col)
    floors=max(1,int(h/2.25))
    for i in range(floors):
        block(x,y,1.85+h*i/floors,w+.09,d+.09,.33,ice)
    block(x,y,1.5+h,w+.18,d+.18,.55,ice)
    block(x,y,2.05+h,w*.62,d*.63,.84,steel)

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
        rod(clock(0,1.05,7.43),clock(.32,1.05,7.64),.065,navy)
        rod(clock(0,1.05,7.43),clock(-.18,1.05,7.85),.065,navy)
    for z in [5.83,8.58,10.44]:block(0,0,z,2.28,2.28,.34,cream)
    block(0,0,8.9,1.55,1.55,1.54,glass)
    for u in (-.82,.82):
        for v in (-.82,.82):block(u,v,8.9,.29,.29,1.55,cream)
    taper(0,0,10.78,2,2,.23,.23,2.1,teal)
    rod((0,0,12.8),(0,0,14.16),.085,ochre)
    for off in (-6,-3,3,6):
        block(off,2.88,1.36,.8,2.7,.39,concrete)
        block(off,4.1,1.35,1.67,.67,.45,cream)
    turn(start,-109.2,-294.8,-.89)

@detail("buildings")
def lane(a,b,w=1.2,paint="d6d3bf"):
    start=len(verts)
    dx,dy=b[0]-a[0],b[1]-a[1]
    length=math.hypot(dx,dy)
    block(length/2,0,1.51,length,w,.06,paint)
    turn(start,*a,math.atan2(dy,dx))

def neighborhood(x,y,n,seed):
    for i in range(n):
        v=(seed+i*7)%11
        house(x+i*4.45,y,3.45,3.07,1.8+(v%4)*.48,
              [cream,"ca8969","d8b57e","92b3b6"][v%4],
              [terra,steel,"e9dbbe",teal][v%4])
        if v%3==0:tree(x+i*4.45+2.1,y-1.32,1.84)

def ballpark():
    # Oracle Park opens onto McCovey Cove. Stepped stands curve around home plate.
    start=len(verts)
    taper(0,0,1.51,13.83,12.3,13.83,12.3,.41,terra,24)
    taper(0,0,1.92,12.59,11.27,12.59,11.27,.11,"70b854",24)
    for i in range(15):
        a=math.radians(73+i*13.5)
        j=len(verts)
        block(6.5,0,1.63,1.47,1.67,2.43,"b85d3f")
        for k in range(3):
            block(4.94+k*.63,0,2.04,.69,1.26+k*.14,.55+k*.64,slate if k!=1 else steel)
        block(6.94,0,4.06,.63,1.76,.21,cream)
        turn(j,0,0,a)
    # Infield, bases and two banks of lights.
    for w,z,c in [(3.6,2.05,"e09a62"),(2.41,2.12,"76b753")]:
        j=len(verts)
        block(0,0,z,w,w,.07,c)
        turn(j,-1.56,0,math.pi/4)
    for x,y in [(-3.72,0),(-1.56,2.16),(.6,0),(-1.56,-2.16)]:
        block(x,y,2.14,.45,.45,.13,white)
    for y in (-4.6,4.6):
        rod((-4.4,y,3),(-4.4,y,6.52),.116,slate)
        block(-4.4,y,6.32,.4,2.28,.83,white)
    block(4.98,2.61,2,.55,4.42,2.89,navy)
    block(4.67,2.61,2.51,.11,3.98,1.91,"419790")
    turn(start,-100.35,-342.97,.25)
    # The two event landings sit on opposite sides of the cove.
    for x,y in [(-93.5,-344.5),(-91.7,-355.2)]:
        block(x+2.22,y,1.35,5,.84,.29,cream)
        block(x+4.24,y,1.31,1.26,3.21,.41,slate)
        for k in (-1,1):block(x+4.24,y+1.41*k,1.72,.29,.29,.56,white)
    road((-109,-354,2.32),(-103,-360,2.32),1.37)
    for i in range(5):tree(-101+i*1.72,-357+i*.77,2.36)
    # A low silver oval at Mission Bay.
    taper(-93,-378,1.5,11,9,12.8,10.7,2.71,steel,24)
    taper(-93,-378,4.21,12.8,10.7,11.4,9.65,1.52,ice,24)
    taper(-93,-378,5.73,10.1,8.44,9.1,7.56,.49,white,24)

def oyster_point():
    # Two basins with a clear slot for the covered ferry gangway.
    for x in [-75,-72.2,-62.9,-60.1]:
        y=-702 if x<-70 else -703.6
        block(x,y+3.32,1.25,.44,7.42,.24,cream)
        for i in range(4):
            block(x,y+1.69+1.58*i,1.28,2.22,.26,.24,"e6c08b")
    for x in (-72.6,-61):
        block(x,-693.67,0,6.6,.46,1.16,steel)
        block(x,-693.67,1.16,6.6,.46,.09,ice)
    block(-66.48,-699.34,1.3,1.31,7.23,.25,cream)
    for i in range(6):
        for k in (-1,1):
            block(-66.48+k*.51,-702+i*1.03,1.55,.11,.12,1.13,steel)
    taper(-66.48,-699.41,2.68,1.57,5.97,.26,5.73,.48,ice)
    block(-66.48,-695.52,1.05,3.3,1.34,.56,slate)
    lane((-80,-704.6),(-62,-705.2),1.1)
    for i in range(5):tree(-71+i*2,-706.4,2.22)
    for x,y,h in [(-91,-703,6),(-85,-707,4),(-78,-714,7)]:
        city_block(x,y,5.67,4.58,h,"80a7b8")

def san_francisco():
    ballpark()
    oyster_point()
    lane((-155,-333),(-109,-295),2.85)
    lane((-142,-331),(-108,-331),2.7,slate)
    lane((-109,-331),(-103,-325),2.7,slate)
    for y in (-314,-296):
        lane((-155,y),(-119 if y>-296 else -111,y),1.3)
    for x in (-140,-115):
        lane((x,-330),(x,-278 if x<-120 else -293))
    for y,n in [(-309,4),(-301,4)]:
        neighborhood(-166,y,n,-y)
    neighborhood(-139,-337,4,4)
    for i in range(8):tree(-144+i*3,-326.8,2.2)
    for i in range(6):tree(-152,-303+i*3.35,2.1)
    # Piers along the Embarcadero.
    for i in range(4):
        start=len(verts)
        block(0,0,1.53,5.1,1.4,.39,"d0bd97")
        block(-.3,0,1.92,3.91,1.12,.95,"e7c894")
        taper(-.3,0,2.87,4.15,1.24,3.9,.08,.55,teal)
        turn(start,-114.7-i*2.33,-281.55+i*2.44,.47)

    # A tree-lined walk and a small green plaza set the clock tower apart.
    lane((-123,-279),(-101,-306),1.65,"f3e0bb")
    block(-114,-285,1.51,4.6,5.2,.07,"8bc87f")
    for i in range(6):
        tree(-111+i*1.42,-297-i*1.83,2.12)
    for i in range(3):
        start=len(verts)
        block(0,0,1.42,5.9,.68,.26,"e9cb9c")
        block(2.68,0,1.44,.72,1.86,.26,white)
        turn(start,-101.8+1.82*i,-300.5-2.5*i,.62)
    # Market Street steps down from the financial district to the water.
    for i,(x,y,h) in enumerate([
        (-134,-311,9),(-142,-298,10),(-125,-301,11),
        (-144,-287,10),
        (-146,-306,14),(-129,-320,10),
        (-109,-318,6),(-124,-278,5)]):
        city_block(x,y,4.4+i%3,4.6+i%2,h,["779db4","a5c2cb","7394aa","dbb991"][i%4])
    # Transamerica Pyramid with two projecting elevator wings and a bright spire.
    x,y=-131.4,-285
    taper(x,y,1.5,9.7,9.7,.22,.22,32.5,"fffcf0")
    for k in (-1,1):
        block(x+k*2.17,y,13.7,1.35,2.25,10.1,"e8e5d9")
        block(x+k*2.17,y,22.8,1.42,2.28,.48,white)
    for i in range(10):
        w=9.7-(2.6+i*1.64)*9.48/32.5
        block(x,y,4.1+i*1.64,w+.03,w+.03,.21,"91abb7")
    rod((x,y,32.9),(x,y,35.4),.16,white)
    # Salesforce Tower: a rounded taper, pearl fins and a pale lantern.
    x,y=-120.5,-309
    def diameter(t):return 8.9-1.4*t-2.55*t**4
    for i in range(20):
        w,d=diameter(i/20),diameter((i+1)/20)
        z=1.5+i*1.94
        taper(x,y,z,w,w,d,d,1.94,"619aba" if i<17 else "b2deea",16)
        taper(x,y,z+1.58,d+.18,d+.18,d+.15,d+.15,.36,ice,16)
    taper(x,y,40.3,5,5,4.63,4.63,.65,ice,16)
    # Telegraph Hill and Coit Tower.
    for i in range(9):
        t=i*math.tau/9
        tree(-143+4.1*math.cos(t),-270+3.5*math.sin(t))
    taper(-143,-270,1.5,3.33,3.33,2.73,2.73,9.8,cream,10)
    taper(-143,-270,11.3,3.4,3.4,3.5,3.5,.85,white,10)
    for i in range(8):tree(-117-i*1.65,-284+i*1.72,2.2)
    ferry_building()
    # The lighthouse and cellhouse on Alcatraz.
    house(-178.7,-195.8,6.9,2.8,2.2,cream,terra)
    taper(-175.3,-198,1.5,1.65,1.65,.9,.9,5,cream,8)
    rod((-175.3,-198,6.5),(-175.3,-198,7.5),.65,slate)

def crane(x,y):
    # A pair of A-frames straddles each container lane.
    paint="e58a51"
    for k in (-1,1):
        for v in (-1,1):
            rod((x+1.4*k,y+2*v,1.5),(x+1.4*k,y+.74*v,8),.195,paint)
            rod((x+1.4*k,y+.74*v,8),(x+1.4*k,y,11.65),.125,ice)
        rod((x+1.4*k,y-5.5,8),(x+1.4*k,y+4.4,8),.23,paint)
        rod((x+1.4*k,y-5.5,8),(x+1.4*k,y,11.65),.077,cream)
        rod((x+1.4*k,y+4.4,8),(x+1.4*k,y,11.65),.077,cream)
    for z in [7.9,11.65]:
        rod((x-1.4,y,z),(x+1.4,y,z),.21,paint)
    block(x,y+2.9,8.15,2.5,1.8,1.2,cream)
    block(x,y-3.28,7.55,2.66,1,.55,navy)
    rod((x,y-3.28,7.55),(x,y-3.28,5.44),.07,slate)
    block(x,y-3.28,5.25,1.85,.66,.29,gold)

def pier(x,y,side):
    block(x,y,1.53,4.25,1.78,.23,"e1c595")
    block(x,y,1.76,3.6,1.26,.86,glass)
    taper(x,y,2.62,4,1.58,3.6,.12,.63,teal)
    for k in (-1,1):
        block(x+1.4*k,y+.79*side,1.76,.14,.14,.98,white)
    block(x,y+1.95*side,1.45,.73,2.5,.27,cream)
    block(x,y+3.15*side,1.43,3.5,.56,.33,slate)
    for i in (-1,1):block(x+i*1.57,y+3.15*side,1.75,.21,.24,.28,gold)

def alameda_point():
    # Low hangars, the waterfront park and the museum carrier at Pier 3.
    for i in range(3):
        x=131.5+i*5.56
        block(x,-341,1.51,4.97,8,2.21,"dbc7a6")
        block(x,-345,1.63,4.7,.13,1.91,slate)
        taper(x,-341,3.72,5.25,8.34,1.7,8.34,.86,[steel,terra,concrete][i])
    lane((128,-334),(150,-334),1.42)
    lane((128,-352),(148,-352),1.26)
    block(127.6,-343,1.51,2.55,9.9,.09,"8bc87f")
    for i in range(4):
        tree(128.04,-340-i*2.21,2.39)
    block(128,-358,1.51,10.6,6.8,.06,"8bc87f")
    for i in range(4):
        tree(125+2.25*i,-355.6,2.56)
    start=len(verts)
    block(-.7,-3.2,0,20,1.48,1.56,"cebfa4")
    def deck(z,width,length):
        return [(u*.001*length,v*.001*width,z*.001) for u,v in
                [(-.98,-.66),(-.89,-1),(.69,-1),(.98,-.61),(1,.49),
                 (.61,.96),(-.19,1.2),(-.64,.96),(-.97,.7)]]
    loft(deck(0,1.28,6.55),deck(1.9,1.81,7.61),steel)
    loft(deck(1.9,2.07,7.94),deck(2.23,2.07,7.94),slate)
    for i in range(8):
        block(-6.2+1.78*i,.34,2.23,1.12,.11,.05,cream)
    block(-.74,-1.42,2.23,3.15,1.02,1.3,concrete)
    block(-.25,-1.42,3.53,1.75,1.16,.37,glass)
    block(-.25,-1.42,3.9,1.84,1.24,.18,ice)
    rod((-.7,-1.4,4),(-.7,-1.4,5.49),.095,slate)
    block(-.7,-1.4,5.34,.28,1.09,.43,steel)
    for x in (-5.4,-3.15,3.47):
        block(x,1.1,2.29,.34,1.48,.16,ice)
        block(x,1.1,2.39,1.62,.32,.22,white)
        block(x-.64,1.1,2.61,.31,.13,.32,terra)
    turn(start,114,-361.52,math.pi-.038)

def harbor_bay():
    # A short blue covered ramp and float beside the shoreline path.
    start=len(verts)
    lane((-12,1.6),(12,1.6),.83,"f5d9a9")
    for u in [-9,-7,-4,4,8]:
        tree(u,2.43,2.46 if u%2 else 1.97)
    with detail("buildings"):
        for i in range(4):
            x=-6+4*i
            block(x,6,1.5,3.15,2.72,1.64,cream)
            taper(x,6,3.14,3.44,3,3.18,.18,1.07,[terra,steel][i%2])
    block(0,.57,1.5,3.64,1.23,.28,concrete)
    block(0,-1.71,1.23,1.22,3.92,.32,ice)
    for k in [-1,1]:
        for j in range(4):
            block(k*.51,-.26-j*1.09,1.55,.1,.1,.87,white)
        block(k*.51,-1.9,1.91,.09,3.48,.11,slate)
    taper(0,-1.9,2.42,1.37,3.79,.14,3.67,.33,"4983bb")
    block(0,-5.07,1.01,1.51,3.32,.38,slate)
    block(0,-5.07,1.39,1.37,3.28,.12,concrete)
    for x in (-.68,.68):
        for y in (-3.76,-6.39):
            rod((x,y,0),(x,y,2.12),.115,slate)
            rod((x,y,2.12),(x,y,2.28),.13,white)
    turn(start,227.4,-473.65,-.938)

@detail("buildings")
def alameda_roads():
    # Main curves away from the ferry. Webster splits at the two tube mouths.
    paths = [
        [(126,-310),(136,-310.45),(139.3,-312.6),(142.5,-319),(142.8,-333.7)],
        [(178.6,-365),(179,-329),(177,-321.1)],
        [(177,-321.1),(175.1,-317.6),(175.5,-314.5)],
        [(177,-321.1),(179,-317.6),(179.5,-314.5)],
        [(187.2,-289.4),(190.5,-283.7),(193.3,-279)],
        [(191.3,-290.3),(190.5,-283.7)],
    ]
    for path in paths:
        for p,q in zip(path,path[1:]):
            lane(p,q,1.77,"ded4b5")
    for x,y,angle in [(175.5,-314.5,.02),(179.5,-314.5,.02),
                      (187.2,-289.4,math.pi-.42),(191.3,-290.3,math.pi-.42)]:
        start=len(verts)
        # Stone arch, recessed opening and a short shadow across the ramp.
        block(0,0,1.52,3.04,1.99,1.49,"e6c291")
        rod((0,-1,2.86),(0,.99,2.86),1.51,cream,14)
        block(0,-1.02,1.56,2.14,.14,1.27,navy)
        rod((0,-1.12,2.78),(0,-1.01,2.78),1.07,navy,14)
        block(0,-1.66,1.58,1.68,1.16,.035,slate)
        for k in (-1,1):
            block(1.24*k,-1,1.5,.48,3.1,1.81,cream)
            block(1.24*k,-1,3.31,.54,3.22,.18,"e6c291")
        turn(start,x,y,angle)

def east_bay():
    alameda_point()
    harbor_bay()
    for y in (-287.2,-272.7):
        lane((137,y),(181 if y<-282 else 203,y),1.22)
    lane((170,-292),(170,-260),1.35)
    lane((180,-292),(180,-260),1.4)
    lane((156,-285),(181,-260),1.6)
    lane((140.9,-316.5),(173,-316.5),1.48)
    alameda_roads()
    neighborhood(147,-269,4,2)
    neighborhood(197,-285,3,2)
    for i in range(6):tree(132+i*3.2,-312.25,2.54)
    for i in range(3):tree(181+i*1.85,-290.3,2.28)
    for x in (108,117,126):
        crane(x,-292.4)
    with detail("buildings"):
        for j in range(2):
            for i in range(10):
                if i%4==3:continue
                block(104+2.9*i,-287+j*1.2,1.5,2.52,1,1.1+((i+j)%2)*.85,
                      [terra,teal,ice,ochre,blue][(i*3+j)%5])
    for i,(x,y,h) in enumerate([(183,-269,14),(190,-265,16),(199,-264,11),(202,-272,8),
                                 (194,-274,9),(188,-276,7),(177,-265,12),(179,-275,7)]):
        city_block(x,y,4+i%2,4.4,h,[steel,"8abacc","e5c29e"][i%3])
    # The Tribune Tower's stepped crown and flagpole.
    block(188,-269,1.5,3.6,3.6,13,cream)
    block(188,-269,13,3.87,3.87,1,terra)
    taper(188,-269,14.5,3.2,3.2,1.7,1.7,2.7,teal)
    rod((188,-269,17),(188,-269,19.6),.1,slate)
    # Marina fingers point into the estuary on either side of the ferry landing.
    for x,y,angle in [(145,-292.5,.18),(185,-295.5,-.53),(182,-312,2.65)]:
        start=len(verts)
        block(0,0,1.44,8,.67,.27,"e6c08b")
        for i in range(-2,3):
            block(i*1.84,-1.38,1.41,.33,2.48,.27,"f6d8a8")
            block(i*1.84,-2.52,1.68,.28,.26,.25,white)
        turn(start,x,y,angle)
    # Jack London Square, the boardwalk and low brick warehouses.
    block(163.5,-291.85,1.5,14.3,1.55,.17,"e3c596")
    for i in range(8):
        tree(155+i*2,-291.25,1.74)
    block(167,-289.34,1.52,5.3,2.64,.09,"82c775")
    with detail("buildings"):
        for x in (155,160,172,177):
            house(x,-288.75,4.05,2.75,2.63,terra if x<170 else cream,teal)
            for j in range(3):
                block(x-1.35+j*1.35,-290.135,1.81,1.01,.09,1.62,glass)
    # The long pitched roof behind the square faces the water.
    block(166,-283.7,1.5,12.25,3.1,2.6,cream)
    for i in range(9):
        block(160.6+i*1.35,-285.26,1.6,.92,.08,1.91,slate)
    taper(166,-283.7,4.1,12.6,3.6,12.4,.24,.96,"59ada5")
    for i in range(3):
        tree(163.1+i*1.46,-290.02,2.36)
    for i in range(4):tree(147+i*2.2,-284,2.3)
    # Alameda Landing and the former air station hangars.
    for i in range(7):
        x=144+i*4.25
        house(x,-313,3.7,3.28,1.96+(i%2)*.74,[cream,"ebbf90","e9d6bb"][i%3],[terra,slate,teal][i%3])
        tree(x+1.9,-311.01,2.53)
    block(164,-307.42,1.53,15.5,2.74,.055,"86c67e")
    lane((154,-308.7),(175,-308.7),.64,"f1daba")
    for i in range(6):
        x=157+i*2.59
        tree(x,-306.74,1.75+(i%2)*.7)
    for i in range(4):
        taper(186+i*1.47,-321.8,1.5,1.43,1.43,1.43,1.43,4.68,concrete,9)
        taper(186+i*1.47,-321.8,6.18,1.43,1.43,.54,.54,.42,cream,9)
    block(188.2,-321.8,6.6,5.21,.49,.36,steel)
    for i in range(5):
        house(105+i*5.25,-321,4.7,6.6,2.25,concrete,steel)
    neighborhood(145,-326,4,3)
    pier(135.7,-310,1)
    pier(170,-290.1,-1)
    pier(176.25,-291.7,-1)
    pier(174.55,-307.34,1)
    pier(126,-346.36,-1)


def gangway(length, roof=None):
    # Shore at the origin. The truss reaches out over the water along -Y.
    block(0,-length/2,1.38,1.16,length+.3,.21,concrete)
    for side in (-.53,.53):
        rod((side,0,2.48),(side,-length,2.48),.057,ice,4)
        for i in range(6):
            rod((side,-length*i/6,1.58+.9*(i%2)),
                (side,-length*(i+1)/6,2.48-.9*(i%2)),.064,ice,4)
    if roof:
        taper(0,-length/2,2.47,1.44,length,.26,length,.34,roof)
    block(0,-length-.49,1,5.45,1.22,.48,slate)
    block(0,-length-.49,1.48,5.45,1.22,.12,"dfd6bf")
    for x in (-2.54,2.54):
        rod((x,-length-.88,0),(x,-length-.88,2.35),.146,slate)
        rod((x,-length-.88,2.35),(x,-length-.88,2.57),.153,ice)

def mare_island():
    start=len(verts)
    block(0,.46,1.33,24,1.17,.24,"d8c4a8")
    gangway(2.26)
    # Green shipyard crane with a lattice boom and a hanging hook.
    green="428477"
    for x in (5.6,7.4):
        for y in (1.12,2.91):
            rod((x,y,1.5),(6.5,2,3.94),.18,green)
    block(6.5,2,3.73,2.4,2,.47,green)
    block(6.5,2,4.2,1.45,1.32,1.02,cream)
    block(6.5,1.31,4.53,1.19,.06,.46,glass)
    for x in (6.17,6.83):
        rod((x,1.5,4.78),(x,-2.5,11.8),.116,green)
        rod((x,2.6,5),(x,3,7.84),.115,green)
        rod((x,3,7.84),(x,-2.5,11.8),.05,slate)
    for i in range(7):
        dx=.33*(-1)**i
        rod((6.5+dx,1.5-i*.57,4.78+i),(6.5-dx,.93-i*.57,5.78+i),.07,green,4)
    rod((6.5,-2.5,11.8),(6.5,-2.5,7.41),.05,slate)
    block(6.5,-2.5,7,.4,.4,.42,ochre)
    with detail("blocks"):
        for x,y,w,h in [(-4,6.4,4.6,2.74),(1.7,6.8,5.4,3.74),(9,6.7,7,2.93)]:
            block(x,y,1.5,w,5,h,"b76448")
            taper(x,y,1.5+h,w+.26,5.4,.16,5.4,1.24,"ced2c9")
            for side in (-1,1):
                block(x+side*w*.31,y-2.53,2.14,.93,.1,h-.99,slate)
            block(x,y-2.54,1.54,1.15,.12,1.72,glass)
            block(x,y-2.61,3.3,1.36,.17,.13,cream)
    lane((-13,3.5),(14,3.5),.83)
    for i in range(6):tree(-11+i*3.85,11.25+i%2,2.66)
    turn(start,196.44,652.82,2.175)

def vallejo():
    start=len(verts)
    blue_roof="507b9f"
    gangway(3.58,blue_roof)
    block(-4,1.82,1.32,8.89,5.83,.29,"e2d2ba")
    for x,y,r in [(-4,1.72,4.49),(-4,6.4,3.83)]:
        taper(x,y,1.61,r,r,r,r,1.66,cream,12)
        taper(x,y,2.01,r+.05,r+.05,r+.05,r+.05,.95,glass,12)
        for i in range(12):
            a=i*math.pi/6
            block(x+r*.51*math.cos(a),y+r*.51*math.sin(a),1.65,.16,.16,1.61,cream)
        taper(x,y,3.27,r+.51,r+.51,1.25,1.25,1.32,blue_roof,12)
        taper(x,y,4.59,1.24,1.24,1.24,1.24,.66,ice,12)
        taper(x,y,5.25,1.69,1.69,.12,.12,.87,blue_roof,12)
    lane((-20,9.5),(19,9.5),1.78)
    for i in range(9):tree(-15+i*3.6,10.83,2.45+i%2*.56)
    neighborhood(-11,15,6,7)
    turn(start,213.18,649.27,-.956)

def richmond():
    start=len(verts)
    gangway(3.54,steel)
    # The Craneway faces the channel. The sawtooth roof runs up Harbour Way.
    brick="d48c60"
    block(4.35,6.82,1.5,6.68,12.47,2.37,brick)
    block(4.35,.5,1.5,7.05,1.27,2.79,brick)
    block(4.35,-.16,1.92,6.71,.08,1.89,"538298")
    for i in range(8):
        block(1.12+.92*i,-.23,1.62,.14,.19,2.59,"f5cf97")
    taper(4.35,.5,4.29,7.4,1.93,7.4,.24,.81,ice)
    for i in range(6):
        y=2.1+1.98*i
        taper(4.35,y,3.87,6.8,1.97,6.8,.26,.74,"ecede8")
        block(4.35,y-.16,4.36,6.61,.18,.27,steel)
        block(.98,y,1.92,.08,1.57,1.58,slate)
    taper(7.96,8.72,1.5,1,1,.61,.61,6.7,ice,10)
    lane((-.26,.08),(-.26,24),1.16)
    lane((-4,14),(11,14),.83)
    for i in range(6):tree(-2.19,.95+i*2.91,2.3+.68*(i%3))
    with detail("buildings"):
        for x in (15.61,19.32,22.88):
            block(x,13.15,1.42,.37,6.62,.2,"d5bc99")
            for i in range(4):block(x,10.02+i*1.45,1.46,2.8,.23,.15,ice)
        for x,y in [(-19,3),(-21,6),(-18,7)]:
            taper(x,y,1.51,2.7,2.7,2.7,2.7,2.36,concrete,12)
            taper(x,y,3.87,2.72,2.72,.71,.71,.46,ice,12)
    turn(start,-22.57,60.29,0)

def table():
    edge=[]
    for i,(x,y) in enumerate([(.505,.745),(-.505,.745),(-.505,-.745),(.505,-.745)]):
        for j in range(7):
            angle=(i+j/6)*math.pi/2
            edge.append((x+.055*math.cos(angle),y+.055*math.sin(angle)))
    def slab(z,h,c):
        loft([(x,y,z) for x,y in edge],[(x,y,z+h) for x,y in edge],c)
    slab(-.046,.039,navy)
    slab(-.007,.007,"2e9fce")
    for island in json.loads(land.read_text()):
        for tri in island["top"]:
            poly([(x,y,.0015) for x,y in tri],"acd8bb")
        loops=[[Vector((x,y,.0015)) for x,y in ring[:-1]] for ring in island["edges"]]
        for loop in loops:
            for i,p in enumerate(loop):
                q=loop[i-1]
                poly([(q.x,q.y,0),(p.x,p.y,0),p,q],"eff3d9")
    hills()
    bridges()
    san_francisco()
    east_bay()
    richmond()
    mare_island()
    vallejo()
    export("bay")

table()
shuttle()
catamaran("dorado",10.5/42,.343,.258,white)
catamaran("hydrus",11.5/41,.305,.241,white)
catamaran("gemini",8.8/35.9,.297,.192,white)
catamaran("pyxis",12/41,.367,.314,white)
catamaran("intintoli",12/41.3,.368,.288,white)
catamaran("peralta",10/37,.313,.185,white)
catamaran("breeze",8.9/29.6,.32,.173,blue)
post((0,0,0),(0,0,.008),.009,white,16)
post((0,0,.008),(0,0,.009),.006,blue,16)
export("dot")
catamaran("ferry",.28,.32,.25,blue)

# Leave the center open so the shore and neighboring reports remain visible.
def rim(radius,z):
    return [(radius*math.cos(i*math.tau/48),radius*math.sin(i*math.tau/48),z) for i in range(48)]

rings = [rim(.021,0),rim(.021,.001),rim(.022,.0015),rim(.027,.0015),rim(.028,.001),rim(.028,0)]
for a,b,c in zip(rings, rings[1:], [navy,navy,gold,navy,navy]):
    for i in range(48):
        poly([a[i-1],b[i-1],b[i],a[i]],c)
export("selection")
