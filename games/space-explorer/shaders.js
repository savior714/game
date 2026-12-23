// 태양계 3D 탐험대 — 셰이더와 머티리얼
// 모든 커스텀 셰이더는 선형(linear) HDR 색을 출력하고,
// 마지막에 tonemapping/colorspace 청크를 붙여 컴포저 유무와 관계없이 색이 일치한다.

import * as THREE from "three";

/** 대기 껍질 크기(행성 반지름 배수). 렌더러의 껍질 메시와 셰이더의 감쇠 끝이 같은 값을 쓴다. */
export const ATMOSPHERE_SCALE = 1.17;

const TONE_FOOTER = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

export const EARTH_VERTEX = /* glsl */ `
  attribute vec4 tangent;

  varying vec2 vUv;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;
  varying vec3 vWorldTangent;
  varying vec3 vWorldBitangent;

  void main() {
    vUv = uv;
    vec3 worldNormal = normalize(mat3(modelMatrix) * normal);
    vec3 worldTangent = normalize(mat3(modelMatrix) * tangent.xyz);
    vWorldNormal = worldNormal;
    vWorldTangent = worldTangent;
    vWorldBitangent = normalize(cross(worldNormal, worldTangent) * tangent.w);

    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const EARTH_FRAGMENT = /* glsl */ `
  uniform sampler2D dayMap;
  uniform sampler2D nightMap;
  uniform sampler2D normalMap;
  uniform sampler2D specularMap;
  uniform vec3 sunDirection;
  uniform float nightIntensity;
  uniform float specularStrength;

  varying vec2 vUv;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;
  varying vec3 vWorldTangent;
  varying vec3 vWorldBitangent;

  void main() {
    vec3 geometricNormal = normalize(vWorldNormal);
    vec3 tangent = normalize(vWorldTangent);
    vec3 bitangent = normalize(vWorldBitangent);

    vec3 sampledNormal = texture2D(normalMap, vUv).xyz * 2.0 - 1.0;
    sampledNormal.xy *= 0.8;
    vec3 normal = normalize(tangent * sampledNormal.x + bitangent * sampledNormal.y + geometricNormal * sampledNormal.z);

    vec3 lightDir = normalize(sunDirection);
    vec3 viewDir = normalize(cameraPosition - vWorldPosition);

    float geometricLambert = max(dot(geometricNormal, lightDir), 0.0);
    float lambert = max(dot(normal, lightDir), 0.0);
    float dayLight = smoothstep(-0.08, 0.3, geometricLambert);

    vec3 dayColor = texture2D(dayMap, vUv).rgb;
    vec3 specularMask = texture2D(specularMap, vUv).rgb;
    float ocean = smoothstep(0.18, 0.72, specularMask.r);

    vec3 halfVector = normalize(lightDir + viewDir);
    float specular = pow(max(dot(normal, halfVector), 0.0), 46.0) * ocean * specularStrength;

    vec3 color = dayColor * (0.045 + 1.22 * lambert);
    color += vec3(1.0, 0.95, 0.84) * specular * dayLight;

    // 밤 쪽 도시 불빛. 지구 대기 산란으로 살짝 번지게 한다.
    vec3 cityLights = texture2D(nightMap, vUv).rgb;
    float nightMix = 1.0 - smoothstep(-0.04, 0.22, geometricLambert);
    color += cityLights * nightIntensity * nightMix;
    color += dayColor * 0.012;

    gl_FragColor = vec4(color, 1.0);
    ${TONE_FOOTER}
  }
