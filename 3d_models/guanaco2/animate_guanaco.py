"""Rigs the static guanaco and bakes Idle / Walk / Wander / Death (30 fps), then exports GLB + FBX.
Run:  blender -b backup_static/guanaco.blend -P animate_guanaco.py      (animal faces -Y, Z up)"""
import bpy, math, os
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
FPS, GROUND = 30, -0.022
STRIDE, WALK_FRAMES = 0.60, 30              # 0.6 m per 1 s cycle -> 0.6 m/s
rad, sin, cos, pi = math.radians, math.sin, math.cos, math.pi

# ------------------------------------------------------------------ skeleton (rest, armature space)
B = {  # name: (parent, head, tail)
    'root':  (None, (0, 0, 0), (0, -.25, 0)),
    'body':  ('root', (0, .38, .95), (0, -.10, .98)),
    'chest': ('body', (0, -.10, .98), (0, -.475, 1.13)),
    'neck1': ('chest', (0, -.475, 1.13), (0, -.55, 1.29)),
    'neck2': ('neck1', (0, -.55, 1.29), (0, -.60, 1.42)),
    'neck3': ('neck2', (0, -.60, 1.42), (0, -.63, 1.56)),
    'neck4': ('neck3', (0, -.63, 1.56), (0, -.665, 1.705)),
    'head':  ('neck4', (0, -.665, 1.705), (0, -.93, 1.73)),
    'tail':  ('body', (0, .58, 1.00), (0, .68, .80)),
}
for s, x in (('L', 1), ('R', -1)):
    B[f'ear_{s}'] = ('head', (x*.06, -.69, 1.87), (x*.09, -.69, 2.03))
    B[f'rib_{s}'] = ('body', (x*.10, 0, .95), (x*.20, 0, .95))
    f = x*.115
    B[f'F_upper_{s}'] = ('chest', (f, -.350, .78), (f, -.352, .46))
    B[f'F_lower_{s}'] = (f'F_upper_{s}', (f, -.352, .46), (f, -.350, .12))
    B[f'F_hoof_{s}'] = (f'F_lower_{s}', (f, -.350, .12), (f, -.42, 0))
    h = x*.125
    B[f'H_thigh_{s}'] = ('body', (h, .38, .78), (h, .31, .56))
    B[f'H_shank_{s}'] = (f'H_thigh_{s}', (h, .31, .56), (h, .43, .34))
    B[f'H_cannon_{s}'] = (f'H_shank_{s}', (h, .43, .34), (h, .385, .12))
    B[f'H_hoof_{s}'] = (f'H_cannon_{s}', (h, .385, .12), (h, .33, 0))
ORDER = list(B)
HEAD = {n: Vector(b[1]) for n, b in B.items()}

scene = bpy.context.scene
scene.render.fps = FPS
mesh = bpy.data.objects['Guanaco']
ad = bpy.data.armatures.new('Guanaco_Rig')
arm = bpy.data.objects.new('Guanaco_Rig', ad)
mesh.users_collection[0].objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
for n, (p, h, t) in B.items():
    e = ad.edit_bones.new(n)
    e.head, e.tail = h, t
    if p: e.parent = ad.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')
REST = {n: ad.bones[n].matrix_local.to_3x3() for n in ORDER}

# ------------------------------------------------------------------ skin weights
def step(a, b, v):
    t = min(1, max(0, (v-a)/(b-a))); return t*t*(3-2*t)

def chain(z, bones, joints, blend=.045):
    """Split weight along a vertical leg: bones[i] above joints[i]."""
    w, above = {}, 1.0
    for bn, j in zip(bones, joints + [None]):
        k = 0.0 if j is None else step(j-blend, j+blend, z)
        w[bn] = above*(1 if j is None else k)
        above *= 1-k
    return w

RINGS = [((-.58, 1.055), (-.37, 1.21), 'chest', 'neck1'), ((-.67, 1.25), (-.44, 1.33), 'neck1', 'neck2'),
         ((-.70, 1.39), (-.50, 1.45), 'neck2', 'neck3'), ((-.72, 1.54), (-.54, 1.58), 'neck3', 'neck4'),
         ((-.74, 1.67), (-.59, 1.74), 'neck4', 'head')]

