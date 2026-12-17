"""Modelo conceptual original ECOTECH. Ejecutar en Blender 4.x: blender -b -P crear_modelo.py"""
import bpy, math, os, json, base64, struct
from mathutils import Vector
from math import sin, cos, pi, sqrt
from collections import defaultdict
from pathlib import Path

BASE = Path(__file__).resolve().parent
ASSETS = BASE.parent / 'assets'
ASSETS.mkdir(exist_ok=True)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for mat in bpy.data.materials: bpy.data.materials.remove(mat)

def material(name, color, roughness, metallic=0):
    m=bpy.data.materials.new(name);m.diffuse_color=(*color,1); m.use_nodes=True
    b=m.node_tree.nodes.get('Principled BSDF');b.inputs['Base Color'].default_value=(*color,1);b.inputs['Roughness'].default_value=roughness;b.inputs['Metallic'].default_value=metallic
    return m
fabric=material('Textil gris cálido',(.55,.52,.47),.89)
wood=material('Madera natural',(.57,.30,.13),.4)
woodedge=material('Canto de madera',(.44,.23,.095),.46)
steel=material('Aluminio satinado',(.56,.59,.59),.25,.72)
chrome=material('Acero pulido',(.67,.68,.66),.21,.85)
rubber=material('Ruedas de caucho',(.035,.042,.042),.82)
dark=material('Componentes grafito',(.075,.084,.08),.48)
screen=material('Cristal de pantalla',(.016,.035,.04),.17,.27)
teal=material('Indicadores turquesa',(.025,.62,.72),.3)
seam=material('Costura gris',(.34,.32,.29),.84)
outlet=material('Frontal de conexiones',(.16,.15,.13),.48)
socket=material('Interior de conectores',(.018,.019,.018),.65)

# Procedural natural textures for the Blender source/preview.
def nodes_tex(mat, scale, c1,c2, stretch, bump=False):
    nt=mat.node_tree; n=nt.nodes;l=nt.links;b=n.get('Principled BSDF')
    tc=n.new('ShaderNodeTexCoord'); mp=n.new('ShaderNodeVectorMath');mp.operation='MULTIPLY';mp.inputs[1].default_value=stretch;l.new(tc.outputs['Object'],mp.inputs[0])
    noise=n.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=scale;noise.inputs['Detail'].default_value=3;noise.inputs['Roughness'].default_value=.7;l.new(mp.outputs[0],noise.inputs['Vector'])
    ramp=n.new('ShaderNodeValToRGB');ramp.color_ramp.elements[0].position=.25;ramp.color_ramp.elements[0].color=(*c1,1);ramp.color_ramp.elements[1].position=.78;ramp.color_ramp.elements[1].color=(*c2,1);l.new(noise.outputs['Fac'],ramp.inputs[0]);l.new(ramp.outputs[0],b.inputs['Base Color'])
    if bump:
        bn=n.new('ShaderNodeBump');bn.inputs['Strength'].default_value=.18;bn.inputs['Distance'].default_value=.001;l.new(noise.outputs['Fac'],bn.inputs['Height']);l.new(bn.outputs['Normal'],b.inputs['Normal'])
nodes_tex(wood,5,(.37,.16,.065),(.69,.43,.22),(10,24,1),True)
nodes_tex(fabric,180,(.41,.39,.36),(.67,.65,.60),(1,1,1),True)
teal.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value=(.01,.4,.5,1)
teal.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value=.35
objects=[]
def assign(obj, mat, smooth=True):
    obj.data.materials.append(mat)
    if smooth:
        for p in obj.data.polygons:p.use_smooth=True
    objects.append(obj)
    return obj
def mesh_obj(name,v,f,mat,smooth=True):
    m=bpy.data.meshes.new(name);m.from_pydata(v,[],f);m.validate();m.update();o=bpy.data.objects.new(name,m);bpy.context.collection.objects.link(o);assign(o,mat,smooth);return o
def sp(a,e):return math.copysign(abs(a)**e,a)
def puffy(name,center,half,mat,e1=.58,e2=.55,warp=lambda x,y,z:(x,y,z),U=48,V=26):
    verts=[]; faces=[]
    # two poles, with non-degenerate rings.
    def point(a,b,c):
        x,y,z=warp(a*half[0],b*half[1],c*half[2]);return (x+center[0],y+center[1],z+center[2])
    verts.append(point(0,0,-1))
    for j in range(1,V):
        v=-pi/2+j*pi/V
        for i in range(U):
            u=2*pi*i/U
            verts.append(point(sp(cos(v),e1)*sp(cos(u),e2),sp(cos(v),e1)*sp(sin(u),e2),sp(sin(v),e1)))
    north=len(verts);verts.append(point(0,0,1))
    for i in range(U):faces.append((0,1+(i+1)%U,1+i))
    for j in range(V-2):
        a=1+j*U;b=a+U
        for i in range(U):faces.append((a+i,a+(i+1)%U,b+(i+1)%U,b+i))
    a=1+(V-2)*U
    for i in range(U):faces.append((a+i,a+(i+1)%U,north))
    return mesh_obj(name,verts,faces,mat)