`;

export const ATMOSPHERE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vec3 worldNormal = normalize(mat3(modelMatrix) * normal);
    vWorldNormal = worldNormal;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const ATMOSPHERE_FRAGMENT = /* glsl */ `
  uniform vec3 glowColor;
  uniform vec3 sunDirection;
  uniform vec3 planetCenter;
  uniform float strength;
  uniform float planetRadius;

  varying vec3 vWorldPosition;

  void main() {
    // 시선이 행성 중심에서 얼마나 떨어져 지나가는지(impact)로 밝기를 정한다.
    // 껍질 두께가 아니라 거리로 계산하므로 테두리가 딱딱하게 끊기지 않는다.
    vec3 ray = normalize(vWorldPosition - cameraPosition);
    vec3 toCenter = planetCenter - cameraPosition;
    float along = dot(toCenter, ray);
    float impact = length(cross(toCenter, ray));
    float edge = impact / planetRadius;

    float halo = 0.72 * exp(-(edge - 1.0) / 0.036) * (1.0 - smoothstep(1.06, ${ATMOSPHERE_SCALE.toFixed(3)}, edge));
    float haze = 0.5 * pow(clamp(edge, 0.0, 1.0), 9.0);
    float density = edge > 1.0 ? halo : haze;

    // 원판 안쪽은 표면의 점, 바깥쪽은 시선이 행성에 가장 가까운 점에서 햇빛을 잰다.
    float depth = sqrt(max(0.0, planetRadius * planetRadius - impact * impact));
    vec3 lit = normalize(cameraPosition + ray * (along - depth) - planetCenter);
    float sunFacing = smoothstep(-0.34, 0.55, dot(lit, normalize(sunDirection)));

    vec3 color = mix(glowColor, vec3(1.0), 0.18 * density) * density * strength * sunFacing;
    gl_FragColor = vec4(color, 1.0);
    ${TONE_FOOTER}
  }
`;

export const CLOUD_VERTEX = ATMOSPHERE_VERTEX;

export const CLOUD_FRAGMENT = /* glsl */ `
  uniform sampler2D cloudMap;
  uniform vec3 sunDirection;
  uniform float opacity;

  varying vec2 vUv;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;

  void main() {
    vec4 cloud = texture2D(cloudMap, vUv);
    float alpha = cloud.a * opacity;
    if (alpha < 0.008) discard;

    vec3 normal = normalize(vWorldNormal);
    vec3 lightDir = normalize(sunDirection);
    float lambert = max(dot(normal, lightDir), 0.0);
    float terminator = smoothstep(-0.06, 0.28, dot(normal, lightDir));

    vec3 dayColor = vec3(0.94, 0.96, 1.0) * (0.05 + 0.92 * lambert);
    vec3 nightColor = vec3(0.02, 0.035, 0.06);
    vec3 color = mix(nightColor, dayColor, terminator);

    gl_FragColor = vec4(color, alpha * (0.35 + 0.65 * terminator));
    ${TONE_FOOTER}
  }
`;

export const SUN_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vObjectPosition;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;

  void main() {
    vUv = uv;
    vObjectPosition = position;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const SUN_FRAGMENT = /* glsl */ `
  uniform sampler2D sunMap;
  uniform float uTime;
  uniform float uIntensity;

  varying vec2 vUv;
  varying vec3 vObjectPosition;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float valueNoise(vec3 p) {
    vec3 cell = floor(p);
    vec3 local = fract(p);
    local = local * local * (3.0 - 2.0 * local);

    float n000 = hash(cell + vec3(0.0, 0.0, 0.0));
    float n100 = hash(cell + vec3(1.0, 0.0, 0.0));
    float n010 = hash(cell + vec3(0.0, 1.0, 0.0));
    float n110 = hash(cell + vec3(1.0, 1.0, 0.0));
    float n001 = hash(cell + vec3(0.0, 0.0, 1.0));
    float n101 = hash(cell + vec3(1.0, 0.0, 1.0));
    float n011 = hash(cell + vec3(0.0, 1.0, 1.0));
    float n111 = hash(cell + vec3(1.0, 1.0, 1.0));

    float nx00 = mix(n000, n100, local.x);
    float nx10 = mix(n010, n110, local.x);
    float nx01 = mix(n001, n101, local.x);
    float nx11 = mix(n011, n111, local.x);
    float nxy0 = mix(nx00, nx10, local.y);
    float nxy1 = mix(nx01, nx11, local.y);
    return mix(nxy0, nxy1, local.z);
  }

  float fbm(vec3 p) {
    float value = 0.0;
    float amplitude = 0.55;
    for (int i = 0; i < 4; i++) {
      value += amplitude * valueNoise(p);
      p *= 2.03;
      amplitude *= 0.5;
    }
    return value;
  }

  void main() {
    vec3 p = normalize(vObjectPosition) * 2.6;
    float slow = fbm(p * 1.5 + vec3(uTime * 0.035, uTime * 0.02, -uTime * 0.03));
    float detail = fbm(p * 5.2 + slow * 1.4 + vec3(-uTime * 0.06, uTime * 0.05, uTime * 0.04));

    // SDO 촬영 지도의 밝은 활동 영역과 어두운 흑점을 뼈대로 쓰고 플라스마가 그 위에서 일렁인다.
    vec3 textureColor = texture2D(sunMap, vUv).rgb;
    float textureLuma = dot(textureColor, vec3(0.2126, 0.7152, 0.0722));
    float heat = clamp(textureLuma * 0.7 + slow * 0.3 + detail * 0.42 - 0.2, 0.0, 1.0);

    vec3 cool = vec3(0.62, 0.075, 0.006);
    vec3 warm = vec3(1.0, 0.30, 0.02);
    vec3 hot = vec3(1.0, 0.66, 0.2);
    vec3 color = mix(cool, warm, smoothstep(0.12, 0.46, heat));
    color = mix(color, hot, smoothstep(0.46, 0.8, heat));
    color += vec3(1.0, 0.82, 0.5) * pow(smoothstep(0.7, 1.0, heat), 2.0) * 0.9;

    // 가장자리로 갈수록 얇은 채층이 빛난다.
    float facing = abs(dot(normalize(vWorldNormal), normalize(cameraPosition - vWorldPosition)));
    float limb = pow(clamp(1.0 - facing, 0.0, 1.0), 2.6);
    color *= 0.92 + 0.5 * limb;
    color += vec3(1.0, 0.46, 0.1) * pow(limb, 2.4) * 0.9;

    gl_FragColor = vec4(color * uIntensity, 1.0);
    ${TONE_FOOTER}
  }
