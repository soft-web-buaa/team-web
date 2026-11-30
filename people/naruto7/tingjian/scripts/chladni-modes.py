# 听见校园 · 克拉尼沙画的振型表：中心夹住、外沿自由的一块圆形薄板（Kirchhoff 板），从板的方程解出来，不是画上去的花纹。
#   python scripts/chladni-modes.py      → public/data/chladni.json（要 numpy、scipy；结果进仓库，页面只查表）
# 振型 w(r, θ) = R(r)·cos nθ，n 是节径的条数；R = A·J_n(kr) + B·Y_n(kr) + C·I_n(kr) + D·K_n(kr)。
# 边界：r = a（夹住的螺母边）R = 0、R' = 0；r = b（板沿，自由）弯矩 M_r = 0、等效剪力 V_r = 0：
#   M_r ∝ R'' + ν(R'/r − n²R/r²)        V_r ∝ (∇²R)' − (1 − ν)·n²·(R' − R/r)/r²
# 取 b = 1 无量纲化，λ = k·b；四个条件的 4×4 行列式等于零解出 λ。频率 f = λ² / (2π b²) · √(D / ρh)，D = E h³ / 12(1 − ν²)。
# R 在 (a, b] 里变号几次就是几圈节圆 m，变号处线性插出节圆半径记进表（螺母边上的节圆很浅，取整后会丢，所以在这里用浮点算好）。
# 表里每个振型按质量归一（∫ R² r dr = 1，b = 1），板沿那一点取正。
# 自查：拿解出的振型算 Rayleigh 商（板的应变能 / 动能，Leissa《Vibration of Plates》1969 的极坐标写法），应当正好等于 λ⁴。
#   这一项和上面的边界条件是两套写法：自由边的 M_r、V_r 写错了，分部积分的边界项不为零，商就对不上。差超过 1e-6 直接报错。
import json, math, os
import numpy as np
from scipy import special as sp
from scipy.optimize import brentq
from scipy.integrate import simpson

# 假想的一块板：直径 30 厘米、厚 1 毫米的铝板，中心用半径 6 毫米的螺母夹住（克拉尼当年是夹住板心、在板沿拉弓）
PLATE = dict(material='铝', E=69e9, rho=2700.0, nu=0.33, b=0.15, a=0.006, h=0.001)
NMAX, MMAX, FMAX, NS = 10, 5, 4000.0, 161
nu, eps = PLATE['nu'], PLATE['a'] / PLATE['b']
Dflex = PLATE['E'] * PLATE['h'] ** 3 / (12 * (1 - nu ** 2))
cwave = math.sqrt(Dflex / (PLATE['rho'] * PLATE['h']))
freq = lambda lam: lam ** 2 / (2 * math.pi * PLATE['b'] ** 2) * cwave
LMAX = math.sqrt(FMAX * 1.02 * 2 * math.pi * PLATE['b'] ** 2 / cwave)

def bes(j, n, x, k):
    """第 j 种（J、Y、I、K）n 阶贝塞尔函数在 x 处的 k 阶导数。"""
    f = (sp.jvp, sp.yvp, sp.ivp, sp.kvp)[j]
    return f(n, x, k) if k else (sp.jv, sp.yv, sp.iv, sp.kv)[j](n, x)

SIGN = (-1, -1, 1, 1)   # ∇²[f(λr)·cos nθ] = s·λ²·f：J、Y 是 −，I、K 是 +

def mat(n, lam):
    M = np.empty((4, 4))
    for j in range(4):
        fe0, fe1 = bes(j, n, lam * eps, 0), bes(j, n, lam * eps, 1)
        f0, f1, f2 = bes(j, n, lam, 0), bes(j, n, lam, 1), bes(j, n, lam, 2)
        M[0, j] = fe0                                                     # 夹住：R(a) = 0
        M[1, j] = lam * fe1                                               # 夹住：R'(a) = 0
        M[2, j] = lam ** 2 * f2 + nu * (lam * f1 - n * n * f0)            # 自由：M_r = 0
        M[3, j] = SIGN[j] * lam ** 3 * f1 - (1 - nu) * n * n * (lam * f1 - f0)   # 自由：V_r = 0
    scale = np.abs(M).max(axis=0)                                         # 按列缩放（正数，不改变号）：Y、K 在螺母边上大到 1e14
    return M / scale, scale

