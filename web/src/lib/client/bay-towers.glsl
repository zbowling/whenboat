// A trial of another look for tall buildings and the air, drawn only when /map/sf is asked for it
// (`?look=`, bay-page.ts). Rules: docs/design/studies/bay/README.md, "The towers trial".
//
// The exact cover of repeated bands, the bays grouped in threes, the louvered tops, the leaning panes and the air that
// thins with height are adapted from OpenCities (https://github.com/william-wei-zhu/opencities):
// MIT License, Copyright (c) 2026 William Zhu and OpenCities contributors. The license is in THIRD_PARTY_NOTICES.md.

/** How much of a pixel 'w' wide falls between a and b of each repeat. Far away it is the mean, so nothing shimmers. */
float upTo(float x, float a, float b) { return floor(x) * (b - a) + clamp(fract(x) - a, 0.0, b - a); }
float part(float x, float a, float b, float w) {
  w = max(w, 0.001);
  return (upTo(x + w * 0.5, a, b) - upTo(x - w * 0.5, a, b)) / w;
}
#if defined(TOWERS) && defined(FRONTS)
/** From this many real metres up to the eaves a building is drawn as a tower. */
const float TOWER_FROM = 24.0;
/** What a pane mirrors: the sky, or a made-up row of buildings across the street that moves with the view. */
vec3 across(vec3 r, vec3 n, vec3 along, float px) {
  vec3 sky_ = mix(skyLow * 0.85, skyHigh, smoothstep(-0.1, 0.45, r.y));
  float away = max(dot(r, n), 0.12), far = 48.0 / away;
  vec2 hit = vec2(spot.x + dot(r, along) * far, spot.y + r.y * far);
  float lot = floor(hit.x / 27.0), tall = 14.0 + 95.0 * pow(hash(vec2(lot, fact.w * 0.31 + 2.0)), 1.6);
  float soft = max(px * 3.0, 3.5), edge = smoothstep(-soft, soft, tall - hit.y);
  vec3 stone = mix(vec3(0.085, 0.1, 0.12), vec3(0.2, 0.19, 0.17), hash(vec2(lot, 7.7)));
  stone *= 1.0 - 0.3 * part(hit.y / 4.0, 0.3, 0.8, max(px, 0.6) / 4.0);
  stone = mix(stone, vec3(0.06, 0.065, 0.07), smoothstep(6.0, -6.0, hit.y));
  return mix(sky_, stone, edge * 0.72);
}
Front tower(vec3 paint, vec3 n, vec3 v) {
  float wide = max(spot.z, 1.0), eaves = spot.w, y = spot.y;
  vec2 m = max(fwidth(spot.xy), vec2(1e-4));
  vec3 along = vec3(-n.z, 0.0, n.x);
  float roll = hs(50.0, 1.0), dark = 1.0 - smoothstep(0.1, 0.2, dot(paint, vec3(0.333)));
  bool glassy = paint.b > paint.r * 1.3 || int(mod(fact.x + 0.5, 16.0)) == 9 && roll < 0.45;
  bool piers = !glassy && roll < 0.72, ribbon = !glassy && !piers && roll < 0.86;
  float storey = clamp(eaves / max(fact.y, 1.0), 3.0, 4.6);
  float s = glassy ? 1.7 : piers ? 2.2 : 2.9, k = max(floor(wide / s), 1.0);
  s = wide / k;
  vec2 at_ = vec2(spot.x / s, y / storey), px = m / vec2(s, storey), cell = floor(at_);
  float near = 1.0 - smoothstep(0.25, 0.8, max(px.x, px.y)), odd = hash(cell + fact.w);
  vec4 h = glassy ? vec4(0.04, 0.96, 0.05, 1.0) : piers ? vec4(0.24, 0.76, 0.2, 1.0) : ribbon ? vec4(0.02, 0.98, 0.36, 0.88) : vec4(0.24, 0.76, 0.26, 0.82);
  float pane = part(at_.x, h.x, h.y, px.x) * part(at_.y, h.z, h.w, px.y);
  // Bays and floors in threes give a tower a second, larger grain that still shows from afar.
  float fin = part(at_.x / 3.0, 0.0, glassy ? 0.05 : 0.12, px.x / 3.0), belt = part(at_.y / 3.0, 0.92, 1.0, px.y / 3.0);
  float beside_ = part(at_.x / 3.0, glassy ? 0.05 : 0.12, glassy ? 0.09 : 0.18, px.x / 3.0);
  float up_ = clamp(y / max(eaves, 1.0), 0.0, 1.0);
  vec3 wall_ = glassy ? mix(paint, vec3(0.3, 0.35, 0.39), 0.5) : paint;
  wall_ *= 1.0 + 0.16 * fin - 0.2 * beside_ + 0.1 * part(at_.y, 0.0, 0.1, px.y);
  pane *= 1.0 - (glassy ? 0.75 : 0.9) * fin;
  pane *= 1.0 - (piers ? 0.25 : 0.55) * belt;
  // Louvers hide the machines on top of a tower, and the ground floor is a tall lobby.
  float top_ = eaves > 55.0 ? smoothstep(eaves - 8.5, eaves - 8.5 + max(m.y, 0.1), y) : 0.0;
  float louver = part(y / 0.9, 0.25, 0.7, m.y / 0.9);
  pane *= 1.0 - top_;
  wall_ = mix(wall_, wall_ * (0.62 + 0.3 * louver), top_);
  float cap = smoothstep(eaves - 1.1 - m.y, eaves - 1.1 + m.y, y);
  wall_ *= 1.0 + 0.16 * cap;
  float lobby = 1.0 - smoothstep(5.2 - m.y, 5.2 + m.y, y);
  pane = mix(pane, part(spot.x / 4.5, 0.08, 0.92, m.x / 4.5) * smoothstep(0.4, 0.4 + max(m.y, 0.1), y) * (1.0 - smoothstep(4.3 - m.y, 4.3 + m.y, y)), lobby);
  // Joined walls and very narrow ones have no windows.
  if (fact.z < 0.5 || wide < 2.5) pane = 0.0;
  // No two panes hang quite straight, so each mirrors its own piece of the street.
  vec2 lean = (vec2(odd, hash(cell + 9.7 + fact.w)) - 0.5) * (glassy ? 0.03 : 0.045) * near;
  vec3 r = reflect(-v, normalize(n + along * lean.x + vec3(0.0, lean.y, 0.0)));
  float graze = pow(1.0 - clamp(dot(v, n), 0.0, 1.0), 4.0), tint = hs(51.0, 2.0);
  vec3 deep = tint < 0.35 ? vec3(0.035, 0.07, 0.105) : tint < 0.6 ? vec3(0.04, 0.075, 0.08) : tint < 0.8 ? vec3(0.025, 0.035, 0.05) : vec3(0.08, 0.14, 0.2);
  deep *= mix(1.0, 0.6, dark);
  deep = mix(deep, vec3(0.36, 0.34, 0.3), near * step(0.8, hash(cell.yx + fact.w * 1.7)) * (glassy ? 0.12 : 0.4) * step(0.5, fract(at_.y)));
  float gloss = (glassy ? 0.46 : 0.26) + (glassy ? 0.45 : 0.5) * graze + 0.1 * (odd - 0.5) * near;
  vec3 seen = across(r, n, along, max(m.x, m.y)) * (glassy ? vec3(0.8, 0.96, 1.08) : vec3(0.95));
  // Higher floors stand clear of their neighbors and mirror more sky.
  gloss *= 0.72 + 0.4 * up_;
  vec3 inside = mix(deep, seen, clamp(gloss, 0.0, 0.95));
  inside += key * 0.1 * pow(max(dot(reflect(-v, n), sunward), 0.0), 24.0);
  inside *= 1.0 - 0.3 * beside_;
  float room = hash(vec2(floor(at_.x / 4.0), cell.y) + fact.w);
  float glow = mix(0.75 * step(room, 0.33), 0.25, smoothstep(0.35, 0.8, max(px.x / 4.0, px.y)));
  wall_ *= 1.0 - 0.3 * exp(-max(y, 0.0) / 5.0);
  return Front(wall_, n, 1.0, pane, inside, glow);
}
#endif
#ifdef AIR
/** The air between the eye and a place. Its reach follows the eye's height, so that every zoom has the same depth, and it lies low, so that towers rise out of it. */
vec3 aired(vec3 c, vec3 place) {
  float g = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.2 * step(g, 1.0) * (1.0 - lamps));
  c *= mix(vec3(1.0), mix(vec3(0.95, 1.0, 1.05), vec3(1.03, 1.0, 0.96), smoothstep(0.04, 0.5, g)), 1.0 - lamps);
  if (isOrthographic) return c;
  float h = max(cameraPosition.y, 1e-4), t = distance(cameraPosition, place) / h;
  float much = 0.05 * max(t - 2.6, 0.0) * (0.55 + 0.45 * exp(-place.y / 0.004));
  vec3 through = exp(-much * vec3(0.86, 1.0, 1.2));
  return c * through + mix(mistThin, high, 0.35 * exp(-much)) * (1.0 - through);
}
#endif
