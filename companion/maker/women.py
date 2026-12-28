# Two things the character creator's face starts from, both measured on sixteen women of the Microsoft Rocketbox library (MIT):
#   women.npy  the mean of the ICT Face Model's shapes that fits them best, one row of 100 numbers (kept here, because face.py needs it)
#   raw.npy    an average of nine of their photographed faces, laid out for that model (skin.py paints from it; about 50 MB, so it isn't kept)
#   photo-N.png  the same for each of the sixteen alone; the starting faces wear these
#   pip install bpy numpy pillow scipy
#   python maker/women.py <ICT-FaceKit checkout> <Rocketbox checkout> <folder for raw.npy> [photos]
import glob, os, sys
import bpy
import numpy as np
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree
ICT, ROCKETBOX, OUT = sys.argv[1:4]; D = f'{ICT}/FaceXModel/'; HERE = os.path.dirname(os.path.abspath(__file__))

# ---- the face model ----
def rd(f):
    v=[];vt=[];F=[]
    for l in open(f):
        if l[:2]=='v ': v.append(l.split()[1:4])
        elif l[:3]=='vt ': vt.append(l.split()[1:3])
        elif l[:2]=='f ': F.append([tuple(int(q or 0) for q in p.split('/')[:2]) for p in l.split()[1:]])
    return np.array(v,np.float32),np.array(vt,np.float32),F
v,vt,F=rd(D+'generic_neutral_mesh.obj')
only = lambda f: np.array([l.split()[1:4] for l in open(f) if l[:2] == 'v '], np.float32)
ID = np.array([only(f) for f in sorted(glob.glob(D + 'identity*.obj'))]) - v
fv = np.array([[a[0] - 1 for a in f] + [-1] * (4 - len(f)) for f in F], np.int32); ft = np.array([[a[1] - 1 for a in f] + [-1] * (4 - len(f)) for f in F], np.int32)
LM=[1225,1888,1052,367,1719,1722,2199,1447,966,3661,4390,3927,3924,2608,3272,4088,3443,268,493,1914,2044,1401,3615,4240,4114,2734,2509,978,4527,4942,4857,1140,2075,1147,4269,3360,1507,1542,1537,1528,1518,1511,3742,3751,3756,3721,3725,3732,5708,5695,2081,0,4275,6200,6213,6346,6461,5518,5957,5841,5702,5711,5533,6216,6207,6470,5517,5966]  # the usual 68 landmarks
M = dict(zip(fv[:9230].ravel(), ft[:9230].ravel())); M.pop(-1, None)

REST = v

# ---- the photographs: all share one layout, so they can simply be averaged ----
heads = sorted(glob.glob(f'{ROCKETBOX}/Assets/Avatars/Adults/Female_Adult_*/Textures/*head_color.tga')); A = np.array([np.asarray(Image.open(heads[i]).convert('RGB').crop((480, 180, 1560, 1160))) for i in (0, 1, 3, 6, 8, 10, 12, 14, 15)]).astype(np.float32)
# ICT uv landmark -> crop pixels (B=480,180)
half={17:(318,352),18:(352,326),19:(400,316),20:(450,322),21:(496,340),36:(345,407),37:(372,381),38:(428,377),39:(459,400),40:(428,425),41:(374,426),
31:(484,566),32:(516,566),48:(442,651),49:(480,631),50:(518,615),59:(470,676),58:(503,694),60:(451,651),61:(496,649),67:(496,652),
0:(140,400),2:(110,560),3:(130,650),4:(190,735),5:(300,785),6:(390,803),7:(470,812)}
mid={27:398,28:446,29:478,30:512,33:578,51:621,62:649,66:653,57:699,8:812}
C=543
cyl=np.c_[np.arctan2(v[:,0],v[:,2]+1.0)*8.5,v[:,1]]
P=[];Q=[]
mir=lambda i: {**{k:16-k for k in range(17)},**{k:43-k for k in range(17,27)},31:35,32:34,36:45,37:44,38:43,39:42,40:47,41:46,48:54,49:53,50:52,59:55,58:56,60:64,61:63,67:65}[i]
for k,(x,y) in half.items():
    u=cyl[LM[k]]; u2=cyl[LM[mir(k)]]; P+= [u,u2]; Q+=[(x,y),(2*C-x,y)]
