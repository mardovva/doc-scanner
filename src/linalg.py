"""Aljabar linier dasar, ditulis sendiri (tanpa NumPy / library instan).

Ini prototipe Python dari matematika yang sama dengan web/js/linalg.js.

    gauss_solve   menyelesaikan sistem persamaan linier  A x = b
    determinant   determinan matriks persegi
    inverse       invers matriks persegi (Gauss-Jordan)
    mat_mul       perkalian matriks      mat_vec  perkalian matriks-vektor

Matriks = list of list (baris demi baris). Tidak ada fungsi di sini yang mengubah
matriks masukan.
"""

# Pivot yang nilai mutlaknya lebih kecil dari ini dianggap nol: matriks singular.
SINGULAR_EPSILON = 1e-12


def _is_near_zero(value):
    return abs(value) < SINGULAR_EPSILON


def _copy_matrix(A):
    """Salinan matriks (berisi float) supaya matriks milik pemanggil tidak berubah."""
    return [[float(value) for value in row] for row in A]


def _find_pivot_row(M, col):
    """Partial pivoting: dari baris `col` ke bawah, pilih baris dengan |elemen| terbesar
    di kolom `col`. Pivot besar menghindari pembagian dengan bilangan nol atau sangat
    kecil, sehingga hasil hitungan lebih stabil."""
    return max(range(col, len(M)), key=lambda row: abs(M[row][col]))


def _eliminate_below(M, col, last_column):
    """Operasi baris: baris_r <- baris_r - faktor * baris_pivot untuk tiap baris di bawah
    pivot, sehingga kolom `col` di bawah pivot menjadi 0."""
    for row in range(col + 1, len(M)):
        factor = M[row][col] / M[col][col]
        for c in range(col, last_column + 1):
            M[row][c] -= factor * M[col][c]


def _back_substitute(M):
    """Substitusi mundur pada matriks augmented [U | c] berbentuk segitiga atas."""
    n = len(M)
    x = [0.0] * n
    for i in range(n - 1, -1, -1):
        known_sum = sum(M[i][j] * x[j] for j in range(i + 1, n))
        x[i] = (M[i][n] - known_sum) / M[i][i]
    return x


def gauss_solve(A, b):
    """Selesaikan A x = b (A berukuran n x n) dengan eliminasi Gauss + partial pivoting.

    Melempar ValueError jika matriks singular (tidak ada solusi tunggal).
    """
    n = len(A)
    augmented = [row + [float(b[i])] for i, row in enumerate(_copy_matrix(A))]  # [A | b]

    for col in range(n):
        pivot_row = _find_pivot_row(augmented, col)
        if _is_near_zero(augmented[pivot_row][col]):
            raise ValueError("Matriks singular: SPL tidak punya solusi tunggal")
        augmented[col], augmented[pivot_row] = augmented[pivot_row], augmented[col]
        _eliminate_below(augmented, col, last_column=n)
    return _back_substitute(augmented)


def determinant(A):
    """Determinan lewat eliminasi: hasil kali diagonal setelah matriks menjadi segitiga
    atas; setiap pertukaran baris membalik tanda."""
    n = len(A)
    M = _copy_matrix(A)
    det = 1.0
    for col in range(n):
        pivot_row = _find_pivot_row(M, col)
        if _is_near_zero(M[pivot_row][col]):
            return 0.0
        if pivot_row != col:
            M[col], M[pivot_row] = M[pivot_row], M[col]
            det = -det
        det *= M[col][col]
        _eliminate_below(M, col, last_column=n - 1)
    return det


def _identity_row(n, index):
    return [1.0 if j == index else 0.0 for j in range(n)]


def _eliminate_other_rows(M, col):
    """Jadikan kolom `col` bernilai 0 pada semua baris selain baris pivot."""
    for row in range(len(M)):
        if row == col:
            continue
        factor = M[row][col]
        M[row] = [value - factor * pivot_value for value, pivot_value in zip(M[row], M[col])]


def inverse(A):
    """Invers matriks n x n dengan Gauss-Jordan: ubah [A | I] menjadi [I | A^-1] lewat
    operasi baris. Melempar ValueError jika matriks singular."""
    n = len(A)
    augmented = [row + _identity_row(n, i) for i, row in enumerate(_copy_matrix(A))]  # [A | I]

    for col in range(n):
        pivot_row = _find_pivot_row(augmented, col)
        if _is_near_zero(augmented[pivot_row][col]):
            raise ValueError("Matriks singular: tidak punya invers")
        augmented[col], augmented[pivot_row] = augmented[pivot_row], augmented[col]

        pivot = augmented[col][col]
        augmented[col] = [value / pivot for value in augmented[col]]  # pivot menjadi 1
        _eliminate_other_rows(augmented, col)
    return [row[n:] for row in augmented]


def mat_mul(A, B):
    """Perkalian matriks A (m x p) dengan B (p x n) menghasilkan C (m x n)."""
    return [[sum(A[i][k] * B[k][j] for k in range(len(B))) for j in range(len(B[0]))]
            for i in range(len(A))]


def mat_vec(A, v):
    """Perkalian matriks A dengan vektor v."""
    return [sum(a * x for a, x in zip(row, v)) for row in A]