`;

/** 태양 둘레의 코로나. 카메라를 향한 판 위에 거리 감쇠와 일렁이는 빛줄기를 그린다. */
export const CORONA_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uExtent;
  uniform float uStrength;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float valueNoise(vec2 p) {
    vec2 cell = floor(p);
    vec2 local = fract(p);
    local = local * local * (3.0 - 2.0 * local);
    return mix(
      mix(hash(cell), hash(cell + vec2(1.0, 0.0)), local.x),
      mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0, 1.0)), local.x),
      local.y
    );
  }

  void main() {
    vec2 centered = (vUv - 0.5) * 2.0;
    float radius = length(centered) * uExtent;
    vec2 direction = centered / max(length(centered), 1e-4);

    // 방향 벡터로 잡음을 뽑으면 각도 이음매가 생기지 않는다.
    float streams = valueNoise(direction * 2.2 + uTime * 0.03) * 0.45
      + valueNoise(direction * 5.5 - uTime * 0.04) * 0.33
      + valueNoise(direction * 13.0 + uTime * 0.05) * 0.22;

    float outside = max(radius - 1.0, 0.0);
    float inner = exp(-outside * 4.6) * 0.85;
    float outer = exp(-outside * (1.5 - 0.35 * streams)) * 0.3 * (0.72 + 0.56 * streams);
    float fade = 1.0 - smoothstep(0.55, 1.0, length(centered));

    vec3 color = mix(vec3(1.0, 0.36, 0.08), vec3(1.0, 0.72, 0.36), exp(-outside * 2.2));
    gl_FragColor = vec4(color * (inner + outer) * fade * uStrength, 1.0);
    ${TONE_FOOTER}
  }
`;

/** 궤도 리본. 화면 픽셀 두께를 유지하고 행성 바로 뒤가 가장 밝은 꼬리를 남긴다. */
export const ORBIT_VERTEX = /* glsl */ `
  attribute vec3 aNext;
  attribute float aSide;
  attribute float aPhase;
  uniform vec2 uResolution;
  uniform float uWidth;
  varying float vPhase;
  varying float vSide;

  void main() {
    vPhase = aPhase;
    vSide = aSide;
    vec4 here = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    vec4 next = projectionMatrix * modelViewMatrix * vec4(aNext, 1.0);
    vec2 direction = vec2(1.0, 0.0);
    if (here.w > 0.01 && next.w > 0.01) {
      vec2 delta = (next.xy / next.w - here.xy / here.w) * uResolution;
      if (dot(delta, delta) > 1e-8) direction = normalize(delta);
    }
    vec2 normal = vec2(-direction.y, direction.x);
    here.xy += normal * aSide * uWidth / uResolution * here.w;
    gl_Position = here;
  }
`;

