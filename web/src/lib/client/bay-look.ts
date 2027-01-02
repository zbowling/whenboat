// Lights and draws the 3D Bay: the light of the hour, the mist that hides the table's edge, and the lamps and lit
// windows after dark. It works for any camera: call `dress` on each loaded model, add `backdrop` to the scene, and
// `render` with the time.
// Rules: docs/design/studies/bay/README.md, "Light, water and clouds on the web".
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DepthTexture,
  DoubleSide,
  Float32BufferAttribute,
  FrontSide,
  GLSL3,
  type Group,
  LessEqualCompare,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  type Camera,
  type Object3D,
  Points,
  RepeatWrapping,
  type Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import boatLamps from "../../../brand/bay/boat-lamps.json";
import landLamps from "../../../brand/bay/lamps.json";
import { glow, lamps as kinds } from "../../../brand/bay/look.json";
import FRONT from "../../../brand/bay/materials/front.glsl?raw";
import { type BayLight, clouded, lightAt, type MapLight, overcast, rgb, type Rgb } from "./bay-light";
import TRIAL from "./bay-towers.glsl?raw";
import { SPOT } from "./bay-unpack";
import { STEEPEST, WAVES, waveTile } from "./bay-waves";

const SHADOW_SIZE = 2048;
/** The tallest thing on the table and what its shadow needs above and below the view. */
const TALLEST = 0.04;

/** Half the size of the sun's view, across it and along it, for the ground within `reach`. */
export function sunBox(reach: number): { half: number; deep: number } {
  // A step at a time, so shadows hold still while the view zooms or pans.
  const half = 2 ** (Math.ceil(Math.log2(reach) * 2) / 2);
  return { half, deep: half + TALLEST * 4 };
}
/**
 * How far a surface may lie behind what the shadow map holds and still be lit, as a share of the sun's depth, on ground
 * that faces the sun. It is as deep as a texel is wide: with the depth's own share, a house close in had no shadow.
 */
export function leeway({ half, deep }: { half: number; deep: number }, size = SHADOW_SIZE): number {
  return (0.5 / size) * (half / deep);
}

/** The mist, by a place on the water (`at`) and by the direction to the eye. */
const MIST = `
uniform vec3 mistDense, mistThin, high, cloudLit;
/** How much of the sky is cloud, and how far the wind has moved it. */
uniform float cloudy;
uniform vec2 drift;
/** From 0 to 1 under a closed layer of cloud. */
uniform float gray;
const float CLOUD_HEIGHT = 0.07;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float clouds(vec2 p) {
  const mat2 turned = mat2(1.6, 1.2, -1.2, 1.6);
  vec2 q = turned * p, r = turned * q;
  return 0.55 * noise(q * 0.5) + 0.29 * noise(r * 0.5 + 7.3) + 0.16 * noise(turned * r * 0.5 + 19.1);
}
/** How much of the map the mist hides, from 0 to all of it at the table's edge. In the east it is a narrow band, so that
Oakland's hills stand clear of it, and around San Leandro it starts farther out, where the tiles reach past the table. */
float cover(vec2 at) {
  float east = mix(0.575, 0.615, smoothstep(0.42, 0.54, at.y));
  vec2 q = abs(at - vec2(0.5 * east - 0.28, 0.0175)) - vec2(0.5 * east + 0.28, 0.8775) + 0.1;
  float inside = 0.1 - length(max(q, 0.0)) - min(max(q.x, q.y), 0.0);
  if (inside > 0.2) return 0.0;
  float wide = mix(1.0, 0.45, smoothstep(0.3, 0.45, at.x));
  return 1.0 - smoothstep(0.1, 1.0, inside / (wide * (0.04 + 0.16 * clouds(at * 13.0))));
}
/** How thick the cloud layer is over a place, from 0 to 1. */
float cloud(vec2 at) {
  float n = clouds(at * 7.0 + drift);
  float edge = 0.86 - 0.62 * cloudy;
  return smoothstep(edge, edge + 0.22, n);
}
/** What shows where there is no map: mist down to the water, and the sky with its clouds above it. */
vec3 beyond(vec3 eye, vec3 toEye) {
  float down = toEye.y;
  if (down <= 0.0) {
    vec3 sky = mix(mistThin, high, smoothstep(0.0, 0.4, -down));
    vec2 up = eye.xz - toEye.xz * (CLOUD_HEIGHT * 1.6 - eye.y) / max(-down, 0.02);
    return mix(sky, cloudLit, 0.8 * cloud(up * 0.8) * smoothstep(0.02, 0.16, -down));
  }
  vec2 at = eye.xz - toEye.xz * eye.y / down;
  float n = smoothstep(0.2, 0.8, clouds(at * 5.0));
  return mix(mistThin, mix(mistDense, mistThin, n), smoothstep(0.02, 0.2, down));
}
/** Colors lose some of their strength under a gray sky. */
vec3 dull(vec3 c) {
  return mix(c, vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))) * vec3(0.95, 1.0, 1.06), 0.5 * gray);
}
vec3 display(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
}
`;

const TO_EYE = `
vec3 toEyeFrom(vec3 p) {
  return isOrthographic ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]) : normalize(cameraPosition - p);
}
`;

const BACKDROP_VERTEX = `
out vec3 near, far;
void main() {
  gl_Position = vec4(position.xy, 1.0, 1.0);
  mat4 back = inverse(projectionMatrix * viewMatrix);
  vec4 a = back * vec4(position.xy, -1, 1), b = back * vec4(position.xy, 1, 1);
  near = a.xyz / a.w;
  far = b.xyz / b.w;
}
`;
const BACKDROP_FRAGMENT = `
in vec3 near, far;
out vec4 color;
${MIST}
void main() {
  color = vec4(display(dull(beyond(near, normalize(near - far)))), 1);
}
`;