def box(name,loc,dims,mat,bevel=.008,rotation=None):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc);o=bpy.context.object;o.name=name;o.dimensions=dims
    if rotation:o.rotation_euler=rotation
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel:
        md=o.modifiers.new('Cantos suaves','BEVEL');md.width=bevel;md.segments=3;md.affect='EDGES'
        md=o.modifiers.new('Normales ponderadas','WEIGHTED_NORMAL');md.keep_sharp=True;md.weight=50
    return assign(o,mat,False)
def cyl(name,a,b,r,mat,r2=None,N=32):
    a,b=Vector(a),Vector(b);d=b-a
    bpy.ops.mesh.primitive_cone_add(vertices=N,radius1=r,radius2=r if r2 is None else r2,depth=d.length,location=(a+b)/2)
    o=bpy.context.object;o.name=name;o.rotation_euler=d.to_track_quat('Z','Y').to_euler()
    for p in o.data.polygons:p.use_smooth=len(p.vertices)==4
    md=o.modifiers.new('Borde','BEVEL');md.width=min(r*.12,.003);md.segments=2
    md=o.modifiers.new('Normales','WEIGHTED_NORMAL');md.keep_sharp=True
    assign(o,mat,False);return o
def line(name,points,r,mat):
    curve=bpy.data.curves.new(name,'CURVE');curve.dimensions='3D';curve.bevel_depth=r;curve.bevel_resolution=3
    spl=curve.splines.new('BEZIER');spl.bezier_points.add(len(points)-1)
    for p,co in zip(spl.bezier_points,points):p.co=co;p.handle_left_type='AUTO';p.handle_right_type='AUTO'
    o=bpy.data.objects.new(name,curve);bpy.context.collection.objects.link(o);o.data.materials.append(mat);objects.append(o);return o
def beam(name,a,b,width,height,mat):
    a,b=Vector(a),Vector(b);d=b-a;o=box(name,(a+b)/2,(width,height,d.length),mat,min(width,height)*.22)
    o.rotation_euler=d.to_track_quat('Z','Y').to_euler();return o
def torus(name,loc,r,minor,mat,rotation=(0,0,0)):
    bpy.ops.mesh.primitive_torus_add(major_segments=32,minor_segments=10,location=loc,major_radius=r,minor_radius=minor,rotation=rotation)
    o=bpy.context.object;o.name=name;assign(o,mat);return o

# Base 68 cm nominal, five sculpted spokes and dual caster assemblies.
for i in range(5):
    a=2*pi*i/5+pi/2;dx,dy=cos(a),sin(a)
    def radial(r,z):return (dx*r,dy*r,z)
    # Low-profile aluminum star, tapered to narrow vertical ends.
    beam('Radio aluminio '+str(i+1),radial(.035,.139),radial(.28,.080),.052,.044,steel)
    beam('Extremo de radio '+str(i+1),radial(.265,.082),radial(.296,.062),.044,.040,steel)
    cyl('Vástago rueda '+str(i),radial(.296,.040),radial(.296,.085),.015,chrome)
    # paired small wheels on horizontal axles
    tx,ty=-dy,dx
    for side in [-1,1]:
        cx,cy=dx*.296+tx*.018*side,dy*.296+ty*.018*side
        a0=(cx-tx*.011,cy-ty*.011,.036);a1=(cx+tx*.011,cy+ty*.011,.036)
        cyl('Rueda doble '+str(i),a0,a1,.034,rubber,N=32)
        # outer hub disc
        hx,hy=cx+tx*.012*side,cy+ty*.012*side
        cyl('Tapa rueda', (hx,hy,.036),(hx+tx*.002*side,hy+ty*.002*side,.036),.020,dark,N=32)
    box('Soporte de rodaja',radial(.296,.062),(.027,.027,.042),dark,.007)
cyl('Núcleo estrella',(0,0,.079),(0,0,.158),.053,steel,.044)
cyl('Pistón inferior',(0,0,.129),(0,0,.278),.031,steel,.028)
cyl('Anillo del pistón',(0,0,.264),(0,0,.288),.034,chrome)
cyl('Pistón cromado',(0,0,.283),(0,0,.379),.020,chrome)
cyl('Conector superior',(0,0,.36),(0,0,.403),.049,dark,.059)
box('Mecanismo bajo asiento',(0,-.005,.399),(.25,.24,.057),dark,.022)
beam('Palanca altura',(-.09,-.09,.407),(-.23,-.16,.409),.018,.014,dark)
box('Empuñadura palanca',(-.244,-.165,.409),(.056,.04,.015),rubber,.006)