def weights(co):
    x, y, z = co; s = 'L' if x > 0 else 'R'
    if z > 1.0 and y < -.3:
        for a, b, p, q in RINGS:
            if min(math.dist((y, z), a), math.dist((y, z), b)) < .03: return {p: .5, q: .5}
        return {f'ear_{s}': 1} if z > 1.865 else {'head': 1}
    if z < .83 and y < -.2 and not (y > -.26 and .65 < z < .70):           # front leg
        w = chain(z, [f'F_upper_{s}', f'F_lower_{s}', f'F_hoof_{s}'], [.46, .115])
        k = step(.66, .80, z)*.7
        return {**{b: v*(1-k) for b, v in w.items()}, 'chest': k}
    if z < .83 and .2 < y < .52 and not (y < .235 and z > .65):            # hind leg
        w = chain(z, [f'H_{b}_{s}' for b in ('thigh', 'shank', 'cannon', 'hoof')], [.55, .34, .115])
        k = step(.62, .80, z)*.7
        return {**{b: v*(1-k) for b, v in w.items()}, 'body': k}
    if y > .58 and z < .95: return {'tail': 1}
    if y > .54: return {'body': .6, 'tail': .4} if y > .62 else {'body': 1}
    if y < -.2: return {'chest': .45, 'body': .25, f'rib_{s}': .3}
    return {'body': .5, f'rib_{s}': .5}

NV = len(mesh.data.vertices)
W = np.zeros((NV, len(ORDER))); CO = np.ones((NV, 4))
for n in ORDER: mesh.vertex_groups.new(name=n)
for v in mesh.data.vertices:
    CO[v.index, :3] = v.co
    for n, w in weights(v.co).items():
        if w > 1e-4:
            mesh.vertex_groups[n].add([v.index], w, 'REPLACE'); W[v.index, ORDER.index(n)] = w
assert np.allclose(W.sum(1), 1)
mesh.parent = arm
mesh.modifiers.new('Armature', 'ARMATURE').object = arm

# ------------------------------------------------------------------ pose maths
X, Y, Z = (Vector(v) for v in ((1, 0, 0), (0, 1, 0), (0, 0, 1)))
def R(deg, ax): return Matrix.Rotation(rad(deg), 3, ax)
def delta(parent, n, rot, loc=Vector()):
    return parent @ Matrix.Translation(HEAD[n]+loc) @ rot.to_4x4() @ Matrix.Translation(-HEAD[n])
def ang(v): return math.atan2(v[1], v[0])
def wrap(a): return (a+pi) % (2*pi)-pi
def rot2(v, a): return (v[0]*cos(a)-v[1]*sin(a), v[0]*sin(a)+v[1]*cos(a))
yz = lambda n: (HEAD[n].y, HEAD[n].z)
TOE = {f'{k}_{s}': Vector(B[f'{k}_hoof_{s}'][2]) for k in 'FH' for s in 'LR'}
LEGS = ['H_L', 'F_L', 'H_R', 'F_R']                      # walking footfall order (lateral sequence)
IKERR = [0.0]

def leg_ik(D, leg, toe, pitch, total_pitch):
    """Angles (abduct, joint pitches...) in radians which put the hoof tip on `toe` (root space)."""
    k, s = leg.split('_'); hind = k == 'H'
    names = [f'H_{b}_{s}' for b in ('thigh', 'shank', 'cannon', 'hoof')] if hind else [f'F_{b}_{s}' for b in ('upper', 'lower', 'hoof')]
    hip, mid, end, hoof = names[0], names[1], names[2], names[-1]
    f = rot2((HEAD[hoof].y-TOE[leg].y, HEAD[hoof].z-TOE[leg].z), pitch)
    tgt = Vector((toe.x, toe.y+f[0], toe.z+f[1]))
    c = 0.0
    if hind:
        hip_w = D @ HEAD[hip]
        c = .75*((tgt.y-hip_w.y)-(HEAD[hoof].y-HEAD[hip].y))/.66 + .45*pitch
        u = rot2((HEAD[end].y-HEAD[hoof].y, HEAD[end].z-HEAD[hoof].z), c)
        tgt += Vector((0, u[0], u[1]))
    v = D.inverted() @ tgt - HEAD[hip]
    a = math.atan2(-v.x, -v.z)
    t = (v.y, -math.hypot(v.x, v.z))
    r1 = (yz(mid)[0]-yz(hip)[0], yz(mid)[1]-yz(hip)[1]); r2 = (yz(end)[0]-yz(mid)[0], yz(end)[1]-yz(mid)[1])
    l1, l2, d = math.hypot(*r1), math.hypot(*r2), math.hypot(*t)
    IKERR[0] = max(IKERR[0], d-(l1+l2))
    d = min(l1+l2-1e-5, max(abs(l1-l2)+1e-3, d))
    a1 = ang(t)-math.acos(max(-1, min(1, (l1*l1+d*d-l2*l2)/(2*l1*d))))
    e = (d*cos(ang(t)), d*sin(ang(t))); kn = (l1*cos(a1), l1*sin(a1))
    th1 = wrap(a1-ang(r1)); th2 = wrap(ang((e[0]-kn[0], e[1]-kn[1]))-ang(r2)-th1)
    out = [a, th1, th2]
    if hind: out.append(wrap(c-total_pitch-th1-th2))
    out.append(wrap(pitch-total_pitch-sum(out[1:])))
    return names, out

