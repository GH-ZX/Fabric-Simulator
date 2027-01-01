#!/usr/bin/env python3
"""Fit the MakeHuman skin to the human-muscle-rig skeleton and write assets/people/*.js.

  python3 tools/body/bake_body.py --makehuman DIR --rig DIR --skins DIR --out assets/people

See tools/body/README.md for where the inputs come from and their licences.
Needs numpy, scipy, pillow, trimesh and embreex.
"""
import argparse, base64, gzip, json, struct
from pathlib import Path
import numpy as np
import scipy.sparse as sp
from scipy.spatial import cKDTree

DM = 0.1  # MakeHuman works in decimetres
# Muscle and weight settings measured in the body types study for this project.
SHAPES = {
    'female': dict(height=.38, average=(.42, .75), slim=(.45, .4), muscular=(.95, .75), fuller=(.2, 1.)),
    'male': dict(height=.37, average=(.45, .7), slim=(.4, .2), muscular=(.95, .65), fuller=(.3, 1.)),
}
NAMES = ['average', 'slim', 'muscular', 'fuller']
RACES = ['african', 'asian', 'caucasian']


# ---------- inputs ----------
def read_obj(path):
    v, vt, groups, group = [], [], {}, None
    for line in open(path):
        p = line.split()
        if not p: continue
        if p[0] == 'v': v.append([float(x) for x in p[1:4]])
        elif p[0] == 'vt': vt.append([float(x) for x in p[1:3]])
        elif p[0] == 'g': group = p[1]; groups.setdefault(group, [])
        elif p[0] == 'f': groups[group].append([[int(a) - 1 if a else -1 for a in c.split('/')[:2]] for c in p[1:]])
    return np.array(v), np.array(vt), groups


def read_glb(path):
    b = Path(path).read_bytes()
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n]); data = b[28 + n:]
    types = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
    width = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4, MAT4=16)

    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]
        t = np.dtype(types[a['componentType']]); w = width[a['type']]
        off = v.get('byteOffset', 0) + a.get('byteOffset', 0); stride = v.get('byteStride') or t.itemsize * w
        raw = np.frombuffer(data, 'u1', (a['count'] - 1) * stride + t.itemsize * w, off)
        out = np.lib.stride_tricks.as_strided(raw, (a['count'], t.itemsize * w), (stride, 1)).copy().view(t).reshape(-1, w)
        return out / np.iinfo(t).max if a.get('normalized') else out
    prims = []
    for p in j['meshes'][0]['primitives']:
        A = p['attributes']
        prims.append(dict(p=acc(A['POSITION']).astype(float), n=acc(A['NORMAL']).astype(float), uv=acc(A['TEXCOORD_0']).astype(float),
                          j=acc(A['JOINTS_0']).astype(int), w=acc(A['WEIGHTS_0']).astype(float), f=acc(p['indices']).reshape(-1, 3).astype(int)))
    joints = [j['nodes'][i]['name'] for i in j['skins'][0]['joints']]
    return prims, joints


class MakeHuman:
    def __init__(self, root):
        d = Path(root) / 'makehuman/data'
        self.targets = d / 'targets'
        self.v, self.vt, self.groups = read_obj(d / '3dobjs/base.obj')
        rig = json.load(open(d / 'rigs/default.mhskel'))
        self.bones, self.joints = rig['bones'], rig['joints']
        self.weights = json.load(open(d / 'rigs/default_weights.mhw'))['weights']

    def target(self, name):
        out = np.zeros_like(self.v)
        path = self.targets / (name + '.target')
        if not path.exists(): raise FileNotFoundError(path)
        for line in open(path):
            p = line.split()
            if len(p) == 4 and not line.startswith('#'): out[int(p[0])] = [float(x) for x in p[1:]]
        return out

    def body(self, sex, muscle, weight, height):
        """Compose an adult body the way MakeHuman's own sliders do."""
        def split(x, names=('min', 'average', 'max')):
            return {names[0]: max(0, 1 - 2 * x), names[1]: 1 - abs(2 * x - 1), names[2]: max(0, 2 * x - 1)}
        v = self.v.copy()
        for age, years in (('young', .68), ('old', .32)):   # about forty, clearly adult
            for r in RACES: v += years * self.target(f'macrodetails/{r}-{sex}-{age}') / 3
            for mk, mv in split(muscle).items():
                for wk, wv in split(weight).items():
                    f = years * mv * wv
                    if f < 1e-6: continue
                    tag = f'{sex}-{age}-{mk}muscle-{wk}weight'
                    v += f * self.target(f'macrodetails/universal-{tag}')
                    for hk, hv in split(height).items():
                        if hk != 'average' and hv > 0: v += f * hv * self.target(f'macrodetails/height/{tag}-{hk}height')
                    v += f * .2 * self.target(f'macrodetails/proportions/{tag}-idealproportions')
        return v