# Curved wood seat cradle. The cushion has raised side bolsters.
def seat_shell(x,y,z):
    return (x*(1-.075*(y/.25)**2),y,z+.035*(abs(x)/.276)**2+.013*(y/.25))
puffy('Carcasa de asiento de madera',(0,-.03,.455),(.276,.255,.057),wood,.54,.43,seat_shell)
def cushion_shape(x,y,z):
    return (x*(1-.065*(y/.243)**2),y,z+.039*(abs(x)/.263)**3+.009*(y/.243))
puffy('Cojín de asiento textil',(0,-.045,.508),(.264,.243,.058),fabric,.53,.44,cushion_shape)
# Lower perimeter piping following the seat shell.
ppts=[]
for i in range(33):
    u=2*pi*i/32;x=.263*sp(cos(u),.45);y=.241*sp(sin(u),.45);xx,yy,zz=cushion_shape(x,y,-.012);ppts.append((xx,yy-.045,zz+.508))
line('Costura perimetral de asiento',ppts,.0022,seam)

# Backrest, slightly reclined rearward. Wood shell wraps around a split textile back.
def back_shell(x,y,z):
    taper=.92+.08*(1-((z-.04)/.36)**2)
    return (x*taper,y+.18*z-.032*(abs(x)/.267)**2,z)
puffy('Carcasa curva del respaldo',(0,.202,.902),(.267,.047,.345),wood,.52,.48,back_shell)
def back_cushion(x,y,z):
    return (x*(1-.075*(z/.23)**2),y+.18*z-.025*(abs(x)/.25)**2-.014*math.exp(-((z+.09)/.09)**2),z)
puffy('Respaldo acolchado inferior',(0,.157,.812),(.258,.054,.217),fabric,.40,.40,back_cushion)
def head_shape(x,y,z):return (x*(1-.065*(z/.112)**2),y+.18*z-.016*(abs(x)/.25)**2,z)
puffy('Cabecera acolchada',(0,.208,1.132),(.251,.054,.112),fabric,.49,.51,head_shape)
# discreet mid-back seam near the lumbar area, lower horizontal band
line('Costura lumbar',[(-.229,.082,.716),(-.12,.088,.707),(0,.09,.705),(.12,.088,.707),(.229,.082,.716)],.0016,seam)
# Back support / bent tubes
for x in (-.15,.15):
    line('Estructura soporte posterior',[(x,.08,.426),(x,.20,.42),(x,.261,.484),(x,.258,.56),(x,.224,.655),(x,.188,.75)],.014,dark)

# Arm support struts with a sculpted incline, broad warm wood arm pads.
for side in [-1,1]:
    x=side*.29
    beam('Soporte inclinado reposabrazos',(side*.248,.03,.432),(x,-.028,.704),.047,.050,steel)
    cyl('Mecanismo de reposabrazos',(x,-.030,.682),(x,-.030,.717),.026,dark)
    def arm_shape(a,b,c):return (a,b,c+.011*(b/.147))
    puffy('Reposabrazos de madera',(x,-.057,.734),(.055,.147,.022),wood,.5,.54,arm_shape)
    if side==1:
        # sensor display follows the right pad, black glass with turquoise graphic.
        box('Contorno de pantalla',(x,-.11,.756),(.088,.105,.007),dark,.012)
        box('Pantalla biométrica',(x,-.11,.761),(.077,.093,.004),screen,.009)
        torus('Icono biométrico',(x,-.119,.764),.016,.0015,teal)
        line('Trazo gráfico pantalla',[(x-.024,-.080,.764),(x-.011,-.080,.764),(x-.006,-.089,.764),(x+.001,-.073,.764),(x+.009,-.083,.764),(x+.024,-.083,.764)],.0012,teal)
        for off in [-.009,0,.009]:
            box('Indicador pantalla',(x+off,-.140,.764),(.005,.002,.0015),teal,.0004)

# Outlet box on right outer edge; cutout indications and USB ports.
box('Marco de madera multicontacto',(.272,-.076,.467),(.023,.159,.071),woodedge,.012)
box('Frontal de módulo AC USB',(.286,-.076,.467),(.008,.146,.059),outlet,.009)
# AC socket blades and ground hole, oriented along side (+X).
for yy in [-.118,-.069]:
    for dz in [-.001,.012]:
        box('Ranura AC',(.291,yy+(dz-.004)*.8,.477),(.003,.008,.016),socket,.001)
    cyl('Tierra AC',(.289,yy,.452),(.294,yy,.452),.005,socket,N=16)