BASE = dict(bz=0, by=0, bx=0, roll=0, pitch=0, byaw=0, chest=0, n1=0, n2=0, n3=0, n4=0, head=0, stretch=0,
            nyaw=0, hyaw=0, nside=0, hside=0, ear=0, earR=0, tail=0, tailside=0, breath=0, fk=0, tuck=0, lift=0)
TUCK = {'F': (0, -62, 105, 35), 'H': (0, -38, 62, -48, 25)}             # folded legs while falling
FK = {}     # leg -> angles in degrees, used by Death via 'fk'

def solve(P, feet=None, root=None):
    """Pose -> {bone: (rest-space rotation, rest-space offset)}, {bone: deform matrix}."""
    P = {**BASE, **P}
    feet = feet or {l: (TOE[l], 0.0) for l in LEGS}
    loc = Vector((P['bx'], P['by'], P['bz']))
    nk = lambda v, yaw=0, side=0: R(yaw, Z) @ R(side, Y) @ R(v, X)
    up = lambda n: (Vector(B[n][1])-Vector(B[B[n][0]][1])).normalized()*P['stretch']
    J = {'root': (root.to_3x3(), root.translation) if root else (Matrix.Identity(3), Vector()),
         'body': (R(P['byaw'], Z) @ R(P['roll'], Y) @ R(P['pitch'], X), loc),
         'chest': (R(P['chest'], X), Vector()),
         'neck1': (nk(P['n1'], P['nyaw']*.4, P['nside']), Vector()),
         'neck2': (nk(P['n2'], P['nyaw']*.3), up('neck2')), 'neck3': (nk(P['n3'], P['nyaw']*.3), up('neck3')),
         'neck4': (nk(P['n4']), up('neck4')), 'head': (nk(P['head'], P['hyaw'], P['hside']), up('head')),
         'tail': (R(P['tailside'], Y) @ R(P['tail'], X), Vector()),
         'ear_L': (R(P['ear'], X), Vector()), 'ear_R': (R(P['ear']+P['earR'], X), Vector()),
         'rib_L': (Matrix.Identity(3), Vector((.022, 0, -.012))*P['breath']),
         'rib_R': (Matrix.Identity(3), Vector((-.022, 0, -.012))*P['breath'])}
    I = Matrix.Identity(4)
    body = delta(I, 'body', *J['body']); chest = delta(body, 'chest', *J['chest'])
    for l in LEGS:
        par, tp = (body, P['pitch']) if l[0] == 'H' else (chest, P['pitch']+P['chest'])
        names, a = leg_ik(par, l, feet[l][0], feet[l][1], rad(tp))
        if P['fk'] > 0: a = [q*(1-P['fk'])+rad(g*(1-P['tuck'])+h*P['tuck'])*P['fk'] for q, g, h in zip(a, FK[l], TUCK[l[0]])]
        for i, n in enumerate(names):
            r = Matrix.Rotation(a[i+1], 3, X)
            J[n] = ((Matrix.Rotation(a[0], 3, Y) @ r) if i == 0 else r, Vector())
    J['body'] = (J['body'][0], loc+Vector((0, 0, P['lift'])))          # after IK: moves the whole animal
    D = {}
    for n in ORDER:
        D[n] = delta(D[B[n][0]] if B[n][0] else I, n, *J[n])
    return J, D

