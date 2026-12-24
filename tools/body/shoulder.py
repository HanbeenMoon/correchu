#!/usr/bin/env python3
"""A better shoulder for body.bin: flesh.py says how the shoulder should look in many positions of the arm, this teaches the skin.

usage: shoulder.py <plain.bin from build_body.py> <out.bin> [calculated.npy]      Needs numpy and scipy, about four minutes.
The third file keeps what flesh.py calculated, so that the steps after it can be tried again in seconds.

1. More points on the shoulder. Every point that was there keeps its number and its resting place.
2. Three helper joints for each side, which Body.update makes from the joints that are posed: "delt" takes half of the
   swing of the arm, "roll0" all of the swing and none of the roll, "roll2" the swing and two thirds of the roll.
3. Weights for every point, fitted to the shapes that the flesh takes and smooth along the skin: at most four of the chest and
   the joints of the arm. Below the armpit the chest is two or three joints of the spine, which turn by up to 45 degrees
   against each other, so a point there may have six joints: the four that every point has, and two in a list of their own.
4. What is still missing goes into a few correction shapes, driven by plain formulas of the arm's direction and roll.
Everything fades out before the neck, the lower ribs and the elbow; both sides are mirror images.
"""
import json, struct, sys, os
import numpy as np
from concurrent.futures import ProcessPoolExecutor
from scipy.sparse import coo_matrix, diags
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from flesh import Flesh, matrix

SHAPES, POSES, OFTEN, IRON, MORE = 8, 110, 50, 120, 2
ease = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((v - a) / (b - a), 0, 1))