for k,y in mid.items(): P.append(cyl[LM[k]]);Q.append((C,y))

def top(u,v):  # the vertex nearest a place on the unwrapped face
    ii=np.array([k for k in M if k<9409]); return cyl[ii[np.argmin(((vt[[M[k] for k in ii]]-[u,v])**2).sum(1))]]
for (u,v),(x,y) in {(.5,.93):(C,190),(.3,.92):(330,200),(.12,.88):(190,300),(.7,.92):(2*C-330,200),(.88,.88):(2*C-190,300),(.5,.15):(C,905),(.3,.15):(300,900),(.7,.15):(2*C-300,900)}.items(): P.append(top(u,v));Q.append((x,y))
tps=RBFInterpolator(np.array(P,float),np.array(Q,float),kernel='thin_plate_spline',smoothing=1e-5)
N=2048; 
# paint each vertex's place in the photograph across the triangles of the unwrapped face
px0=tps(cyl[:9409]); from scipy.interpolate import LinearNDInterpolator
ii=np.array([k for k in M if k<9409]); UV=vt[[M[k] for k in ii]]; ok0=UV[:,0]<=1; W=np.zeros((2,N,N),np.float32); cnt=np.zeros((N,N))
for q_v,q_t in zip(fv[:9230],ft[:9230]):
    for tr in ((0,1,2),(0,2,3)):
        if q_v[tr[2]]<0: continue
        t2=vt[q_t[list(tr)]]*[N,-N]+[0,N]; pv=px0[q_v[list(tr)]]; lo=np.floor(t2.min(0)).astype(int)-1; hi=np.ceil(t2.max(0)).astype(int)+2
        lo=np.clip(lo,0,N);hi=np.clip(hi,0,N); 
        if (hi<=lo).any(): continue
        Y,X=np.mgrid[lo[1]:hi[1],lo[0]:hi[0]]+.5; d=t2[1]-t2[0];e=t2[2]-t2[0];D=d[0]*e[1]-d[1]*e[0]
        if abs(D)<1e-9: continue
        s_=((X-t2[0,0])*e[1]-(Y-t2[0,1])*e[0])/D; t_=(d[0]*(Y-t2[0,1])-d[1]*(X-t2[0,0]))/D; k_=(s_>-.02)&(t_>-.02)&(s_+t_<1.02); r_=pv[0]+(pv[1]-pv[0])*s_[...,None]+(pv[2]-pv[0])*t_[...,None]
        for a_ in(0,1): W[a_,lo[1]:hi[1],lo[0]:hi[0]][k_]=r_[...,a_][k_]
m=A.mean(0); m=(m+m[:, np.clip(2*C-np.arange(1080),0,1079)])/2
o=np.stack([map_coordinates(m[...,c],[W[1],W[0]],order=3,mode='nearest') for c in range(3)],-1).clip(0,255)
os.makedirs(OUT, exist_ok=True); np.save(f'{OUT}/raw.npy', o.astype(np.float32))
for i in range(len(heads)):  # and each of them alone
    a = np.asarray(Image.open(heads[i]).convert('RGB').crop((480, 180, 1560, 1160))).astype(np.float32); Image.fromarray(np.uint8(np.stack([map_coordinates(a[..., c], [W[1], W[0]], order=3, mode='nearest') for c in range(3)], -1).clip(0, 255) + .5)).save(f'{OUT}/photo-{i}.png', compress_level=1)
