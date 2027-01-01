"""The part of the bake that works on one body: contact with the muscles, clothing, weights, skin texture."""
import io, json
import numpy as np
import scipy.sparse as sp
import trimesh
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.spatial import cKDTree
from bake_body import (DM, NAMES, SHAPES, adjacency, bone_share, catmull_clark, fit_transforms, pack, read_glb,
                       skin_by, smoothstep, tri_normals, unit, write_js)

N = 13380   # points of the MakeHuman body itself; the rest of the file is helper geometry
REGIONS = ['head', 'neck', 'shoulder', 'chest', 'upper_back', 'abdomen', 'waist', 'lower_back', 'hip', 'glutes',
           'upper_arm', 'elbow', 'forearm', 'hand', 'thigh', 'hamstring', 'knee', 'shin', 'calf', 'foot']


def push_out(P, quads, A, parts, allow, fat=.0025, rounds=3):
    """Move the skin out wherever a muscle or bone would show through it.

    `parts` pairs a piece of anatomy with how much each skin point belongs to it, so an arm is never
    pushed by the chest beside it, or one thigh by the other.
    """
    for _ in range(rounds):
        n = tri_normals(P, quads); lift = .024; need = np.zeros(len(P))
        for mesh, belongs in parts:
            who = np.where(belongs > .02)[0]; o = P[who] + n[who] * lift
            loc, ray, tri = mesh.ray.intersects_location(o, -n[who], multiple_hits=False)
            facing = (mesh.face_normals[tri] * n[who][ray]).sum(1) > .25
            d = np.linalg.norm(loc - o[ray], axis=1); up = np.where(facing & (d < .045), lift - d + fat, 0)
            need[who[ray]] = np.maximum(need[who[ray]], up * belongs[who[ray]])
        need = np.clip(need, 0, .02) * allow
        disp = need.copy()
        for _ in range(10): disp = np.maximum(A @ disp, need * .9)
        for _ in range(5): disp = .5 * disp + .5 * (A @ disp)
        P = P + n * disp[:, None]
    return P


def garment(P, J, arm, sex):
    """Distance in metres to the nearest hem, positive on the cloth. Interpolated per pixel for a clean edge."""
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    hip = J['thigh_l'][1]; body = (.35 - arm) * .12
    shorts = np.minimum(np.minimum(hip + .125 - y, y - (hip - .19)), body)
    if sex == 'male': return shorts
    low = J['spine_04'][1] - .032; top = J['upper_arm_l'][1]; front = z > J['upper_arm_l'][2] - .01
    neck = np.where(front, top - .055 + .9 * np.maximum(x - .045, 0), top - .035 + .5 * np.maximum(x - .045, 0))
    band = np.minimum(y - low, neck - y)
    strap = np.minimum(np.minimum(.017 - np.abs(x - .078), y - (top - .07)), (top + .075 - y))
    return np.maximum(shorts, np.maximum(np.minimum(band, (.16 - arm) * .10), strap))


def classify(P, J, n, share):
    """Plain names for the places a learner would point at."""
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    r = np.full(len(P), REGIONS.index('chest')); R = REGIONS.index
    front = n[:, 2] > 0; hip = J['thigh_l'][1]; rib = J['spine_03'][1]
    r[:] = np.where(front, R('chest'), R('upper_back'))
    r[(y < rib) & front] = R('abdomen'); r[(y < rib) & ~front] = R('lower_back')
    r[(y < rib + .03) & (y > hip + .09) & (np.abs(n[:, 0]) > .72)] = R('waist')
    r[(y < hip + .09)] = R('hip'); r[(y < hip + .09) & (n[:, 2] < -.25)] = R('glutes')
    leg = share['leg'] > .5; knee = J['shin_l'][1]; ankle = J['foot_l'][1]
    thigh = (leg & (y < hip - .03)) | (y < hip - .09)
    r[thigh] = np.where(front[thigh], R('thigh'), R('hamstring'))
    r[(y < hip + .02) & (y > hip - .1) & (n[:, 2] < -.25)] = R('glutes')
    r[y < knee + .055] = R('knee'); low = y < knee - .06; r[low] = np.where(front[low], R('shin'), R('calf'))
    r[y < ankle + .035] = R('foot')
    arm = share['arm'] > .5; el, wr, sh = J['forearm_l'][1], J['hand_l'][1], J['upper_arm_l'][1]
    r[arm] = R('upper_arm'); r[(arm | (share['girdle'] > .5)) & (y > sh - .055) & (x > J['upper_arm_l'][0] - .03)] = R('shoulder')
    r[arm & (y < el + .035)] = R('elbow'); r[arm & (y < el - .035)] = R('forearm'); r[arm & (y < wr + .012)] = R('hand')
    r[share['neck'] > .5] = R('neck'); r[share['head'] > .55] = R('head')
    return r