# ---------- small geometry helpers ----------
def unit(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def arc(a, b):
    """Shortest rotation taking direction a to b."""
    a, b = unit(a), unit(b); c = np.cross(a, b); d = a @ b
    k = np.array([[0, -c[2], c[1]], [c[2], 0, -c[0]], [-c[1], c[0], 0]])
    return np.eye(3) + k + k @ k / (1 + d)


def about(axis, t):
    x, y, z = unit(axis); k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(t) * k + (1 - np.cos(t)) * k @ k


def kabsch(a, b):
    u, _, vt = np.linalg.svd((a - a.mean(0)).T @ (b - b.mean(0)))
    d = np.sign(np.linalg.det(vt.T @ u.T))
    return vt.T @ np.diag([1, 1, d]) @ u.T


def segment(a0, a1, b0, b1, radial, R=None):
    """Affine map: a0→b0, a1→b1, scaled along the bone and by `radial` across it."""
    R = arc(a1 - a0, b1 - b0) if R is None else R
    d = unit(b1 - b0); along = np.linalg.norm(b1 - b0) / np.linalg.norm(a1 - a0)
    M = (radial * np.eye(3) + (along - radial) * np.outer(d, d)) @ R
    return M, b0 - M @ a0


def tri_normals(v, quads):
    n = np.zeros_like(v); c = np.cross(v[quads[:, 2]] - v[quads[:, 0]], v[quads[:, 3]] - v[quads[:, 1]])
    for k in range(4): np.add.at(n, quads[:, k], c)
    return unit(n)


def adjacency(quads, n):
    e = np.vstack([quads[:, [k, (k + 1) % 4]] for k in range(4)]); e = np.vstack([e, e[:, ::-1]])
    A = sp.csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)); A.data[:] = 1
    return sp.diags(1 / np.maximum(A.sum(1).A1 if hasattr(A.sum(1), 'A1') else np.asarray(A.sum(1)).ravel(), 1)) @ A


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


# ---------- the fit ----------
FINGERS = {1: 'thumb', 2: 'index', 3: 'middle', 4: 'ring', 5: 'little'}


