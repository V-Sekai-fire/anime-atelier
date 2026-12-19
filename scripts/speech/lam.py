# SPDX-FileCopyrightText: 2026 chibifire
# SPDX-FileCopyrightText: 2024-2025 The Alibaba 3DAIGC Team Authors
# SPDX-License-Identifier: MIT AND Apache-2.0
"""Bake speech into face curves with the LAM-A2E streaming model.

stdin: mono 16 kHz float32 PCM. stdout: one FAC1 record.
The post-processing below ports aigc3d/LAM_Audio2Expression models/utils.py
(Apache-2.0, commit 02a703c): silence damping, the opening blend,
Savitzky-Golay smoothing and left/right averaging. Blinks are procedural and
deterministic instead of random, so one recording always bakes the same curves.
"""
import hashlib
import json
import struct
import sys

import numpy as np

RATE, FPS, CONTEXT = 16000, 30, 64
WINDOW = RATE * CONTEXT // FPS  # 34133 samples, 64 frames of context
OUT_FPS, OUT_HOP = 50, 320

# Model output order (identifiers only). Matches channels.json in the package.
CHANNELS = (
    "browDownLeft browDownRight browInnerUp browOuterUpLeft browOuterUpRight cheekPuff "
    "cheekSquintLeft cheekSquintRight eyeBlinkLeft eyeBlinkRight eyeLookDownLeft eyeLookDownRight "
    "eyeLookInLeft eyeLookInRight eyeLookOutLeft eyeLookOutRight eyeLookUpLeft eyeLookUpRight "
    "eyeSquintLeft eyeSquintRight eyeWideLeft eyeWideRight jawForward jawLeft jawOpen jawRight "
    "mouthClose mouthDimpleLeft mouthDimpleRight mouthFrownLeft mouthFrownRight mouthFunnel "
    "mouthLeft mouthLowerDownLeft mouthLowerDownRight mouthPressLeft mouthPressRight mouthPucker "
    "mouthRight mouthRollLower mouthRollUpper mouthShrugLower mouthShrugUpper mouthSmileLeft "
    "mouthSmileRight mouthStretchLeft mouthStretchRight mouthUpperUpLeft mouthUpperUpRight "
    "noseSneerLeft noseSneerRight tongueOut"
).split()
INDEX = {name: i for i, name in enumerate(CHANNELS)}

MOUTH = [INDEX[n] for n in (
    "mouthDimpleLeft mouthDimpleRight mouthFrownLeft mouthFrownRight mouthFunnel mouthLeft "
    "mouthLowerDownLeft mouthLowerDownRight mouthPressLeft mouthPressRight mouthPucker mouthRight "
    "mouthRollLower mouthRollUpper mouthShrugLower mouthShrugUpper mouthSmileLeft mouthSmileRight "
    "mouthStretchLeft mouthStretchRight mouthUpperUpLeft mouthUpperUpRight jawForward jawLeft "
    "jawOpen jawRight noseSneerLeft noseSneerRight cheekPuff").split()]
PAIRS = [(INDEX[a + "Left"], INDEX[a + "Right"]) for a in (
    "jaw mouth mouthSmile mouthFrown mouthDimple mouthStretch mouthPress mouthLowerDown "
    "mouthUpperUp cheekSquint noseSneer browDown browOuterUp eyeBlink eyeLookDown eyeLookIn "
    "eyeLookOut eyeLookUp eyeSquint eyeWide").split()]
BLINKS = np.array([
    [0.365, 0.950, 0.956, 0.917, 0.367, 0.119, 0.025],
    [0.235, 0.910, 0.945, 0.778, 0.191, 0.235, 0.089],
    [0.870, 0.950, 0.949, 0.696, 0.191, 0.073, 0.007],
    [0.000, 0.557, 0.953, 0.942, 0.426, 0.148, 0.018],
])

