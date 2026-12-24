#!/usr/bin/env python3
"""MakeHuman / MPFB2 base mesh, rig and weights (all CC0) -> one neutral mannequin. The shoulders are finished by shoulder.py.

usage: build_body.py <mpfb data dir> <plain.bin>, then shoulder.py <plain.bin> web/figure/body.bin
Data: https://github.com/makehumancommunity/mpfb2 (commit 30c159e4), folder src/mpfb/data. Needs numpy and scipy.
World: metres, +Y up, +Z front, +X the body's own left, feet at y=0, every joint's rest rotation is identity.

What is changed on the way: fingers closed and relaxed, feet closed like in socks, eyes, lips, chest and groin smoothed
away, so that the figure is a studio mannequin and nobody in particular. 163 joints are merged into 37. Its sportswear is
painted by web/figure/view.mjs.
"""
import gzip, json, struct, sys
import numpy as np
from scipy.sparse import csr_matrix, diags
from scipy.sparse.linalg import spsolve

data, out = sys.argv[1], sys.argv[2]

# ---- mesh --------------------------------------------------------------------------------------------------------
verts, faces, groups, group = [], [], {}, None
for line in open(f"{data}/3dobjs/base.obj"):
    p = line.split()
    if not p:
        continue
    if p[0] == "v":
        verts.append([float(x) for x in p[1:4]])
    elif p[0] == "g":
        group = p[1]
    elif p[0] == "f":
        f = [int(t.split("/")[0]) - 1 for t in p[1:]]
        groups.setdefault(group, set()).update(f)
        if group == "body":
            faces.append(f)
V = np.array(verts)
for race in ("african", "asian", "caucasian"):          # neutral adult: a mean of the six macro shapes
    for sex, share in (("female", 0.3), ("male", 0.7)):
        for line in gzip.open(f"{data}/targets/macrodetails/{race}-{sex}-young.target.gz", "rt"):
            p = line.split()
            if len(p) == 4 and p[0].isdigit():
                V[int(p[0])] += np.array([float(x) for x in p[1:]]) * share / 3.0
V *= 0.1                                                 # decimetres -> metres

# ---- rig ---------------------------------------------------------------------------------------------------------
rig = json.load(open(f"{data}/rigs/standard/rig.default.json"))
rig = rig.get("bones", rig)
weights = json.load(open(f"{data}/rigs/standard/weights.default.json"))["weights"]


def point(spec, src=None):
    P = V if src is None else src
    s = spec["strategy"]
    if s == "CUBE":
        return P[sorted(groups[spec["cube_name"]])].mean(0)
    if s == "VERTEX":
        return P[spec["vertex_index"]]
    return P[spec["vertex_indices"]].mean(0)


def rotation(axis, a):
    x, y, z = axis / np.linalg.norm(axis)
    c, s = np.cos(a), np.sin(a)
    return np.array([[c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s],
                     [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s],
                     [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)]])


# ---- hands: fingers side by side and nearly straight -------------------------------------------------------------------
smooth01 = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))
dense = {}
for bone, pairs in weights.items():
    if bone.startswith(("finger", "metacarpal", "wrist")):
        w = np.zeros(len(V))
        for vi, x in pairs:
            w[vi] = x
        dense[bone] = w