def fit_transforms(mh, V, J, eyes, skull_top):
    """One affine map per MakeHuman bone, taking the body V to the rig's rest pose J."""
    def head(b): return V[mh.joints[mh.bones[b]['head']]].mean(0)
    def tail(b): return V[mh.joints[mh.bones[b]['tail']]].mean(0)
    hips = lambda P: (P[0] + P[1]) / 2
    hip_m = hips([head('upperleg01.L'), head('upperleg01.R')]); hip_r = hips([J['thigh_l'], J['thigh_r']])
    neck_m, neck_r = head('neck01'), J['neck_01']
    s = np.linalg.norm(neck_r - hip_r) / np.linalg.norm(neck_m - hip_m)   # overall size
    T = {}
    # Trunk: scale about the hips and shear so that the base of the neck lands on the rig's.
    M = np.eye(3) * s; up = neck_m - hip_m; M[:, 1] += (neck_r - hip_r - s * up) / up[1]
    trunk = (M, hip_r - M @ hip_m)
    for b in ['root', 'pelvis.L', 'pelvis.R', 'spine01', 'spine02', 'spine03', 'spine04', 'spine05', 'breast.L', 'breast.R']: T[b] = trunk
    # Head: eyes to eyes, crown to crown.
    eye_m = (V[mh.joints['eye.L____head']].mean(0) + V[mh.joints['eye.R____head']].mean(0)) / 2
    top_m = V[:13380, 1].max()
    skull = V[:13380][bone_share(mh, 13380, lambda b: b in ('head', 'jaw') or 'oris' in b or 'temporalis' in b) > .8]
    chin_m = skull[(np.abs(skull[:, 0]) < .02) & (skull[:, 2] > eye_m[2] - .03), 1].min()
    sy = (skull_top[1] - skull_top[0] + .009) / (top_m - chin_m); sz = (eyes[2] - skull_top[2] + .005) / (eye_m[2] - skull[:, 2].min())
    print('  head scale %.3f %.3f against body %.3f' % (sy, sz, s))
    Mh = np.diag([(sy + sz) / 2 * .985, sy, sz]); t = eyes - Mh @ eye_m; t[1] = skull_top[1] + .006 - sy * top_m; cranial = (Mh, t)
    for b in mh.bones:
        if b not in T: T[b] = cranial
    Mn, tn = segment(neck_m, head('head'), neck_r, cranial[0] @ head('head') + cranial[1], s)
    for b in ['neck01', 'neck02', 'neck03']: T[b] = (Mn, tn)
    for S, o in (('.L', '_l'), ('.R', '_r')):
        g = lambda n: J[n + o]
        col = segment(head('clavicle' + S), head('upperarm01' + S), g('clavicle'), g('upper_arm'), s)
        # the collarbone only swings a little, so keep it close to the trunk's own map
        T['clavicle' + S] = (.5 * trunk[0] + .5 * col[0], .5 * trunk[1] + .5 * col[1]); T['shoulder01' + S] = col
        ua = segment(head('upperarm01' + S), head('lowerarm01' + S), g('upper_arm'), g('forearm'), s)
        T['upperarm01' + S] = T['upperarm02' + S] = ua
        # Hand by its knuckles, then share the forearm's twist along its length.
        mk = np.array([head('wrist' + S)] + [head(f'finger{k}-1{S}') for k in (2, 3, 4, 5)])
        rk = np.array([g('hand')] + [g(FINGERS[k] + '_01') for k in (2, 3, 4, 5)])
        Rh = kabsch(mk, rk); hs2 = np.linalg.norm(rk[1:] - rk[0], axis=1).mean() / np.linalg.norm(mk[1:] - mk[0], axis=1).mean()
        T['wrist' + S] = (Rh * hs2, rk.mean(0) - hs2 * Rh @ mk.mean(0))
        for k in range(1, 5): T[f'metacarpal{k}{S}'] = T['wrist' + S]
        a0, a1 = head('lowerarm01' + S), head('wrist' + S); R0 = arc(a1 - a0, g('hand') - g('forearm'))
        D = Rh @ R0.T; axis = unit(g('hand') - g('forearm'))
        q = np.array([D[2, 1] - D[1, 2], D[0, 2] - D[2, 0], D[1, 0] - D[0, 1]])
        w = np.sqrt(max(0, 1 + np.trace(D))) / 2; tw = 2 * np.arctan2((q / (4 * max(w, 1e-6))) @ axis, w)
        T['twist' + S] = tw
        for b, share in (('lowerarm01', .25), ('lowerarm02', .75)):
            T[b + S] = segment(a0, a1, g('forearm'), g('hand'), s, about(axis, tw * share) @ R0)
        # Fingers follow the hand, then straighten or curl joint by joint.
        for k, f in FINGERS.items():
            R = Rh
            for i in (1, 2, 3):
                b = f'finger{k}-{i}{S}'; h, t = head(b), tail(b); r0 = g(f'{f}_0{i}')
                r1 = g(f'{f}_0{i + 1}') if i < 3 else None
                if r1 is None:
                    Mx = last; T[b] = (Mx, r0 - Mx @ h); continue
                R = arc(R @ (t - h), r1 - r0) @ R
                T[b] = segment(h, head(f'finger{k}-{i + 1}{S}'), r0, r1, hs2, R); last = T[b][0]
        th = segment(head('upperleg01' + S), head('lowerleg01' + S), g('thigh'), g('shin'), s)
        sh = segment(head('lowerleg01' + S), head('foot' + S), g('shin'), g('foot'), s)
        T['upperleg01' + S] = T['upperleg02' + S] = th; T['lowerleg01' + S] = T['lowerleg02' + S] = sh
        toe = np.mean([head(f'toe{k}-1{S}') for k in range(1, 6)], 0)
        a, b2 = toe - head('foot' + S), g('toes') - g('foot')
        yaw = np.arctan2(b2[0], b2[2]) - np.arctan2(a[0], a[2])
        fs = np.hypot(b2[0], b2[2]) / np.hypot(a[0], a[2]); Rf = about(np.array([0, 1., 0]), yaw) * s
        T['foot' + S] = (Rf, g('foot') - Rf @ head('foot' + S))
        for b in mh.bones:
            if b.startswith('toe') and b.endswith(S): T[b] = T['foot' + S]
    return T, s


def skin_by(mh, V, T, n):
    out = np.zeros((n, 3)); total = np.zeros(n)
    for b, rows in mh.weights.items():
        idx = np.array([r[0] for r in rows]); w = np.array([r[1] for r in rows]); ok = idx < n
        idx, w = idx[ok], w[ok]; M, t = T[b]
        np.add.at(out, idx, w[:, None] * (V[idx] @ M.T + t)); np.add.at(total, idx, w)
    return out / total[:, None]