def det(n, lam): return np.linalg.det(mat(n, lam)[0])

def ritz(n, lam, c):
    rr = np.linspace(eps, 1, 20001)
    R0, R1, R2 = (sum(c[j] * lam ** k * bes(j, n, lam * rr, k) for j in range(4)) for k in (0, 1, 2))
    curv = R1 / rr - n * n * R0 / rr ** 2
    U = simpson(((R2 + curv) ** 2 - 2 * (1 - nu) * (R2 * curv - n * n * (R1 / rr - R0 / rr ** 2) ** 2)) * rr, x=rr)
    return U / simpson(R0 ** 2 * rr, x=rr) / lam ** 4 - 1

r = np.linspace(0, 1, NS)
modes = []
for n in range(NMAX + 1):
    grid = np.arange(0.3, LMAX, 0.002)
    d = np.array([det(n, x) for x in grid])
    roots = [brentq(lambda x: det(n, x), grid[i], grid[i + 1], xtol=1e-12) for i in range(len(grid) - 1) if np.sign(d[i]) != np.sign(d[i + 1])]
    for lam in roots:
        Ms, scale = mat(n, lam)
        U, S, Vt = np.linalg.svd(Ms)
        resid = S[-1] / S[0]
        if resid > 1e-6: continue                                         # 行列式穿零但矩阵不奇异：不是根
        c = Vt[-1] / scale
        rq = ritz(n, lam, c)
        if abs(rq) > 1e-6: raise SystemExit(f'n={n} λ={lam:.5f}：Rayleigh 商和 λ⁴ 差 {rq:.2e}，边界条件或振型有错')
        R = np.zeros(NS)
        on = r >= eps
        for j in range(4): R[on] += c[j] * bes(j, n, lam * r[on], 0)
        norm = math.sqrt(np.trapezoid(R ** 2 * r, r))
        R /= norm
        if R[-1] < 0: R = -R
        ri, inner = r[r > eps + 1e-9], R[r > eps + 1e-9]
        cut = np.nonzero(np.sign(inner[1:]) * np.sign(inner[:-1]) < 0)[0]
        nodes = [round(float(ri[i] - inner[i] * (ri[i + 1] - ri[i]) / (inner[i + 1] - inner[i])), 4) for i in cut]
        m = len(nodes)
        if m > MMAX or freq(lam) > FMAX: continue
        amp = float(np.abs(R).max())
        modes.append(dict(n=n, m=m, lam=round(lam, 6), f=round(freq(lam), 2), resid=float(f'{resid:.2e}'), ritz=float(f'{rq:.1e}'), amp=round(amp, 5), nodes=nodes, R=[int(round(v / amp * 10000)) or int(np.sign(v)) for v in R]))

modes.sort(key=lambda x: x['f'])
out = dict(
    note='克拉尼沙画振型表：中心夹住、外沿自由的圆形薄板，scripts/chladni-modes.py 从板方程解出。nodes 是节圆半径（板半径 1）；R 按最大值缩到 ±10000（不取整成 0，保住变号），乘 amp/10000 是质量归一（∫R²r dr = 1，板半径 1）的振型；r 从板心到板沿等分 NS 个点。',
    plate=dict(PLATE, eps=eps, Dflex=Dflex, cwave=cwave), NS=NS, modes=modes)
path = os.path.join(os.path.dirname(__file__), '..', 'public', 'data', 'chladni.json')
with open(path, 'w', encoding='utf-8') as fh: json.dump(out, fh, ensure_ascii=False, separators=(',', ':'))
print(f'Rayleigh 商自查：最大偏差 {max(abs(x["ritz"]) for x in modes):.1e}')
print(f'{len(modes)} 个振型，{modes[0]["f"]}–{modes[-1]["f"]} Hz，写到 public/data/chladni.json（{os.path.getsize(path) // 1024} KB）')
for x in modes[:24]: print(f"  n={x['n']} m={x['m']}  {x['f']:8.1f} Hz  λ={x['lam']:.4f}  残差 {x['resid']}")
