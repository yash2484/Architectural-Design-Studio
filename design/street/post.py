# Haze, glow and a colour grade on the rendered faces, without seams between the four sides.
import sys,os,numpy as np
from PIL import Image,ImageFilter
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../studio/scene/street/');E=2048
def rd(p,e=E):
    a=Image.open(p).convert('RGB');a=a if a.size==(e,e) else a.resize((e,e),Image.LANCZOS);return np.asarray(a,dtype=np.float32)/255
def zen(e):return np.array((.30,.40,.66),dtype=np.float32)
for h in sys.argv[1:]:
    have=lambda f:f'pano/{h}-{f}.png' if os.path.exists(f'pano/{h}-{f}.png') and os.path.getsize(f'pano/{h}-{f}.png')>1.5e6 else f'pano/{h}-pz.png'
    eve=h=='evening';ring=['pz','nx','nz','px'] # to the right each time
    F=[rd(have(f)) for f in ring]
    haze=np.array((.30,.33,.47) if eve else (.80,.85,.90),dtype=np.float32);most=.42 if eve else .38
    for i,f in enumerate(ring):
        p=f'pano/far-{f}.png'
        a=np.asarray(Image.open(p).convert('RGBA').filter(ImageFilter.GaussianBlur(.8)),dtype=np.float32)/255;d=np.clip(a[...,0],0,1)*a[...,3];solid=a[...,3:4]
        # Blue hour: the sky goes down to a deep blue overhead and stays light along the roofs.
        y=np.linspace(0,1,E,dtype=np.float32)[:,None,None];up=np.clip(1-y/.5,0,1)**.8
        if eve:F[i]=F[i]*solid+(1-solid)*F[i]*((1-up)*np.array((.80,.78,.86),dtype=np.float32)+up*np.array((.30,.40,.66),dtype=np.float32));F[i]=F[i]*(.9+.1*(1-solid))
        else:F[i]=F[i]*(1-solid)+solid*(F[i]**.80)
        w=most*d[...,None]**1.3;F[i]=F[i]*(1-w)+haze*w
    wide=np.concatenate([F[-1][:,-256:],*F,F[0][:,:256]],1);lum=wide.max(2,keepdims=True);hot=wide*np.clip((lum-(.80 if eve else .96))/.2,0,1)
    im=Image.fromarray((hot*255).astype(np.uint8));glow=sum(k*np.asarray(im.filter(ImageFilter.GaussianBlur(r)),dtype=np.float32)/255 for r,k in ((6,.20),(22,.20),(70,.22)) )*(1 if eve else .4)
    wide=1-(1-wide)*(1-np.clip(glow,0,1))
    wide=np.clip(wide,0,1);s=wide*wide*(3-2*wide);wide=wide*.82+s*.18
    if not eve:wide=wide*np.array((1.02,1.0,.975),dtype=np.float32)
    for i,f in enumerate(ring):Image.fromarray((np.clip(wide[:,256+i*E:256+(i+1)*E],0,1)*255+.5).astype(np.uint8)).save(f'{OUT}{h}-{f}.webp',quality=86,method=4)
    top=np.array((.30,.40,.66),dtype=np.float32)
    for f in('py','ny'):
        p=f'pano/{h}-{f}.png';a=Image.open(p).convert('RGB').resize((E,E),Image.LANCZOS) if os.path.exists(p) else Image.new('RGB',(E,E),(60,70,100));a=Image.fromarray((np.asarray(a)*(zen(E) if eve and f=='py' else 1)).clip(0,255).astype(np.uint8));a.rotate(180).save(f'{OUT}{h}-{f}.webp',quality=82)
    print(h,sum(os.path.getsize(f'{OUT}{h}-{f}.webp') for f in ring+['py','ny'])//1024,'KB')
