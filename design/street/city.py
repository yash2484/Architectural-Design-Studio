# The street around an apartment, rendered once. Plan axes: x to the right, z down the plan, y up. Blender gets (x, -z, y).
import bpy,sys,math,random,os,time
import numpy as np
from mathutils import Matrix,Vector
A=sys.argv[sys.argv.index('--')+1:];ROOT,HOUR,EDGE,SPP,MODE=A[0],A[1],int(A[2]),int(A[3]),A[4]
EVE=HOUR=='evening';random.seed(4);R=random.uniform
bpy.ops.wm.read_factory_settings(use_empty=True);S=bpy.context.scene
X0,X1,Z0,Z1=-.2,23.6,-.2,16.8;Y=-9.9
# ---------------------------------------------------------------- materials
M={}
def mat(name):
    m=bpy.data.materials.new(name);m.use_nodes=True;M[name]=m;return m,m.node_tree.nodes,m.node_tree.links,m.node_tree.nodes['Principled BSDF']
def noise(n,l,scale,lo,hi,detail=6):
    c=n.new('ShaderNodeTexCoord');t=n.new('ShaderNodeTexNoise');t.inputs['Scale'].default_value=scale;t.inputs['Detail'].default_value=detail;r=n.new('ShaderNodeMapRange');r.inputs[1].default_value=.3;r.inputs[2].default_value=.7;r.inputs[3].default_value=lo;r.inputs[4].default_value=hi
    l.new(c.outputs['Object'],t.inputs['Vector']);l.new(t.outputs[0],r.inputs[0]);return r.outputs[0]
def img(name,data=False):
    i=bpy.data.images.load(f'{ROOT}/mm-own/own_{name}.png',check_existing=True)
    if data:i.colorspace_settings.name='Non-Color'
    return i