export const ORBIT_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uHead;
  uniform float uOpacity;
  varying float vPhase;
  varying float vSide;

  void main() {
    float behind = fract(uHead - vPhase);
    float trail = pow(1.0 - behind, 3.2);
    float soft = 1.0 - smoothstep(0.45, 1.0, abs(vSide));
    gl_FragColor = vec4(uColor * (0.5 + 0.9 * trail), soft * uOpacity * (0.2 + 0.8 * trail));
    ${TONE_FOOTER}
  }
`;

/** 별. 거리와 상관없이 화면 픽셀 크기를 유지해 언제나 또렷한 점으로 보인다. */
export const STAR_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uPixelRatio;
  varying vec3 vColor;

  void main() {
    float twinkle = 0.82 + 0.18 * sin(uTime * (0.6 + aPhase * 1.6) + aPhase * 40.0);
    vColor = aColor * twinkle * min(1.0, aSize * 0.62);
    gl_PointSize = max(1.0, aSize * 1.7 * uPixelRatio);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const STAR_FRAGMENT = /* glsl */ `
  varying vec3 vColor;

  void main() {
    float distanceToCenter = length(gl_PointCoord - 0.5) * 2.0;
    float glow = exp(-distanceToCenter * distanceToCenter * 5.0) * (1.0 - smoothstep(0.8, 1.0, distanceToCenter));
    gl_FragColor = vec4(vColor * glow * 1.6, 1.0);
    ${TONE_FOOTER}
  }
`;

export const RING_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPosition;

  void main() {
    vUv = uv;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const RING_FRAGMENT = /* glsl */ `
  uniform sampler2D ringMap;
  uniform vec3 sunDirection;
  uniform vec3 planetWorldPosition;
  uniform float planetRadius;
  uniform float ringOpacity;

  varying vec2 vUv;
  varying vec3 vWorldPosition;

  void main() {
    vec4 ring = texture2D(ringMap, vec2(vUv.x, 0.5));
    if (ring.a < 0.01) discard;

    vec3 toSun = normalize(sunDirection);
    vec3 relative = vWorldPosition - planetWorldPosition;
    float alongSun = dot(relative, toSun);
    vec3 closest = relative - toSun * alongSun;
    float distanceToAxis = length(closest);
    float shadow = 1.0;
    if (alongSun < 0.0) {
      shadow = smoothstep(planetRadius * 0.92, planetRadius * 1.12, distanceToAxis);
    }

    float brightness = 0.05 + 1.12 * shadow;
    vec3 color = ring.rgb * vec3(1.06, 1.0, 0.9) * brightness;
    gl_FragColor = vec4(color, ring.a * ringOpacity);
    ${TONE_FOOTER}
  }
`;

export const SKY_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const SKY_FRAGMENT = /* glsl */ `
  uniform sampler2D skyMap;
  uniform float brightness;
  varying vec2 vUv;

  void main() {
    vec3 color = texture2D(skyMap, vUv).rgb;
    color *= brightness;
    // 어두운 그라데이션에 생기는 띠 무늬를 미세한 입자로 흩는다.
    float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    gl_FragColor = vec4(max(color + grain * 0.0016, 0.0), 1.0);
    ${TONE_FOOTER}
  }