def skin(D):
    M = np.array([np.array(D[n]) for n in ORDER])
    return np.einsum('vb,bij,vj->vi', W, M, CO)[:, :3]

def keyed(keys, t):
    """Monotone cubic through (time, {param: value}) keys; missing params are 0."""
    out = {}
    T = [k[0] for k in keys]
    i = max(0, min(len(T)-2, sum(t >= q for q in T)-1)); h = T[i+1]-T[i]; u = min(1, max(0, (t-T[i])/h))
    for p in {p for _, k in keys for p in k}:
        V = [k.get(p, 0) for _, k in keys]
        S = [(V[j+1]-V[j])/(T[j+1]-T[j]) for j in range(len(T)-1)]
        m = lambda j: 0 if j in (0, len(T)-1) or S[j-1]*S[j] <= 0 else 2*S[j-1]*S[j]/(S[j-1]+S[j])
        out[p] = ((2*u**3-3*u*u+1)*V[i]+(u**3-2*u*u+u)*h*m(i)+(3*u*u-2*u**3)*V[i+1]+(u**3-u*u)*h*m(i+1))
    return out

def add(*ps):
    o = {}
    for p in ps:
        for k, v in p.items(): o[k] = o.get(k, 0)+v
    return o
def mul(p, f): return {k: v*f for k, v in p.items()}

# ------------------------------------------------------------------ baking
arm.animation_data_create()
REPORT = []
MOVES = ('root', 'body', 'neck2', 'neck3', 'neck4', 'head', 'rib_L', 'rib_R')
def bake(name, n, fn, loop):
    act = bpy.data.actions.new(name); act.use_fake_user = True; act.id_root = 'OBJECT'   # glTF skips actions without it
    frames = n+1 if loop else n
    data = {b: ([], []) for b in ORDER}; low = 9; IKERR[0] = 0; first = last = None; worst = 0
    for f in range(frames):
        e0 = IKERR[0]; J, D = fn(f/n if loop else f/(n-1))
        if IKERR[0] > e0: worst = f
        v = skin(D); low = min(low, v[:, 2].min())
        if f == 0: first = v
        last = v
        for b in ORDER:
            r, l = J[b]; m = REST[b]; q = (m.transposed() @ r @ m).to_quaternion()
            qs = data[b][0]
            if qs and qs[-1].dot(q) < 0: q.negate()
            qs.append(q); data[b][1].append(m.transposed() @ l)
    for b in ORDER:
        path = f'pose.bones["{b}"].'
        for prop, size, vals in (('rotation_quaternion', 4, data[b][0]), ('location', 3, data[b][1])):
            if prop == 'location' and b not in MOVES: continue
            for i in range(size):
                fc = act.fcurves.new(path+prop, index=i, action_group=b)
                fc.keyframe_points.add(frames)
                fc.keyframe_points.foreach_set('co', [c for f in range(frames) for c in (f, vals[f][i])])
                for k in fc.keyframe_points: k.interpolation = 'LINEAR'
                fc.update()
    REPORT.append(f"CLIP {name}: {n} frames {n/FPS:.2f}s loop={loop} lowest={low-GROUND:+.3f} ik_overreach={IKERR[0]:+.4f}@{worst}"
                  + (f" seam={np.abs(first-last).max():.5f}" if loop else ""))
    return act

# ---- shared layers
def breathe(sec, rate=2.0):
    b = sin(2*pi*sec/rate)
    return dict(breath=.5+.5*b, bz=.004*b, n1=-.9*b, head=.7*b)

GRAZE = dict(pitch=8, chest=9, by=-.01, bz=-.03, n1=58, n2=44, n3=18, n4=4, head=-66, stretch=.035, ear=10, tail=-4)
HEADV = W[:, ORDER.index('head')] >= .5
lo, hi = 0.0, 22.0                                     # dip the front end just enough for the mouth to reach the grass
for _ in range(20):
    GRAZE['pitch'] = (lo+hi)/2
    if skin(solve(GRAZE)[1])[HEADV, 2].min() > GROUND+.012: lo = GRAZE['pitch']
    else: hi = GRAZE['pitch']
REPORT.append(f"graze pitch solved: {GRAZE['pitch']:.1f} deg")