# Model channel -> Unified Expressions shapes (VRCFaceTracking names). One
# channel can drive several shapes. Gaze goes to the eye rig, not to shapes.
UNIFIED = {
    "browDownLeft": ["BrowLowererLeft", "BrowPinchLeft"],
    "browDownRight": ["BrowLowererRight", "BrowPinchRight"],
    "browInnerUp": ["BrowInnerUpLeft", "BrowInnerUpRight"],
    "browOuterUpLeft": ["BrowOuterUpLeft"], "browOuterUpRight": ["BrowOuterUpRight"],
    "cheekPuff": ["CheekPuffLeft", "CheekPuffRight"],
    "cheekSquintLeft": ["CheekSquintLeft"], "cheekSquintRight": ["CheekSquintRight"],
    "eyeBlinkLeft": ["EyeClosedLeft"], "eyeBlinkRight": ["EyeClosedRight"],
    "eyeSquintLeft": ["EyeSquintLeft"], "eyeSquintRight": ["EyeSquintRight"],
    "eyeWideLeft": ["EyeWideLeft"], "eyeWideRight": ["EyeWideRight"],
    "jawForward": ["JawForward"], "jawLeft": ["JawLeft"], "jawOpen": ["JawOpen"], "jawRight": ["JawRight"],
    "mouthClose": ["MouthClosed"],
    "mouthDimpleLeft": ["MouthDimpleLeft"], "mouthDimpleRight": ["MouthDimpleRight"],
    "mouthFrownLeft": ["MouthFrownLeft"], "mouthFrownRight": ["MouthFrownRight"],
    "mouthFunnel": ["LipFunnelUpperLeft", "LipFunnelUpperRight", "LipFunnelLowerLeft", "LipFunnelLowerRight"],
    "mouthLeft": ["MouthUpperLeft", "MouthLowerLeft"], "mouthRight": ["MouthUpperRight", "MouthLowerRight"],
    "mouthLowerDownLeft": ["MouthLowerDownLeft"], "mouthLowerDownRight": ["MouthLowerDownRight"],
    "mouthPressLeft": ["MouthPressLeft"], "mouthPressRight": ["MouthPressRight"],
    "mouthPucker": ["LipPuckerUpperLeft", "LipPuckerUpperRight", "LipPuckerLowerLeft", "LipPuckerLowerRight"],
    "mouthRollLower": ["LipSuckLowerLeft", "LipSuckLowerRight"],
    "mouthRollUpper": ["LipSuckUpperLeft", "LipSuckUpperRight"],
    "mouthShrugLower": ["MouthRaiserLower"], "mouthShrugUpper": ["MouthRaiserUpper"],
    "mouthSmileLeft": ["MouthCornerPullLeft", "MouthCornerSlantLeft"],
    "mouthSmileRight": ["MouthCornerPullRight", "MouthCornerSlantRight"],
    "mouthStretchLeft": ["MouthStretchLeft"], "mouthStretchRight": ["MouthStretchRight"],
    "mouthUpperUpLeft": ["MouthUpperUpLeft"], "mouthUpperUpRight": ["MouthUpperUpRight"],
    "noseSneerLeft": ["NoseSneerLeft"], "noseSneerRight": ["NoseSneerRight"],
    "tongueOut": ["TongueOut"],
}