BEND = {1: (None, None, None), 2: (0.06, 0.20, 0.34), 3: (0.08, 0.24, 0.38), 4: (0.09, 0.26, 0.40), 5: (0.08, 0.24, 0.36)}
for s in ("L", "R"):
    wrist = point(rig[f"wrist.{s}"]["head"])
    idx, mid, pink = (point(rig[f"metacarpal{i}.{s}"]["tail"]) for i in (1, 2, 4))
    along = (mid - wrist) / np.linalg.norm(mid - wrist)
    palm = np.cross(idx - wrist, pink - wrist)
    palm = palm if palm[1] < 0 else -palm                # palm looks down in the rest pose
    palm -= along * (palm @ along)
    palm /= np.linalg.norm(palm)
    across = np.cross(palm, along)
    axis = across if (rotation(across, 0.3) @ along) @ palm > 0 else -across   # + bends the fingers into the palm
    chain = {f: [point(rig[f"finger{f}-{k}.{s}"]["head"]) for k in (1, 2, 3)] + [point(rig[f"finger{f}-3.{s}"]["tail"])] for f in (1, 2, 3, 4, 5)}
    for f in (1, 2, 3, 4, 5):
        J = chain[f]
        turn = [0.0, 0.0, 0.0]
        spin = np.eye(3)
        if f > 1:                                         # absolute bend of each part, then the steps between parts
            now = [np.arctan2((J[k + 1] - J[k]) @ palm, (J[k + 1] - J[k]) @ along) for k in range(3)]
            d = [BEND[f][k] - now[k] for k in range(3)]
            turn = [d[0], d[1] - d[0], d[2] - d[1]]
        else:                                             # the thumb only comes closer to the hand
            v = J[1] - J[0]
            v = v - palm * (v @ palm)
            v /= np.linalg.norm(v)
            spin = rotation(palm, 0.35 * np.arctan2(np.cross(v, along) @ palm, v @ along))
        M, T, base = np.eye(3), np.zeros(3), V.copy()
        for k in range(3):
            M2 = rotation(axis, turn[k]) @ (spin if k == 0 else np.eye(3)) @ M
            h = M @ J[k] + T
            T = h - M2 @ J[k]
            M = M2
            V += dense[f"finger{f}-{k + 1}.{s}"][:, None] * (base @ M.T + T - base)
            J_next = M @ J[k + 1] + T
            chain[f][k] = h
        chain[f][3] = J_next
    # squeeze: finger middles come to one finger width from each other, the palm narrows with them
    X = lambda p: (p - wrist) @ across
    U = lambda p: (p - wrist) @ along
    knuckle = {f: X(chain[f][0]) for f in (2, 3, 4, 5)}
    zero = X(chain[3][0]) * 0.5 + X(chain[4][0]) * 0.5
    k = 0.70
    x, u, base = X(V), U(V), V.copy()
    move = np.zeros(len(V))
    fingers = np.zeros(len(V))
    for f in (2, 3, 4, 5):
        w = sum(dense[f"finger{f}-{q}.{s}"] for q in (1, 2, 3))
        us, xs = [U(p) for p in chain[f]], [X(p) for p in chain[f]]
        centre = np.interp(u, us, xs)
        goal = zero + (knuckle[f] - zero) * k + (centre - xs[0]) * 0.15
        move += w * (goal - centre)
        fingers += w
    hand = sum(w for b, w in dense.items() if b.endswith(f".{s}") and b.startswith(("metacarpal", "wrist")))
    reach = np.mean([U(chain[f][0]) for f in (2, 3, 4, 5)])
    move += hand * (x - zero) * (k - 1) * smooth01((u - 0.02) / (reach - 0.02)) * (np.abs((base - wrist) @ palm) < 0.05)
    V += move[:, None] * across

# ---- joints we keep: (name, MakeHuman bone, parent) ----------------------------------------------------------------
KEEP = [("root", "root", None), ("spine05", "spine05", "root"), ("spine04", "spine04", "spine05"),
        ("spine03", "spine03", "spine04"), ("spine02", "spine02", "spine03"), ("spine01", "spine01", "spine02"),
        ("neck01", "neck01", "spine01"), ("neck02", "neck02", "neck01"), ("neck03", "neck03", "neck02"),
        ("head", "head", "neck03"), ("jaw", "jaw", "head")]
for s in ("L", "R"):
    KEEP += [(f"clavicle.{s}", f"clavicle.{s}", "spine01"), (f"shoulder.{s}", f"shoulder01.{s}", f"clavicle.{s}"),
             (f"upperarm.{s}", f"upperarm01.{s}", f"shoulder.{s}"), (f"upperarmTwist.{s}", f"upperarm02.{s}", f"upperarm.{s}"),
             (f"forearm.{s}", f"lowerarm01.{s}", f"upperarmTwist.{s}"), (f"forearmTwist.{s}", f"lowerarm02.{s}", f"forearm.{s}"),
             (f"hand.{s}", f"wrist.{s}", f"forearmTwist.{s}"),
             (f"thigh.{s}", f"upperleg01.{s}", "root"), (f"thighTwist.{s}", f"upperleg02.{s}", f"thigh.{s}"),
             (f"shin.{s}", f"lowerleg01.{s}", f"thighTwist.{s}"), (f"shinTwist.{s}", f"lowerleg02.{s}", f"shin.{s}"),
             (f"foot.{s}", f"foot.{s}", f"shinTwist.{s}"), (f"toe.{s}", f"toe1-1.{s}", f"foot.{s}")]