def bone_share(mh, n, test):
    out = np.zeros(n); total = np.zeros(n)
    for b, rows in mh.weights.items():
        idx = np.array([r[0] for r in rows]); w = np.array([r[1] for r in rows]); ok = idx < n
        np.add.at(total, idx[ok], w[ok])
        if test(b): np.add.at(out, idx[ok], w[ok])
    return out / np.maximum(total, 1e-9)


def catmull_clark(quads, n):
    """Subdivision as one sparse matrix, plus the corners each new point comes from."""
    edges, ef = {}, []
    for fi, q in enumerate(quads):
        for k in range(4):
            a, b = int(q[k]), int(q[(k + 1) % 4]); key = (min(a, b), max(a, b))
            if key not in edges: edges[key] = len(edges); ef.append([])
            ef[edges[key]].append(fi)
    E = np.array(list(edges)); ne, nf = len(E), len(quads)
    F = sp.csr_matrix((np.full(nf * 4, .25), (np.repeat(np.arange(nf), 4), quads.ravel())), (nf, n))
    r, c, d = [], [], []; border = np.zeros(n, bool)
    for i, fs in enumerate(ef):
        if len(fs) == 2: r += [i] * 2; c += fs; d += [.25, .25]
        else: border[E[i]] = True
    inner = np.array([len(f) == 2 for f in ef])
    mid = sp.csr_matrix((np.full(ne * 2, .5), (np.repeat(np.arange(ne), 2), E.ravel())), (ne, n))
    EP = sp.diags(np.where(inner, .5, 1.)) @ mid + sp.csr_matrix((d, (r, c)), (ne, nf)) @ F
    val = np.bincount(quads.ravel(), minlength=n).astype(float); val[val == 0] = 1
    VF = sp.csr_matrix((np.ones(nf * 4), (quads.ravel(), np.repeat(np.arange(nf), 4))), (n, nf))
    VE = sp.csr_matrix((np.ones(ne * 2), (E.ravel(), np.repeat(np.arange(ne), 2))), (n, ne))
    inv = sp.diags(1 / val)
    VP = inv @ inv @ VF @ F + 2 * inv @ inv @ VE @ mid + sp.diags(np.maximum(val - 3, 0) / val)
    keep = sp.diags(border.astype(float)); VP = sp.diags(1. - border) @ VP + keep
    parents = np.vstack([np.repeat(np.arange(n)[:, None], 4, 1), np.hstack([E, E]), quads])
    out = []
    for fi, q in enumerate(quads):
        ids = [n + edges[(min(int(q[k]), int(q[(k + 1) % 4])), max(int(q[k]), int(q[(k + 1) % 4])))] for k in range(4)]
        c = n + ne + fi
        for k in range(4): out.append([int(q[k]), ids[k], c, ids[k - 1]])
    return sp.vstack([VP, EP, F]).tocsr(), parents, np.array(out)


def pack(obj):
    """Typed arrays go in one block after a JSON header, gzipped and base64 encoded like the other assets."""
    head, blobs, at = {}, [], 0
    for k, v in obj.items():
        if isinstance(v, np.ndarray):
            raw = v.tobytes(); raw += b'\0' * (-len(raw) % 4)
            head[k] = dict(type=v.dtype.str.lstrip('<|'), at=at, length=int(v.size)); blobs.append(raw); at += len(raw)
        else: head[k] = v
    h = json.dumps(head, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
    return struct.pack('<I', len(h)) + h + b''.join(blobs)


def write_js(path, key, raw):
    gz = gzip.compress(raw, 9, mtime=0)
    path.write_text(f"(window.peopleData||={{}})[{json.dumps(key)}]='{base64.b64encode(gz).decode()}';\n")
    print(f'  {path.name}: {path.stat().st_size / 1e6:.2f} MB')


def main():
    ap = argparse.ArgumentParser()
    for a in ('makehuman', 'rig', 'skins', 'out'): ap.add_argument('--' + a, required=True)
    ap.add_argument('--debug'); args = ap.parse_args()
    out = Path(args.out); out.mkdir(parents=True, exist_ok=True)
    mh = MakeHuman(args.makehuman)
    from fit_skin import bake_sex
    for sex in ('female', 'male'): bake_sex(mh, sex, Path(args.rig), Path(args.skins), out, args.debug)


if __name__ == '__main__': main()
