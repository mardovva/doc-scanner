"""Tes sederhana tanpa library tambahan. Jalankan dari folder project:
    python3 -m tests.test_linalg
"""
from src.linalg import gauss_solve, determinant, inverse, mat_mul
from src.homography import compute_homography, apply_homography


def close(a, b, tol=1e-6):
    return abs(a - b) < tol


def test_gauss_solve():
    # x + y + z = 6 ; 2y + 5z = -4 ; 2x + 5y - z = 27  ->  x=5, y=3, z=-2
    A = [[1, 1, 1], [0, 2, 5], [2, 5, -1]]
    b = [6, -4, 27]
    x = gauss_solve(A, b)
    assert all(close(a, e) for a, e in zip(x, [5, 3, -2])), x


def test_determinant_and_singular():
    assert close(determinant([[2, 0], [0, 3]]), 6)
    assert close(determinant([[1, 2], [2, 4]]), 0)  # baris kembar -> singular
    try:
        gauss_solve([[1, 2], [2, 4]], [1, 2])
        assert False, "seharusnya ValueError"
    except ValueError:
        pass


def test_inverse():
    A = [[4, 7], [2, 6]]
    I = mat_mul(A, inverse(A))
    assert close(I[0][0], 1) and close(I[1][1], 1)
    assert close(I[0][1], 0) and close(I[1][0], 0)


def test_homography():
    # Dokumen miring (trapesium) -> persegi panjang 400 x 300
    src = [(50, 80), (350, 40), (380, 300), (20, 280)]
    dst = [(0, 0), (400, 0), (400, 300), (0, 300)]
    H = compute_homography(src, dst)
    for s, d in zip(src, dst):
        u, v = apply_homography(H, s)
        assert close(u, d[0], 1e-4) and close(v, d[1], 1e-4), (s, (u, v), d)


def test_collinear_points_singular():
    src = [(0, 0), (1, 1), (2, 2), (5, 0)]  # tiga titik segaris
    dst = [(0, 0), (1, 0), (1, 1), (0, 1)]
    try:
        compute_homography(src, dst)
        assert False, "seharusnya ValueError"
    except ValueError:
        pass


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print(f"OK  {name}")
    print("Semua tes lulus.")