names = [k[0] for k in KEEP]
index = {n: i for i, n in enumerate(names)}
head = {n: point(rig[b]["head"]) for n, b, _ in KEEP}
by_source = {b: n for n, b, _ in KEEP}


def kept(bone):
    if bone.startswith("toe"):
        return "toe." + bone[-1]
    if bone.startswith("breast"):
        return "spine02"
    while bone not in by_source:
        bone = rig[bone]["parent"]
    return by_source[bone]


W = np.zeros((len(V), len(KEEP)))
for bone, pairs in weights.items():
    j = index[kept(bone)]
    for vi, w in pairs:
        W[vi, j] += w

# ---- body only, triangles --------------------------------------------------------------------------------------------
body = sorted({i for f in faces for i in f})
remap = {v: i for i, v in enumerate(body)}
P = V[body].copy()
W = W[body]
T = np.array([(g[0], g[k], g[k + 1]) for g in ([remap[i] for i in f] for f in faces) for k in range(1, len(g) - 1)], np.uint32)
floor = P[:, 1].min()
P[:, 1] -= floor
head = {n: h - [0, floor, 0] for n, h in head.items()}

# ---- a blank face and closed feet: eyes, mouth and toes are cut out, the holes are closed with new skin ------------------
lift = np.array([0, floor, 0])
CUTS = [(point(rig[f"eye.{s}"]["tail"]) - lift + [0, 0.001, -0.006], [0.030, 0.021, 0.050]) for s in ("L", "R")]
CUTS.append((point(rig["oris05"]["tail"]) - lift + [0, -0.010, 0.0], [0.034, 0.021, 0.060]))
CUTS += [(point(rig[f"breast.{s}"]["tail"]) - lift, [0.032, 0.032, 0.060]) for s in ("L", "R")]
gone = np.zeros(len(P), bool)
for c, r in CUTS:
    gone |= ((((P - c) / r) ** 2).sum(1) < 1)
TIPS = ([0.10, 0.185, 0.205, 0.24], [0.209, 0.209, 0.203, 0.178])  # how far the front of the foot reaches, across the foot
gone |= (P[:, 1] < 0.08) & (P[:, 2] > 0.160 - 0.35 * (np.abs(P[:, 0]) - 0.155))
T = T[~gone[T].any(1)]
root_of = np.arange(len(P))


def find(i):
    while root_of[i] != i:
        root_of[i] = root_of[root_of[i]]
        i = root_of[i]
    return i


for t in T:
    a, b, c = (find(int(i)) for i in t)
    root_of[b] = a
    root_of[find(c)] = a
part = np.array([find(i) for i in range(len(P))])
main = np.bincount(part[T[:, 0]]).argmax()
T = T[part[T[:, 0]] == main]
edge = {}
for a, b, c in T.tolist():
    for e in ((a, b), (b, c), (c, a)):
        edge[e] = True
