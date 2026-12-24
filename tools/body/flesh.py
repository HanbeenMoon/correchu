"""How soft tissue settles around the shoulder: a lattice of small tetrahedra in the resting body, bones that move, flesh that follows.

The energy is as rigid as possible, with resistance to a change of volume, solved in steps: every tetrahedron finds the rotation
it would like, then one sparse matrix, factorised once, finds the places that suit all of them (projective dynamics).
Only the left side is calculated. Used by shoulder.py; nothing of this runs in the app.
"""
import numpy as np
from scipy.sparse import csr_matrix, diags
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree

H = 0.0145                                               # edge of a cell, metres


def matrix(q):
    x, y, z, w = np.asarray(q, float).T
    return np.stack([np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)], -1),
                     np.stack([2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)], -1),
                     np.stack([2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)], -1)], -2)


def to_line(p, a, b):
    """Distance from a line between two points, and how far along it (0 to 1)."""
    v = b - a
    t = np.clip((p - a) @ v / (v @ v), 0, 1)
    return np.linalg.norm(p - a - t[:, None] * v, axis=1), t


class Flesh:
    def __init__(self, P, N, T, joints):
        self.at = joints
        S, E = joints["upperarm_L"], joints["forearm_L"]
        axis = (E - S) / np.linalg.norm(E - S)
        lo, hi = np.array([0.0, 1.10, -0.12]), np.array([0.36, 1.50, 0.15])
        along = lambda p: (p - S) @ axis
        keep = (P[:, 0] > lo[0]) & (P[:, 1] > lo[1]) & (P[:, 1] < hi[1]) & ((P[:, 0] < 0.17) | (along(P) < 0.225)) & ((along(P) < 0.225) | (P[:, 0] < 0.15))
        size = np.ceil((hi - lo) / H).astype(int)
        grid = np.stack(np.meshgrid(*[np.arange(k) for k in size], indexing="ij"), -1).reshape(-1, 3)
        mid = lo + (grid + 0.5) * H
        tree = cKDTree(P)
        d, i = tree.query(mid, k=4)
        inside = (np.einsum("ijk,ijk->ij", mid[:, None] - P[i], N[i]).mean(1) < 0) & (d[:, 0] < 0.09)
        inside &= along(mid) < 0.225
        inside &= ~((mid[:, 0] > 0.17) & (mid[:, 1] < 1.2) & (along(mid) > 0.225))
        full = np.zeros(size, bool)
        full[tuple(grid[inside].T)] = True
        full[tuple(np.clip(((P[keep] - lo) / H).astype(int), 0, size - 1).T)] = True
        cells = np.argwhere(full)
        corner = np.array([[a, b, c] for a in (0, 1) for b in (0, 1) for c in (0, 1)])
        nodes = cells[:, None] + corner
        flat = nodes.reshape(-1, 3) @ [10000 * 1, 100, 1]
        ids, back = np.unique(flat, return_inverse=True)
        cube = back.reshape(-1, 8)
        self.lo, self.cube = lo, cube
        self.no = np.full(size, -1)
        self.no[tuple(cells.T)] = np.arange(len(cells))
        X = np.stack([ids // 10000, ids // 100 % 100, ids % 100], 1) * H + lo
        self.X = X
        # five tetrahedra in a cube, mirrored in every second one so that the faces fit
        even = np.array([[0, 3, 5, 6], [1, 0, 3, 5], [2, 0, 6, 3], [4, 0, 5, 6], [7, 3, 6, 5]])
        odd = np.array([[1, 2, 4, 7], [0, 1, 2, 4], [3, 1, 7, 2], [5, 1, 4, 7], [6, 2, 7, 4]])
        par = cells.sum(1) % 2
        tets = np.where(par[:, None, None] == 0, cube[:, even], cube[:, odd]).reshape(-1, 4)
        # what moves with which bone: 0 chest, 1 collar bone, 2 shoulder blade, 3 upper arm, 4 its round end, -1 flesh
        d, i = tree.query(X, k=4)
        depth = -np.einsum("ijk,ijk->ij", X[:, None] - P[i], N[i]).mean(1)
        x, y, z = X.T
        bone = np.full(len(X), -1)
        tip = S + [-0.030, 0.040, -0.006]                 # the acromion
        bone[(depth > 0.023) & (x < 0.122) & (y < 1.375)] = 0
        bone[(depth > 0.012) & (x < 0.05)] = 0
        collar, _ = to_line(X, np.array([0.02, 1.385, 0.045]), tip)
        bone[(collar < 0.011) & (x > 0.03)] = 1
        blade = np.array([tip, [0.07, 1.352, -0.050], [0.092, 1.235, -0.056], S + [-0.03, 0, -0.01]])
        n = np.cross(blade[1] - blade[0], blade[2] - blade[0])
        n /= np.linalg.norm(n)
        flat = X - ((X - blade[0]) @ n)[:, None] * n
        within = np.zeros(len(X), bool)
        for a, b, c in ((0, 1, 2), (0, 2, 3)):
            v0, v1, v2 = blade[b] - blade[a], blade[c] - blade[a], flat - blade[a]
            d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
            q = d00 * d11 - d01 * d01
            u, w = (d11 * d20 - d01 * d21) / q, (d00 * d21 - d01 * d20) / q
            within |= (u > 0) & (w > 0) & (u + w < 1)
        bone[within & (np.abs((X - blade[0]) @ n) < 0.009) & (depth > 0.006)] = 2
        off, _ = to_line(X, S + axis * 0.045, S + axis * 0.30)
        bone[off < 0.0135] = 3
        bone[along(X) > 0.205] = 3
        bone[np.linalg.norm(X - S, axis=1) < 0.019] = 4  # the ball of the joint turns half as far as the arm, so that the flesh over it can slide
        bone[(x < 0.012) | (y < 1.125) | (y > 1.47)] = 0
        self.bone = bone
        bones = bone[tets]
        stiff = (bones >= 0).all(1) & (bones.max(1) == bones.min(1))
        tets = tets[~stiff]
        self.tets = tets
        D = np.stack([X[tets[:, k]] - X[tets[:, 0]] for k in (1, 2, 3)], 2)
        vol = np.abs(np.linalg.det(D)) / 6
        inv = np.linalg.inv(D)
        G = np.concatenate([-inv.sum(1, keepdims=True), inv], 1)   # m x 4 nodes x 3 directions
        m = len(tets)
        rows = np.repeat(np.arange(3 * m).reshape(m, 1, 3), 4, 1)
        self.D = csr_matrix((G.ravel(), (rows.ravel(), np.repeat(tets[:, :, None], 3, 2).ravel())), shape=(3 * m, len(X)))
        self.w = np.repeat(vol / vol.mean(), 3)
        self.kv = 2.0
        # the deltoid: a cap over the joint, its fibres run down the arm. When the arm is up it is short and thick.
        mid = X[tets].mean(1) - S
        t = mid @ axis
        out = (mid - t[:, None] * axis) @ np.array([-axis[1], axis[0], 0])
        ease = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((v - a) / (b - a), 0, 1))
        self.muscle = ease(0.0, 0.03, out) * ease(-0.09, -0.02, t) * ease(0.135, 0.07, t)
        self.fibre = np.outer(axis, axis)
        near = np.stack([cKDTree(X[bone == k]).query(X)[0] for k in range(5)], 1)
        self.share = 1 / np.maximum(near, H / 2) ** 4
        self.share /= self.share.sum(1, keepdims=True)
        self.free, self.held = np.nonzero(bone < 0)[0], np.nonzero(bone >= 0)[0]
        self.DW = self.D.T.multiply(self.w).tocsr()
        K = ((1 + self.kv) * (self.DW @ self.D)).tocsr()
        # where arm and trunk can touch: these points are pushed apart, and held back a little by where they were a step before
        no, cube, share = self.embed(P)
        a = np.nonzero((no >= 0) & (along(P) > 0.05) & (P[:, 0] > 0.165))[0]
        b = np.nonzero((no >= 0) & (P[:, 0] < 0.165) & (P[:, 0] > 0.07) & (P[:, 1] < 1.31))[0]
        a = a[(P[a] - S - along(P[a])[:, None] * axis) @ np.array([-axis[1], axis[0], 0]) < 0.02]
        pick = np.zeros(len(P), bool)
        pick[b] = True
        self.touch = [(cube[a], share[a]), (cube[b], share[b])]
        self.patch = np.searchsorted(b, T[pick[T].all(1)])
        lazy = np.zeros(len(X))
        lazy[np.unique(np.concatenate([cube[a].ravel(), cube[b].ravel()]))] = 0.04 * K.diagonal().mean()
        self.lazy = lazy
        K = (K + diags(lazy)).tocsr()
        self.Kfh = K[self.free][:, self.held]
        self.solve = splu(K[self.free][:, self.free].tocsc()).solve
        print(f"lattice: {len(X)} nodes, {len(self.free)} free, {m} tetrahedra", {b: int((bone == b).sum()) for b in range(5)})

    def bones(self, qc, qs, qu):
        """Where chest, collar bone, shoulder blade and upper arm are: rotation and place of each (from their resting place)."""
        a, b, c = matrix(qc), matrix(qs), matrix(qu)
        C, B, S = self.at["clavicle_L"], self.at["shoulder_L"], self.at["upperarm_L"]
        R1, R2 = a, a @ b
        R3 = R2 @ c
        p1 = C
        p2 = p1 + R1 @ (B - C)
        p3 = p2 + R2 @ (S - B)
        axis = (self.at["forearm_L"] - S) / np.linalg.norm(self.at["forearm_L"] - S)
        d = c @ axis
        h = (axis + d) / np.linalg.norm(axis + d)
        h = (axis + h) / np.linalg.norm(axis + h)         # half of the swing, as two mirrors in a row
        half = (2 * np.outer(h, h) - np.eye(3)) @ (2 * np.outer(axis, axis) - np.eye(3))
        R4 = R2 @ half
        return [(np.eye(3), np.zeros(3)), (R1, p1 - R1 @ C), (R2, p2 - R2 @ B), (R3, p3 - R3 @ S), (R4, p3 - R4 @ S)]

    def guess(self, places):
        """Where every node would be if it just went with the bones around it."""
        return sum(self.share[:, [k]] * (self.X @ R.T + t) for k, (R, t) in enumerate(places))

    def settle(self, x, places, times, pull=0.0):
        """Lets the flesh find its place, from a first guess x. pull: how much shorter the deltoid wants to be."""
        x = x.copy()
        short = 1 - pull * self.muscle
        thick = short ** -0.5 * (1 + 0.4 * pull * self.muscle)
        A = thick[:, None, None] * np.eye(3) + (short - thick)[:, None, None] * self.fibre
        B = (1 / thick)[:, None, None] * np.eye(3) + (1 / short - 1 / thick)[:, None, None] * self.fibre
        for k, (R, t) in enumerate(places):
            on = self.bone == k
            x[on] = self.X[on] @ R.T + t
        fixed = self.Kfh @ x[self.held]
        for _ in range(times):
            F = (self.D @ x).reshape(-1, 3, 3).transpose(0, 2, 1) @ B
            U, s, V = np.linalg.svd(F)
            sign = np.sign(np.linalg.det(U) * np.linalg.det(V))
            s[:, 2] *= sign
            U[:, :, 2] *= sign[:, None]
            d = np.zeros_like(s)
            for _ in range(6):                            # the nearest shape of the same volume
                q = np.maximum(s + d, 0.05)
                g = np.stack([q[:, 1] * q[:, 2], q[:, 0] * q[:, 2], q[:, 0] * q[:, 1]], 1)
                d = (((g * d).sum(1) - (q.prod(1) - 1)) / (g * g).sum(1))[:, None] * g
            want = np.einsum("mij,mj,mjk->mik", U, 1 + self.kv * np.maximum(s + d, 0.05), V) @ A
            rhs = self.DW @ want.transpose(0, 2, 1).reshape(-1, 3) + self.lazy[:, None] * (x + self.apart(x))
            x[self.free] = self.solve(rhs[self.free] - fixed)
        return x

    def apart(self, x):
        """How the skin of the arm and of the trunk must move so that they do not cross, given to the nodes around them."""
        (ca, sa), (cb, sb) = self.touch
        a, b = np.einsum("ij,ijk->ik", sa, x[ca]), np.einsum("ij,ijk->ik", sb, x[cb])
        n = np.zeros_like(b)
        f = np.cross(b[self.patch[:, 1]] - b[self.patch[:, 0]], b[self.patch[:, 2]] - b[self.patch[:, 0]])
        for k in range(3):
            np.add.at(n, self.patch[:, k], f)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        d, i = cKDTree(b).query(a)
        deep = -((a - b[i]) * n[i]).sum(1)
        on = np.nonzero((deep > 0) & (d < 0.045))[0]
        out, sum_ = np.zeros_like(x), np.full(len(x), 1e-3)
        push = n[i[on]] * deep[on, None]
        for c, s, p in ((ca[on], sa[on], push), (cb[i[on]], sb[i[on]], -push)):
            np.add.at(out, c.ravel(), (s[:, :, None] * p[:, None]).reshape(-1, 3))
            np.add.at(sum_, c.ravel(), s.ravel())
        return 1.5 * out / sum_[:, None]

    def embed(self, P):
        """For points of the skin: the eight nodes around each and their shares. Points outside the lattice get the nearest cell."""
        g = (P - self.lo) / H
        c = np.floor(g).astype(int)
        ok = ((c >= 0) & (c < self.no.shape)).all(1)
        no = np.full(len(P), -1)
        no[ok] = self.no[tuple(c[ok].T)]
        f = g - c
        share = np.stack([(f[:, 0] if a else 1 - f[:, 0]) * (f[:, 1] if b else 1 - f[:, 1]) * (f[:, 2] if e else 1 - f[:, 2]) for a in (0, 1) for b in (0, 1) for e in (0, 1)], 1)
        return no, self.cube[no], share
