"""Homografi (transformasi proyektif) dari 4 pasang titik.

Matriks H (3x3) memetakan koordinat homogen (x, y, 1) -> (x', y', w),
dengan titik hasil (x'/w, y'/w). h9 dipatok = 1, sehingga ada 8 tak diketahui.

Tiap pasang titik (x,y) -> (u,v) memberi 2 persamaan linier:
    h1*x + h2*y + h3 - h7*x*u - h8*y*u = u
    h4*x + h5*y + h6 - h7*x*v - h8*y*v = v
4 pasang titik -> 8 persamaan -> SPL 8x8  A h = b.
"""

from .linalg import gauss_solve, mat_vec


def build_system(src, dst):
    """Bentuk matriks A (8x8) dan vektor b (8) dari 4 titik asal & 4 titik tujuan."""
    if len(src) != 4 or len(dst) != 4:
        raise ValueError("Dibutuhkan tepat 4 pasang titik")
    A, b = [], []
    for (x, y), (u, v) in zip(src, dst):
        A.append([x, y, 1, 0, 0, 0, -x * u, -y * u])
        b.append(u)
        A.append([0, 0, 0, x, y, 1, -x * v, -y * v])
        b.append(v)
    return A, b


def compute_homography(src, dst):
    """Hitung matriks homografi H (3x3) yang memetakan src -> dst."""
    A, b = build_system(src, dst)
    h = gauss_solve(A, b)  # ValueError jika ada 3 titik segaris (A singular)
    return [[h[0], h[1], h[2]],
            [h[3], h[4], h[5]],
            [h[6], h[7], 1.0]]


def apply_homography(H, point):
    """Petakan satu titik (x, y) dengan H lewat koordinat homogen."""
    x, y = point
    xp, yp, w = mat_vec(H, [x, y, 1.0])
    return (xp / w, yp / w)