for yy in [-.028,-.011]:
    box('Puerto USB',(.291,yy,.466),(.004,.010,.023),socket,.0015)
    box('Lengüeta USB',(.294,yy,.466),(.001,.003,.017),steel,.0006)

# Export evaluated triangulated geometry for the dependency-free WebGL viewer.
# Each draw batch grouped by material and kept under Uint16 index limits.
bpy.context.view_layer.update()
deps=bpy.context.evaluated_depsgraph_get()
batches=defaultdict(lambda: [[],[]])
for ob in objects:
    eo=ob.evaluated_get(deps);m=eo.to_mesh()
    if not m or not m.vertices:continue
    m.calc_loop_triangles()
    # Use per-corner normals to preserve sharp bevel transitions; index by quantized vertex+normal.
    w=eo.matrix_world;nm=w.to_3x3().inverted().transposed()
    mat=ob.data.materials[0].name
    vv,ii=batches[mat]
    dedup={}
    corner_normals=m.corner_normals
    for tri in m.loop_triangles:
        if len(vv)//6>63000:raise RuntimeError('Batch too large: '+mat)
        for li,vi in zip(tri.loops,tri.vertices):
            p=w@m.vertices[vi].co;n=(nm@corner_normals[li].vector).normalized()
            key=tuple(round(v,6) for v in (*p,*n))
            if key not in dedup:dedup[key]=len(vv)//6;vv.extend(key)
            ii.append(dedup[key])
    eo.to_mesh_clear()
palette={
'Textil gris cálido':([.72,.70,.66],0,.86),'Madera natural':([.74,.49,.29],1,.40),'Canto de madera':([.57,.34,.18],1,.48),'Aluminio satinado':([.66,.68,.67],2,.26),'Acero pulido':([.79,.80,.79],2,.19),'Ruedas de caucho':([.065,.073,.07],3,.9),'Componentes grafito':([.13,.14,.13],3,.5),'Cristal de pantalla':([.025,.06,.075],4,.13),'Indicadores turquesa':([.12,.74,.82],5,.3),'Costura gris':([.46,.43,.40],0,.88),'Frontal de conexiones':([.24,.23,.20],3,.48),'Interior de conectores':([.035,.038,.035],3,.8)}
def encode(values,code):return base64.b64encode(struct.pack('<'+str(len(values))+code,*values)).decode()
model=[]
for key,(v,i) in batches.items():
    color,kind,rough=palette[key];model.append(dict(name=key,color=color,kind=kind,rough=rough,vertices=encode(v,'f'),indices=encode(i,'H'),count=len(i)))
    print(key,len(v)//6,len(i)//3)
(ASSETS/'chair-model.js').write_text('window.ECOTECH_MODEL='+json.dumps(model,separators=(',',':'),ensure_ascii=False)+';\n',encoding='utf-8')

# Save useful native model source (no studio) with all geometry and shader materials.
bpy.ops.object.select_all(action='DESELECT')
for obj in objects:obj.select_set(True)
bpy.ops.wm.save_as_mainfile(filepath=str(BASE/'ECOTECH_silla.blend'))

# Render a model preview for fallback and QA. The HTML uses the actual 3D data.
floor_mat=material('Fondo de estudio',(.72,.65,.54),.75)
bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.004));bpy.context.object.data.materials.append(floor_mat)
def point_at(o,target):o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(1.65,-2.65,1.47));cam=bpy.context.object;point_at(cam,(0,0,.63));cam.data.type='ORTHO';cam.data.ortho_scale=1.62;bpy.context.scene.camera=cam
def area(name,loc,power,size,col):
    bpy.ops.object.light_add(type='AREA',location=loc);o=bpy.context.object;o.name=name;o.data.energy=power;o.data.shape='DISK';o.data.size=size;o.data.color=col;point_at(o,(0,0,.63))
area('Luz principal',(-2.5,-3,4),380,4,(1,.89,.75))
area('Relleno',(2,-2,2.5),230,3,(.85,.93,1))
area('Contraluz',(1,2,3.5),350,2.5,(1,.85,.66))
sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.samples=40;sc.cycles.use_denoising=False;sc.render.resolution_x=920;sc.render.resolution_y=920;sc.render.resolution_percentage=100
sc.world.color=(.20,.20,.20);sc.view_settings.view_transform='AgX';sc.render.image_settings.file_format='PNG';sc.render.filepath=str(ASSETS/'vista-modelo-3d.png')
if os.environ.get('ECOTECH_SKIP_RENDER')!='1': bpy.ops.render.render(write_still=True)