def graze(w, sec):
    """w = 0..1 how far down; nibbling and tugging only when the head is down."""
    k = w**6
    bite = max(0, sin(2*pi*sec/1.1))**3
    chew = sin(2*pi*sec*2.2)
    return add(mul(GRAZE, w), dict(head=k*(-9*bite+1.5*chew), n4=-k*5*bite, n1=-k*1.2*bite,
                                   nyaw=k*7*sin(2*pi*sec/4.4), hside=k*3*chew*(1-bite)))

# ---- Idle: 12 s loop. Breathes and looks around, then puts the head down, grazes, comes up chewing.
IDLE_S = 12
def idle(t):
    s = t*IDLE_S
    w = step(4.0, 5.5, s)*(1-step(9.6, 11.0, s))
    look = step(.6, 1.2, s)*(1-step(2.6, 3.3, s))
    flick = sum(math.exp(-((s-c)/.09)**2) for c in (1.5, 1.8, 3.6, 8.2))
    chew = sin(2*pi*s*2)*(step(10.6, 11.0, s)*(1-step(11.6, 12, s)))
    return solve(add(breathe(s), graze(w, s-5.5),
                     dict(nyaw=24*look, hyaw=12*look, earR=-22*flick, head=1.6*chew, hside=2.5*chew,
                          tailside=9*sin(2*pi*s/1.5)*(step(6, 6.5, s)*(1-step(8.5, 9, s))), bx=.006*sin(2*pi*s/IDLE_S))))

# ---- gait: feet are planted in world space, so they cannot slide
SWING = .25
OFF = {l: i*.25 for i, l in enumerate(LEGS)}             # one hoof in the air at a time

def feet_at(phi, place, n=None):
    """place(phi) -> world Matrix of the body; n = number of cycles (None = endless)."""
    out = {}
    for l in LEGS:
        u = phi-OFF[l]; k = math.floor(u); u -= k
        if n is not None:
            if k < 0: k, u = -1, .5
            if k >= n: k, u = n-1, .5
        def plant(j):
            if n is not None: return place(0 if j < 0 else n if j == n-1 else j+OFF[l]+.625) @ TOE[l]
            return place(j+OFF[l]+.625) @ TOE[l]
        last = n is not None and k >= n-1
        if 0 <= u < SWING and k >= 0 or (n is None and u < SWING):
            q = u/SWING; e = step(0, 1, q)
            p = plant(k-1).lerp(plant(k), e); p.z += .085*sin(pi*q)**1.2
            pitch = 24*(1-step(0, .75, q))
            if n is not None and k == 0: pitch = 24*step(0, .25, q)*(1-step(.25, .85, q))
        else:
            p = plant(k); pitch = 0 if last or k < 0 else 24*step(.80, 1.0, u)
        out[l] = (p, pitch)
    return out

def walk_body(phi, amt=1.0):
    a = 2*pi*phi
    return mul(dict(bz=-.044+.009*cos(2*a), bx=.012*sin(a-.6), roll=1.4*sin(a-.6), pitch=.9*sin(2*a), byaw=1.5*sin(a),
                    n1=4+2.2*sin(2*a+.7), n3=1.5*sin(2*a+.2), head=-3-2.4*sin(2*a+.4), nyaw=-1.5*sin(a), ear=5+3*sin(2*a),
                    tail=3*sin(2*a+.5), tailside=6*sin(a)), amt)

def to_root(feet, root):
    inv = root.inverted()
    return {l: (inv @ p, rad(pitch)) for l, (p, pitch) in feet.items()}

def walk(t):
    place = lambda ph: Matrix.Translation((0, -STRIDE*ph, 0))
    return solve(add(walk_body(t), dict(breath=.5+.5*sin(2*pi*t))), to_root(feet_at(t, place), place(t)))

# ---- Wander: closed, irregular route with a grazing stop and a look-around stop. Root bone carries the motion.
PTS = [Vector((x*.8, y*.8, 0)) for x, y in ((0, 0), (.4, -1.4), (1.8, -2.2), (3.1, -1.4), (3.1, 0), (2.7, 1.4), (1.5, 2.3), (.3, 1.5))]
curve, knots = [], []
for i in range(len(PTS)):
    p0, p1, p2, p3 = (PTS[(i+j) % len(PTS)] for j in (-1, 0, 1, 2)); knots.append(len(curve))
    for q in range(60):
        u = q/60
        curve.append(.5*(2*p1+(p2-p0)*u+(2*p0-5*p1+4*p2-p3)*u*u+(3*p1-p0-3*p2+p3)*u**3))