def windows(x):
    """Streaming windows: advance 1 s, keep the frames that belong to the new second."""
    out, keep, prev = [], [], None
    for i in range(len(x) // RATE + 1):
        chunk = x[i * RATE:(i + 1) * RATE]
        fill = WINDOW - len(chunk)
        head = np.zeros(fill, np.float32) if prev is None else prev[len(prev) - fill:]
        prev = np.concatenate([head, chunk])
        out.append(prev)
        keep.append(int(CONTEXT - len(chunk) / RATE * FPS))
    return np.stack(out), keep


def volume(x):
    """Frame RMS, centred and zero padded like librosa.feature.rms."""
    hop = RATE // FPS
    pad = np.pad(x.astype(np.float64), hop // 2)
    n = 1 + (len(pad) - hop) // hop
    frames = np.lib.stride_tricks.sliding_window_view(pad, hop)[::hop][:n]
    return np.sqrt((frames ** 2).mean(1))[: int(np.ceil(len(x) / RATE * FPS))]


def quiet_regions(v, threshold=0.001, shortest=7):
    idx = np.flatnonzero(v < threshold)
    if not len(idx):
        return []
    parts = np.split(idx, np.flatnonzero(np.diff(idx) != 1) + 1)
    return [p for p in parts if len(p) >= shortest]


def damp_silence(w, v, edge=3):
    for region in quiet_regions(v):
        w[np.ix_(region, MOUTH)] *= 0.1
        n = min(edge, region[0])
        if n > 0:
            before = w[region[0] - 1].copy()
            for i in range(n):
                t = (i + 1) / (n + 1)
                w[region[0] + i] = before * (1 - t) + w[region[0] + i] * t
        n = min(edge, len(w) - region[-1] - 1)
        if n > 0:
            after = w[region[-1] + 1].copy()
            for i in range(n):
                t = (i + 1) / (n + 1)
                w[region[-1] - i] = after * (1 - t) + w[region[-1] - i] * t
    return w


def ease_in(w, n=3):
    n = min(n, len(w))
    for i in range(n):
        w[i] *= (i + 1) / (n + 1)
    return w


def savgol5(w):
    """Savitzky-Golay, window 5, order 2, mirrored edges, clipped to 0..1."""
    k = np.array([-3, 12, 17, 12, -3], np.float64) / 35
    p = np.pad(w.astype(np.float64), ((2, 2), (0, 0)), mode="reflect")
    s = sum(k[j] * p[j:j + len(w)] for j in range(5))
    return np.clip(s, 0, 1).astype(w.dtype)


def symmetrize(w):
    for a, b in PAIRS:
        w[:, a] = w[:, b] = (w[:, a] + w[:, b]) / 2
    return w


def blink(w, seed=0x1A3E):
    """A 7-frame blink every 40-99 frames, from a fixed seed."""
    rng = np.random.default_rng(seed)
    a, b = INDEX["eyeBlinkLeft"], INDEX["eyeBlinkRight"]
    start = int(rng.integers(40, 100))
    while start + 7 <= len(w):
        shape = BLINKS[rng.integers(0, 4)] * rng.uniform(0.8, 1.0)
        w[start:start + 7, a] = w[start:start + 7, b] = shape
        start += 7 + int(rng.integers(40, 100))
    return w


def postprocess(raw, x):
    w = raw.astype(np.float32).copy()
    v = volume(x)
    n = min(len(w), len(v))
    w = damp_silence(w[:n], v[:n])
    return blink(symmetrize(savgol5(ease_in(w))))


def to_unified(w30, samples):
    """30 fps model channels -> 50 fps Unified Expressions shapes."""
    frames = samples // OUT_HOP
    t = np.minimum(np.arange(frames) / OUT_FPS, (len(w30) - 1) / FPS)
    src = np.arange(len(w30)) / FPS
    names, cols = [], []
    for channel, shapes in UNIFIED.items():
        curve = np.interp(t, src, w30[:, INDEX[channel]])
        for shape in shapes:
            names.append(shape)
            cols.append(curve)
    return names, np.clip(np.stack(cols, 1), 0, 1)


def fac1(names, values, samples):
    active = np.flatnonzero(np.any(values > 0, axis=0))
    header = json.dumps([names[i] for i in active], separators=(",", ":")).encode()
    body = np.rint(values[:, active] * 65535).astype("<u2").tobytes()
    return struct.pack("<4sIII", b"FAC1", samples, len(header), len(active)) + header + body


def session(model, digest):
    with open(model, "rb") as f:
        data = f.read()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("Voice model failed its checksum")
    import onnxruntime as ort
    options = ort.SessionOptions()
    options.log_severity_level = 3
    s = ort.InferenceSession(data, options, providers=["CPUExecutionProvider"])
    if s.get_providers()[0] != "CPUExecutionProvider":
        raise RuntimeError("Unexpected ONNX Runtime provider")
    return s


def infer(s, x, batch=8):
    w, keep = windows(x)
    style = np.zeros((len(w), 12), np.float32)
    style[:, 0] = 1  # The upstream default speaking style.
    out = np.concatenate([s.run(None, {"audio": w[i:i + batch], "identity": style[i:i + batch]})[0]
                          for i in range(0, len(w), batch)])
    return np.concatenate([out[i][k:] for i, k in enumerate(keep)])


def bake(s, x):
    names, values = to_unified(postprocess(infer(s, x), x), len(x))
    return fac1(names, values, len(x))


def main(argv):
    args = dict(zip(argv[1::2], argv[2::2]))
    if argv[:1] not in (["--pcm"], ["--probe"]) or set(args) != {"--model", "--sha256"}:
        sys.exit("Usage: lam.py --pcm|--probe --model FILE --sha256 HEX")
    s = session(args["--model"], args["--sha256"])
    if argv[0] == "--probe":
        record = bake(s, np.zeros(3200, np.float32))
        assert record[:4] == b"FAC1" and struct.unpack_from("<I", record, 4)[0] == 3200
        print(json.dumps({"backend": "cpu"}))
        return
    # Only mono 16 kHz PCM crosses the loopback connection. No user paths.
    x = np.frombuffer(sys.stdin.buffer.read(), dtype="<f4")
    if not OUT_HOP <= len(x) <= RATE * 600 or not np.isfinite(x).all():
        raise ValueError("Invalid PCM")
    sys.stdout.buffer.write(bake(s, x))


if __name__ == "__main__":
    main(sys.argv[1:])