`;

export function createEarthMaterial(maps) {
  return new THREE.ShaderMaterial({
    uniforms: {
      dayMap: { value: maps.day },
      nightMap: { value: maps.night },
      normalMap: { value: maps.normal },
      specularMap: { value: maps.specular },
      sunDirection: { value: new THREE.Vector3(1, 0, 0) },
      nightIntensity: { value: 1.35 },
      specularStrength: { value: 0.17 },
    },
    vertexShader: EARTH_VERTEX,
    fragmentShader: EARTH_FRAGMENT,
  });
}

export function createCloudMaterial(map, { opacity = 1 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      cloudMap: { value: map },
      sunDirection: { value: new THREE.Vector3(1, 0, 0) },
      opacity: { value: opacity },
    },
    vertexShader: CLOUD_VERTEX,
    fragmentShader: CLOUD_FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
}

export function createAtmosphereMaterial(color, { strength = 1, planetRadius = 1 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      glowColor: { value: new THREE.Color(color) },
      sunDirection: { value: new THREE.Vector3(1, 0, 0) },
      planetCenter: { value: new THREE.Vector3() },
      strength: { value: strength },
      planetRadius: { value: planetRadius },
    },
    vertexShader: ATMOSPHERE_VERTEX,
    fragmentShader: ATMOSPHERE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
}

export function createSunMaterial(map, { intensity = 1.12 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      sunMap: { value: map },
      uTime: { value: 0 },
      uIntensity: { value: intensity },
    },
    vertexShader: SUN_VERTEX,
    fragmentShader: SUN_FRAGMENT,
  });
}

export function createRingMaterial(map, { opacity = 0.95, planetRadius = 1 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ringMap: { value: map },
      sunDirection: { value: new THREE.Vector3(1, 0, 0) },
      planetWorldPosition: { value: new THREE.Vector3() },
      planetRadius: { value: planetRadius },
      ringOpacity: { value: opacity },
    },
    vertexShader: RING_VERTEX,
    fragmentShader: RING_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export function createSkyMaterial(map, { brightness = 1.15 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      skyMap: { value: map },
      brightness: { value: brightness },
    },
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
  });
}

export function createCoronaMaterial({ extent = 4, strength = 1 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uExtent: { value: extent },
      uStrength: { value: strength },
    },
    vertexShader: SKY_VERTEX,
    fragmentShader: CORONA_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

export function createOrbitMaterial(color) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uHead: { value: 0 },
      uOpacity: { value: 0.6 },
      uWidth: { value: 2.4 },
      uResolution: { value: new THREE.Vector2(1, 1) },
    },
    vertexShader: ORBIT_VERTEX,
    fragmentShader: ORBIT_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export function createStarMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
    },
    vertexShader: STAR_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/**
 * 고리가 행성 표면에 드리우는 그림자를 표준 머티리얼에 더한다.
 * 표면의 점에서 태양으로 가는 광선이 고리 평면을 지나는 반지름을 구해 고리 투명도만큼 어둡게 한다.
 */
export function addRingShadow(material, { map, inner, outer }) {
  const uniforms = {
    ringShadowMap: { value: map },
    ringShadowInner: { value: inner },
    ringShadowOuter: { value: outer },
    ringShadowNormal: { value: new THREE.Vector3(0, 1, 0) },
    ringShadowCenter: { value: new THREE.Vector3() },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vRingShadowPosition;")
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvRingShadowPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vRingShadowPosition;
        uniform sampler2D ringShadowMap;
        uniform float ringShadowInner;
        uniform float ringShadowOuter;
        uniform vec3 ringShadowNormal;
        uniform vec3 ringShadowCenter;`,
      )
      .replace(
        "#include <opaque_fragment>",
        `{
          vec3 local = vRingShadowPosition - ringShadowCenter;
          vec3 toSun = normalize(-ringShadowCenter);
          float slope = dot(toSun, ringShadowNormal);
          float travel = -dot(local, ringShadowNormal) / (abs(slope) < 1e-4 ? 1e-4 : slope);
          if (travel > 0.0) {
            float radius = length(local + toSun * travel);
            float across = (radius - ringShadowInner) / (ringShadowOuter - ringShadowInner);
            if (across > 0.0 && across < 1.0) {
              outgoingLight *= 1.0 - 0.72 * texture2D(ringShadowMap, vec2(across, 0.5)).a;
            }
          }
        }
        #include <opaque_fragment>`,
      );
  };
  return uniforms;
}

/** 원형 glow 텍스처를 캔버스로 만든다 (태양 후광, 별 반짝임 등). */
export function createGlowTexture(innerColor = "rgba(255,246,200,1)", midColor = "rgba(255,180,60,0.55)", size = 256) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, innerColor);
  gradient.addColorStop(0.28, midColor);
  gradient.addColorStop(1, "rgba(255,120,0,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