const MODEL_VERTEX = `
in vec3 color;
/** What the paint does after dark: 0 for nothing. */
in float lights;
/** What a wall or a roof is, where that is known (bay-unpack.ts). */
#ifdef FRONTS
in vec4 wall, trade;
out vec4 onWall;
flat out vec4 ofWall;
#endif
uniform vec4 sunX, sunY, sunZ;
out vec3 at, facing, albedo, sunlit;
flat out float glowing;
/** A number of its own for each paint, which tells buildings apart. */
flat out float house;
#include <morphtarget_pars_vertex>
void main() {
  vec3 transformed = position;
#include <morphtarget_vertex>
  mat4 place = modelMatrix;
#ifdef USE_INSTANCING
  place = place * instanceMatrix;
#endif
  vec4 p = place * vec4(transformed, 1);
  at = p.xyz;
  // Trees are taller than they are wide, so their normals are turned by the inverse.
  mat3 turned = mat3(place);
  vec3 size = vec3(dot(turned[0], turned[0]), dot(turned[1], turned[1]), dot(turned[2], turned[2]));
  facing = turned * (normal / size) * size.x;
  sunlit = vec3(dot(sunX, p), dot(sunY, p), dot(sunZ, p));
  albedo = color;
  glowing = lights;
#ifdef FRONTS
  onWall = wall * ${SPOT.toFixed(2)};
  ofWall = trade;
#endif
  house = fract(dot(color, vec3(37.7, 91.3, 531.0)));
  gl_Position = projectionMatrix * viewMatrix * p;
}
`;
const MODEL_FRAGMENT = `
uniform vec3 toward, key, sky, ground;
uniform float lamps, above;
/** 0 for the land, 1 for a boat, 2 for the ring. */
uniform float own;
uniform highp sampler2DShadow shadows;
/** Half a texel of the shadow map, in its own 0 to 1. */
uniform float texel;
/** Half a texel as a depth, in the same 0 to 1. */
uniform float leeway;
uniform sampler2D waves;
/** Which picture Salesforce Tower starts with. */
uniform float scene;
/** Seconds, for the ripples and the pictures. */
uniform float ripple;
in vec3 at, facing, albedo, sunlit;
#ifdef FRONTS
in vec4 onWall;
flat in vec4 ofWall;
#endif
flat in float glowing, house;
out vec4 color;
${MIST}
${TO_EYE}
/**
 * Lights scattered over a surface, one in some of its cells: windows on a wall, round street lamps on the ground.
 * Near to, a lamp is a small bright core in a dim pool.
 */
vec3 scatter(vec2 p, float share, bool round_, float near) {
  vec2 cell = floor(p), f = fract(p) - 0.5;
  float lit = step(1.0 - share, hash(cell)) * (0.35 + 0.65 * hash(cell + 31.7));
  if (round_) {
    float r = length(f - 0.5 * (vec2(hash(cell + 5.3), hash(cell + 9.1)) - 0.5));
    float pool = 1.0 - smoothstep(0.0, 0.25, r);
    lit *= mix(0.4 * pool + 1.0 - smoothstep(0.08, 0.2, r), 0.3 * pool * pool + 1.0 - smoothstep(0.015, 0.045, r), near);
  } else lit *= 1.0 - smoothstep(0.2, 0.36, max(abs(f.x), abs(f.y)));
  return lit * mix(vec3(1.0, 0.5, 0.16), vec3(1.0, 0.8, 0.56), hash(cell + 77.1));
}
/** The cells grow with distance, so no light is smaller than a pixel. */
vec3 scattered(vec2 p, float size, float share, bool round_) {
  float pixel = max(length(dFdx(p)), length(dFdy(p)));
  float far = max(0.0, log2(pixel * (round_ ? 4.5 : 2.5) / size)), whole = floor(far);
  float s = size * exp2(whole), near = smoothstep(9.0, 45.0, size / pixel);
  return mix(scatter(p / s, share, round_, near), scatter(p / s / 2.0, share, round_, near), far - whole);
}
/**
 * A wall after dark, 'p' along it and up it, with at least a share 'least' of it lit. Whole floors are lit, other ones
 * on each building, with a few dark rooms among them; the other floors are dark but for a room or two. Homes have
 * single windows. From afar each floor, then each part, is an even glow.
 */
vec3 facade(vec2 p, float wall, float least) {
  const vec2 size = vec2(0.00021, 0.000138);
  vec2 cell = floor(p / size), f = abs(fract(p / size) - 0.5);
  vec2 pixel = vec2(length(vec2(dFdx(p.x), dFdy(p.x))), length(vec2(dFdx(p.y), dFdy(p.y)))) / size;
  vec2 soft = clamp(pixel, 0.04, 0.6) * 0.5;
  float across = mix(1.0 - smoothstep(0.43 - soft.x, 0.43 + soft.x, f.x), 0.86, smoothstep(0.4, 1.0, pixel.x));
  float pane = across * (1.0 - smoothstep(0.27 - soft.y, 0.27 + soft.y, f.y));
  float seed = house * 91.0, level = hash(vec2(cell.y, seed));
  // Some buildings are busy and some nearly dark, and lit floors come in groups.
  float busy = max(least, 0.25 + 0.5 * hash(vec2(seed, 3.1)));
  float share = clamp(busy * (0.35 + 1.5 * noise(vec2(cell.y * 0.23, seed))), 0.0, 0.8);
  // About one building in five has homes: single windows on every floor.
  if (least == 0.0 && hash(vec2(seed, 5.5)) < 0.2) share = 0.0;
  float homes = step(share, 0.0);
  float on = step(level, share);
  float room = hash(vec2(floor((cell.x + floor(level * 17.0)) / 3.0) + wall * 7.0, cell.y + seed));
  // Half of the lit floors are lit all the way around, and the rest in one stretch.
  float part = step(hash(vec2(seed, cell.y + 9.3)), 0.5) * (1.0 - smoothstep(0.5, 0.52, noise(vec2(cell.x * 0.13 + wall, cell.y * 3.7 + seed))));
  float full = mix(step(mix(0.965, 0.68, homes), room), (1.0 - 0.94 * part) * (0.12 + 0.88 * step(0.1, room)), on);
  float rooms = mix(mix(0.035, 0.32, homes), 0.88 - 0.8 * part, on);
  float bright = 0.45 + 0.55 * hash(vec2(cell.y + 0.5, seed));
  float lit = mix(full * (0.8 + 0.2 * hash(cell + wall)), rooms * 0.9, smoothstep(0.4, 1.0, pixel.x)) * bright;
  vec3 tint = mix(vec3(1.0, 0.5, 0.13), vec3(1.0, 0.8, 0.5), step(0.68, 0.6 * hash(vec2(seed, 8.7)) + 0.4 * hash(vec2(cell.y, seed + 4.0))));
  float afar = smoothstep(0.55, 1.4, pixel.y);
  // Dark panes still mirror a little of the sky.
  return mix(pane * (lit * tint * 0.95 + vec3(0.003, 0.007, 0.016)), max(share, 0.3 * homes) * 0.3 * tint, afar);
}
/** One of the pictures on the lit top of Salesforce Tower, 'p' around it and up it, each from 0 to 1. */
vec3 picture(float which, vec2 p, float t) {
  float around = p.x * 6.2831853;
  vec2 ring = vec2(cos(around), sin(around));
  if (which < 0.5) return mix(vec3(0.03, 0.16, 0.75), vec3(0.75, 0.88, 1.0), smoothstep(0.45, 0.75, noise(vec2(ring.x + 0.1 * t, ring.y * 1.3 + p.y * 2.2) * 1.8)));
  if (which < 1.5) return mix(vec3(1.0, 0.42, 0.06), vec3(0.45, 0.05, 0.5), smoothstep(0.1, 0.9, p.y + 0.2 * sin(around + 0.25 * t)));
  if (which < 2.5) return mix(vec3(0.02, 0.1, 0.25), mix(vec3(0.05, 0.9, 0.45), vec3(0.45, 0.2, 0.95), p.y), smoothstep(0.3, 0.75, noise(ring * 2.6 + 0.12 * t + vec2(0.0, 0.5 * p.y))));
  if (which < 3.5) return mix(vec3(0.0, 0.14, 0.4), vec3(0.25, 0.9, 0.95), smoothstep(-0.3, 1.0, sin(p.y * 14.0 + sin(around * 2.0 + 0.4 * t) - 0.7 * t)));
  vec3 c = 0.5 + 0.5 * cos(around + 0.2 * t + 1.6 * p.y + vec3(0.0, 2.1, 4.2));
  return c * c;
}
/** Sodium lamps on the pavement. */
const vec3 STREET = vec3(0.62, 0.2, 0.022);
const vec2 TOWER = vec2(-0.1145, 0.3097), PYRAMID = vec2(-0.1288, 0.293);
/** The pictures follow each other, and each fades into the next. */
vec3 crown() {
  vec2 out_ = at.xz - TOWER;
  vec2 p = vec2(atan(out_.y, out_.x) / 6.2831853 + 0.5, clamp((at.y - 0.0102) / 0.00136, 0.0, 1.0));
  float turn = ripple / 20.0 + scene, which = floor(turn);
  return mix(picture(mod(which, 5.0), p, ripple), picture(mod(which + 1.0, 5.0), p, ripple), smoothstep(0.88, 1.0, turn - which));
}
/** How much of the sun reaches this place past what stands in its way. */
float sun(float slope) {
  vec2 out_ = abs(sunlit.xy - 0.5);
  float edge = max(out_.x, out_.y);
  if (edge > 0.5) return 1.0;
  vec3 p = vec3(sunlit.xy, sunlit.z - leeway * (1.0 + 3.2 * slope));
  float open = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 step_ = vec2(i & 1, i >> 1) * 2.0 - 1.0;
    open += texture(shadows, vec3(p.xy + step_ * texel * 1.2, p.z));
  }
  return mix(open / 4.0, 1.0, smoothstep(0.42, 0.5, edge));
}
/** One size of the ripples: their slope, east and south, and the square of their steepness. Each size is turned a little. */
vec3 octave(vec2 p, float k) {
  float size = 0.004 * exp2(k), a = 0.3 * sin(k * 2.4), c = cos(a), s = sin(a);
  float beat = ripple * 0.00008 * exp2(0.5 * k) / size;
  vec3 w = texture(waves, mat2(c, s, -s, c) * p / size - vec2(0.93, 0.37) * beat + k * 0.37).xyz;
  return vec3(mat2(c, -s, s, c) * (w.xy * 2.0 - 1.0) * ${STEEPEST.toFixed(2)}, w.z * ${(STEEPEST * STEEPEST).toFixed(4)});
}
/** Water: the sky mirrored in the ripples, the sun's glint, and the deep color under them. */
vec3 water(vec3 v, float open) {
  // The ripples keep their size on screen. Three sizes fade through each other, so none appears at once.
  float pixel = max(length(dFdx(at.xz)), length(dFdy(at.xz)));
  float far = max(-3.0, log2(pixel * 300.0 / 0.004)), k = floor(far), f = far - k;
  vec3 x = octave(at.xz, k), y = octave(at.xz, k + 1.0), z = octave(at.xz, k + 2.0);
  vec3 s = x * vec3(vec2(1.0 - f), (1.0 - f) * (1.0 - f)) * 0.6 + y * (1.0 - 0.4 * f) + z * vec3(vec2(f), f * f);
  // Gusts leave calmer and rougher patches.
  float gust = 0.55 + 0.75 * smoothstep(0.25, 0.75, texture(waves, at.xz / 0.036 - ripple * 0.0006).a);
  // Flatter from afar and under a low sun, which would pick out every ripple.
  float calm = gust * 2.2 / (1.0 + 0.55 * max(0.0, far)) * clamp(toward.y * 1.6, 0.12, 1.0);
  vec3 n = normalize(vec3(-s.x * calm, 1.0, -s.y * calm));
  float nv = max(dot(n, v), 0.03);
  float mirror = 0.02 + 0.98 * pow(1.0 - nv, 5.0) * 0.8;
  vec3 r = reflect(-v, n);
  r.y = max(r.y, 0.12);
  vec3 c = albedo * (key * (0.2 + 0.8 * open) * toward.y + sky * (0.8 + 0.2 * open)) / 3.14159265;
  // Shallow light in the faces of the waves that lean toward the sun.
  c *= 1.0 + 0.16 * tanh(dot(n.xz, normalize(toward.xz)) / 0.16);
  // Low sun colors all of the water with the sky, even straight down.
  if (lamps > 0.0 && lamps < 1.0) c = mix(c, mix(mistThin, mistDense, 0.5), 0.7 * lamps * (1.0 - lamps));
  c = mix(c, beyond(at, -normalize(r)), mirror);
  // The glint is wide and levels off, so that no single ripple flashes and no patch has an edge.
  vec3 h = normalize(toward + v);
  float a2 = 0.1 + 0.3 * s.z * calm * calm, nh = max(dot(n, h), 0.0);
  float d = nh * nh * (a2 - 1.0) + 1.0;
  float glint = a2 / (3.14159265 * d * d) * (0.02 + 0.98 * pow(1.0 - max(dot(v, h), 0.0), 5.0)) * 0.25 / max(nv, 0.1);
  return c + key * open * 0.3 * glint / (glint + 0.3);
}
#ifdef FRONTS
${FRONT}
#endif
${TRIAL}
void main() {
  vec3 v = toEyeFrom(at), n = normalize(facing), h = normalize(toward + v);
  if (dot(n, v) < 0.0) n = -n;
  float hidden = own > 0.5 ? 0.0 : cover(at.xz);
  vec3 paint = albedo;
#ifdef FRONTS
  spot = onWall;
  fact = ofWall;
  sunward = toward;
  skyLow = mistThin;
  skyHigh = high;
  bool made = spot.w > 0.0 && fact.y > 0.5;
  Front face = Front(albedo, n, 1.0, 0.0, vec3(0), 0.0);
  vec3 plain = n;
  if (made) {
#ifdef TOWERS
    if (spot.w > TOWER_FROM) face = tower(albedo, n, v);
    else
#endif
    face = fronted(albedo, n, v);
    n = face.n;
  } else if (fact.z > 7.5) face.paint = roofed(albedo, fact.z - 8.0, n);
  paint = face.paint;
#else
  const bool made = false;
#endif
  float nl = clamp(dot(n, toward), 0.0, 1.0), nv = clamp(dot(n, v), 0.0, 1.0), nh = clamp(dot(n, h), 0.0, 1.0);
  // Hills and trees are shaded rounder than they are: the steeper of the two slopes keeps stripes off them.
  float flat_ = min(nl, abs(dot(normalize(cross(dFdx(at), dFdy(at))), toward)));
  float open = own > 1.5 ? 1.0 : sun(min(sqrt(1.0 - flat_ * flat_) / max(flat_, 0.05), 12.0));
#ifdef FRONTS
  open *= face.open;
  if (made && dot(plain, toward) <= 0.0) open = 0.0;
#endif
  if (cloudy > 0.0) open *= 1.0 - 0.45 * cloud(at.xz + toward.xz * (CLOUD_HEIGHT - at.y) / toward.y);
  const float a2 = 0.0625;
  float fresnel = 0.04 + 0.96 * pow(1.0 - clamp(dot(v, h), 0.0, 1.0), 5.0);
  float d = nh * nh * (a2 - 1.0) + 1.0;
  float shade = 0.5 / max(nl * sqrt(a2 + (1.0 - a2) * nv * nv) + nv * sqrt(a2 + (1.0 - a2) * nl * nl), 1e-6);
  vec3 light = key * open * nl * (1.0 - fresnel) + mix(ground, sky, 0.5 * n.y + 0.5);
  // A boat's own deck lights keep it easy to find.
  if (own > 0.5) light += lamps * vec3(1.0, 0.9, 0.74) * (0.9 + 0.5 * n.y);
  vec3 shine = key * open * nl * fresnel * shade * a2 / (d * d);
  vec3 c = (paint * light + shine) / 3.14159265;
  int kind = int(glowing + 0.5);
  // Roofs are dark and a little blue after dark, against the orange streets.
  if (own < 0.5 && kind == 0 && n.y > 0.995 && at.y > 0.0005) c *= mix(vec3(1), vec3(0.42, 0.42, 0.5), lamps);
#ifdef FRONTS
  if (made) c = mix(c, face.inside * (1.0 - 0.95 * lamps), face.glass);
#endif
  // Windows by day, too small to model: wide bands on glass towers and single ones on other walls. From afar they
  // blend into an even tone. The foot of a wall is a little darker.
  if (!made && own < 0.5 && kind == 2 && abs(n.y) < 0.3 && lamps < 1.0) {
    vec2 out_ = normalize(n.xz), p = vec2(dot(at.xz, vec2(-out_.y, out_.x)), at.y);
    float glass = step(albedo.r * 1.12, albedo.b);
    vec2 size = mix(vec2(0.000088, 0.000118), vec2(0.00005, 0.000135), glass);
    vec2 pixel = fwidth(p) / size, f = abs(fract(p / size) - 0.5);
    vec2 pane = mix(vec2(0.24, 0.27), vec2(0.43, 0.36), glass), soft = clamp(pixel, 0.02, 0.5) * 0.6;
    vec2 edge = 1.0 - smoothstep(pane - soft, pane + soft, f);
    float near = 1.0 - smoothstep(0.45, 1.1, max(pixel.x, pixel.y));
    vec3 mirror = mix(vec3(0.07, 0.1, 0.13), mix(mistThin, high, 0.5) * 0.75, 0.22 + 0.5 * pow(1.0 - nv, 3.0));
    mirror *= (0.8 + 0.4 * hash(floor(p / size)) * near) * (0.45 + 0.55 * mix(1.0, open, 0.6));
    c = mix(c * 1.04, mirror, mix(4.0 * pane.x * pane.y, edge.x * edge.y, near) * 0.8 * (1.0 - lamps));
    c *= 1.0 - 0.28 * exp(-max(at.y - 0.00036, 0.0) / 0.00016);
  }
  if (lamps > 0.0 && (kind > 0 || made) && kind != 6) {
    vec3 lit = vec3(0);
    // The pale city ground darkens more than the hills, so its lights stand out. They gather in places.
    float busy = smoothstep(0.25, 0.75, noise(at.xz * 34.0));
    bool tower = distance(at.xz, TOWER) < 0.0015, pyramid = distance(at.xz, PYRAMID) < 0.0012;
    if (kind == 3 || kind == 5 || kind == 7) c *= 1.0 - 0.6 * lamps;
    if (kind == 1) lit = vec3(1.0, 0.66, 0.3) * (own > 0.5 ? 0.95 : 0.6);
#ifdef FRONTS
    else if (made) {
      lit = paint * (vec3(0.045, 0.034, 0.032) + vec3(0.6, 0.24, 0.048) * exp(-max(spot.y, 0.0) / 5.0));
      lit = mix(lit, face.glow * vec3(1.0, 0.62, 0.28) * 0.95, face.glass);
    }
#endif
    else if (kind == 2 && abs(n.y) < 0.3) {
      vec2 out_ = normalize(n.xz);
      // The city lights a wall from the street up, and one side of each building more than the other.
      float side = 0.65 + 0.35 * dot(out_, vec2(0.8, 0.6));
      lit = albedo * side * (vec3(0.045, 0.034, 0.032) + vec3(1.0, 0.4, 0.08) * exp(-max(at.y - 0.0003, 0.0) / 0.0007));
      lit += facade(vec2(dot(at.xz, vec2(-out_.y, out_.x)), at.y), floor(dot(at.xz, out_) / 0.0013 + 0.37), tower ? 0.6 : 0.0);
    }
    else if (kind == 3) {
      // Close in, the streets have the lamps, and the ground between them only their glow.
      float afar = smoothstep(0.00025, 0.0007, max(length(dFdx(at.xz)), length(dFdy(at.xz))));
      lit = scattered(at.xz, 0.0011, 0.25 + 0.55 * busy, true) * 1.6 * afar + vec3(0.05, 0.019, 0.004) * (0.4 + busy);
    } else if (kind == 7) lit = scattered(at.xz, 0.0006, 0.35 + 0.5 * busy, true) * 1.4 + STREET * (0.45 + 0.75 * busy);
    else if (kind == 4 && tower && at.y > 0.0101) lit = crown() * 0.95;
    else if (kind == 4 && pyramid) {
      // Lit floors up to the spire, which glows from inside.
      float spire = smoothstep(0.0064, 0.0067, at.y);
      vec2 out_ = normalize(n.xz + 1e-5);
      vec3 floors = facade(vec2(dot(at.xz, vec2(-out_.y, out_.x)), at.y), 1.0, 0.7) + albedo * vec3(0.045, 0.032, 0.026);
      vec3 ribs = vec3(0.95, 0.2, 0.05) * (0.35 + 0.65 * smoothstep(0.25, 0.5, abs(fract(at.y / 0.00022) - 0.5)));
      lit = mix(floors, ribs, spire);
    } else if (kind == 4) lit = albedo * vec3(1.0, 0.78, 0.55) * 0.75;
    else if (kind == 5) lit = n.y > 0.5 ? scattered(at.xz, 0.0016, 0.4, true) * 0.8 + STREET * (0.55 + 0.4 * busy) : STREET * 0.12;
    // Street lamps and windows come on once the sun is down, though the boats' and docks' are lit at sunset.
    c += lit * smoothstep(0.3, 1.0, lamps);
  }
  // A wall in a paint of its own, as on a landmark, has no windows to light, but the street lamps light it like the walls
  // beside it. Leaves keep the dark, and so does what stands at the water.
  if (!made && own < 0.5 && kind == 0 && lamps > 0.0 && abs(n.y) < 0.3 && albedo.g < 1.5 * max(albedo.r, albedo.b)) {
    float street = 0.6 * smoothstep(0.00026, 0.00032, at.y) * exp(-max(at.y - 0.0003, 0.0) / 0.0007);
    c += albedo * (vec3(0.045, 0.034, 0.032) + vec3(1.0, 0.4, 0.08) * street) * smoothstep(0.3, 1.0, lamps);
  }
  if (kind == 6 && own < 0.5) c = water(v, open);
  if (own > 1.5) c = albedo;
  // The clouds pass over the land, but never over a boat. They part as the view comes closer.
  if (own < 0.5 && above > 0.0) {
    float reach = (CLOUD_HEIGHT - at.y) / max(v.y, 0.05);
    if (reach > 0.0) c = mix(c, cloudLit, above * cloud(at.xz + v.xz * reach));
  }
#ifdef AIR
  if (own < 0.5) c = aired(c, at);
#endif
  if (hidden > 0.0) c = mix(c, beyond(at, v), hidden);
  // The boats keep theirs.
  color = vec4(display(own > 0.5 ? c : dull(c)), 1);
}
`;

