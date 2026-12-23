"""Space Explorer 절차 생성 텍스처.

실제 촬영 지도를 배포할 수 없는 작은 위성·명왕성 표면과 은하수 배경을 만든다.
난수 씨앗을 고정해 언제 실행해도 같은 그림이 나온다. 외부 이미지는 쓰지 않는다.

    uv run --with numpy --with pillow python scripts/space/generate_textures.py
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image

OUT = (
    Path(__file__).resolve().parents[2]
    / "games"
    / "space-explorer"
    / "assets"
    / "textures"
)
W, H = 1024, 512


def sphere(width: int = W, height: int = H) -> np.ndarray:
    """three.js SphereGeometry의 UV와 같은 배치의 단위 벡터 지도 (H, W, 3)."""
    lon = (np.arange(width) + 0.5) / width * 2 * np.pi - np.pi
    lat = np.pi / 2 - (np.arange(height) + 0.5) / height * np.pi
    lon, lat = np.meshgrid(lon, lat)
    return np.stack(
        [np.cos(lat) * np.cos(lon), np.sin(lat), -np.cos(lat) * np.sin(lon)], axis=-1
    )


def direction(lon_deg: float, lat_deg: float) -> np.ndarray:
    lon, lat = np.radians(lon_deg), np.radians(lat_deg)
    return np.array(
        [np.cos(lat) * np.cos(lon), np.sin(lat), -np.cos(lat) * np.sin(lon)]
    )


def noise(p: np.ndarray, seed: int) -> np.ndarray:
    """격자 값 잡음 (0..1)."""
    cell = np.floor(p).astype(np.int64)
    f = p - cell
    f = f * f * f * (f * (f * 6 - 15) + 10)

    def corner(dx: int, dy: int, dz: int) -> np.ndarray:
        n = (
            (cell[..., 0] + dx) * 374761393
            + (cell[..., 1] + dy) * 668265263
            + (cell[..., 2] + dz) * 2147483647
            + seed * 1274126177
        ) & 0xFFFFFFFF
        n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
        n = ((n ^ (n >> 16)) * 2246822519) & 0xFFFFFFFF
        return (n ^ (n >> 13)) / 0xFFFFFFFF

    def lerp(a, b, t):
        return a + (b - a) * t

    x, y, z = f[..., 0], f[..., 1], f[..., 2]
    return lerp(
        lerp(
            lerp(corner(0, 0, 0), corner(1, 0, 0), x),
            lerp(corner(0, 1, 0), corner(1, 1, 0), x),
            y,
        ),
        lerp(
            lerp(corner(0, 0, 1), corner(1, 0, 1), x),
            lerp(corner(0, 1, 1), corner(1, 1, 1), x),
            y,
        ),
        z,
    )


def fbm(p: np.ndarray, seed: int, octaves: int = 6, gain: float = 0.52) -> np.ndarray:
    total = np.zeros(p.shape[:-1])
    amplitude, norm = 1.0, 0.0
    for i in range(octaves):
        total += amplitude * noise(p * (2.03**i) + 17.3 * i, seed + i)
        norm += amplitude
        amplitude *= gain
    return total / norm


def smooth(a: float, b: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t: np.ndarray) -> np.ndarray:
    return (
        np.asarray(a, float) * (1 - t[..., None])
        + np.asarray(b, float) * t[..., None]
    )


def ramp(stops: list[tuple[float, tuple[int, int, int]]], t: np.ndarray) -> np.ndarray:
    xs = [s[0] for s in stops]
    return np.stack(
        [np.interp(t, xs, [s[1][c] for s in stops]) for c in range(3)], axis=-1
    )


def angle_to(p: np.ndarray, center: np.ndarray) -> np.ndarray:
    return np.arccos(np.clip(p @ center, -1, 1))


def random_directions(rng: np.random.Generator, count: int) -> np.ndarray:
    v = rng.normal(size=(count, 3))
    return v / np.linalg.norm(v, axis=1, keepdims=True)


def craters(p, rng, count, rmin, rmax, bright=0.35, dark=0.25, rays=0.0):
    """분화구 밝기 변화량 지도. 가장자리는 밝고 바닥은 어둡다."""
    out = np.zeros(p.shape[:-1])
    for center in random_directions(rng, count):
        radius = rmin * (rmax / rmin) ** (rng.random() ** 2.4)
        d = angle_to(p, center) / radius
        strength = 0.45 + 0.55 * rng.random()
        out -= dark * strength * (1 - smooth(0.55, 0.95, d))
        out += bright * strength * np.exp(-(((d - 1.0) / 0.16) ** 2))
        if rays and rng.random() < rays:
            out += bright * 1.1 * np.exp(-d * 0.75) * (0.55 + 0.45 * rng.random())
    return out


def cracks(p, seed, scale, width, warp=0.35):
    """잡음의 0.5 등고선을 가는 금으로 쓴다."""
    q = p + warp * (
        np.stack([fbm(p * 2.2, seed + k * 31, 3) for k in range(3)], axis=-1) - 0.5
    )
    n = noise(q * scale, seed)
    return 1 - smooth(0, width, np.abs(n - 0.5))


def save(name: str, rgb: np.ndarray, quality: int = 86) -> None:
    img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")
    img.save(OUT / name, quality=quality, optimize=True, progressive=True)
    print(f"{name}: {(OUT / name).stat().st_size / 1024:.0f} KB")


def io(p):
    rng = np.random.default_rng(11)
    n = fbm(p * 2.6, 3)
    m = fbm(p * 5.2 + 4, 8)
    lat = np.abs(p[..., 1])
    c = ramp(
        [(0.25, (176, 128, 52)), (0.45, (226, 190, 92)), (0.6, (240, 218, 140)), (0.75, (246, 238, 206))],
        n,
    )
    c = mix(c, (150, 78, 40), smooth(0.56, 0.76, m) * 0.55)
    c = mix(c, (128, 92, 58), smooth(0.62, 0.95, lat) * 0.6)
    for center in random_directions(rng, 95):
        r = 0.018 + 0.05 * rng.random() ** 2
        d = angle_to(p, center) / r * (0.75 + 0.6 * m)
        c = mix(c, (196, 92, 36), np.exp(-((d / 2.2) ** 2)) * 0.5)
        c = mix(c, (38, 26, 22), 1 - smooth(0.6, 1.05, d))
    # 로키 파테라: 가장 큰 용암 호수
    d = angle_to(p, direction(51, 13)) / 0.1 * (0.85 + 0.35 * m)
    c = mix(c, (214, 96, 40), np.exp(-((d / 2.4) ** 2)) * 0.75)
    c = mix(c, (30, 20, 18), 1 - smooth(0.7, 1.0, d))
    c = mix(c, (226, 170, 92), 1 - smooth(0.24, 0.4, d))
    # 펠레 화산의 붉은 고리
    d = angle_to(p, direction(105, -18)) / 0.24
    c = mix(c, (190, 62, 34), np.exp(-(((d - 1) / 0.26) ** 2)) * 0.72)
    return c


def europa(p):
    n = fbm(p * 3.0, 21)
    c = ramp([(0.3, (176, 156, 128)), (0.5, (220, 210, 190)), (0.7, (243, 240, 232))], n)
    c = mix(c, (150, 104, 74), smooth(0.55, 0.74, fbm(p * 2.1 + 9, 27)) * 0.5)
    # 유로파의 줄무늬는 수천 km를 가로지르는 완만한 호다. 구를 자른 원에 잔물결을 더해 그린다.
    rng = np.random.default_rng(23)
    wobble = fbm(p * 3.4, 33, 4) - 0.5
    ripple = fbm(p * 11.0, 37, 3) - 0.5
    for i in range(64):
        plane = random_directions(rng, 1)[0]
        offset = rng.uniform(-0.55, 0.55)
        distance = np.abs(p @ plane - offset + wobble * rng.uniform(0.04, 0.2) + ripple * 0.012)
        width = 0.0035 + 0.011 * rng.random() ** 3
        fade = smooth(0.34, 0.6, noise(p * 1.9 + i * 3.1, 300 + i))
        amount = (0.3 + 0.55 * rng.random()) * fade
        c = mix(c, (140, 84, 58), (1 - smooth(width * 0.4, width * 1.6, distance)) * amount)
        # 큰 줄무늬는 가운데가 밝은 두 겹 능선이다.
        if width > 0.007:
            c = mix(c, (214, 190, 160), (1 - smooth(0, width * 0.4, distance)) * amount * 0.7)
    return c


def ganymede(p):
    rng = np.random.default_rng(5)
    n = fbm(p * 2.0, 51)
    d = fbm(p * 9.0, 57)
    c = ramp([(0.36, (92, 80, 68)), (0.48, (124, 111, 97)), (0.54, (164, 154, 140)), (0.7, (188, 180, 168))], n + 0.12 * (d - 0.5))
    grooves = np.abs(np.sin((fbm(p * 1.6, 63, 3) * 60)))
    c *= (1 - 0.1 * grooves * smooth(0.48, 0.56, n))[..., None]
    c = mix(c, (214, 214, 212), smooth(0.78, 0.98, np.abs(p[..., 1])) * 0.55)
    return c * (1 + craters(p, rng, 170, 0.012, 0.075, 0.34, 0.16, 0.16))[..., None]


def callisto(p):
    rng = np.random.default_rng(6)
    n = fbm(p * 4.0, 71)
    c = ramp([(0.3, (58, 49, 42)), (0.5, (88, 76, 65)), (0.72, (122, 109, 95))], n)
    light = craters(p, rng, 520, 0.008, 0.05, 0.62, 0.12, 0.14)
    # 발할라: 여러 겹의 충돌 고리
    d = angle_to(p, direction(-56, 15))
    light += 0.75 * np.exp(-((d / 0.12) ** 2))
    light += 0.2 * np.exp(-d * 3.2) * (0.5 + 0.5 * np.cos(d * 70)) * smooth(0.1, 0.16, d)
    return c * (1 + light)[..., None]


def titan(p):
    lat = p[..., 1]
    warp = fbm(p * 2.4, 81) - 0.5
    band = 0.5 + 0.5 * np.sin((lat + warp * 0.24) * 9)
    c = mix((196, 134, 58), (226, 170, 92), band * 0.6 + 0.4 * fbm(p * 3.5, 85))
    dunes = smooth(0.5, 0.68, fbm(p * np.array([2.0, 5.0, 2.0]), 88)) * np.exp(-((lat / 0.34) ** 2))
    c = mix(c, (132, 82, 38), dunes * 0.5)
    lakes = smooth(0.55, 0.62, fbm(p * 7.0, 93)) * smooth(0.72, 0.9, lat)
    c = mix(c, (72, 48, 30), lakes * 0.75)
    return mix(c, (172, 126, 84), smooth(0.7, 1.0, -lat) * 0.4)


def triton(p):
    rng = np.random.default_rng(8)
    lat = p[..., 1]
    n = fbm(p * 4.6, 101)
    pits = noise(p * 26, 105) * 0.6 + noise(p * 14, 106) * 0.4
    c = ramp([(0.3, (138, 148, 150)), (0.5, (170, 178, 176)), (0.7, (198, 204, 200))], n)
    c = c * (0.86 + 0.26 * pits)[..., None]
    cap = smooth(-0.02, 0.2, -lat + 0.28 * (fbm(p * 3.2, 110) - 0.5))
    c = mix(c, (228, 205, 194), cap)
    c = mix(c, (190, 150, 138), cap * smooth(0.52, 0.72, fbm(p * 6.0, 113)) * 0.6)
    for _ in range(26):
        lon, la = rng.uniform(-180, 180), rng.uniform(-68, -22)
        for k in range(9):
            d = angle_to(p, direction(lon + k * 1.7, la + k * 0.8)) / (0.013 + 0.0035 * k)
            c = mix(c, (92, 72, 68), np.exp(-(d**2)) * (0.5 - 0.045 * k))
    return c


def pluto(p):
    rng = np.random.default_rng(9)
    lat = p[..., 1]
    n = fbm(p * 3.2, 121)
    c = ramp([(0.3, (120, 88, 66)), (0.48, (176, 144, 116)), (0.62, (208, 184, 158)), (0.78, (226, 210, 190))], n)
    dark = np.exp(-((lat + 0.12) ** 2) / 0.05) * smooth(0.36, 0.6, fbm(p * 2.2, 127))
    c = mix(c, (66, 40, 30), dark * 0.85)
    c = mix(c, (214, 184, 142), smooth(0.7, 0.95, lat) * 0.6)
    c = c * (1 + craters(p, rng, 130, 0.01, 0.055, 0.2, 0.18))[..., None]
    # 톰보 지역(하트): 접평면에서 하트 곡선을 그린다.
    center = direction(178, 16)
    east = np.cross([0, 1, 0], center)
    east /= np.linalg.norm(east)
    north = np.cross(center, east)
    x = (p @ east) / 0.44
    y = (p @ north) / 0.44 + 0.18
    front = smooth(0.2, 0.4, p @ center)
    wobble = 0.16 * (fbm(p * 9, 133) - 0.5)
    heart = (x * x + (y - 0.62 * np.sqrt(np.abs(x) + 1e-4)) ** 2) + wobble
    inside = (1 - smooth(0.52, 0.64, heart)) * front
    ice = mix((236, 222, 200), (250, 244, 232), fbm(p * 12, 137))
    ice = ice * (1 - 0.07 * cracks(p, 141, 26, 0.05, 0.05))[..., None]
    return c * (1 - inside[..., None]) + ice * inside[..., None]


def milky_way():
    """은하수 배경. 별은 엔진이 점으로 따로 그리므로 여기에는 빛 구름만 둔다."""
    w, h = 2048, 1024
    p = sphere(w, h)
    pole = np.array([0.42, 0.78, 0.46])
    pole /= np.linalg.norm(pole)
    core = np.cross(pole, [0.3, 0.1, 1.0])
    core /= np.linalg.norm(core)
    s = p @ pole
    toward = 0.5 + 0.5 * (p @ core)
    warp = fbm(p * 2.4, 201) - 0.5
    band = np.exp(-(((s + warp * 0.12) / (0.13 + 0.1 * toward**2)) ** 2))
    cloud = fbm(p * 4.4 + warp[..., None] * 1.6, 211, 7, 0.56)
    dust = smooth(0.47, 0.66, fbm(p * 5.4 + 7, 221, 7, 0.58)) * np.exp(-(((s + warp * 0.1) / 0.085) ** 2))
    glow = band * (0.25 + 0.95 * toward**2) * smooth(0.28, 0.76, cloud) * (1 - 0.86 * dust)
    c = np.zeros((h, w, 3)) + np.array([2.6, 3.8, 9.0])
    c += glow[..., None] * mix((74, 92, 160), (186, 150, 132), toward**2.4)
    violet = smooth(0.52, 0.8, fbm(p * 1.7 + 3, 231, 5)) * (0.35 + band)
    c += violet[..., None] * np.array([30, 16, 52])
    teal = smooth(0.56, 0.82, fbm(p * 2.0 + 11, 241, 5)) * 0.7
    c += teal[..., None] * np.array([4, 22, 36])
    # 멀리 있는 별가루
    rng = np.random.default_rng(3)
    dust_stars = (rng.random((h, w)) < 0.004 + 0.03 * glow) * rng.random((h, w)) ** 2
    c += dust_stars[..., None] * 46
    # 띠 무늬를 막는 미세 잡음
    c += rng.normal(0, 0.9, (h, w, 1))
    save("milky_way.jpg", c, 84)


def main() -> None:
    p = sphere()
    for build in (io, europa, ganymede, callisto, titan, triton, pluto):
        save(f"{build.__name__}.jpg", build(p))
    milky_way()


if __name__ == "__main__":
    main()