nxt = {b: a for a, b in edge if (b, a) not in edge}       # the rim, walked so that new triangles face outwards
filled = []
while nxt:
    start, loop = next(iter(nxt)), []
    i = start
    while i in nxt:
        loop.append(i)
        i = nxt.pop(i)
    if len(loop) < 3:
        continue
    RINGS, ring = 7, loop
    mid = P[loop].mean(0)
    if mid[1] < 0.08:                                     # a foot: the new skin is rounded like the front of a sock
        rim, toe = P[loop], np.eye(W.shape[1])[index["toe.L" if mid[0] > 0 else "toe.R"]]
        for q in range(1, RINGS + 1):
            a = np.pi / 2 * q / RINGS
            s, h = np.cos(a) ** 0.75 if q < RINGS else 0.0, np.sin(a) ** 0.8
            new = mid + (rim - mid) * s if q < RINGS else mid[None].copy()
            new[:, 2] += h * (np.interp(np.abs(new[:, 0]), *TIPS) - mid[2])
            new[:, 1] -= 0.002 * h
            first, n, m = len(P), len(loop), min(1.0, q / 3)
            P = np.vstack([P, new])
            W = np.vstack([W, (W[loop] if q < RINGS else W[loop].mean(0)[None]) * (1 - m) + toe * m])
            ids = list(range(first, first + len(new)))
            if q < RINGS:
                T = np.vstack([T, [[ring[j], ring[(j + 1) % n], ids[j]] for j in range(n)], [[ring[(j + 1) % n], ids[(j + 1) % n], ids[j]] for j in range(n)]])
            else:
                T = np.vstack([T, [[ring[j], ring[(j + 1) % n], first] for j in range(n)]])
            ring = ids
        continue
    for q in range(1, RINGS):
        f = q / RINGS
        first = len(P)
        P = np.vstack([P, P[loop] * (1 - f) + mid * f])
        W = np.vstack([W, W[loop] * (1 - f) + W[loop].mean(0) * f])
        new = list(range(first, first + len(loop)))
        n = len(loop)
        T = np.vstack([T, [[ring[j], ring[(j + 1) % n], new[j]] for j in range(n)], [[ring[(j + 1) % n], new[(j + 1) % n], new[j]] for j in range(n)]])
        ring = new
        filled += new
    P = np.vstack([P, mid])
    W = np.vstack([W, W[loop].mean(0)])
    T = np.vstack([T, [[ring[j], ring[(j + 1) % len(loop)], len(P) - 1] for j in range(len(loop))]])
    filled.append(len(P) - 1)
used = np.unique(T)
where = np.full(len(P), -1)
where[used] = np.arange(len(used))
P, W, T = P[used], W[used], where[T].astype(np.uint32)
skin = np.zeros(len(P), bool)
skin[where[filled]] = True

# ---- neighbours and the smoothing solve --------------------------------------------------------------------------------
E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
E = np.concatenate([E, E[:, ::-1]])
A = csr_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), shape=(len(P), len(P)))
A.data[:] = 1
deg = np.asarray(A.sum(1)).ravel()
L = diags(1 / deg) @ A - diags(np.ones(len(P)))          # graph Laplacian
BI = (L.T @ L).tocsr()


def membrane(mask, keep=0.0, form=None):
    """Replace a patch by a smooth surface that joins its rim: a thin plate, or with form=L a soap film (never bulges)."""
    form = BI if form is None else form.tocsr()
    inside = np.nonzero(mask)[0]
    rim = np.nonzero(~mask)[0]
    M = form[inside][:, inside]
    rhs = -form[inside][:, rim] @ P[rim]
    new = np.stack([spsolve(M.tocsc(), rhs[:, k]) for k in range(3)], 1)
    P[inside] = new * (1 - keep) + P[inside] * keep


near = skin.copy()
for _ in range(2):                                        # new skin and two rows around it, solved together
    near |= np.asarray(A @ near.astype(float)).ravel() > 0
membrane(near)


def soften(mask, times, k=0.6):
    m = mask.astype(float)[:, None] * k
    for _ in range(times):
        P[:] = P + m * (L @ P)


jy, hy = head["jaw"][1], head["head"][1]
top = P[:, 1].max()
is_head = W[:, [index["head"], index["jaw"]]].sum(1) > 0.6
ears = is_head & (np.abs(P[:, 0]) > np.quantile(np.abs(P[is_head][:, 0]), 0.86)) & (P[:, 2] < head["head"][2] + 0.055)
soften(ears, 24)
soften(is_head & (P[:, 2] > head["head"][2] + 0.02), 6)
eye_y = (CUTS[0][0] + CUTS[1][0])[1] / 2
soften(is_head & (P[:, 2] > head["head"][2] + 0.03) & (P[:, 1] > eye_y - 0.004) & (P[:, 1] < eye_y + 0.055), 60)
soften(is_head & (P[:, 2] > head["head"][2] + 0.05) & (P[:, 1] < CUTS[2][0][1] + 0.016), 30)
soften(is_head & (P[:, 2] > head["head"][2] + 0.05) & (np.abs(P[:, 1] - eye_y - 0.004) < 0.022), 40)