/** The view from the sun: only depth. What stands nearer the sun than the view starts still casts its shadow. */
const SHADOW_VERTEX = `
uniform vec4 sunX, sunY, sunZ;
#include <morphtarget_pars_vertex>
void main() {
  vec3 transformed = position;
#include <morphtarget_vertex>
  vec4 p = vec4(transformed, 1);
#ifdef USE_INSTANCING
  p = instanceMatrix * p;
#endif
  p = modelMatrix * p;
  gl_Position = vec4(dot(sunX, p) * 2.0 - 1.0, dot(sunY, p) * 2.0 - 1.0, max(dot(sunZ, p) * 2.0 - 1.0, -1.0), 1);
}
`;
const SHADOW_FRAGMENT = `
void main() {}
`;

const LAMP_VERTEX = `
uniform float lamps, tall, mirrored, least;
in vec4 tint;
in float size;
out vec4 glow;
${MIST}
${TO_EYE}
void main() {
  vec3 p = (modelMatrix * vec4(position, 1)).xyz;
  float wide = size * length(modelMatrix[0].xyz);
  vec3 v = toEyeFrom(p);
  // A light on the water is the lamp upside down, drawn where the eye meets the surface. The highest have none.
  float shows = mirrored > 0.5 && p.y > 0.016 ? 0.0 : 1.0;
  if (mirrored > 0.5) {
    p.y = -p.y;
    p += v * ((0.0001 - p.y) / max(v.y, 0.05));
  } else p += v * wide * 0.5;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1);
  float pixels = wide * projectionMatrix[1][1] * tall / (2.0 * gl_Position.w) * (mirrored > 0.5 ? 3.0 : 1.0);
  gl_PointSize = clamp(pixels, least, least * 40.0);
  float far = clamp(pixels / least, 0.0, 1.0);
  glow = vec4(tint.rgb, tint.a * lamps * shows * (mirrored > 0.5 ? 0.75 * far * far : 0.7 + 0.3 * far) * (1.0 - 0.9 * cover(p.xz)));
}
`;
const LAMP_FRAGMENT = `
uniform float mirrored, ripple;
in vec4 glow;
out vec4 color;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float broken = 1.0;
  if (mirrored > 0.5) {
    // The ripples shake the streak and break it up, more toward the eye.
    float reach = 0.5 + 0.5 * p.y;
    p.x = p.x * (6.0 - 2.5 * reach) + reach * (sin(p.y * 17.0 + ripple * 2.1) + 0.6 * sin(p.y * 31.0 - ripple * 3.3)) * 0.45;
    broken = 0.55 + 0.45 * sin(p.y * 23.0 + ripple * 2.7);
  }
  float r = length(p);
  if (r > 1.0) discard;
  float halo = (1.0 - r) * (1.0 - r);
  float core = mirrored > 0.5 ? 0.0 : 1.0 - smoothstep(0.1, 0.24, r);
  color = vec4(mix(glow.rgb, vec3(1), core * 0.6) * (halo * 0.55 + core) * broken * glow.a, 1);
}
`;