curve.append(PTS[0].copy())
cum = np.concatenate([[0], np.cumsum([(b-a).length for a, b in zip(curve, curve[1:])])])
tan = [(curve[min(i+1, len(curve)-1)]-curve[i-1]) if i else curve[1]-curve[-2] for i in range(len(curve))]
tan[-1] = tan[0]
psi = np.unwrap([math.atan2(d.x, -d.y) for d in tan])
PX, PY = [p.x for p in curve], [p.y for p in curve]
def on_path(s):
    return Matrix.Translation((np.interp(s, cum, PX), np.interp(s, cum, PY), 0)) @ Matrix.Rotation(float(np.interp(s, cum, psi)), 4, 'Z')

stops = [0.0, cum[knots[3]], cum[knots[6]], cum[-1]]
PAUSE = [('graze', 4.6), ('look', 3.0), ('rest', 1.0)]
PLAN, tt = [], 0.0
for i in range(3):
    s0, s1 = stops[i], stops[i+1]; n = round((s1-s0)/STRIDE)+1
    PLAN.append(('walk', tt, n*WALK_FRAMES/FPS, s0, s1, n)); tt += n*WALK_FRAMES/FPS
    PLAN.append((PAUSE[i][0], tt, PAUSE[i][1], s1, s1, 0)); tt += PAUSE[i][1]
WANDER_FRAMES = round(tt*FPS)

def wander(t):
    sec = t*WANDER_FRAMES/FPS
    kind, t0, dur, s0, s1, n = [p for p in PLAN if sec >= p[1]-1e-6][-1]
    u = sec-t0
    br = dict(breath=.5+.5*sin(2*pi*round(tt/2)*sec/tt))
    if kind == 'walk':
        phi = min(n, u/dur*n)
        dist = lambda ph: s0+(s1-s0)/(n-1)*(ph*ph/2 if ph < 1 else ph-.5 if ph < n-1 else n-1-(n-ph)**2/2)
        place = lambda ph: on_path(dist(min(n, max(0, ph))))
        root = place(phi); amt = step(0, 1, phi)*(1-step(n-1, n, phi))
        ahead = float(np.interp(min(dist(phi)+.45, cum[-1]), cum, psi)-np.interp(dist(phi), cum, psi))
        turn = max(-28, min(28, math.degrees(ahead)))*amt
        low = .22*sin(pi*phi/n)**2                                  # head carried a bit lower mid-route
        return solve(add(walk_body(phi, amt), br, dict(nyaw=turn, n1=20*low, n2=14*low, head=-18*low)), to_root(feet_at(phi, place, n), root), root)
    root = on_path(s1); P = br
    if kind == 'graze':
        P = add(P, graze(step(0, 1.2, u)*(1-step(dur-1.2, dur, u)), u-1.2))
    elif kind == 'look':
        P = add(P, keyed([(0, {}), (.6, dict(nyaw=-32, hyaw=-14, n1=-4)), (1.4, dict(nyaw=-32, hyaw=-14, n1=-4, ear=-8)),
                          (2.1, dict(nyaw=22, hyaw=12)), (2.5, dict(nyaw=22, hyaw=12)), (dur, {})], u))
    return solve(P, None, root)

# ---- Death: 2 s. Recoils, front knees buckle, hindquarters follow, rolls on its side, neck and head land last.
DEATH_FRAMES = 60
FK.update({'F_L': (15, -34, 30, 10), 'F_R': (-3, -12, 12, 14), 'H_L': (13, 6, 14, -10, 10), 'H_R': (-3, 24, -4, 2, 16)})
LIE = dict(pitch=1, by=-.06, bx=-.38, bz=-.72, ear=20, fk=1, n1=22, n2=11, n3=6, head=5, tail=8)
NECKV = W[:, [ORDER.index(b) for b in ('neck1', 'neck2', 'neck3', 'neck4', 'head', 'ear_L', 'ear_R')]].sum(1) > .5
lo, hi = 0.0, 1.5                                      # let the neck droop until head and flank both touch the ground
for _ in range(20):
    g = (lo+hi)/2
    z = skin(solve(dict(LIE, roll=-90, nside=-11*g, nyaw=-18*g))[1])[:, 2]
    if z[NECKV].min() > z[~NECKV].min(): lo = g
    else: hi = g
