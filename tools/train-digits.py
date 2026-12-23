# Train the digit network in the machine learning explainer and write modules/language-models/digit-weights.js.
#
#   uv run --no-project --with numpy,pillow,scipy python tools/train-digits.py <folder with digits.png and labels.json>
#
# digits.png holds MNIST digits, 28x28 each, in rows; labels.json is their labels in the same order. The network is
# 14x14 pixels -> 64 hidden (ReLU) -> 10. It trains on distorted copies, so that it copes with digits drawn by hand.
import base64, json, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates, grey_dilation

src = Path(sys.argv[1])
meta = json.loads((src / "labels.json").read_text())
labels = np.array([int(c) for c in meta["labels"]])
sheet = np.asarray(Image.open(src / "digits.png").convert("L"), dtype=np.float32) / 255
h, w = sheet.shape
X = sheet.reshape(h // 28, 28, w // 28, 28).transpose(0, 2, 1, 3).reshape(-1, 28, 28)[: len(labels)]
print("digits", X.shape, "labels", np.bincount(labels))

rng = np.random.default_rng(1)
train, test = np.arange(meta["train"]), np.arange(meta["train"], len(X))  # the last ones are from MNIST's own test set
pool = lambda a: a.reshape(-1, 14, 2, 14, 2).mean((2, 4)).reshape(-1, 196)

def distort(a):
    n = len(a)
    r, sh = rng.uniform(-.28, .28, n), rng.uniform(-.2, .2, n)
    sx, sy = rng.uniform(.85, 1.2, n), rng.uniform(.88, 1.15, n)
    yy, xx = np.mgrid[:28, :28] - 13.5
    c, s = np.cos(r)[:, None, None], np.sin(r)[:, None, None]
    u = (c * xx + s * yy) * sx[:, None, None] + sh[:, None, None] * yy + 13.5 + rng.uniform(-1.5, 1.5, n)[:, None, None]
    v = (-s * xx + c * yy) * sy[:, None, None] + 13.5 + rng.uniform(-1.5, 1.5, n)[:, None, None]
    k = np.broadcast_to(np.arange(n)[:, None, None], u.shape)
    out = map_coordinates(a, [k, v, u], order=1)
    fat = rng.random(n) < .3  # a mouse draws a thicker, more even line than a pen
    out[fat] = grey_dilation(out[fat], size=(1, 2, 2))
    return out

H = 64
P = [rng.normal(0, np.sqrt(2 / 196), (196, H)), np.zeros(H), rng.normal(0, np.sqrt(1 / H), (H, 10)), np.zeros(10)]
M, V, t = [np.zeros_like(p) for p in P], [np.zeros_like(p) for p in P], 0
def forward(x):
    a = np.maximum(0, x @ P[0] + P[1])
    z = a @ P[2] + P[3]
    e = np.exp(z - z.max(1, keepdims=True))
    return a, e / e.sum(1, keepdims=True)
EPOCHS = 35
for epoch in range(EPOCHS):
    x, y = pool(distort(X[train])), labels[train]
    idx = rng.permutation(len(x))
    lr = .003 * (1 - epoch / EPOCHS) + 1e-4
    for i in range(0, len(x), 64):
        b = idx[i:i + 64]
        a, p = forward(x[b])
        d = p.copy(); d[np.arange(len(b)), y[b]] -= 1; d /= len(b)
        g = (d @ P[2].T) * (a > 0)
        t += 1
        for q, (par, gr) in enumerate(zip(P, [x[b].T @ g, g.sum(0), a.T @ d, d.sum(0)])):
            gr = gr + 1e-4 * par
            M[q] = .9 * M[q] + .1 * gr; V[q] = .999 * V[q] + .001 * gr ** 2
            par -= lr * (M[q] / (1 - .9 ** t)) / (np.sqrt(V[q] / (1 - .999 ** t)) + 1e-8)

def pack(p):
    k = np.abs(p).max() / 127
    q = np.round(p / k).astype(np.int8)
    p[...] = q * k
    return {"scale": round(float(k), 8), "data": base64.b64encode(q.tobytes()).decode()}
packed = dict(zip(["w1", "b1", "w2", "b2"], map(pack, P)))
acc = (forward(pool(X[test]))[1].argmax(1) == labels[test]).mean()
print(f"held-out accuracy {acc:.1%}")
out = Path(__file__).parent.parent / "modules/language-models/digit-weights.js"
out.write_text(f"// The digit network's weights, written by tools/train-digits.py ({acc:.1%} right on {len(test):,} held-out MNIST digits).\n"
               f"// Each array is bytes from -127 to 127, times its scale.\nexport const PACKED = {json.dumps(packed, indent=2)};\n")
print(out, out.stat().st_size, "bytes")
