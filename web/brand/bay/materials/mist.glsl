// The noise the mist and the clouds are made of, and the mist that hides the table's edge. One is a metre of the table.
highp float hash(highp vec2 p) {
  highp vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
highp float noise(highp vec2 p) {
  highp vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
highp float clouds(highp vec2 p) {
  const highp mat2 turned = mat2(1.6, 1.2, -1.2, 1.6);
  highp vec2 q = turned * p, r = turned * q;
  return 0.55 * noise(q * 0.5) + 0.29 * noise(r * 0.5 + 7.3) + 0.16 * noise(turned * r * 0.5 + 19.1);
}
/** How much of the map the mist hides, from 0 to all of it at the table's edge. */
highp float cover(highp vec2 at) {
  highp vec2 q = abs(at - vec2(0, 0.0475)) - vec2(0.56, 0.8475) + 0.1;
  highp float inside = 0.1 - length(max(q, 0.0)) - min(max(q.x, q.y), 0.0);
  if (inside > 0.2) return 0.0;
  return 1.0 - smoothstep(0.1, 1.0, inside / (0.04 + 0.16 * clouds(at * 13.0)));
}