/** The ripples as a texture. */
function tile() {
  const t = new DataTexture(waveTile(), WAVES, WAVES);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const paints = glow.map(({ paint, kind }) => ({ paint: rgb(paint), kind }));

/** Tells the shader which vertices light up after dark, by their paint. */
function mark(geometry: BufferGeometry) {
  if (geometry.hasAttribute("lights")) return;
  const color = geometry.getAttribute("color");
  const lights = new Uint8Array(color.count);
  const known = new Map<number, number>();
  // The numbers as they are stored: reading them as fractions takes several times as long.
  const { array, stride, offset } =
    "data" in color
      ? { array: color.data.array, stride: color.data.stride, offset: color.offset }
      : { array: color.array, stride: color.array.length / color.count, offset: 0 };
  let [last, kind] = [-1, 0];
  for (let i = 0, at = offset; i < color.count; i++, at += stride) {
    const key = ((array[at] ?? 0) * 65536 + (array[at + 1] ?? 0)) * 65536 + (array[at + 2] ?? 0);
    if (key !== last) {
      last = key;
      kind = known.get(key) ?? -1;
      if (kind < 0) {
        const [r, g, b] = [color.getX(i), color.getY(i), color.getZ(i)];
        kind = paints.find(({ paint: p }) => Math.hypot(p[0] - r, p[1] - g, p[2] - b) < 0.004)?.kind ?? 0;
        known.set(key, kind);
      }
    }
    lights[i] = kind;
  }
  geometry.setAttribute("lights", new BufferAttribute(lights, 1));
}

/** The parts of the towers trial (bay-towers.glsl) that `?look=towers,air` asks /map/sf for. */
const LOOKS = { towers: "TOWERS", air: "AIR" } as const;
const asked =
  typeof location === "undefined" ? [] : (new URLSearchParams(location.search).get("look") ?? "").split(",");
const trial = Object.fromEntries(
  Object.entries(LOOKS).flatMap(([name, define]) => (asked.includes(name) ? [[define, 1]] : [])),
);

const vector = (c: Rgb) => new Vector3(...c);

type Lamps = Partial<Record<string, number[]>>;

/** How much of the sky is cloud when nobody has said. */
const CLOUDY = 0.4;

export interface BayShot {
  ms: number;
  /** The light the rider picked; without it, the light of the hour. */
  light?: MapLight;
  center: Vector3;
  reach: number;
  /** Seconds the water has been moving; it stands still at one value. */
  ripple?: number;
  sky?: number | undefined;
  above?: number;
  /** The view is on its way somewhere: the shadows may stay as they were drawn until it rests. */
  passing?: boolean;
}

export class BayLook {
  /** Fills what the map leaves empty. */
  readonly backdrop: Mesh;
  /** The light last drawn with. */
  now: BayLight = lightAt(0);
  private readonly shared = {
    toward: { value: new Vector3() },
    key: { value: new Vector3() },
    sky: { value: new Vector3() },
    ground: { value: new Vector3() },
    mistDense: { value: new Vector3() },
    mistThin: { value: new Vector3() },
    high: { value: new Vector3() },
    lamps: { value: 0 },
    cloudLit: { value: new Vector3() },
    cloudy: { value: 0 },
    gray: { value: 0 },
    above: { value: 0 },
    drift: { value: new Vector2() },
    ripple: { value: 0 },
    scene: { value: 0 },
    waves: { value: tile() },
    sunX: { value: new Vector4() },
    sunY: { value: new Vector4() },
    sunZ: { value: new Vector4() },
    texel: { value: 0 },
    leeway: { value: 0 },
    tall: { value: 1 },
    least: { value: 3 },
  };
  private readonly shade: WebGLRenderTarget;
  /** Where everything stood when the shadows were last drawn. */
  private places: number[] = [];
  private readonly caster = new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: SHADOW_VERTEX,
    fragmentShader: SHADOW_FRAGMENT,
    uniforms: this.shared,
    side: DoubleSide,
    colorWrite: false,
  });
  private readonly land = this.model(0);
  /** The land where walls have fronts. Apart, because their shader takes long to compile and few views need it. */
  private readonly fronts = this.model(0, { FRONTS: 1 });
  private readonly boat = this.model(1);
  private readonly ring = this.model(2);
  private readonly lit = this.lamp(0);
  private readonly mirrored = this.lamp(1);

  /** `size` is how many texels the shadow map has on a side. */
  constructor(private readonly size = SHADOW_SIZE) {
    this.shared.texel.value = 0.5 / size;
    this.shade = new WebGLRenderTarget(size, size);
    // The ring lies over the land and docks, and under every boat: drawn between them, whatever its depth.
    this.ring.side = FrontSide;
    this.ring.depthTest = this.ring.depthWrite = false;
    this.shade.depthTexture = new DepthTexture(size, size);
    this.shade.depthTexture.compareFunction = LessEqualCompare;
    this.shade.depthTexture.magFilter = this.shade.depthTexture.minFilter = LinearFilter;
    for (const m of [this.land, this.fronts, this.boat, this.ring])
      m.uniforms.shadows = { value: this.shade.depthTexture };
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: BACKDROP_VERTEX,
      fragmentShader: BACKDROP_FRAGMENT,
      uniforms: this.shared,
      depthTest: false,
      depthWrite: false,
    });
    this.backdrop = new Mesh(geometry, material);
    this.backdrop.frustumCulled = false;
    this.backdrop.renderOrder = -1;
  }

  private model(own: number, defines: Record<string, number> = {}) {
    return new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: MODEL_VERTEX,
      fragmentShader: MODEL_FRAGMENT,
      uniforms: { ...this.shared, own: { value: own } },
      defines: own ? defines : { ...defines, ...trial },
      side: DoubleSide,
    });
  }

  private lamp(mirrored: number) {
    return new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: LAMP_VERTEX,
      fragmentShader: LAMP_FRAGMENT,
      uniforms: { ...this.shared, mirrored: { value: mirrored } },
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
  }

  /** Gives a loaded model its paint and its lamps. `name` is the model's file: `bay`, `tile`, `selection` or a boat's. */
  dress(name: string, model: Group) {
    const paint = name === "bay" || name === "tile" ? this.land : name === "selection" ? this.ring : this.boat;
    model.traverse((node: Object3D) => {
      if (!(node instanceof Mesh)) return;
      const geometry = node.geometry as BufferGeometry;
      node.material = paint === this.land && geometry.hasAttribute("trade") ? this.fronts : paint;
      node.renderOrder = paint === this.land ? 0 : paint === this.ring ? 1 : 2;
      mark(geometry);
    });
    const boats: Partial<Record<string, Lamps>> = boatLamps;
    const found: Lamps | undefined = name === "bay" ? landLamps : boats[name];
    if (!found) return;
    const at: number[] = [],
      tint: number[] = [],
      size: number[] = [];
    for (const [kind, { color, size: wide, power }] of Object.entries(kinds)) {
      const places = found[kind] ?? [];
      const by = name === "bay" ? 0.001 : 1;
      const { r, g, b } = new Color().setHex(parseInt(color, 16), "");
      for (let i = 0; i < places.length; i += 3) {
        at.push(...places.slice(i, i + 3).map((v) => v * by));
        tint.push(r, g, b, power);
        size.push(wide * by);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(at, 3));
    geometry.setAttribute("tint", new Float32BufferAttribute(tint, 4));
    geometry.setAttribute("size", new Float32BufferAttribute(size, 1));
    for (const material of [this.mirrored, this.lit]) {
      const points = new Points(geometry, material);
      points.name = "lamps";
      points.frustumCulled = false;
      points.renderOrder = 1;
      model.add(points);
    }
  }

  /**
   * Draws the scene at a time. Shadows fall within `reach` of `center`, a place on the ground in view: the smaller,
   * the sharper. `sky` is how much of it is cloud, and `above` how solid the clouds between a high camera and the map are.
   */
  render(renderer: WebGLRenderer, scene: Scene, camera: Camera, view: BayShot) {
    this.light(view, renderer);
    if (!(view.passing && this.places.length) && this.cast(scene, view)) this.shadow(renderer, scene, camera);
    renderer.render(scene, camera);
  }

  /** Whether the shadows need drawing again: the sun, the view or something on the map moved by a texel. */
  private cast(scene: Scene, view: BayShot): boolean {
    const rows = this.aim(view, this.shared.toward.value);
    const old = [this.shared.sunX.value, this.shared.sunY.value, this.shared.sunZ.value];
    const texel = 1 / this.size;
    const { center, reach } = view;
    const swung = rows.some((row, i) => {
      const { x, y, z, w } = row.clone().sub(old[i] ?? row);
      return Math.abs(x * center.x + y * center.y + z * center.z + w) + Math.hypot(x, y, z) * reach > 0.9 * texel;
    });
    scene.updateMatrixWorld();
    const places: number[] = [];
    scene.traverseVisible((o) => {
      if (o instanceof Mesh && o !== this.backdrop && o.parent?.name !== "selection")
        places.push(...o.matrixWorld.elements, Math.min(1e9, (o.geometry as BufferGeometry).drawRange.count));
    });
    const width = 1 / Math.hypot(rows[0].x, rows[0].y, rows[0].z);
    const moved =
      places.length !== this.places.length ||
      places.some((v, i) => Math.abs(v - (this.places[i] ?? Infinity)) > width * texel);
    if (!swung && !moved) return false;
    this.places = places;
    [this.shared.sunX.value, this.shared.sunY.value, this.shared.sunZ.value] = rows;
    this.shared.leeway.value = leeway(sunBox(reach), this.size);
    return true;
  }

  private shadow(renderer: WebGLRenderer, scene: Scene, camera: Camera) {
    const unseen: Object3D[] = [this.backdrop];
    scene.traverse((o) => {
      if (o.name === "lamps" || o.name === "selection") unseen.push(o);
    });
    const seen = unseen.map((o) => o.visible);
    for (const o of unseen) o.visible = false;
    scene.overrideMaterial = this.caster;
    renderer.setRenderTarget(this.shade);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    scene.overrideMaterial = null;
    unseen.forEach((o, i) => (o.visible = seen[i] ?? true));
  }

  /** The sun's view: axes across it, over a square that is a whole number of texels from the table's middle. */
  private aim({ center, reach }: BayShot, toward: Vector3): [Vector4, Vector4, Vector4] {
    const across = new Vector3(0, 1, 0).cross(toward).normalize();
    const up = toward.clone().cross(across);
    const { half, deep } = sunBox(reach);
    const texel = (2 * half) / this.size;
    const row = (axis: Vector3) => {
      const middle = Math.round(axis.dot(center) / texel) * texel;
      return new Vector4(axis.x / (2 * half), axis.y / (2 * half), axis.z / (2 * half), 0.5 - middle / (2 * half));
    };
    const down = new Vector4(
      -toward.x / (2 * deep),
      -toward.y / (2 * deep),
      -toward.z / (2 * deep),
      0.5 + toward.dot(center) / (2 * deep),
    );
    return [row(across), row(up), down];
  }

  private light(view: BayShot, renderer: WebGLRenderer) {
    const { ms, light, ripple = 0, sky = CLOUDY, above = 0 } = view;
    // After dark a closed sky changes less: the city lights it from below.
    const open = lightAt(ms, light),
      gray = overcast(sky) * (1 - 0.65 * open.lamps);
    const l = (this.now = clouded(open, gray));
    const u = this.shared;
    u.gray.value = gray;
    u.toward.value = vector(l.toward);
    u.key.value = vector(l.key);
    u.sky.value = vector(l.sky);
    u.ground.value = vector(l.ground);
    u.mistDense.value = vector(l.mist[0]);
    u.mistThin.value = vector(l.mist[1]);
    u.high.value = vector(l.high);
    u.lamps.value = l.lamps;
    // Clouds take their color from the sun and the sky, and glow a little over the city at night.
    u.cloudLit.value = vector(l.key).multiplyScalar(0.13).addScaledVector(vector(l.sky), 0.36);
    u.cloudy.value = sky;
    u.above.value = above * (1 - 0.72 * gray);
    // The sea breeze, on the table's scale.
    const blown = (ms / 1000) * 0.00035;
    u.ripple.value = ripple;
    u.scene.value = Math.floor(ms / 600_000) % 5;
    u.drift.value.set(-(blown % 512), (blown * 0.4) % 512);
    u.tall.value = renderer.getDrawingBufferSize(new Vector2()).y;
    u.least.value = 2.5 * renderer.getPixelRatio();
  }
}