def pbr(name,tex,size,tint=(1,1,1),bump=.8,rough=(.75,.95),wet=False,sat=1,val=1):
    m,n,l,b=mat(name);uv=n.new('ShaderNodeUVMap');mp=n.new('ShaderNodeMapping');mp.inputs['Scale'].default_value=(1/size,1/size,1);l.new(uv.outputs[0],mp.inputs[0])
    t=n.new('ShaderNodeTexImage');t.image=img(tex+'_albedo');l.new(mp.outputs[0],t.inputs[0]);h=n.new('ShaderNodeHueSaturation');h.inputs['Saturation'].default_value=sat;h.inputs['Value'].default_value=val;l.new(t.outputs[0],h.inputs['Color'])
    x=n.new('ShaderNodeMix');x.data_type='RGBA';x.blend_type='MULTIPLY';x.inputs[0].default_value=1;l.new(h.outputs[0],x.inputs[6]);dirt=noise(n,l,.35,.72,1.08);cm=n.new('ShaderNodeCombineColor')
    for k in range(3):
        mu=n.new('ShaderNodeMath');mu.operation='MULTIPLY';mu.inputs[1].default_value=tint[k];l.new(dirt,mu.inputs[0]);l.new(mu.outputs[0],cm.inputs[k])
    l.new(cm.outputs[0],x.inputs[7]);l.new(x.outputs[2],b.inputs['Base Color'])
    nt=n.new('ShaderNodeTexImage');nt.image=img(tex+'_normal',True);l.new(mp.outputs[0],nt.inputs[0]);nm=n.new('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=bump;l.new(nt.outputs[0],nm.inputs['Color']);l.new(nm.outputs[0],b.inputs['Normal'])
    if wet:
        l.new(noise(n,l,.22,rough[0],rough[1],4),b.inputs['Roughness'])
    else:b.inputs['Roughness'].default_value=rough[1]
def plain(name,c,rough=.7,metal=0,emit=0,vary=0,coat=0):
    m,n,l,b=mat(name);b.inputs['Base Color'].default_value=(*c,1);b.inputs['Roughness'].default_value=rough;b.inputs['Metallic'].default_value=metal;b.inputs['Coat Weight'].default_value=coat
    if emit:b.inputs['Emission Color'].default_value=(*c,1);b.inputs['Emission Strength'].default_value=emit;m.cycles.emission_sampling='NONE'
    if vary:
        v=noise(n,l,.5,1-vary,1);mu=n.new('ShaderNodeMix');mu.data_type='RGBA';mu.blend_type='MULTIPLY';mu.inputs[0].default_value=1;mu.inputs[6].default_value=(*c,1);l.new(v,mu.inputs[7]);l.new(mu.outputs[2],b.inputs['Base Color'])
        f=n.new('ShaderNodeTexNoise');f.inputs['Scale'].default_value=60;bp=n.new('ShaderNodeBump');bp.inputs['Strength'].default_value=.12;l.new(f.outputs[0],bp.inputs['Height']);l.new(bp.outputs[0],b.inputs['Normal'])
pbr('red','brick',.95,(.95,.95,.95),.9,(.8,.9),sat=.82);pbr('sand','pale_brick',.95,(.95,.92,.86),.9);pbr('brown','brick',.95,(.8,.74,.70),.9,sat=.55)
pbr('pave','paving',1.6,(.62,.61,.6),.7,(.35 if EVE else .6,.9),wet=True,sat=.5);pbr('road','asphalt',2.5,(.55,.56,.58),.6,(.12 if EVE else .5,.75 if EVE else .95),wet=True)
pbr('tiles','rooftiles',2.2,(.8,.78,.78),1,sat=.75);pbr('hedge','hedge',.8,(1,1,1),1)
plain('cream',(.72,.66,.54),.85,vary=.28);plain('white',(.74,.72,.66),.8,vary=.22);plain('stone',(.55,.51,.44),.8,vary=.3);plain('frame',(.70,.68,.62),.4);plain('darkframe',(.035,.04,.045),.35);plain('iron',(.02,.022,.025),.4,.6);plain('kerb',(.36,.35,.33),.8,vary=.2)
plain('paint',(.62,.62,.58),.7);plain('slate',(.075,.085,.1),.55,vary=.4);plain('door',(.10,.16,.14),.35,coat=.4);plain('wood',(.25,.13,.06),.5);plain('awn1',(.30,.06,.05),.8);plain('awn2',(.05,.13,.12),.8);plain('awn3',(.55,.48,.36),.8);plain('lead',(.3,.31,.32),.5,.5)
plain('curtain',(.62,.58,.5),.95);plain('drape',(.3,.33,.36),.95)
LIT=[(1,.55,.22),(1,.66,.34),(1,.48,.16),(1,.74,.48)]
for i,c in enumerate(LIT):plain(f'lit{i}',c,.9,emit=(1.5+i*.5) if EVE else 0)
plain('dim',(.10,.085,.07),.95);plain('dim2',(.16,.15,.14),.95)
plain('shop',(1,.78,.52),.9,emit=3.4 if EVE else .25)
plain('bulb',(1,.62,.30),.5,emit=60 if EVE else 0)
m,n,l,b=mat('glass');g=n.new('ShaderNodeBsdfGlossy');g.inputs['Roughness'].default_value=.015;g.inputs['Color'].default_value=(.9,.95,1,1);t=n.new('ShaderNodeBsdfTransparent');t.inputs[0].default_value=(.82,.87,.88,1);f=n.new('ShaderNodeFresnel');f.inputs[0].default_value=1.85;x=n.new('ShaderNodeMixShader');l.new(f.outputs[0],x.inputs[0]);l.new(t.outputs[0],x.inputs[1]);l.new(g.outputs[0],x.inputs[2]);l.new(x.outputs[0],n['Material Output'].inputs[0])
# ---------------------------------------------------------------- shapes, collected by material
class Pile:
    def __init__(s):s.v={};s.f={};s.uv={};s.plants=[]
    def quad(s,m,p,uv=None):
        v=s.v.setdefault(m,[]);i=len(v);v+=p;s.f.setdefault(m,[]).append((i,i+1,i+2,i+3));a,b,c,d=map(Vector,p)
        s.uv.setdefault(m,[]).extend(uv or [(0,0),((b-a).length,0),((b-a).length,(d-a).length),(0,(d-a).length)])
    def box(s,m,w,h,d,x,y,z):
        a,b,e,f,g,k=x-w/2,x+w/2,y,y+h,z-d/2,z+d/2
        s.quad(m,[(a,e,k),(b,e,k),(b,f,k),(a,f,k)],[(a,e),(b,e),(b,f),(a,f)]);s.quad(m,[(b,e,g),(a,e,g),(a,f,g),(b,f,g)],[(a,e),(b,e),(b,f),(a,f)])
        s.quad(m,[(b,e,k),(b,e,g),(b,f,g),(b,f,k)],[(g,e),(k,e),(k,f),(g,f)]);s.quad(m,[(a,e,g),(a,e,k),(a,f,k),(a,f,g)],[(g,e),(k,e),(k,f),(g,f)])
        s.quad(m,[(a,f,k),(b,f,k),(b,f,g),(a,f,g)],[(a,k),(b,k),(b,g),(a,g)]);s.quad(m,[(a,e,g),(b,e,g),(b,e,k),(a,e,k)],[(a,g),(b,g),(b,k),(a,k)])
    def into(s,o,x,y,z,turn):
        c,q=math.cos(turn),math.sin(turn);o.plants+=[(x+c*a+q*e,y+b,z-q*a+c*e) for a,b,e in s.plants]
        for m in s.v:
            v=o.v.setdefault(m,[]);i=len(v);v+=[(x+c*a+q*e,y+b,z-q*a+c*e) for a,b,e in s.v[m]];o.f.setdefault(m,[]).extend(tuple(k+i for k in t) for t in s.f[m]);o.uv.setdefault(m,[]).extend(s.uv[m])
    def build(s,name):
        out=[]
        for m in s.v:
            me=bpy.data.meshes.new(f'{name} {m}');me.from_pydata([(x,-z,y) for x,y,z in s.v[m]],[],s.f[m]);u=me.uv_layers.new();u.data.foreach_set('uv',np.array(s.uv[m],dtype=np.float32).ravel());me.materials.append(M[m]);o=bpy.data.objects.new(me.name,me);S.collection.objects.link(o);out.append(o)
        return out
PLANTS=[]
def opening(p,wall,x,y,w,h,cw,ch,cy,kind,frame,deep=.17,ends=(0,0)):
    """One bay of a wall with a window in it. x is the middle; the bay is cw wide and goes from cy to cy+ch."""
    a,b,c,d=x-cw/2,x+cw/2,x-w/2,x+w/2;q=lambda m,x0,y0,x1,y1,z=0:p.quad(m,[(x0,y0,z),(x1,y0,z),(x1,y1,z),(x0,y1,z)],[(x0,y0),(x1,y0),(x1,y1),(x0,y1)])
    q(wall,a,cy,c,cy+ch);q(wall,d,cy,b,cy+ch);q(wall,c,cy,d,y);q(wall,c,y+h,d,cy+ch)
    for s in (c,d):p.quad(wall,[(s,y,0),(s,y,-deep),(s,y+h,-deep),(s,y+h,0)])
    p.quad('stone',[(c,y,0),(d,y,0),(d,y,-deep),(c,y,-deep)]);p.quad(wall,[(c,y+h,-deep),(d,y+h,-deep),(d,y+h,0),(c,y+h,0)])
    z=-deep+.03;t=.065
    p.box(frame,w,t,.07,x,y,z);p.box(frame,w,t,.07,x,y+h-t,z)
    for s in (c+t/2,d-t/2):p.box(frame,t,h,.07,s,y,z)
    if kind!='shop':
        p.box(frame,.07,h,.06,x,y,z)
        if kind=='sash':p.box(frame,w,.05,.06,x,y+h*.62,z)
        if kind=='door':p.box(frame,w,.05,.06,x,y+h*.78,z)
    else:
        for k in (1,2):p.box(frame,.05,h,.06,c+w*k/3,y,z)
        p.box(frame,w,.05,.06,x,y+h*.76,z)
    q('glass',c,y,d,y+h,z)
    # The room behind it.
    lit=random.random()<(.9 if kind=='shop' else .42);rm='shop' if kind=='shop' and lit else f'lit{random.randrange(4)}' if EVE and lit else random.choice(['dim','dim2']);far=-deep-(4 if kind=='shop' else 3.2);e0,e1,f0,f1=a+.1,b-.1,min(y,cy+.15),y+h+.25
    p.quad(rm,[(e0,f0,far),(e1,f0,far),(e1,f1,far),(e0,f1,far)]);p.quad('dim2',[(e0,f0,z-.1),(e1,f0,z-.1),(e1,f0,far),(e0,f0,far)]);p.quad(rm,[(e0,f1,far),(e1,f1,far),(e1,f1,z-.1),(e0,f1,z-.1)])
    for s,o in zip((e0,e1),ends):
        if not o:p.quad(rm,[(s,f0,z-.1),(s,f0,far),(s,f1,far),(s,f1,z-.1)])
    if kind=='shop':
        for k in range(3):p.box(random.choice(['wood','dim','white']),R(.4,.9),R(.6,1.5),.5,c+w*(k+.5)/3,y,far+R(1,3))
        return
    p.box('wood',R(.8,1.3),R(.7,1.6),.4,x+R(-.5,.5),f0,far+.4)
    st=random.random();cl=random.choice(['curtain','curtain','drape'])
    def cloth(x0,x1,y0,y1):
        n=max(3,int((x1-x0)/.055))
        for k in range(n):
            u,v=x0+(x1-x0)*k/n,x0+(x1-x0)*(k+1)/n;za,zb=z-.14-.035*(k%2),z-.14-.035*((k+1)%2);p.quad(cl,[(u,y0,za),(v,y0,zb),(v,y1,zb),(u,y1,za)])
    if st<.6:
        r=R(.12,.34);cloth(c,c+w*r,y+.03,y+h);cloth(d-w*r,d,y+.03,y+h)
    elif st<.8:p.box('curtain',w,h*R(.2,.5),.01,x,y+h-h*R(.2,.5),z-.1) if False else p.quad('curtain',[(c,y+h*.62,z-.1),(d,y+h*.62,z-.1),(d,y+h,z-.1),(c,y+h,z-.1)])
STYLE={'red':('frame','stone'),'sand':('darkframe','stone'),'cream':('frame','white'),'brown':('darkframe','stone'),'white':('darkframe','stone')}
def front(wall,w,floors,style,ground=True,corner=(0,0)):
    """One side of a building, in the middle of its foot, looking along +z."""
    p=Pile();fr,tr=STYLE[wall];n=max(2,round(w/3.05));bw=w/n;G=4.2;H=3.15
    door=n//2
    for i in range(n):
        x=(i+.5)*bw-w/2;E=(corner[0] and i==0,corner[1] and i==n-1)
        if ground:
            if i==door:
                opening(p,'stone',x,.12,1.5,2.95,bw,G,0,'door','door',.35,E);p.box('stone',2.1,.14,.5,x,0,.22);p.box(tr,2.1,.16,.5,x,3.3,.12)
            else:
                opening(p,'stone',x,.55,bw-.75,2.55,bw,G,0,'shop',random.choice(['darkframe','door','darkframe']),.22,E)
                if random.random()<.55:
                    a=random.choice(['awn1','awn2','awn3']);ww=(bw-.5)/2;p.quad(a,[(x-ww,2.75,1.25),(x+ww,2.75,1.25),(x+ww,3.3,.03),(x-ww,3.3,.03)]);p.quad(a,[(x-ww,2.55,1.25),(x+ww,2.55,1.25),(x+ww,2.75,1.25),(x-ww,2.75,1.25)])
                p.box(random.choice(['darkframe','door','wood']),bw-.6,.38,.07,x,3.42,.03)
        else:opening(p,'stone',x,1.1,1.2,1.9,bw,G,0,'sash',fr)
        if i:p.box('stone',.5,G-.35,.1,i*bw-w/2,0,.04)
        for f in range(1,floors):
            y=G+(f-1)*H;tall=(style==0 and i%3==1) or (style==1 and f==1) or (style==2 and i in(0,n-1))
            ww,hh,si=(1.55,2.4,.08) if tall else (1.2,1.75,.75);opening(p,wall,x,y+si,ww,hh,bw,H,y,'door' if tall else 'sash',fr,.17,E)
            p.box(tr,ww+.36,.2,.1,x,y+si+hh,.04);
            if f==1:p.box(tr,ww+.5,.07,.2,x,y+si+hh+.2,.08)
            if not tall:p.box(tr,ww+.3,.09,.2,x,y+si-.09,.07)
            else:
                dp=1.1 if style!=1 else .42;bwid=2.5 if style!=1 else 1.9
                p.box('stone',bwid,.16,dp,x,y-.1,dp/2)
                if style!=1:
                    for s in(-1,1):p.box('stone',.18,.35,dp*.7,x+s*.9,y-.42,dp*.35)
                p.box('iron',bwid,.045,.05,x,y+1.05,dp-.04);p.box('iron',bwid,.03,.03,x,y+.14,dp-.04)
                for s in(-1,1):p.box('iron',.045,.045,dp,x+s*(bwid/2-.02),y+1.05,dp/2)
                k=int(bwid/.115)
                for u in range(k+1):p.box('iron',.016,1,.016,x-bwid/2+.02+u*(bwid-.04)/k,y+.06,dp-.04)
                for s in(-1,1):
                    for u in range(int(dp/.115)):p.box('iron',.016,1,.016,x+s*(bwid/2-.02),y+.06,.06+u*.115)
                if style!=1 and random.random()<.6:[p.box('tiles',.26,.26,.26,u,y+.06,dp-.3) or p.plants.append((u,y+.3,dp-.3)) for u in random.sample([x-.85,x-.45,x+.4,x+.8],random.randint(1,3))]
    top=G+(floors-1)*H
    for y,h,d in((G-.3,.3,.16),(top-.08,.14,.22),(top+.06,.16,.34),(top+.22,.16,.52)):p.box(tr,w+2*d-.1,h,d,0,y,d/2-.02)
    k=int(w/.42)
    for u in range(k):p.box(tr,.17,.13,.2,-w/2+(u+.5)*w/k,top-.06,.2)
    if style!=1:p.box(tr,w,.13,.05,0,G+H*(floors-2)-.1,.02)
    p.box('lead',.1,top-.2,.1,w/2-.25,.2,.07)
    return p
def building(city,x0,z0,x1,z1,floors,wall,style,sides,roof):
    """A block on a rectangle. sides: which fronts are seen ('s' looks to larger z)."""
    w,d=x1-x0,z1-z0;cx,cz=(x0+x1)/2,(z0+z1)/2;top=4.2+(floors-1)*3.15+.38
    for s,(x,z,t,l) in {'s':(cx,z1,0,w),'n':(cx,z0,math.pi,w),'e':(x1,cz,math.pi/2,d),'w':(x0,cz,-math.pi/2,d)}.items():
        if s in sides:front(wall,l,floors,style,True,tuple(k in sides for k in {'s':'we','n':'ew','e':'sn','w':'ns'}[s])).into(city,x,Y,z,t)
        else:
            q=Pile();q.quad(wall,[(-l/2,0,0),(l/2,0,0),(l/2,top,0),(-l/2,top,0)]);q.into(city,x,Y,z,t)
    r=Pile()
    if roof=='mansard':
        h,i=2.9,1.35;a,b=w/2,d/2;c,e=a-i,b-i
        for p4 in([(-a,0,b),(a,0,b),(c,h,e),(-c,h,e)],[(a,0,-b),(-a,0,-b),(-c,h,-e),(c,h,-e)],[(a,0,b),(a,0,-b),(c,h,-e),(c,h,e)],[(-a,0,-b),(-a,0,b),(-c,h,e),(-c,h,-e)]):r.quad('slate',p4)
        r.quad('lead',[(-c,h,e),(c,h,e),(c,h,-e),(-c,h,-e)])
        for s,(x,z,t,l) in {'s':(0,b,0,w),'n':(0,-b,math.pi,w),'e':(a,0,math.pi/2,d),'w':(-a,0,-math.pi/2,d)}.items():
            if s not in sides:continue
            n=max(2,round(l/3.05))
            for k in range(n):
                u=(k+.5)*l/n-l/2;dm=Pile();opening(dm,'stone',0,.45,1.05,1.5,1.35,2.2,0,'sash','frame',.1);dm.box('lead',1.6,.12,1.6,0,2.2,-.6)
                for q in(-.675,.675):dm.quad('slate',[(q,0,0),(q,0,-1.5),(q,2.2,-1.5),(q,2.2,0)])
                dm.into(r,x+u*math.cos(t)-.35*math.sin(t),.05,z-u*math.sin(t)-.35*math.cos(t),t)
    else:
        for s in(-1,1):r.box(wall,w,.95,.25,0,0,s*(d/2-.13));r.box('stone',w+.1,.1,.36,0,.95,s*(d/2-.13));r.box(wall,.25,.95,d-.5,s*(w/2-.13),0,0);r.box('stone',.36,.1,d,s*(w/2-.13),.95,0)
        r.box('lead',w-.4,.05,d-.4,0,.05,0);r.box('white',3.2,2.6,4,w*.15,0,-d*.1);r.box('iron',1.2,1,1.2,-w*.25,.1,d*.1)
    for k in range(2):
        x=w*R(-.4,.4);r.box('red' if wall!='sand' else 'sand',.75,1.9+(2.2 if roof=='mansard' else 0),1.5,x,0,-d*.2)
        for u in(-.4,0,.4):r.box('tiles',.24,.45,.24,x,1.9+(2.2 if roof=='mansard' else 0),-d*.2+u)
    r.into(city,cx,Y+top,cz,0)
LOOK=[('red',6,1,'mansard'),('cream',5,0,'mansard'),('sand',6,2,'flat'),('white',5,1,'mansard'),('brown',6,0,'flat'),('cream',6,2,'flat'),('red',5,0,'flat'),('sand',5,1,'mansard')]
it=iter(LOOK*9)
def look():return next(it)
W=17.;city=Pile();L=58
xs=[(X0-1-W-L,X0-1-W),(X0-1,X1+1),(X1+1+W,X1+1+W+L)];zs=[(Z0-1-W-L,Z0-1-W),(Z0-1,Z1+1),(Z1+1+W,Z1+1+W+L)]
def split(a,b,first):
    out=[];n=max(1,round((b-a)/first));
    for i in range(n):out.append((a+(b-a)*i/n,a+(b-a)*(i+1)/n))
    return out
D=13.
for i,(a,b) in enumerate(xs):
    for j,(c,d) in enumerate(zs):
        if i==j==1:continue
        # Which sides of the block look at our two streets.
        zside={0:'s',2:'n'}.get(j);xside={0:'e',2:'w'}.get(i)
        if zside:
            z0,z1=(d-D,d) if zside=='s' else (c,c+D);parts=split(a,b,18 if i!=1 else 13)
            for k,(u,v) in enumerate(parts):
                corner=(i==0 and k==len(parts)-1) or (i==2 and k==0);f,g,h,r=look();s=zside+(xside if corner else '')
                if i==1:s=zside+('w' if k==0 else '')+('e' if k==len(parts)-1 else '')
                building(city,u,z0,v,z1,g,f,h,s,r)
        if xside:
            x0,x1=(b-D,b) if xside=='e' else (a,a+D)
            lo,hi=(c,d-D) if zside=='s' else (c+D,d) if zside=='n' else (c,d)
            for k,(u,v) in enumerate(split(lo,hi,18)):
                f,g,h,r=look();s=xside+('ns' if j==1 else '');building(city,x0,u,x1,v,g,f,h,s,r)
# What closes the streets far away.
for x in(X0-1-W/2,X1+1+W/2):
    for z,s in((Z0-1-W-L-22,'s'),(Z1+1+W+L+22,'n')):
        f,g,h,r=look();building(city,x-16,z-6,x+16,z+6,g,f,h,s,'mansard')
for z in(Z0-1-W/2,Z1+1+W/2):
    for x,s in((X0-1-W-L-22,'e'),(X1+1+W+L+22,'w')):
        f,g,h,r=look();building(city,x-6,z-16,x+6,z+16,g,f,h,s,'mansard')
# ---------------------------------------------------------------- ground
g=city;B=140
g.quad('road',[(-B,Y-.15,B),(B+20,Y-.15,B),(B+20,Y-.15,-B),(-B,Y-.15,-B)],[(-B,B),(B+20,B),(B+20,-B),(-B,-B)])
def pave(a,c,b,d):
    k=3.4;g.box('pave',b-a+2*k,.15,d-c+2*k,(a+b)/2,Y-.15,(c+d)/2);g.box('kerb',b-a+2*k+.3,.14,d-c+2*k+.3,(a+b)/2,Y-.15,(c+d)/2)
for i,(a,b) in enumerate(xs):
    for j,(c,d) in enumerate(zs):pave(a,c,b,d)
for s in(X0-1-W/2,X1+1+W/2):
    for k in range(-13,14):
        z=8+k*6
        if min(abs(z-(Z0-1-W/2)),abs(z-(Z1+1+W/2)))>W/2+1:g.box('paint',.12,.012,2.6,s,Y-.15,z)
for s in(Z0-1-W/2,Z1+1+W/2):
    for k in range(-13,15):
        x=11+k*6
        if min(abs(x-(X0-1-W/2)),abs(x-(X1+1+W/2)))>W/2+1:g.box('paint',2.6,.012,.12,x,Y-.15,s)
# Zebra crossings at the corners.
for x in(X0-1-W/2,X1+1+W/2):
    for z in(Z0-1+.1,Z1+1-.1+0):
        for k in range(8):g.box('paint',.55,.012,2.6,x-4.2+k*1.2,Y-.15,z+(1 if z>5 else -1)*-1.0)
# ---------------------------------------------------------------- cars
def car(paint):
    """A car as a smooth skin over a few rings, used many times."""
    col=bpy.data.collections.new('car '+paint)
    def skin(name,rings,mats,pick):
        me=bpy.data.meshes.new(name);n=len(rings[0]);v=[(x,-z,y) for ring in rings for x,y,z in ring];f=[(a*n+b,a*n+b+1,(a+1)*n+b+1,(a+1)*n+b) for a in range(len(rings)-1) for b in range(n-1)];caps=[tuple(range(n)),tuple(range((len(rings)-1)*n,len(rings)*n))[::-1]]
        me.from_pydata(v,[],f+caps);[me.materials.append(M[m]) for m in mats]
        for k,q in enumerate(me.polygons):q.use_smooth=True;q.material_index=pick(k//(n-1),k%(n-1)) if k<len(f) else 0
        import bmesh;bm=bmesh.new();bm.from_mesh(me);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(me);bm.free()
        o=bpy.data.objects.new(name,me);m=o.modifiers.new('s','SUBSURF');m.levels=m.render_levels=2;col.objects.link(o)
    B=[(-2.2,.42,.74,.66),(-2.17,.30,.90,.80),(-1.9,.24,.97,.88),(-1.3,.22,.98,.91),(-.3,.20,.95,.92),(.7,.20,.93,.92),(1.3,.22,.88,.90),(1.85,.25,.78,.86),(2.14,.30,.68,.76),(2.2,.40,.58,.60)]
    body=[[(x,lo,-w*.86),(x,lo+.12,-w),(x,(lo+hi)/2+.04,-w*1.015),(x,hi-.07,-w*.975),(x,hi-.005,-w*.86),(x,hi+.03,0),(x,hi-.005,w*.86),(x,hi-.07,w*.975),(x,(lo+hi)/2+.04,w*1.015),(x,lo+.12,w),(x,lo,w*.86)] for x,lo,hi,w in B]
    skin('body',body,[paint],lambda a,b:0)
    C=[(-1.95,.90,.66,.70),(-1.25,1.34,.58,.80),(-.45,1.44,.60,.82),(.15,1.40,.58,.82),(.62,1.20,.60,.80),(1.15,.86,.66,.74)]
    cab=[[(x,.88,-b),(x,(.88+h)/2,-(b*.55+t*.45)),(x,h-.045,-t),(x,h,-t*.72),(x,h+.02,0),(x,h,t*.72),(x,h-.045,t),(x,(.88+h)/2,b*.55+t*.45),(x,.88,b)] for x,h,t,b in C]
    skin('cabin',cab,['carglass',paint],lambda a,b:1 if a in(1,2) and 2<=b<=5 else 0)
    p=Pile()
    for s in(-1,1):p.box(paint,.07,.5,.03,-.32,.90,s*.735);p.box('tyre',2.6,.09,.02,0,.24,s*.925);p.box(paint,.16,.1,.14,.78,.95,s*.92)
    for x in(-1.35,1.35):
        for s in(-1,1):
            for rr,m,o in((.385,'tyre',.925),(.33,'rubber',.945),(.215,'rim',.955),(.06,'tyre',.962)):
                v=p.v.setdefault(m,[]);i=len(v);c=[(x+rr*math.cos(t*math.pi/16),.335+rr*math.sin(t*math.pi/16)) for t in range(32)];v+=[(u,w,s*o) for u,w in c]+[(u,w,s*(o-.16)) for u,w in c]
                f=p.f.setdefault(m,[]);f.append(tuple(range(i,i+32)));f+=[(i+t,i+(t+1)%32,i+32+(t+1)%32,i+32+t) for t in range(32)];p.uv.setdefault(m,[]).extend([(0,0)]*160)
    for s in(-1,1):p.box('bulb2',.1,.11,.36,2.1,.60,s*.56);p.box('tail',.08,.12,.34,-2.17,.72,s*.56)
    p.box('tyre',.06,.16,.9,2.17,.36,0);p.box('white',.03,.1,.44,-2.2,.56,0)
    for o in p.build('car'):S.collection.objects.unlink(o);col.objects.link(o)
    return col
plain('carglass',(.012,.015,.018),.05,coat=1);plain('rubber',(.02,.02,.02),.85);plain('rim',(.5,.5,.52),.3,.8);plain('tyre',(.012,.012,.012),.9);plain('bulb2',(.8,.8,.75),.2);plain('tail',(.35,.01,.01),.2)
CARS=[(.30,.32,.34),(.03,.05,.09),(.45,.44,.42),(.16,.02,.02),(.02,.02,.022),(.10,.14,.13)]
for i,c in enumerate(CARS):plain(f'car{i}',c,.3,.35,coat=1)
FLEET=[car(f'car{i}') for i in range(6)];n=0
TREES=[];LAMPS=[];PARKED=[]
def kerbside(along,fixed,lo,hi,sign,skip):
    """Trees, lamps and cars along one edge of a street. sign points from the houses to the road."""
    global n
    k=lo
    while k<hi:
        if not any(a<k<b for a,b in skip):
            t=fixed+sign*2.75;pos=(k,t) if along=='x' else (t,k);(LAMPS if n%3==2 else TREES).append(pos);n+=1
            if random.random()<.62:
                q=fixed+sign*4.65;u=k+3.3;
                if not any(a-3<u<b+3 for a,b in skip):
                    turn=(0 if random.random()<.5 else math.pi)+(0 if along=='x' else math.pi/2);PARKED.append((u,q,turn) if along=='x' else (q,u,turn))
        k+=7.2
sx=[(X0-1-W,X0-1),(X1+1,X1+1+W)];sz=[(Z0-1-W,Z0-1),(Z1+1,Z1+1+W)]
kerbside('x',Z1+1+W,X0-1-W-L+3,X1+1+W+L,-1,sx);kerbside('x',Z0-1-W,X0-1-W-L+3,X1+1+W+L,1,sx)
kerbside('z',X0-1-W,Z0-1-W-L+3,Z1+1+W+L,1,sz);kerbside('z',X1+1+W,Z0-1-W-L+3,Z1+1+W+L,-1,sz)
# Our own pavement has lamps and low trees, further out only.
city.build('city')
# ---------------------------------------------------------------- borrowed models (Poly Haven, CC0)
def borrow(a,keep):
    with bpy.data.libraries.load(f'{ROOT}/ph/{a}/{a}.blend') as (src,dst):dst.objects=list(src.objects)
    c=bpy.data.collections.new(a);hide=bpy.data.collections.new(a+' parts')
    for o in dst.objects:
        if o is None:continue
        (c if keep(o) else hide).objects.link(o)
    return c
def put(c,x,y,z,s,turn):
    o=bpy.data.objects.new(c.name,None);o.instance_type='COLLECTION';o.instance_collection=c;o.location=(x,-z,y);o.scale=(s,s,s);o.rotation_euler=(0,0,turn);S.collection.objects.link(o)
def centred(c):
    bpy.context.view_layer.update();o=next(iter(c.objects));o.location=(0,0,0)
tree=borrow('tree_small_02',lambda o:o.type=='CURVE');centred(tree)
head=borrow('street_lamp_02',lambda o:o.type=='MESH')
shrub=borrow('shrub_02',lambda o:o.name=='shrub_02_b_LOD1');centred(shrub)
for x,z,t in PARKED:put(random.choice(FLEET),x,Y-.15,z,1,t)
for x,z in TREES:put(tree,x,Y,z,R(1.45,1.9),R(0,6.28))
post=Pile()
for x,z in LAMPS:
    post.box('iron',.14,3.2,.14,x,Y,z);post.box('iron',.34,.35,.34,x,Y,z);put(head,x,Y+3.1,z,.62,0);post.box('bulb',.16,.22,.16,x,Y+3.62,z)
    if EVE:
        l=bpy.data.lights.new('lamp','POINT');l.energy=420;l.color=(1,.62,.32);l.shadow_soft_size=.16;o=bpy.data.objects.new('lamp',l);o.location=(x,-z,Y+4.25);S.collection.objects.link(o)
post.build('posts')
bpy.context.view_layer.update();so=next(iter(shrub.objects));tall=max(so.dimensions);print('shrub',[round(v,2) for v in so.dimensions],len(city.plants),flush=True)
for x,y,z in city.plants:put(shrub,x,y,z,R(.8,1.15)/tall,R(0,6.28))
# ---------------------------------------------------------------- sky
w=bpy.data.worlds.new('sky');S.world=w;w.use_nodes=True;n,l=w.node_tree.nodes,w.node_tree.links;e=n.new('ShaderNodeTexEnvironment');e.image=bpy.data.images.load(f"{ROOT}/ph/{'qwantani_dusk_2_puresky' if EVE else 'kloofendal_48d_partly_cloudy_puresky'}.hdr")
wi,he=e.image.size;px=np.empty(wi*he*4,dtype=np.float32);e.image.pixels.foreach_get(px);lum=px.reshape(he,wi,4)[:,:,:3].sum(2);small=lum[:he//8*8,:wi//8*8].reshape(he//8,8,wi//8,8).mean((1,3));r,c=np.unravel_index(small.argmax(),small.shape);u=(c+.5)/small.shape[1];az=-(u-.5)*2*math.pi # Blender: u=.5 looks along +x, and u grows clockwise
want=math.atan2(-.74,-.5);print('SUN at',round(math.degrees(az)),'wanted',round(math.degrees(want)),'up',round((r/small.shape[0]-.5)*180),flush=True)
tc=n.new('ShaderNodeTexCoord');mp=n.new('ShaderNodeMapping');mp.inputs['Rotation'].default_value=(0,0,az-want);l.new(tc.outputs['Generated'],mp.inputs[0]);l.new(mp.outputs[0],e.inputs[0]);gr=n.new('ShaderNodeMix');gr.data_type='RGBA';gr.blend_type='MULTIPLY';gr.inputs[0].default_value=1;gr.inputs[7].default_value=(.50,.78,1.35,1) if EVE else (1,1,1.02,1);l.new(e.outputs[0],gr.inputs[6]);l.new(gr.outputs[2],n['Background'].inputs[0]);n['Background'].inputs[1].default_value=.55 if EVE else 1
w.mist_settings.start=18;w.mist_settings.depth=230;w.mist_settings.falloff='LINEAR'
# ---------------------------------------------------------------- camera and render
S.render.engine='CYCLES';C=S.cycles;C.device='CPU';C.samples=SPP;C.use_adaptive_sampling=True;C.adaptive_threshold=.03;C.use_denoising=True;C.denoiser='OPENIMAGEDENOISE';C.max_bounces=6;C.diffuse_bounces=3;C.glossy_bounces=3;C.transparent_max_bounces=14;C.sample_clamp_indirect=4;C.caustics_reflective=C.caustics_refractive=False;C.use_light_tree=True
S.render.use_persistent_data=True;S.render.threads_mode='FIXED';S.render.threads=10
S.view_settings.view_transform='AgX';S.view_settings.look='AgX - Medium High Contrast';S.view_settings.exposure=0.75 if EVE else 1.3
S.view_layers[0].use_pass_mist=True;S.render.image_settings.file_format='PNG'
cam=bpy.data.cameras.new('eye');co=bpy.data.objects.new('eye',cam);S.collection.objects.link(co);S.camera=co;cam.clip_end=900;co.location=((X0+X1)/2,-(Z0+Z1)/2,1.6)
if MODE=='look':
    cam.angle=math.radians(75);S.render.resolution_x=EDGE;S.render.resolution_y=EDGE*9//16;S.render.image_settings.file_format='PNG'
    for name,(x,z),yaw,pitch in(('south',(3,8.3),math.radians(-70),-.16),('east',(23.8,7.3),math.radians(-20),-.1)):
        co.location=(x,-z,1.6);co.rotation_euler=(math.pi/2+pitch,0,yaw-math.pi/2);S.render.filepath=f'{ROOT}/pano/look-{HOUR}-{name}.png';t=time.time();bpy.ops.render.render(write_still=True);print('TOOK',name,round(time.time()-t),flush=True)
else:
    cam.angle=math.pi/2;S.render.image_settings.file_format='PNG';S.render.image_settings.color_depth='8'
    # Faces as a cube map wants them: +x, -x, +z and -z of the plan, then up and down.
    dm=bpy.data.materials.new('distance');dm.use_nodes=True;n,l=dm.node_tree.nodes,dm.node_tree.links;cd=n.new('ShaderNodeCameraData');mr=n.new('ShaderNodeMapRange');mr.inputs[1].default_value=15;mr.inputs[2].default_value=130;em=n.new('ShaderNodeEmission');l.new(cd.outputs['View Distance'],mr.inputs[0]);l.new(mr.outputs[0],em.inputs[0]);l.new(em.outputs[0],n['Material Output'].inputs[0])
    for name,d,up in(('pz',(0,-1,0),0),('px',(1,0,0),0),('nx',(-1,0,0),0),('nz',(0,1,0),0),('ny',(0,0,-1),1),('py',(0,0,1),1)):
        if MODE!='all' and name not in MODE.split(','):continue
        e=EDGE if not up else EDGE//2;S.render.resolution_x=S.render.resolution_y=e;C.samples=SPP if name in('pz','px','nx') else SPP//2
        if up:co.rotation_euler=(0,0,0) if name=='ny' else (math.pi,0,0)
        else:co.rotation_euler=Vector(d).to_track_quat('-Z','Y').to_euler()
        S.render.filepath=f'{ROOT}/pano/{HOUR}-{name}.png';t=time.time();bpy.ops.render.render(write_still=True);print('TOOK',name,round(time.time()-t),flush=True)
        if HOUR=='day' and not up:
            vl=S.view_layers[0];vl.material_override=dm;C.samples=4;C.use_denoising=False;S.view_settings.view_transform='Raw';S.view_settings.look='None';x=S.view_settings.exposure;S.view_settings.exposure=0;S.render.filepath=f'{ROOT}/pano/far-{name}.png';bpy.ops.render.render(write_still=True)
            vl.material_override=None;C.use_denoising=True;S.view_settings.view_transform='AgX';S.view_settings.look='AgX - Medium High Contrast';S.view_settings.exposure=x