chest_y, crotch_y = head["spine02"][1], head["thigh.L"][1] - 0.06
arms = W[:, [index[f"upperarm.{s}"] for s in "LR"]].sum(1)
front = P[:, 2] > head["spine02"][2] + 0.02
band = front & (np.abs(P[:, 0]) > 0.05) & (np.abs(P[:, 0]) < 0.14) & (np.abs(P[:, 1] - chest_y - 0.09) < 0.09)
peak = P[band][P[band][:, 2].argmax()][1]                 # height of the most forward point of the chest
torso = front & (np.abs(P[:, 0]) < 0.142) & (arms < 0.12) & (P[:, 1] > peak - 0.12) & (P[:, 1] < peak + 0.08)
membrane(torso, 0.10, L)
soften(front & (arms < 0.4) & (np.abs(P[:, 0]) < 0.15) & (np.abs(P[:, 1] - peak) < 0.16), 40)
belly = P[:, 2] > head["spine04"][2] + 0.05
membrane(belly & (np.linalg.norm(P[:, :2] - [0, head["spine03"][1] + 0.004], axis=1) < 0.05), 0.0, L)
membrane((np.abs(P[:, 1] - crotch_y) < 0.075) & (np.abs(P[:, 0]) < 0.07) & (P[:, 2] > head["thigh.L"][2] - 0.02), 0.1)
soften((np.abs(P[:, 1] - crotch_y) < 0.09) & (np.abs(P[:, 0]) < 0.08), 30)
soften((P[:, 1] < 0.08) & (P[:, 2] > 0.13), 8)
soften(np.ones(len(P), bool), 2, 0.4)
P[:, 1] -= P[:, 1].min()

# ---- top 4 influences -------------------------------------------------------------------------------------------------
J4 = np.argsort(-W, axis=1)[:, :4]
W4 = np.take_along_axis(W, J4, 1)
W4 /= W4.sum(1, keepdims=True)
Wq = np.floor(W4 * 255 + 0.5).astype(int)
Wq[:, 0] += 255 - Wq.sum(1)
J4 = np.where(Wq > 0, J4, 0)


