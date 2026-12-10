import { GlProgram } from "pixi.js";

/** Voronoi dissolve / materialize filter program (ported from the Cindy plugin). */
const FILTER_VERTEX = `
in vec2 aPosition;
out vec2 vTextureCoord;
out vec2 vLocalUv;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

vec4 filterVertexPosition(void) {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  return vec4(position, 0.0, 1.0);
}

vec2 filterTextureCoord(void) {
  return aPosition * (uOutputFrame.zw * uInputSize.zw);
}

void main(void) {
  gl_Position = filterVertexPosition();
  vTextureCoord = filterTextureCoord();
  vLocalUv = aPosition;
}
`;

const FILTER_FRAGMENT = `
precision highp float;

in vec2 vTextureCoord;
in vec2 vLocalUv;
out vec4 finalColor;

uniform sampler2D uTexture;

uniform vec2 uSize;
uniform float uProgress;
uniform float uCellPx;
uniform float uJitter;
uniform float uSpan;
uniform float uWarp;
uniform float uGlowWidth;
uniform float uGlowIntensity;
uniform float uSeed;
uniform float uIsDark;
uniform vec3 uGlowColor;

vec2 hash22(vec2 p) {
  p = vec2(
    dot(p, vec2(127.1, 311.7)) + uSeed * 19.37,
    dot(p, vec2(269.5, 183.3)) + uSeed * 43.11
  );
  return fract(sin(p) * 43758.5453123);
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21) + uSeed * 0.371);
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

// Inigo Quilez 两遍精确边界距离 Voronoi：x = 每块独立随机排期 [0,1]，y = 到多边形边界距离
vec2 voronoi(vec2 x) {
  vec2 n = floor(x);
  vec2 f = fract(x);

  vec2 mg = vec2(0.0);
  vec2 mr = vec2(0.0);
  float md = 8.0;

  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = mix(vec2(0.5), hash22(n + g), uJitter);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md) {
        md = d;
        mr = r;
        mg = g;
      }
    }
  }

  float edgeDist = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = mg + vec2(float(i), float(j));
      vec2 o = mix(vec2(0.5), hash22(n + g), uJitter);
      vec2 r = g + o - f;
      if (dot(mr - r, mr - r) > 0.00001) {
        edgeDist = min(edgeDist, dot(0.5 * (mr + r), normalize(r - mr)));
      }
    }
  }

  return vec2(hash21(n + mg), edgeDist);
}

void main(void) {
  vec4 tex = texture(uTexture, vTextureCoord);
  if (tex.a <= 0.001) {
    finalColor = vec4(0.0);
    return;
  }
  if (uProgress <= 0.0001) {
    finalColor = tex;
    return;
  }
  if (uProgress >= 0.9999) {
    finalColor = vec4(0.0);
    return;
  }

  // PixiJS Filter 输入纹理为预乘 Alpha，混合辉光前先还原
  vec3 baseRgb = tex.rgb / tex.a;

  // 用顶点传入的局部归一化坐标 vLocalUv × 固定像素尺寸锚定晶格，节点微缩时碎片随画面一起收缩而不漂移
  vec2 gridPos = (vLocalUv * uSize) / max(uCellPx, 4.0);

  if (uWarp > 0.001) {
    vec2 w = vec2(
      vnoise(gridPos * 2.1 + vec2(1.7, 9.2)),
      vnoise(gridPos * 2.1 + vec2(8.3, 2.8))
    ) - 0.5;
    gridPos += w * uWarp * 0.85;
  }

  vec2 vor = voronoi(gridPos);
  float cellRand = vor.x;
  float edgeDist = vor.y;

  float span = max(uSpan, 0.04);
  float innerBias = clamp(edgeDist * 1.45, 0.0, 1.0);
  float fine = (vnoise(gridPos * 4.7) - 0.5) * 0.14 * (0.3 + uWarp);
  float threshold = clamp(cellRand * (1.0 - span) + innerBias * span + fine * span, 0.0, 1.0);

  float sweep = uProgress * (1.0 + uGlowWidth + 0.06) - 0.02;
  float diff = threshold - sweep;

  // 柔和过渡带，避免像素级生硬切口
  float bodyMask = smoothstep(-0.025, 0.032, diff);
  if (bodyMask <= 0.001) {
    finalColor = vec4(0.0);
    return;
  }

  float glowBand = 0.0;
  if (uGlowWidth > 0.001 && uGlowIntensity > 0.001) {
    float band = 1.0 - smoothstep(-0.01, uGlowWidth, max(diff, -0.01));
    float env = smoothstep(0.0, 0.14, uProgress) * (1.0 - smoothstep(0.86, 1.0, uProgress));
    glowBand = pow(clamp(band, 0.0, 1.0), 1.45) * env;
  }

  vec3 hotCore = mix(uGlowColor, vec3(1.0), uIsDark > 0.5 ? 0.42 : 0.16);
  vec3 edgeCol = mix(uGlowColor, hotCore, glowBand);

  float glowMix = clamp(glowBand * uGlowIntensity, 0.0, 1.0);
  vec3 rgb = mix(baseRgb, edgeCol, glowMix);
  rgb += edgeCol * glowBand * uGlowIntensity * (uIsDark > 0.5 ? 0.36 : 0.09);

  float tailFade = 1.0 - smoothstep(0.80, 1.0, uProgress);
  float alpha = tex.a * bodyMask * tailFade;
  finalColor = vec4(rgb * alpha, alpha);
}
`;

let sharedProgram: GlProgram | undefined;
export function getProgram(): GlProgram {
  if (!sharedProgram) {
    sharedProgram = GlProgram.from({
      vertex: FILTER_VERTEX,
      fragment: FILTER_FRAGMENT,
      name: "sky-voronoi-dissolve",
    });
  }
  return sharedProgram;
}