def transfer_weights(P, n, rig_p, rig_j, rig_w, names, share, A):
    """Take joint weights from the muscles and bones right under the skin, so all three layers bend together."""
    J = len(names); idx = {k: i for i, k in enumerate(names)}
    side = np.array([-1 if k.endswith('_r') else 1 if k.endswith('_l') else 0 for k in names])
    arm_joint = np.array([any(s in k for s in ('upper_arm', 'forearm', 'radius', 'hand', 'index', 'middle', 'ring', 'little', 'thumb', 'biceps_arm', 'triceps_arm')) and 'trapezius' not in k for k in names])
    hand_joint = np.array([any(k.startswith(s) for s in ('hand', 'index', 'middle', 'ring', 'little', 'thumb')) for k in names])
    dense = np.zeros((len(rig_p), J)); np.put_along_axis(dense, rig_j, 0, 1)
    for k in range(rig_j.shape[1]): np.add.at(dense, (np.arange(len(rig_p)), rig_j[:, k]), rig_w[:, k])
    dense /= dense.sum(1, keepdims=True)
    rig_arm = dense[:, arm_joint].sum(1); W = np.zeros((len(P), J)); k = 40
    for s in (-1, 1):
        for is_arm in (False, True):
            want = (P[:, 0] * s >= 0) & ((share['arm'] > .5) == is_arm)
            have = np.where((rig_p[:, 0] * s > -.006) & ((rig_arm > .5) == is_arm))[0]
            t = cKDTree(rig_p[have]); d, i = t.query(P[want] - n[want] * .004, k=k)
            w = np.exp(-(d / (d[:, :8].mean(1, keepdims=True) * 1.5 + .002)) ** 2) + 1e-9
            W[want] = np.einsum('ij,ijk->ik', w / w.sum(1, keepdims=True), dense[have][i])
    # The head moves as one piece.
    h = smoothstep(.55, .9, share['head'])[:, None]; W *= 1 - h; W[:, idx['head']] += h[:, 0]
    fine = (share['hand'] > .5) | (share['foot'] > .5)
    for it in range(14):
        S = A @ W; mix = np.where(fine, .25 if it < 4 else 0, .6)[:, None]; W = W * (1 - mix) + S * mix
    return W


def finger_weights(W, mh, names, share):
    """Fingers sit too close together to borrow weights by distance, so use MakeHuman's own."""
    idx = {k: i for i, k in enumerate(names)}; own = np.zeros((N, len(names))); total = np.zeros(N)
    label = {1: 'thumb', 2: 'index', 3: 'middle', 4: 'ring', 5: 'little'}
    for b, rows in mh.weights.items():
        o = '_l' if b.endswith('.L') else '_r'
        if b.startswith('finger'): t = f'{label[int(b[6])]}_0{b[8]}{o}'
        elif b.startswith(('metacarpal', 'wrist')): t = 'hand' + o
        else: continue
        i = np.array([r[0] for r in rows]); w = np.array([r[1] for r in rows]); ok = i < N
        np.add.at(own, (i[ok], idx[t]), w[ok]); np.add.at(total, i[ok], w[ok])
    m = smoothstep(.55, .98, total)[:, None]
    return W * (1 - m) + m * own / np.maximum(total[:, None], 1e-6)