def normals(p):
    n = np.zeros_like(p)
    fn = np.cross(p[T[:, 1]] - p[T[:, 0]], p[T[:, 2]] - p[T[:, 0]])
    for k in range(3):
        np.add.at(n, T[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


N = normals(P)

# ---- body regions, one byte per vertex (the app softens the borders) -----------------------------------------------------
dom = np.array(names)[J4[:, 0]]
back, frontn = N[:, 2] < -0.2, N[:, 2] > 0.2
x, y = np.abs(P[:, 0]), P[:, 1]
REGIONS = ["none", "lowerBack", "upperBack", "abdomen", "obliques", "chest", "glutes", "thighFront", "thighBack", "calf",
           "shoulder", "neck", "ribs", "hipFront", "jaw", "upperArm", "knee", "foot", "forearm", "head", "shin", "groin"]
R = np.zeros(len(P), np.uint8)


def paint(mask, name):
    R[mask] = REGIONS.index(name)


low = np.isin(dom, ["spine05", "spine04", "spine03"])
up = np.isin(dom, ["spine02", "spine01"])
thigh = np.array([d.startswith("thigh") for d in dom])
hip = head["thigh.L"][1]
paint(low & back & (x < 0.12), "lowerBack")
paint(up & back, "upperBack")
paint(low & ~back & (x < 0.085), "abdomen")
paint(low & ~back & (x < 0.085) & (y < hip + 0.02), "groin")  # never lit, so that a warm belly ends where a belly does
paint(low & (x >= 0.085) & ~(back & (x < 0.12)), "obliques")
paint(up & ~back, "chest")
paint((up | (dom == "spine03")) & (x > 0.10) & (y < head["spine01"][1] - 0.06), "ribs")
paint(thigh & ~back, "thighFront")
paint(thigh & back, "thighBack")
paint(back & (y > hip - 0.13) & (y < hip + 0.08) & (x < 0.19) & np.isin(dom, ["root", "thigh.L", "thigh.R", "spine05"]), "glutes")
paint(~back & (y > hip - 0.09) & (y < hip + 0.05) & (x > 0.03) & (x < 0.17) & np.isin(dom, ["root", "thigh.L", "thigh.R"]), "hipFront")
paint(np.array([d.startswith("shin") for d in dom]) & ~back, "shin")
paint(np.array([d.startswith("shin") for d in dom]) & back, "calf")
paint(np.array([d.startswith(("shoulder", "clavicle")) for d in dom]), "shoulder")
paint(np.array([d.startswith("upperarm") for d in dom]), "upperArm")
paint(np.array([d.startswith("neck") for d in dom]), "neck")
paint(is_head, "head")
# chin and jawline only: below the mouth in front, rising to the ears at the sides
paint(is_head & (y < jy - 0.035 + np.maximum(0, head["jaw"][2] + 0.083 - P[:, 2]) * 0.4) & (P[:, 2] > head["head"][2] + 0.01), "jaw")
paint(np.array([d.startswith(("thigh", "shin")) for d in dom]) & (np.abs(y - head["shin.L"][1]) < 0.062), "knee")
paint(np.array([d.startswith(("foot", "toe")) for d in dom]), "foot")
paint(np.array([d.startswith(("forearm", "hand", "finger", "metacarpal")) for d in dom]), "forearm")

# ---- breathing: the rib cage moves out from the spine -------------------------------------------------------------------
chest_w = W[:, [index["spine02"], index["spine01"], index["spine03"]]].sum(1) / np.maximum(W.sum(1), 1e-9)
rad = P - np.array([0.0, 0.0, head["spine02"][2]])
rad[:, 1] = 0
rad /= np.maximum(np.linalg.norm(rad, axis=1, keepdims=True), 1e-9)
fall = np.exp(-((P[:, 1] - head["spine02"][1] + 0.05) / 0.12) ** 2)
BREATH = rad * (0.020 * fall * chest_w)[:, None]


def unit(v):
    return (v / np.linalg.norm(v)).round(5).tolist()


limbs = {}
for s in ("L", "R"):
    wrist = head[f"hand.{s}"]
    idx, mid, pink = (point(rig[f"metacarpal{i}.{s}"]["tail"]) - [0, floor, 0] for i in (1, 2, 4))
    d = mid - wrist
    n = np.cross(idx - wrist, pink - wrist)
    n = n if n[1] < 0 else -n
    limbs[f"hand_{s}"] = {"dir": unit(d), "palm": unit(n - d * (n @ d) / (d @ d))}
    toe = head[f"toe.{s}"] - head[f"foot.{s}"]
    limbs[f"foot_{s}"] = {"dir": unit(toe * [1, 0, 1])}

# ---- write -----------------------------------------------------------------------------------------------------------------
lo, hi = P.min(0), P.max(0)
Pq = np.round((P - lo) / (hi - lo) * 65535).astype(np.uint16)
bs = float(np.abs(BREATH).max())
Bq = np.round(BREATH / bs * 127).astype(np.int8)
parts = [("position", Pq), ("index", T.astype(np.uint16)), ("joints", J4.astype(np.uint8)), ("weights", Wq.astype(np.uint8)),
         ("region", R), ("breathe", Bq)]
blob, table = bytearray(), {}
for name, a in parts:
    while len(blob) % 4:
        blob.append(0)
    a = np.ascontiguousarray(a)
    table[name] = {"at": len(blob), "count": int(a.size), "type": a.dtype.name}
    blob += a.tobytes()
meta = {"format": 1, "source": "MakeHuman / MPFB2 mesh, rig, weights and targets, CC0 1.0", "vertices": len(P), "triangles": len(T),
        "low": lo.round(6).tolist(), "high": hi.round(6).tolist(), "breatheScale": bs, "regions": REGIONS, "limbs": limbs,
        "bones": [{"name": n.replace(".", "_"), "parent": index[p] if p else -1, "at": [round(float(v), 6) for v in head[n]]} for n, _, p in KEEP],
        "parts": table}
js = json.dumps(meta, separators=(",", ":")).encode()
js += b" " * (-len(js) % 4)
with open(out, "wb") as f:
    f.write(struct.pack("<II", 0x31594442, len(js)) + js + bytes(blob))
print(json.dumps({"vertices": len(P), "triangles": len(T), "joints": len(KEEP), "height_m": round(float(P[:, 1].max()), 3),
                  "bytes": 8 + len(js) + len(blob), "regions": {n: int((R == i).sum()) for i, n in enumerate(REGIONS)}}))