DROOP = dict(nside=-11*g, nyaw=-18*g)
REPORT.append(f"death neck droop solved: {g:.2f}")
DEATH = [
    (0.00, {}),
    (0.10, dict(pitch=-3, by=.03, bz=-.02, n1=-8, n2=-5, head=-10, ear=25)),
    (0.30, dict(pitch=17, by=-.03, bz=-.09, chest=4, n1=8, n2=6, head=8, ear=25, roll=-4, tail=10, bx=-.02)),
    (0.42, dict(pitch=14, by=-.06, bz=-.30, chest=3, n1=8, n2=8, n3=4, head=4, ear=25, roll=-16, nside=8, bx=-.08, fk=.35, tuck=1)),
    (0.52, dict(pitch=6, by=-.06, bz=-.52, n1=12, n2=8, n3=3, ear=22, roll=-48, nside=20, nyaw=8, bx=-.22, fk=1, tuck=1, tail=12)),
    (0.63, dict(LIE, roll=-92, nside=14, nyaw=10, hside=8, tuck=.75)),
    (0.73, dict(LIE, roll=-88, **DROOP, tuck=.3)),
    (0.80, dict(LIE, roll=-90, **mul(DROOP, .6), hside=3, tuck=.08)),
    (0.88, dict(LIE, roll=-90, **DROOP)),
    (1.00, dict(LIE, roll=-90, **DROOP)),
]
def death(t):
    P = add(keyed(DEATH, t), mul(breathe(0), 1-step(0, .3, t)))
    J, D = solve(P)
    P['lift'] = GROUND-skin(D)[:, 2].min()                         # always resting on the ground
    return solve(P)

ACT = {'Idle': bake('Idle', IDLE_S*FPS, idle, True), 'Walk': bake('Walk', WALK_FRAMES, walk, True),
       'Wander': bake('Wander', WANDER_FRAMES, wander, True), 'Death': bake('Death', DEATH_FRAMES, death, False)}
for pb in arm.pose.bones: pb.rotation_mode = 'QUATERNION'

# diagnostics: muzzle height when grazing, and what touches the ground when dead
for label, (J, D) in (('graze', idle(7.0/12)), ('dead', death(1))):
    v = skin(D); hi = v[:, 2]
    part = {b: round(float((hi[W[:, i] >= .5]).min()-GROUND), 3) for i, b in enumerate(ORDER) if (W[:, i] >= .5).any()}
    REPORT.append(f"{label}: {part}")
REPORT.append(f"wander plan: {[(p[0], round(p[1], 1), round(p[2], 1)) for p in PLAN]} length {cum[-1]:.1f} m")

# ------------------------------------------------------------------ save + export
arm.animation_data.action = ACT['Idle']
scene.frame_start, scene.frame_end = 0, IDLE_S*FPS-1
scene.frame_set(0)
arm.show_in_front = True; ad.display_type = 'STICK'
out = os.path.join(HERE, 'guanaco')
bpy.ops.wm.save_as_mainfile(filepath=out+'.blend')
print('\n'.join(REPORT), flush=True)
import addon_utils
for m in ('io_scene_gltf2', 'io_scene_fbx'): addon_utils.enable(m, default_set=True)   # this session only, prefs are not saved
bpy.ops.object.select_all(action='DESELECT')
mesh.select_set(True); arm.select_set(True); bpy.context.view_layer.objects.active = arm
bpy.ops.export_scene.gltf(filepath=out+'.glb', export_format='GLB', use_selection=True, export_skins=True,
                          export_animations=True, export_force_sampling=True, export_yup=True)
bpy.ops.export_scene.fbx(filepath=out+'.fbx', use_selection=True, object_types={'ARMATURE', 'MESH'}, add_leaf_bones=False,
                         bake_anim=True, bake_anim_use_all_actions=True, bake_anim_use_nla_strips=False,
                         bake_anim_force_startend_keying=True, mesh_smooth_type='FACE', apply_scale_options='FBX_SCALE_ALL')
print('DONE')