def rasterise(uv, tris, values, size):
    """Draw per-corner values into texture space."""
    img = np.zeros((size, size, values.shape[-1]), 'f4'); hit = np.zeros((size, size), bool)
    px = np.column_stack([uv[:, 0] * size - .5, (1 - uv[:, 1]) * size - .5])
    for t in tris:
        a, b, c = px[t]; lo = np.floor(np.minimum(np.minimum(a, b), c)).astype(int); hi = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)
        lo = np.maximum(lo, 0); hi = np.minimum(hi, size - 1)
        if (hi < lo).any(): continue
        X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9: continue
        u = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / den; v = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / den
        w = 1 - u - v; m = (u > -.01) & (v > -.01) & (w > -.01)
        img[Y[m], X[m]] = (u[m, None] * values[t[0]] + v[m, None] * values[t[1]] + w[m, None] * values[t[2]]); hit[Y[m], X[m]] = True
    return img, hit


def skin_texture(path, where, cover, hit, scalp, eyes, sex, dark):
    """Upscale the CC0 skin, keep only plain skin under the clothes, and add brows and lash lines."""
    size = where.shape[0]; im = Image.open(path).convert('RGB').resize((size, size), Image.BICUBIC)
    c = np.asarray(im, 'f4') / 255; on = cover > -.004
    plain = np.median(c[on], 0); soft = np.clip((cover + .012) / .012, 0, 1)[..., None]
    c = c * (1 - soft) + plain * soft
    # Hold the body's colour together: the source paints knees and thighs much redder than the trunk.
    calm = np.clip((eyes[1] - .17 - where[..., 1]) / .05, 0, 1)[..., None] * np.clip((where[..., 1] - .02) / .05, 0, 1)[..., None] * (np.abs(where[..., :1]) < .2)
    inside = gaussian_filter(hit.astype('f4'), size / 80)
    broad = np.stack([gaussian_filter(c[..., i] * hit, size / 80) / np.maximum(inside, 1e-3) for i in range(3)], -1)
    c = c - calm * .85 * (broad - plain)
    X, Y, Z = np.moveaxis(where, 2, 0); x = np.abs(X); ex, ey, ez = eyes
    face = Z > ez - .012
    grey = c.mean(-1, keepdims=True); k = scalp[..., None] * .8
    c = c * (1 - k) + (np.array([.075, .05, .038]) * (.5 + grey)) * k   # one neutral dark brown scalp
    # Brow: a shallow arch, thick at the nose and tapering outwards, drawn hair by hair.
    t = (x - .009) / (.052 - .009); arch = ey + .0175 + .0062 * np.sin(np.clip(t, 0, 1) * np.pi * .8) - .004 * np.clip(t - .7, 0, 1)
    half = (.0046 if sex == 'male' else .0033) * (1 - .75 * np.clip(t, 0, 1) ** 1.8); across = (Y - arch) / half
    lean = x + .6 * (Y - arch) * (1 - 1.6 * t); hair = .5 + .5 * np.sin(lean * 5200 + 3 * np.sin(Y * 2600))
    dens = np.exp(-np.abs(across) ** 2.6) * smoothstep(-.02, .1, t) * (1 - smoothstep(.9, 1.05, t)) * face
    k = (dens * (.55 + .4 * hair))[..., None] * .86
    c = c * (1 - k) + np.array([.045, .03, .025] if dark else [.17, .105, .07]) * k
    return Image.fromarray((np.clip(c, 0, 1) * 255).astype('u1'))