if len(sys.argv) > 4: sys.exit()  # 'photos': the pictures only
# dense correspondence to every woman's head
r={}
for n in range(1,18):
    fs=glob.glob(f'{ROCKETBOX}/Assets/Avatars/Adults/Female_Adult_{n:02d}/Export/*_facial.fbx')
    if not fs: print('none',n); continue
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=fs[0])
    m=next(o for o in bpy.data.objects if o.type=='MESH'); d=m.data
    hi=[i for i,s in enumerate(d.materials) if s and 'head' in s.name.lower()]
    V=np.empty(len(d.vertices)*3,np.float32); d.vertices.foreach_get('co',V); V=V.reshape(-1,3)@np.array(m.matrix_world.to_3x3()).T+np.array(m.matrix_world.translation)
    d.calc_loop_triangles(); uv=d.uv_layers[0].data
    T=[t for t in d.loop_triangles if t.material_index in hi]
    tv=np.array([t.vertices[:] for t in T]); tu=np.array([[uv[l].uv[:] for l in t.loops] for t in T],np.float32)
    ks=[k.name for k in d.shape_keys.key_blocks] if d.shape_keys else []
    r[f'V{n}']=V; r[f'T{n}']=tv; r[f'U{n}']=tu
    print(n,len(V),len(T),[s.name for s in d.materials],V.min(0).round(2),V.max(0).round(2),len(ks), np.round(tu[:2].reshape(-1),3))
V=REST; nf=9409; uv=np.array([vt[M.get(i,0)] for i in range(nf)]); px=(px0+[480,180])/2048
ok=(uv[:,0]>.13)&(uv[:,0]<.87)&(uv[:,1]>.2)&(uv[:,1]<.86)&(uv[:,0]<1)
# leave out lids and lips' insides, where the picture has no surface
ID=ID.astype(float); fits=[]
for n in range(1,18):
    if f'V{n}' not in r or r[f'T{n}'].size==0: continue
    VV,T,U=r[f'V{n}'],r[f'T{n}'],r[f'U{n}'].copy(); U[...,1]=1-U[...,1]; 
    a,b,c=U[:,0],U[:,1],U[:,2]; cen=U.mean(1); k=cKDTree(cen).query(px,k=24)[1]
    d=(b-a)[k];e=(c-a)[k];q=px[:,None]-a[k]; D=d[...,0]*e[...,1]-d[...,1]*e[...,0]; D=np.where(abs(D)<1e-12,1e-12,D)
    s=(q[...,0]*e[...,1]-q[...,1]*e[...,0])/D; t=(d[...,0]*q[...,1]-d[...,1]*q[...,0])/D; inside=np.minimum(np.minimum(s,t),1-s-t); j=inside.argmax(1); I=np.arange(nf)
    good=ok&(inside[I,j]>-.02); kk=k[I,j]; tri=VV[T[kk]]; s,t=s[I,j],t[I,j]; X=(tri[:,0]*(1-s-t)[:,None]+tri[:,1]*s[:,None]+tri[:,2]*t[:,None])*100; X=np.c_[X[:,0],X[:,2],-X[:,1]]
    if X[good][:,0][uv[good][:,0]>.5].mean()<0: print('flip?')
    g_=np.where(good)[0]
    x=np.zeros(100); S=V[:nf].astype(float)
    for it in range(12):
        cur=S+np.tensordot(x,ID[:,:nf],1); a0,b0=cur[g_],X[g_]; ma,mb=a0.mean(0),b0.mean(0); uu,ss,vv=np.linalg.svd((a0-ma).T@(b0-mb)); R=(uu@np.diag([1,1,np.sign(np.linalg.det(uu@vv))])@vv); sc=(ss[0]+ss[1]+ss[2]*np.sign(np.linalg.det(uu@vv)))/((a0-ma)**2).sum()
        tgt=(b0-mb)@R.T/sc+ma-S[g_]; J=ID[:,g_].reshape(100,-1).T; err=np.linalg.norm((b0-mb)/sc-(a0-ma)@R,axis=1); wt=np.repeat(1/(1+(err/.3)**2),3)
        x=np.linalg.solve((J*wt[:,None]).T@J+30*np.eye(100),(J*wt[:,None]).T@tgt.ravel())
    fits.append(x); print(n,good.sum(),'err cm',err.mean().round(3),x[:6].round(2),'scale',sc.round(3))
np.save(f'{HERE}/women.npy', np.mean(fits, 0))