# ---- turns, the same rules as web/figure/math.mjs and body.mjs --------------------------------------------------------
def times(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return np.array([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz])


def about(axis, a):
    return np.array([*(np.asarray(axis) * np.sin(a / 2)), np.cos(a / 2)])


def part(q, k):
    """A share of a rotation, by the short way."""
    q = q if q[3] >= 0 else -q
    a = np.arccos(min(1, q[3]))
    return q if a < 1e-6 else np.array([*(q[:3] * np.sin(a * k) / np.sin(a)), np.cos(a * k)])


def between(a, b):
    c = np.array([*np.cross(a, b), 1 + a @ b])
    return c / np.linalg.norm(c)


def split(q, axis):
    """Swing and roll: q = swing * roll, the roll about the resting direction of the arm."""
    p = q[:3] @ axis
    roll = np.array([*(axis * p), q[3]])
    roll = roll / np.linalg.norm(roll)
    roll = roll if roll[3] >= 0 else -roll
    return times(q, roll * [-1, -1, -1, 1]), roll


def signs(qc, qs, qu, axis):
    """The numbers that drive the correction shapes, all 0 at rest. Body.settle does the same."""
    swing, roll = split(qu, axis)
    d = matrix(swing) @ axis
    r = roll[:3] @ axis
    g = times(qc, qs)
    x, y, z = d - axis
    return np.array([x, y, z, x * x, y * y, z * z, x * y, y * z, z * x, r, r * r, r * x, r * y, r * z, g[1], g[2], g[2] * x, g[2] * y, g[2] * z])


# ---- read ----------------------------------------------------------------------------------------------------------------
class File:
    def __init__(self, path):
        b = open(path, "rb").read()
        n = struct.unpack("<I", b[4:8])[0]
        self.meta = m = json.loads(b[8:8 + n])
        assert "shapes" not in m["parts"], "this file has its shoulders already"
        self.parts = {k: np.frombuffer(b, p["type"], p["count"], 8 + n + p["at"]).copy() for k, p in m["parts"].items()}
        lo, hi = np.array(m["low"]), np.array(m["high"])
        self.P = self.parts["position"].reshape(-1, 3) / 65535 * (hi - lo) + lo
        self.T = self.parts["index"].reshape(-1, 3).astype(int)
        self.names = [b["name"] for b in m["bones"]]
        self.at = {b["name"]: np.array(b["at"]) for b in m["bones"]}
        self.W = np.zeros((len(self.P), len(self.names)))
        np.add.at(self.W, (np.arange(len(self.P))[:, None], self.parts["joints"].reshape(-1, 4)), self.parts["weights"].reshape(-1, 4) / 255)

    def write(self, path):
        blob, table = bytearray(), {}
        for name, a in self.parts.items():
            blob += b"\0" * (-len(blob) % 4)
            a = np.ascontiguousarray(a)
            table[name] = {"at": len(blob), "count": int(a.size), "type": a.dtype.name}
            blob += a.tobytes()
        self.meta["parts"] = table
        js = json.dumps(self.meta, separators=(",", ":")).encode()
        js += b" " * (-len(js) % 4)
        with open(path, "wb") as f:
            f.write(struct.pack("<II", 0x31594442, len(js)) + js + bytes(blob))
        return 8 + len(js) + len(blob)


def normals(P, T):
    n = np.zeros_like(P)
    f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    for k in range(3):
        np.add.at(n, T[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


# ---- 1. more points ------------------------------------------------------------------------------------------------------
def refine(f):
    """Splits the edges on both shoulders in two; the new points lie on the curve that the two normals ask for."""
    P, T, N, S = f.P, f.T, normals(f.P, f.T), f.at["upperarm_L"]
    twin = np.arange(len(P))
    near = np.nonzero(np.linalg.norm(np.abs(P) - S, axis=1) < 0.25)[0]
    twin[near] = near[cKDTree(P[near]).query(P[near] * [-1, 1, 1])[1]]
    c = P[T].mean(1)
    pick = (c[:, 0] > 0) & (np.linalg.norm(c - (S + [0.008, 0.012, 0.004]), axis=1) < 0.101)
    edges = {}
    for t in T[pick]:
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            edges.setdefault((min(a, b), max(a, b)), 0)
    left = np.array(sorted(edges))
    both = np.concatenate([left, twin[left]])
    first, no = len(P), {}
    for k, (a, b) in enumerate(both):
        no[(min(a, b), max(a, b))] = first + k
    a, b = both.T
    v = P[b] - P[a]
    new = (P[a] + P[b]) / 2 - ((v * N[a]).sum(1)[:, None] * N[a] - (v * N[b]).sum(1)[:, None] * N[b]) / 8
    half = len(left)
    new[half:] = new[:half] * [-1, 1, 1]
    out = []
    for t in T.tolist():
        m = [no.get((min(t[k], t[(k + 1) % 3]), max(t[k], t[(k + 1) % 3]))) for k in range(3)]
        n = sum(x is not None for x in m)
        if n == 0:
            out.append(t)
        elif n == 3:
            out += [[t[0], m[0], m[2]], [m[0], t[1], m[1]], [m[2], m[1], t[2]], [m[0], m[1], m[2]]]
        else:                                             # a triangle at the rim of the finer part
            while m[0] is None or (n == 2 and m[1] is None):
                t, m = t[1:] + t[:1], m[1:] + m[:1]
            if n == 1:
                out += [[t[0], m[0], t[2]], [m[0], t[1], t[2]]]
            else:
                out += [[m[0], t[1], m[1]], [t[0], m[0], m[1]], [t[0], m[1], t[2]]]
    f.P = np.concatenate([P, new])
    f.T = np.array(out)
    f.W = np.concatenate([f.W, (f.W[a] + f.W[b]) / 2])
    f.twin = np.concatenate([twin, first + half + np.arange(half), first + np.arange(half)])
    lo, hi = np.array(f.meta["low"]), np.array(f.meta["high"])
    q = f.parts
    q["position"] = np.concatenate([q["position"], np.round((new - lo) / (hi - lo) * 65535).astype(np.uint16).ravel()])
    q["index"] = f.T.astype(np.uint16).ravel()
    q["region"] = np.concatenate([q["region"], q["region"][a]])
    br = q["breathe"].reshape(-1, 3).astype(int)
    q["breathe"] = np.concatenate([br, (br[a] + br[b]) // 2]).astype(np.int8).ravel()
    print(f"{2 * half} new points, {len(f.T) - len(T)} new triangles")


# ---- 2. positions of the arm -----------------------------------------------------------------------------------------------
def positions(axis, count, often):
    """Arm positions spread evenly over what a shoulder can do: direction, roll, and a collar bone and blade that go along.
    The higher the arm, the further it is rolled outwards against the shortest way from its resting position."""
    out, k = [], 0

    def add(lift, side, roll, a, b):
        d = np.array([np.sin(lift) * np.cos(side), -np.cos(lift), np.sin(lift) * np.sin(side)])
        up = np.clip(np.degrees(lift) - 30, 0, 130) * (0.12 + 0.28 * a) - 3 + 6 * b
        fwd = 18 * a * d[2] * np.sin(lift) - b * (16 * max(0, d[0]) * np.sin(lift) + 18 * np.clip((lift - 1.4) / 1.2, 0, 1))
        share = 0.35 + 0.35 * b
        qc = times(about([0, 0, 1], np.radians(up * share)), about([0, 1, 0], -np.radians(fwd * 0.7)))
        qs = times(about([0, 0, 1], np.radians(up * (1 - share))), about([0, 1, 0], -np.radians(fwd * 0.3)))
        g = times(qc, qs)
        swing = between(axis, matrix(g).T @ d)
        out.append((qc, qs, times(swing, about(axis, roll))))

    while len(out) < count + often:
        k += 1
        u, v, w, a, b = (k * np.array([0.8566748838545, 0.7338918566271, 0.6287067210378, 0.5385972572236, 0.4614018110])) % 1   # an even spread without chance
        if len(out) >= count:                             # what the movements do most: arms to the front and overhead, hanging, at the waist
            use = k % 5
            lift, side, roll = ((75 + 90 * u, 72 + 16 * v, 10 - 75 * (u * 0.7 + w * 0.3)) if use < 3 else (5 + 16 * u, 120 * v - 40, 35 * w)
                                if use == 3 else (45 + 20 * u, -45 + 25 * v, 55 + 25 * w))
            lift, side = np.radians(lift), np.radians(side)
            add(lift, side, np.radians(roll), a, b)
            continue
        lift, side = np.radians(4 + 164 * u ** 0.8), np.radians(-75 + 215 * v)       # side: 0 to the figure's left, 90 to the front
        if (side < -0.3 and lift > 1.5) or (side > 1.9 and lift > 2.0):
            continue
        add(lift, side, np.radians(35 - 0.65 * np.degrees(lift) + 150 * (w - 0.5)), a, b)
    return out


WORK = {}


def one(q):
    F, axis = WORK["flesh"], WORK["axis"]
    x = last = F.X
    for k in (0.4, 0.75, 1.0):
        way = [part(p, k) for p in q]
        places = F.bones(*way)
        x, last = x + F.guess(places) - last, F.guess(places)
        lift = np.degrees(np.arccos(np.clip(-(places[3][0] @ axis)[1], -1, 1)))
        x = F.settle(x, places, 5 if k < 1 else 20, PULL * np.clip((lift - 35) / 60, 0, 1))
    return x


PULL = 0.38


def many(F, axis, qs, cache=None):
    """The settled flesh for every position; kept in a file if one is named. Delete it when flesh.py or the positions change."""
    if cache and os.path.exists(cache):
        return np.load(cache)
    WORK.update(flesh=F, axis=axis)
    with ProcessPoolExecutor(2) as pool:                  # started by fork, so the matrix is there already
        x = np.array(list(pool.map(one, qs, chunksize=4)))
    if cache:
        np.save(cache, x)
    return x


# ---- 3. weights -------------------------------------------------------------------------------------------------------------
def simplex(w, may):
    """Nearest weights that are not negative and add up to 1, only on joints that may be used."""
    w = np.where(may, w, -9.0)
    s = -np.sort(-w, axis=1)
    c = (np.cumsum(s, 1) - 1) / np.arange(1, w.shape[1] + 1)
    n = (s > c).sum(1)
    return np.maximum(w - c[np.arange(len(w)), n - 1][:, None], 0)


def frames(F, at, axis, q):
    """Every joint that may move the shoulder's skin: chest, collar bone, blade, half swing, swing, swing and .3, .67, all of the roll."""
    places = F.bones(*q)
    (R2, t2), S = places[2], at["upperarm_L"]
    here = R2 @ S + t2
    swing, roll = split(q[2], axis)
    out = places[:3]
    for local in (part(swing, 0.5), swing, times(swing, part(roll, 0.3)), times(swing, part(roll, 0.67)), q[2]):
        R = R2 @ matrix(local)
        out.append((R, here - R @ S))
    return out


JOINTS = ["", "clavicle", "shoulder", "delt", "roll0", "upperarm", "roll2", "upperarmTwist"]


def iron(rest, goal, T, near, c):
    """Takes sharp folds out of the calculated shapes, but keeps the form that the skin has at rest: both are smoothed, and what
    smoothing takes from the resting skin is put back, turned with the skin."""
    n = len(rest)
    e = near.tocoo()
    pull = coo_matrix((1 / np.maximum(np.linalg.norm(rest[e.row] - rest[e.col], axis=1), 0.003), (e.row, e.col)), shape=(n, n)).tocsr()
    lap = diags(np.ones(n)) - diags(1 / np.asarray(pull.sum(1)).ravel()) @ pull
    edges = {(t[k], t[(k + 1) % 3]) for t in T.tolist() for k in range(3)}
    inside = np.ones(n)
    inside[[i for a, b in edges if (b, a) not in edges for i in (a, b)]] = 0
    solve = splu((diags(np.ones(n)) + c * diags(inside) @ lap @ lap).tocsc()).solve
    friend = near.indices[near.indptr[:-1]]

    def frame(x):
        z = normals(x, T)
        u = x[friend] - x
        u -= (u * z).sum(1)[:, None] * z
        u /= np.maximum(np.linalg.norm(u, axis=1, keepdims=True), 1e-9)
        return np.stack([u, np.cross(z, u), z], 2)

    soft = solve(rest)
    detail = np.einsum("vba,vb->va", frame(soft), rest - soft)
    return np.array([x + np.einsum("vab,vb->va", frame(x), detail) for x in (solve(g) for g in goal)])


def main(source, target, cache=None):
    f = File(source)
    refine(f)
    P, T, at = f.P, f.T, f.at
    N = normals(P, T)
    S, E = at["upperarm_L"], at["forearm_L"]
    axis = (E - S) / np.linalg.norm(E - S)
    F = Flesh(P, N, T, at)
    qs = positions(axis, POSES, OFTEN)
    X = many(F, axis, qs, cache)
    no, cube, share = F.embed(P)
    # how much of the new shoulder a point gets: all of it in the middle, nothing at the rim
    x, y, z = P.T
    along = (P - S) @ axis
    arm = f.W[:, [f.names.index(n) for n in ("upperarm_L", "upperarmTwist_L", "forearm_L")]].sum(1) > 0.5
    mask = np.where(arm, ease(0.2, 0.15, along), 1) * ease(0.012, 0.06, x) * ease(1.13, 1.20, y) * ease(1.465, 1.425, y) * (no >= 0) * (along < 0.21)
    v = np.nonzero(mask > 0.002)[0]
    n = len(v)
    m = mask[v][:, None]
    goal = np.einsum("vk,pvkd->pvd", share[v], X[:, cube[v]])
    # the old weights as shares of the eight joints; what is not arm or girdle is chest
    old = np.zeros((n, len(JOINTS)))
    for k, name in enumerate(JOINTS):
        if name + "_L" in f.names:
            old[:, k] = f.W[v, f.names.index(name + "_L")]
    old[:, 7] += f.W[v, f.names.index("forearm_L")]
    old[:, 0] = 1 - old[:, 1:].sum(1)
    places = [frames(F, at, axis, q) for q in qs]
    A = np.stack([np.stack([P[v] @ R.T + t for R, t in p], 1) for p in places])      # pose, point, joint, xyz
    grid = np.full(len(P), -1)
    grid[v] = np.arange(n)
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
    e = grid[np.concatenate([e, e[:, ::-1]])]
    e = np.unique(e[(e >= 0).all(1)], axis=0)
    near = coo_matrix((np.ones(len(e)), e.T), shape=(n, n)).tocsr()
    lap = diags(np.ones(n)) - diags(1 / np.maximum(np.asarray(near.sum(1)).ravel(), 1)) @ near
    inner = grid[T]
    goal = iron(P[v], goal, inner[(inner >= 0).all(1)], near, IRON)
    H = np.einsum("pvjd,pvkd->vjk", A - goal[:, :, None], A - goal[:, :, None]) / len(qs)
    firm, tame = 4e-3, 1e-5
    rough = (lap.T @ lap).tocsr() * firm
    step = 1 / (np.linalg.eigvalsh(H)[:, -1] + firm * 6 + tame)[:, None]
    w, may = old.copy(), np.ones_like(old, bool)
    prior = old.copy()
    for turn in range(3):
        a, t = w.copy(), 1.0
        for _ in range(500):
            b = simplex(a - step * (np.einsum("vjk,vk->vj", H, a) + rough @ a + tame * (a - prior)), may)
            t2 = (1 + np.sqrt(1 + 4 * t * t)) / 2
            a, w, t = b + (t - 1) / t2 * (b - w), b, t2
        may = w >= -np.sort(-w, axis=1)[:, [3]] - 1e-12
        may &= w > 0.004
    w = w * m + old * (1 - m)
    left = goal - np.einsum("vj,pvjd->pvd", w, A)
    print("fit, mm: ", "typical %.1f, a tenth is over %.1f, worst %.1f" % tuple(1000 * k for k in (np.sqrt((left ** 2).sum(2).mean()), np.quantile(np.linalg.norm(left, axis=2), 0.9), np.linalg.norm(left, axis=2).max())))

    # ---- 4. correction shapes, in the resting position ---------------------------------------------------------------------
    M = np.einsum("vj,pjab->pvab", w, np.stack([np.stack([R for R, _ in p]) for p in places]))
    rest = np.linalg.solve(M, (left * m)[..., None])[..., 0]
    calm = splu((diags(np.ones(n)) + 0.3 * lap.T @ lap).tocsc())
    rest = np.stack([calm.solve(r) for r in rest]) * m
    G = np.stack([signs(*q, axis) for q in qs])
    scale = np.sqrt((G ** 2).mean(0))
    Z = G / scale
    B = np.linalg.solve(Z.T @ Z + 0.02 * len(qs) * np.eye(Z.shape[1]), Z.T @ rest.reshape(len(qs), -1))
    U, s, V = np.linalg.svd(Z @ B, full_matrices=False)
    V = V[:SHAPES]
    C = (B @ V.T) / scale[:, None]                        # numbers that drive -> shares of the shapes
    size = np.abs(V).max(1)
    V, C = V / size[:, None], C * size[None]
    still = rest - (G @ C @ V).reshape(rest.shape)
    print("shapes, mm: ", "typical %.1f before, %.1f after" % tuple(1000 * np.sqrt((k ** 2).sum(2).mean()) for k in (rest, still)), "| shares", (s[:SHAPES + 3] / s.sum()).round(3))
    V = V.reshape(SHAPES, n, 3)

    # ---- write: joints, weights, shapes -----------------------------------------------------------------------------------------
    names = f.names
    bones = f.meta["bones"]
    for s_ in ("L", "R"):
        for b in ("delt", "roll0", "roll2"):
            bones.append({"name": f"{b}_{s_}", "parent": names.index(f"shoulder_{s_}"), "at": bones[names.index(f"upperarm_{s_}")]["at"]})
            names.append(f"{b}_{s_}")
    J, Q = f.parts["joints"].reshape(-1, 4), f.parts["weights"].reshape(-1, 4)
    W = np.concatenate([f.W, np.zeros((len(P), 6))], 1)
    girdle = [names.index(k + "_L") for k in JOINTS[1:]] + [names.index("forearm_L")]
    fresh = W[v].copy()
    fresh[:, girdle] = 0
    room = np.maximum(4 + MORE - (w[:, 1:] > 0.002).sum(1), 1)
    place = np.argsort(np.argsort(-fresh, axis=1, kind="stable"), axis=1)
    fresh[place >= room[:, None]] = 0
    fresh *= w[:, :1] / np.maximum(fresh.sum(1, keepdims=True), 1e-9)
    empty = (W[v].sum(1) - W[v][:, girdle].sum(1)) < 1e-6  # points of the arm that now belong a little to the chest
    fresh[empty, names.index("spine01")] = w[empty, 0]
    fore = W[v, names.index("forearm_L")]
    for k, name in enumerate(JOINTS[1:], 1):
        fresh[:, names.index(name + "_L")] = w[:, k]
    fresh[:, names.index("upperarmTwist_L")] = np.maximum(w[:, 7] - fore * (1 - m[:, 0]), 0)
    fresh[:, names.index("forearm_L")] += fore * (1 - m[:, 0])
    other = np.array([names.index(k[:-1] + "R") if k.endswith("_L") else names.index(k[:-1] + "L") if k.endswith("_R") else i for i, k in enumerate(names)])
    W[v] = fresh
    W[f.twin[v]] = fresh[:, other]
    changed = np.zeros(len(P), bool)
    changed[v] = changed[f.twin[v]] = changed[len(J):] = True
    best = np.argsort(-W, axis=1, kind="stable")[:, :4 + MORE]
    has = np.take_along_axis(W, best, 1)
    has[:, 4:] *= has[:, 4:] > 0.006
    has /= has.sum(1, keepdims=True)
    q = np.floor(has * 255 + 0.5).astype(int)
    q[:, 0] += 255 - q.sum(1)
    best = np.where(q > 0, best, 0)
    same = np.nonzero(~changed[:len(J)])[0]
    best[same], q[same] = np.pad(J[same], ((0, 0), (0, MORE))), np.pad(Q[same], ((0, 0), (0, MORE)))
    f.parts["joints"], f.parts["weights"] = best[:, :4].astype(np.uint8).ravel(), q[:, :4].astype(np.uint8).ravel()
    full = np.nonzero(q[:, 4])[0]                        # the points with more than four joints
    f.parts["full"], f.parts["moreJoints"], f.parts["moreWeights"] = full.astype(np.uint16), best[full, 4:].astype(np.uint8).ravel(), q[full, 4:].astype(np.uint8).ravel()
    seen = (np.abs(V) * np.abs(G @ C).max(0)[:, None, None]).max((0, 2)) > 0.0009
    f.parts["shaped"] = np.concatenate([v[seen], f.twin[v][seen]]).astype(np.uint16)   # points with correction shapes: left, then right
    f.parts["shapes"] = np.round(V[:, seen] * 127).astype(np.int8).ravel()
    f.meta["drive"] = [[round(float(c), 5) for c in row] for row in C.T]
    f.meta["vertices"], f.meta["triangles"] = len(P), len(T)
    print(f"{int(seen.sum())} points with shapes on a side, {len(full)} with more than four joints, {f.write(target)} bytes")


if __name__ == "__main__":
    main(*sys.argv[1:4])