def bake_sex(mh, sex, rig_dir, skins, out, debug=None):
    print(sex); tag = 'human-muscle-rig.female' if sex == 'female' else 'human-muscle-rig'
    folder = next(p.parent for p in rig_dir.rglob(tag + '.complete.glb'))
    prims, names = read_glb(folder / (tag + '.complete.glb')); meta = json.load(open(folder / (tag + '.json')))
    J = {j['name']: np.array(j['position']) for j in meta['joints']}
    cells = {s['id']: s['cell'] for s in meta['structures']}
    cell = lambda p: np.floor(p['uv'][:, 0] * 512).astype(int)
    allp = {k: np.vstack([p['p'][cell(p) == cells[k]] for p in prims]) for k in ('eyeball_l', 'eyeball_r', 'skull', 'mandible')}
    eyes = (allp['eyeball_l'].mean(0) + allp['eyeball_r'].mean(0)) / 2
    head_box = (allp['mandible'][:, 1].min(), allp['skull'][:, 1].max(), allp['skull'][:, 2].min())   # chin, crown, back
    eye_half = allp['eyeball_l'].mean(0)[0]
    solid = prims[:3]; off = np.cumsum([0] + [len(p['p']) for p in solid])
    rig_p = np.vstack([p['p'] for p in solid]); rig_j = np.vstack([p['j'] for p in solid]); rig_w = np.vstack([p['w'] for p in solid])
    rig_c = np.concatenate([cell(p) for p in solid]); rig_f = np.vstack([p['f'] + o for p, o in zip(solid, off)])
    

    faces = mh.groups['body']; quads = np.array([[c[0] for c in f] for f in faces]); fuv = np.array([[c[1] for c in f] for f in faces])
    A = adjacency(quads, N)
    pick = lambda *s: bone_share(mh, N, lambda b: any(b.startswith(k) for k in s))
    share = dict(arm=pick('upperarm', 'lowerarm', 'wrist', 'finger', 'metacarpal'), hand=pick('wrist', 'finger', 'metacarpal'), girdle=pick('shoulder', 'clavicle'),
                 leg=pick('upperleg', 'lowerleg', 'foot', 'toe'), foot=pick('foot', 'toe'), neck=pick('neck'))
    trunkish = ('root', 'pelvis', 'spine', 'breast', 'clavicle', 'shoulder', 'upper', 'lower', 'wrist', 'finger', 'metacarpal', 'foot', 'toe', 'neck')
    share['head'] = bone_share(mh, N, lambda b: not b.startswith(trunkish) or b.startswith(('upperlid', 'lowerlid')))
    allow = np.clip(1 - share['hand'] - share['foot'] * .9, 0, 1) * (1 - smoothstep(.1, .8, share['head']))

    of = np.array(['arm' if any(t in k for t in ('upper_arm', 'forearm', 'radius', 'hand', 'index', 'middle', 'ring', 'little', 'thumb', 'biceps_arm', 'triceps_arm')) and 'trapezius' not in k
                   else 'leg' if any(t in k for t in ('thigh', 'shin', 'foot', 'toes')) else 'trunk' for k in names])
    mostly = lambda kind: (rig_w * (of[rig_j] == kind)).sum(1) > .5
    piece = {'trunk': mostly('trunk')}
    for o, sg in (('l', 1), ('r', -1)):
        for kind in ('arm', 'leg'): piece[kind + o] = mostly(kind) & (rig_p[:, 0] * sg > 0)
    left, right = mh.v[:N, 0] > 0, mh.v[:N, 0] <= 0
    arm_in, leg_in = smoothstep(.35, .75, share['arm']), smoothstep(.15, .5, share['leg'])
    parts = []
    for k, m in piece.items():
        f = rig_f[m[rig_f].all(1)]; mesh = trimesh.Trimesh(rig_p, f, process=False); sd = left if k.endswith('l') else right
        parts.append((mesh, (1 - arm_in) if k == 'trunk' else (arm_in if k.startswith('arm') else leg_in + (share['arm'] < .1) * .8 * (1 - leg_in)) * sd))

    raw = {}
    for k in NAMES:
        m, w = SHAPES[sex][k]; V = mh.body(sex, m, w, SHAPES[sex]['height']) * DM
        T, s = fit_transforms(mh, V, J, eyes, head_box); raw[k] = skin_by(mh, V, T, N)
        # Bring the eye line most of the way to the rig's, leaving chin and crown where they are.
        M, t0 = T['head']; ey = (M @ V[mh.joints['eye.L____head']].mean(0) + t0)[1]; shift = (eyes[1] - ey) * .6
        nudge = lambda y: shift * np.where(y > ey, 1 - smoothstep(0, head_box[1] - ey + .01, y - ey), 1 - smoothstep(0, ey - head_box[0] + .01, ey - y))
        raw[k][:, 1] += nudge(raw[k][:, 1]) * smoothstep(.3, .9, share['head'])
        if k == 'average':
            l = V[sorted({c[0] for f in mh.groups['helper-l-eye'] for c in f})]; M, t0 = T['head']
            l = l @ M.T + t0; l[:, 1] += nudge(np.full(len(l), ey)); ce = (l.max(0) + l.min(0)) / 2; eye = [*ce, float((l.max(0) - l.min(0)).max() / 2)]
            print('  scale %.3f  forearm twist %.0f°  eye %s (rig %.3f)' % (s, np.degrees(T['twist.L']), np.round(eye, 4), eye_half))
    # A third beyond the sliders' own range, so the builds read clearly side by side.
    for k, more in (('muscular', 1.4), ('fuller', 1.35)): raw[k] = raw['average'] + more * (raw[k] - raw['average'])
    base = raw['average']; area = np.zeros(N); qa = np.linalg.norm(np.cross(base[quads[:, 2]] - base[quads[:, 0]], base[quads[:, 3]] - base[quads[:, 1]]), axis=1)
    for k in range(4): np.add.at(area, quads[:, k], qa)
    cloth0 = garment(base, J, share['arm'], sex)
    shapes = {}
    for k in NAMES:
        P = push_out(raw[k], quads, A, parts, allow)
        # Fitted cloth bridges small hollows: relax it, then let it stand a little off the body.
        on = smoothstep(-.004, .014, cloth0)[:, None]; bust = smoothstep(.0, .03, base[:, 1] - J['spine_03'][1])[:, None]; Q = P.copy()
        for i in range(40): Q = Q + on * .5 * (A @ Q - Q)
        # Over the chest the cloth spans like a sports top, so average over a fixed distance instead of per point.
        zone = np.where((bust * on)[:, 0] > 0)[0]
        if sex == 'female':
            for _ in range(3):
                near, nn = cKDTree(Q[zone]).query(Q[zone], k=120); nz = tri_normals(Q, quads)[zone]; g = np.exp(-(near / .016) ** 2) * area[zone][nn] * (np.einsum('ij,ikj->ik', nz, nz[nn]) > .2)
                Q[zone] += (bust * on)[zone] * ((g[..., None] * Q[zone][nn]).sum(1) / g.sum(1, keepdims=True) - Q[zone])
        Q = push_out(Q, quads, A, parts, allow, rounds=2)
        nq = tri_normals(Q, quads); shapes[k] = Q + nq * (.0032 * smoothstep(-.001, .005, cloth0))[:, None]
        sink = P - raw[k]; print(f'  {k}: height {P[:, 1].max() - P[:, 1].min():.3f} m, pushed out up to {np.linalg.norm(sink, axis=1).max() * 1000:.0f} mm, mean {np.linalg.norm(sink, axis=1).mean() * 1000:.1f}')
    P = shapes['average']; n = tri_normals(P, quads)
    W = finger_weights(transfer_weights(P, n, rig_p, rig_j, rig_w, names, share, A), mh, names, share)
    region = classify(P, J, n, share)

    S, parents, sub = catmull_clark(quads, N); tri = np.vstack([sub[:, [0, 1, 2]], sub[:, [0, 2, 3]]])
    # Texture corners are subdivided straight, so the seams keep their place.
    uv = mh.vt[fuv]; mid = (uv + np.roll(uv, -1, 1)) / 2; cen = uv.mean(1, keepdims=True).repeat(4, 1)
    suv = np.stack([uv, mid, cen, np.roll(mid, 1, 1)], 2).reshape(-1, 4, 2)
    key = np.column_stack([sub.ravel(), np.round(suv.reshape(-1, 2) * 65535).astype(int)])
    uniq, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.reshape(-1, 4)
    rtri = np.vstack([inv[:, [0, 1, 2]], inv[:, [0, 2, 3]]])
    full = {k: S @ v for k, v in shapes.items()}; Wf = S @ W
    top = np.argsort(-Wf, 1)[:, :4]; tw = np.take_along_axis(Wf, top, 1); tw = tw / tw.sum(1, keepdims=True)
    q = np.round(tw * 255).astype(int); q[:, 0] += 255 - q.sum(1)
    cloth = garment(full['average'], J, S @ share['arm'], sex); fine = np.vstack([share['hand'], share['foot']]).max(0)

    size = 2048; rp = full['average'][uniq[:, 0]]; where, hit = rasterise(uniq[:, 1:] / 65535, rtri, np.column_stack([rp, cloth[uniq[:, 0]]]), size)
    near = distance_transform_edt(~hit, return_distances=False, return_indices=True); where = where[tuple(near)]
    tex = {}
    # MakeHuman's dark skin has black hair painted on, which gives a natural hairline.
    ink = np.asarray(Image.open(skins / f'young_african_{sex}/textures/young_darkskinned_{sex}_diffuse.png').convert('L').resize((size, size), Image.BICUBIC), 'f4')
    scalp = np.clip((gaussian_filter(ink, 5) - 62) / -26, 0, 1) * (where[..., 1] > eye[1] - .075) * ((where[..., 2] < eye[2] - .035) | (where[..., 1] > eye[1] + .05)); scalp = gaussian_filter(scalp, 3)
    for tone, name in (('light', f'young_caucasian_{sex}/textures/young_lightskinned_{sex}_diffuse.png'), ('dark', f'young_african_{sex}/textures/young_darkskinned_{sex}_diffuse.png')):
        im = skin_texture(skins / name, where[..., :3], where[..., 3], hit, scalp, [eye[0], eye[1], eye[2]], sex, tone == 'dark')
        b = io.BytesIO(); im.save(b, 'WEBP', quality=86, method=6); tex[tone] = np.frombuffer(b.getvalue(), 'u1')
        if debug: im.save(f'{debug}/{sex}-{tone}.png')
    pu = np.clip((uniq[:, 1] / 65535 * size).astype(int), 0, size - 1); pv = np.clip(((1 - uniq[:, 2] / 65535) * size).astype(int), 0, size - 1)
    hair = np.zeros(len(Wf)); np.maximum.at(hair, uniq[:, 0], scalp[pv, pu])
    # Which structure lies right under each point of skin.
    nf = tri_normals(P, quads); near_d, near_i = cKDTree(rig_p).query(P); under = rig_c[near_i]
    Q16 = lambda v, s: np.round(v * s).astype('<i2')
    data = dict(sex=sex, points=len(Wf), base=N, regions=REGIONS, joints=names, eye=[float(x) for x in eye], scale=34000, lift=.82, shapeScale=60000,
                position=Q16(full['average'] - [0, .82, 0], 34000), vertex=uniq[:, 0].astype('<u2'), uv=uniq[:, 1:].astype('<u2'), index=rtri.astype('<u2' if len(uniq) < 65536 else '<u4'),
                joint=top.astype('u1'), weight=q.astype('u1'), parents=parents[N:].astype('<u2'), quads=quads.astype('<u2'),
                cloth=np.clip(np.round(cloth * 4000), -127, 127).astype('i1'), region=region.astype('u1'), under=under.astype('<u2'),
                fine=np.round(np.clip(S @ fine, 0, 1) * 255).astype('u1'), hair=np.round(hair * 255).astype('u1'), light=tex['light'], dark=tex['dark'])
    for k in NAMES[1:]: data['to_' + k] = Q16(np.clip(full[k] - full['average'], -.54, .54), 60000)
    write_js(out / f'{sex}-skin.js', sex + 'Skin', pack(data))
    keep = {k: meta[k] for k in ('name', 'version', 'license', 'copyright', 'attribution', 'palette', 'layers', 'groups', 'joints', 'drivers', 'patches')}
    keep['structures'] = [{k: s[k] for k in ('id', 'cell', 'layer', 'side', 'group', 'names', 'mirror') if k in s} for s in meta['structures']]
    write_js(out / f'{sex}-rig.js', sex + 'Rig', json.dumps(keep, separators=(',', ':'), ensure_ascii=False).encode())
    write_js(out / f'{sex}-anatomy.js', sex + 'Anatomy', (folder / (tag + '.complete.meshopt.glb')).read_bytes())
    print(f'  {len(Wf)} points, {len(uniq)} with seams, {len(rtri)} triangles')
