// The fronts of the buildings close in, on the web and in the apps: windows with depth, doors, garages, cornices and
// what the walls are covered with, all drawn from a few numbers on each wall (docs/domain/content-packs.md). It needs
// `hash` and `noise`, and what draws a surface sets these five first. No name here may be one of theirs.
precision highp float;
/** In real metres: along the wall, up from the ground, the wall's width and its eaves. On a roof, a place on the map. */
vec4 spot;
/** The style (16 more with a shop below), floors, the side (0 joined, 1 back, 2 street, 3 door, 8 flat roof, 9 pitched) and a seed. */
vec4 fact;
/** The way to the sun, and the colors of the sky low and high. */
vec3 sunward, skyLow, skyHigh;
struct Front { vec3 paint; vec3 n; float open; float glass; vec3 inside; float glow; };
float hs(float a, float b) { return hash(vec2(a * 1.37 + 3.1, b * 2.11 + fact.w * 0.73)); }
/** How much of a pixel lies in a box of half size 'h' around the origin. */
float inbox(vec2 p, vec2 h, vec2 px) {
  vec2 a = clamp((h - abs(p)) / px + 0.5, 0.0, 1.0);
  return a.x * a.y;
}
float band(float x, float a, float b, float px) { return clamp((x - a) / px + 0.5, 0.0, 1.0) * clamp((b - x) / px + 0.5, 0.0, 1.0); }
/** A line every 'size' meters, 'wide' of it, that fades to its mean before it can shimmer. */
float lines(float x, float size, float wide, float px) {
  float f = abs(fract(x / size) - 0.5) * size, w = wide * 0.5;
  float a = clamp((f - (size * 0.5 - w)) / px + 0.5, 0.0, 1.0);
  return mix(a, wide / size, smoothstep(0.25, 0.6, px / size));
}
/** What the walls are made of, as a change of light, with the slope of the boards in 'tip'. 0 boards, 1 stucco, 2 brick, 3 shingles. */
vec3 skin(int kind, vec2 p, vec2 px, vec3 paint, out float tip) {
  tip = 0.0;
  float d = max(px.x, px.y);
  vec3 c = paint;
  if (kind == 0) {
    float s = 0.16, f = fract(p.y / s), near = 1.0 - smoothstep(0.25, 0.6, px.y / s);
    c *= 1.0 - 0.34 * lines(p.y, s, 0.022, px.y);
    tip = -0.16 * near;
    c *= 1.0 + 0.05 * near * (hash(vec2(floor(p.y / s), floor(p.x / 2.7 + 7.0 * hash(vec2(floor(p.y / s), 1.0))))) - 0.5);
  } else if (kind == 1) {
    float near = 1.0 - smoothstep(0.03, 0.12, d);
    c *= 1.0 + near * 0.12 * (noise(p * 14.0) - 0.5) + 0.07 * (noise(p * 0.8) - 0.5);
  } else if (kind == 2) {
    vec2 s = vec2(0.24, 0.085);
    float row = floor(p.y / s.y), x = p.x + mod(row, 2.0) * 0.12;
    float near = 1.0 - smoothstep(0.3, 0.8, px.y / s.y);
    float mortar = max(lines(p.y, s.y, 0.014, px.y), lines(x, s.x, 0.014, px.x));
    c *= 1.0 + 0.3 * near * (hash(vec2(floor(x / s.x), row)) - 0.5) + 0.1 * (noise(p * 0.7) - 0.5);
    c = mix(c, vec3(0.42, 0.39, 0.35), mortar * 0.6);
  } else {
    float s = 0.2, row = floor(p.y / s), x = p.x + 0.09 * mod(row, 2.0);
    float near = 1.0 - smoothstep(0.25, 0.6, px.y / s);
    vec2 f = vec2(fract(x / 0.18) - 0.5, fract(p.y / s));
    float scale = smoothstep(0.0, 0.25, f.y - 1.6 * f.x * f.x);
    c *= mix(0.86, 0.68 + 0.32 * scale, near) * (1.0 + 0.16 * near * (hash(vec2(floor(x / 0.18), row)) - 0.5));
    tip = -0.12 * near;
  }
  return c;
}
/** A room behind a pane: where the look through it meets the back, a side, the floor or the ceiling. */
vec3 room(vec2 p, vec3 look, vec2 size, float id) {
  vec3 d = vec3(-look.xy, max(look.z, 0.12)), at_ = vec3(p, 0.0), h = vec3(size * 0.5, 3.6);
  vec2 t2 = (sign(d.xy) * h.xy - at_.xy) / (d.xy + sign(d.xy) * 1e-4 + 1e-5);
  float tz = h.z / d.z, t = min(min(t2.x, t2.y), tz);
  vec3 q = at_ + d * t;
  vec3 wall_ = mix(vec3(0.55, 0.5, 0.42), vec3(0.4, 0.47, 0.5), hash(vec2(id, 4.0))), c = wall_;
  if (t == t2.y) c = d.y > 0.0 ? vec3(0.62) : vec3(0.26, 0.17, 0.1);
  else if (t == tz) c = mix(c, vec3(0.2, 0.16, 0.14), step(length(max(abs(q.xy - vec2(size.x * 0.12, -size.y * 0.22)) - vec2(0.6, 0.35), 0.0)), 0.01));
  return c * 0.34 * exp(-q.z * 0.5);
}
struct Hole { float in_; float frame; float glass; float lit; vec2 p; };
/** A window 'h' half in size, set 'deep' into the wall: its trim, its frame with bars, its panes, and the shade its edge throws. */
Hole hole(vec2 p, vec2 h, float deep, float arch, vec2 bars, vec3 look, vec3 sun_, vec2 px) {
  Hole o;
  vec2 q = p - look.xy / max(look.z, 0.25) * deep * (1.0 - smoothstep(0.08, 0.3, px.x));
  float round_ = arch * (h.x - sqrt(max(h.x * h.x - p.x * p.x, 0.0)));
  o.in_ = inbox(vec2(p.x, p.y + round_ * 0.5), h - vec2(0.0, round_ * 0.5), px);
  vec2 inner = h - 0.05;
  o.glass = inbox(vec2(q.x, q.y + round_ * 0.5), inner - vec2(0.0, round_ * 0.5), px);
  if (bars.x > 0.0) o.glass *= 1.0 - lines(q.x + h.x + h.x / bars.x, 2.0 * h.x / bars.x, 0.05, px.x);
  if (bars.y > 0.0) o.glass *= 1.0 - lines(q.y + h.y + h.y / bars.y, 2.0 * h.y / bars.y, 0.06, px.y);
  vec2 s = q + sun_.xy / max(sun_.z, 0.2) * deep;
  o.lit = inbox(s, h, max(px, vec2(0.03)));
  o.p = q;
  o.glass = min(o.glass, o.in_);
  o.frame = o.in_ - o.glass;
  return o;
}
/** The wall's own color. */
vec3 painted(vec3 paint, int style) {
  bool old = style >= 1 && style <= 4;
  // The old houses are painted in more colors than the map's own few.
  if (old || style == 6) {
    float t = hs(4.0, 4.0);
    vec3 tone = t < 0.2 ? vec3(0.62, 0.74, 0.8) : t < 0.38 ? vec3(0.95, 0.84, 0.6) : t < 0.52 ? vec3(0.7, 0.8, 0.66) : t < 0.64 ? vec3(0.9, 0.68, 0.6) : vec3(1.0);
    paint *= mix(vec3(1.0), tone, 0.8);
  }
  if (style == 10) paint = mix(paint, vec3(0.34, 0.13, 0.08), 0.75);
  return paint;
}
/** A front from so far that only its rows of windows show, and then a blend of its colors. */
Front afar(vec3 paint, vec3 n, vec3 v) {
  int style = int(mod(fact.x + 0.5, 16.0));
  float side = fact.z, y = spot.y, eaves = spot.w;
  vec2 px = max(fwidth(spot.xy), vec2(1e-4));
  // How much of a floor's height and of a wall's length is glass.
  vec2 part = style == 9 ? vec2(0.92, 0.6) : style == 10 ? vec2(0.7, 0.55) : style == 7 || style == 11 ? vec2(0.55, 0.45) : vec2(0.4, 0.5);
  float storey = max(eaves / max(fact.y, 1.0), 2.4);
  float share = lines(y - storey * 0.05, storey, storey * part.y, px.y) * lines(spot.x, 3.0, 3.0 * part.x, px.x);
  share *= side < 0.5 ? 0.0 : side < 1.5 && style < 9 ? 0.5 : 1.0;
  share *= step(0.6, y) * step(y, eaves - 0.4);
  // After dark some rooms are lit, and more of a floor at once in offices.
  float room = floor(y / storey) * 13.0 + floor(spot.x / (style == 9 ? 12.0 : 3.0));
  float glow = mix(0.75 * step(hs(room, 31.0), 0.33), 0.25, smoothstep(0.35, 0.8, max(px.y / storey, px.x / 3.0)));
  vec3 c = painted(paint, style) * (1.0 - 0.32 * exp(-max(y, 0.0) / 0.7)) * 0.95;
  float fres = 0.06 + 0.7 * pow(1.0 - clamp(dot(v, n), 0.0, 1.0), 4.0);
  return Front(c, n, 0.94, share, mix(vec3(0.075, 0.072, 0.066), skyLow, fres), glow);
}
Front front(vec3 paint, vec3 n, vec3 v) {
  Front o = Front(paint, n, 1.0, 0.0, vec3(0), 0.0);
  int style = int(fact.x + 0.5);
  bool shop = style > 15;
  if (shop) style -= 16;
  vec3 along = vec3(-n.z, 0.0, n.x);
  vec2 p = spot.xy, px = max(fwidth(p), vec2(1e-4));
  float wide = spot.z, eaves = spot.w, side = fact.z, seed = fact.w, floors = max(fact.y, 1.0);
  vec3 look = vec3(dot(v, along), v.y, dot(v, n)), sun_ = vec3(dot(sunward, along), sunward.y, dot(sunward, n));
  bool old = style >= 1 && style <= 4, street = side > 1.5, main_ = side > 2.5 && wide > 2.4;
  float mirror = hs(1.0, 1.0) < 0.5 ? 1.0 : -1.0;
  // Everything is laid out from the middle, turned about on some houses.
  float x = (p.x - wide * 0.5) * mirror;
  float y = p.y;
  float lit = 1.0, tip = 0.0;
  vec3 trim = mix(vec3(0.8, 0.78, 0.73), paint * 1.25 + 0.08, step(0.6, hs(2.0, 2.0)));
  if (old && hs(3.0, 3.0) < 0.25) trim = paint * vec3(0.42, 0.45, 0.5);
  paint = painted(paint, style);
  int cover_ = old ? 0 : style == 6 ? (hs(5.0, 5.0) < 0.5 ? 3 : 0) : style == 10 ? 2 : 1;
  // The Queen Anne's gable is shingled.
  if (style == 3 && y > eaves - 0.2) cover_ = 3;
  vec3 c = skin(cover_, p, px, paint, tip);
  float base = old ? 1.1 : style == 6 ? 0.7 : 0.25;
  float crown_ = old ? 1.0 : style == 6 ? 0.35 : 0.6;
  float shopTop = shop ? min(4.2, eaves * 0.8) : 0.0;
  if (shop) base = shopTop;
  float upper = shop ? max(floors - 1.0, 1.0) : floors;
  float tall = max((eaves - base - crown_) / upper, 2.2);
  float level = floor((y - base) / tall), fy = y - base - (level + 0.5) * tall;
  bool within = y > base && y < eaves - crown_ * 0.6 && level < upper;
  float bay = 0.0, corner = 0.0;
  vec2 w = vec2(0.45, 0.85);         // half a window
  float col = 1e3, id = 0.0, arch = 0.0, deep = 0.12, trimW = 0.13, hood = 0.0;
  vec2 bars = vec2(0.0, 2.0);
  float ground_ = shop ? 0.0 : 1.0;
  if (main_ && old && wide > 4.5) {
    // Bays: three faces that stand out from the front, one on a narrow lot and two on a wide one.
    float half_ = min(1.75, wide * 0.24), at_ = wide > 10.0 ? wide * 0.27 : wide * 0.5 - half_ - 0.55;
    float bx = wide > 10.0 ? abs(x) - at_ : -x - at_;
    float from = style == 4 ? base + tall * step(1.5, upper) : base - 0.7;
    float in_ = step(abs(bx), half_) * step(from, y) * step(y, eaves - 0.55);
    float face = style == 2 ? 0.0 : clamp((abs(bx) - half_ * 0.5) / 0.03, 0.0, 1.0);
    if (in_ > 0.5) {
      bay = 1.0;
      float s = sign(bx) * (wide > 10.0 ? sign(x) : -1.0) * mirror;
      if (face > 0.5) n = normalize(n + along * s * 0.95);
      col = face > 0.5 ? abs(bx) - half_ * 0.75 : bx;
      id = face > 0.5 ? 2.0 + sign(bx) : 0.0;
      w = face > 0.5 ? vec2(half_ * 0.16, 0.95) : vec2(style == 2 ? half_ * 0.3 : half_ * 0.34, 0.95);
      if (style == 2) { col = abs(bx) - half_ * 0.42; id = sign(bx) + 2.0; w.x = half_ * 0.26; }
      corner = max(band(abs(bx), half_ - 0.12, half_, px.x), style == 2 ? band(abs(bx), 0.0, 0.07, px.x) : band(abs(bx), half_ * 0.5 - 0.06, half_ * 0.5 + 0.06, px.x));
      // A panel under each window.
      corner = max(corner, band(fy, -tall * 0.5, -tall * 0.5 + 0.1, px.y));
    } else {
      // The bay's shade on the wall beside it.
      float reach = 0.85 * abs(sun_.x) / max(sun_.z, 0.15), beside = (abs(bx) - half_);
      bool lee = (sign(bx) * (wide > 10.0 ? sign(x) : -1.0) * mirror) * sun_.x < 0.0;
      if (y > from - (shop ? 0.0 : 0.4) && y < eaves && lee && beside > 0.0) lit *= 1.0 - band(beside, -1.0, reach, max(px.x, 0.05));
      c *= 1.0 - 0.25 * exp(-max(beside, 0.0) / 0.35) * step(from, y);
      // Under the bay.
      if (abs(bx) < half_ && y < from && !shop) { lit *= 1.0 - band(from - y, -1.0, 0.85 * sun_.y / max(sun_.z, 0.15), 0.05); c *= 0.75; }
      float rest = wide > 10.0 ? 0.0 : (wide * 0.5 - (-at_ + half_)) * 0.5 + (-at_ + half_);
      col = wide > 10.0 ? x : x - rest;
      id = 5.0;
      w = vec2(0.42, 0.9);
      if (wide > 10.0 && at_ - half_ < 0.7) col = 1e3;
    }
    arch = style == 1 ? 1.0 : 0.0;
    hood = style == 1 ? 1.0 : 0.6;
  } else if (style == 9) {
    float s = 1.5; id = floor(x / s); col = (fract(x / s) - 0.5) * s; w = vec2(0.69, tall * 0.5 - 0.35); bars = vec2(0.0); deep = 0.05; trimW = 0.0;
  } else if (style == 10) {
    float k = max(floor(wide / 3.6), 1.0), s = wide / k; id = floor(p.x / s); col = p.x - (id + 0.5) * s; w = vec2(s * 0.5 - 0.55, tall * 0.5 - 0.65); bars = vec2(4.0, 4.0); deep = 0.2; trimW = 0.0; hood = 0.3;
  } else if (style == 11) {
    float k = max(floor(wide / 4.0), 1.0), s = wide / k; id = floor(p.x / s); col = p.x - (id + 0.5) * s; w = vec2(0.7, tall * 0.5 - 0.6); arch = 1.0; bars = vec2(2.0, 4.0); deep = 0.25;
  } else if (style == 7) {
    float k = max(floor(wide / 3.4), 1.0), s = wide / k; id = floor(p.x / s); col = p.x - (id + 0.5) * s; w = vec2(min(1.15, s * 0.36), 0.75); bars = vec2(2.0, 0.0); trimW = 0.05; deep = 0.08;
  } else if (style == 5 && main_) {
    // A picture window over the garage.
    float k = wide > 10.0 ? 2.0 : 1.0, s = wide / k; id = floor(p.x / s); col = p.x - (id + 0.5) * s;
    w = vec2(min(1.35, s * 0.3), 0.85); bars = vec2(3.0, hs(6.0, 1.0) < 0.5 ? 3.0 : 0.0); trimW = 0.06; arch = hs(6.0, 2.0) < 0.35 ? 0.35 : 0.0; deep = 0.18;
  } else if (style == 6 && main_) {
    id = sign(x); col = abs(x) - wide * 0.345; w = vec2(min(0.85, wide * 0.105), 0.62); bars = vec2(3.0, 0.0); trimW = 0.14;
  } else {
    // Backs, sides and plain fronts: a window here and there.
    float s = street ? 2.6 : 3.2, k = max(floor(wide / s), 1.0); s = wide / k; id = floor(p.x / s); col = p.x - (id + 0.5) * s;
    if (!street && hs(id + 9.0, level) < 0.22) col = 1e3;
  }
  if (side < 0.5 || wide < 1.8 || w.x < 0.15) within = false;
  // Cornices and eaves: a pale band that throws its shade down the wall.
  float top_ = eaves - y, out_ = old ? 0.55 : style == 6 ? 0.8 : style == 5 ? 0.25 : 0.12;
  bool gabled = false;
  if (street || style == 6) {
    float bandTall = old ? 0.55 : style == 6 ? 0.2 : 0.3;
    float in_ = band(top_, -0.02, bandTall, px.y);
    vec3 b = style == 5 ? mix(vec3(0.45, 0.16, 0.08) * (0.75 + 0.5 * (1.0 - lines(p.x, 0.25, 0.09, px.x))), trim, step(0.35, hs(7.0, 7.0))) : trim;
    if (old) {
      float step_ = style == 4 ? 0.2 : 0.48;
      b *= 1.0 - 0.32 * band(top_, bandTall * 0.5, bandTall, px.y) * (1.0 - lines(p.x, step_, step_ * 0.36, px.x));
    }
    c = mix(c, b, in_);
    if (in_ > 0.5) tip = 0.0;
    float below = top_ - bandTall;
    if (below > 0.0) {
      lit *= 1.0 - (1.0 - band(below, out_ * sun_.y / max(sun_.z, 0.2), 1e3, max(px.y, 0.05)));
      c *= 1.0 - 0.3 * exp(-below / 0.5);
    }
  }
  c = mix(c, trim, corner);
  Hole win = Hole(0.0, 0.0, 0.0, 1.0, vec2(0.0));
  float roomId = id + level * 13.0;
  vec2 size = vec2(max(w.x * 2.0, 2.6), tall);
  if (within && abs(col) < 50.0) {
    w.y = min(w.y, tall * 0.5 - 0.4);
    float lift = 0.12;
    win = hole(vec2(col, fy - lift), w, deep, arch, bars, look, sun_, px);
    // The trim around it, the sill and the hood, which throw a little shade.
    if (trimW > 0.0) {
      float t = inbox(vec2(col, fy - lift), w + trimW, px) * (1.0 - win.in_);
      c = mix(c, trim, t);
      float sill = inbox(vec2(col, fy - lift + w.y + trimW), vec2(w.x + trimW + 0.08, 0.05), px);
      c = mix(c, trim * 1.05, sill);
      float under = fy - lift + w.y + trimW + 0.05;
      if (abs(col) < w.x + trimW) c *= 1.0 - 0.3 * band(-under, 0.0, 0.14, px.y);
    }
    if (hood > 0.0) {
      float hy = fy - lift - w.y - trimW - 0.07;
      c = mix(c, trim * 1.08, inbox(vec2(col, hy), vec2(w.x + trimW + 0.12, 0.09), px) * hood);
    }
  }
  // The attic window in a gable.
  if (street && y > eaves + 0.5 && old) {
    Hole a = hole(vec2(x, y - eaves - 1.3), vec2(0.4, 0.6), 0.1, 1.0, vec2(0.0, 2.0), look, sun_, px);
    c = mix(c, trim, inbox(vec2(x, y - eaves - 1.3), vec2(0.53, 0.73), px) * (1.0 - a.in_));
    if (a.in_ > win.in_) { win = a; roomId = 77.0; }
  }
  // The ground floor: a shop, or a garage and a door.
  float door = 0.0, awning = 0.0;
  if (main_ && shop && y < shopTop) {
    float k = max(floor(wide / 3.0), 1.0), s = wide / k; id = floor(p.x / s); col = p.x - (id + 0.5) * s;
    bool entry = id == floor(k * hs(8.0, 1.0));
    win = hole(vec2(col, y - (entry ? 1.35 : 1.75)), vec2(s * 0.5 - 0.14, entry ? 1.35 : 1.15), entry ? 0.9 : 0.12, 0.0, vec2(entry ? 2.0 : 0.0, 0.0), look, sun_, px);
    float t = hs(8.0, 2.0);
    vec3 tone = t < 0.25 ? vec3(0.5, 0.17, 0.12) : t < 0.45 ? vec3(0.16, 0.34, 0.24) : t < 0.65 ? vec3(0.15, 0.24, 0.42) : t < 0.8 ? vec3(0.75, 0.55, 0.22) : vec3(0.35, 0.33, 0.3);
    c = mix(c, tone * 0.32 + 0.05, step(y, shopTop - 0.95));
    c = mix(c, mix(tone * 0.5, trim, step(0.5, hs(8.0, 4.0))), band(y, shopTop - 0.95, shopTop - 0.2, px.y));
    c = mix(c, trim, band(y, shopTop - 0.2, shopTop, px.y));
    if (hs(8.0, 3.0) < 0.55) {
      // An awning, drawn as a lit slope over the glass, and its shade below.
      awning = band(y, 2.35, 3.15, px.y);
      float stripe = hs(8.0, 5.0) < 0.5 ? lines(p.x, 0.6, 0.3, px.x) : 0.0;
      vec3 cloth = mix(tone * 0.75, vec3(0.75, 0.72, 0.66), stripe);
      win.in_ *= 1.0 - awning; win.glass *= 1.0 - awning; win.frame *= 1.0 - awning;
      c = mix(c, cloth, awning);
      if (awning > 0.5) { n = normalize(n + vec3(0, 1.1, 0)); tip = 0.0; }
      else if (y < 2.35) lit *= 1.0 - band(y, 2.35 - 1.1 * sun_.y / max(sun_.z, 0.2), 2.4, 0.05);
    }
    roomId = id + 101.0; size = vec2(s, 3.4);
  } else if (main_ && !shop && style != 9 && style != 11) {
    float gx, dx;
    bool garage = style == 5 || style == 7 || style == 10 || (old && hs(9.0, 1.0) < 0.5 && eaves > 6.5);
    if (old) { gx = wide > 10.0 ? abs(x) - wide * 0.27 : -x - (wide * 0.5 - min(1.75, wide * 0.24) - 0.55); dx = wide > 10.0 ? x : x - wide * 0.5 + 1.15; }
    else if (style == 6) { gx = 1e3; dx = x; garage = false; }
    else { float s = wide > 9.0 ? 3.4 : wide, k = max(floor(wide / s), 1.0); s = wide / k; float g = floor((x + wide * 0.5) / s); gx = x + wide * 0.5 - (g + 0.5) * s + (k < 2.0 ? 0.9 : 0.0); dx = x - wide * 0.5 + 0.85; if (k > 1.0 && g > k - 1.5) gx = 1e3; }
    float gw = min(1.25, wide * 0.24), gh = old ? min(1.05, base) : 1.1;
    if (garage && y < 2.5) {
      Hole g = hole(vec2(gx, y - 1.05), vec2(gw, 1.05), 0.3, 0.0, vec2(0.0), look, sun_, px);
      vec3 leaf = mix(trim, paint * 0.55, step(0.5, hs(9.0, 3.0))) * (1.0 - 0.35 * lines(y, 0.53, 0.03, px.y)) * (1.0 - 0.22 * lines(gx, 0.62, 0.04, px.x));
      c = mix(c, leaf * (0.55 + 0.45 * g.lit), g.in_);
      if (g.in_ > 0.5) { lit *= mix(0.35, 1.0, g.lit); win.in_ *= 1.0 - g.in_; win.glass *= 1.0 - g.in_; win.frame *= 1.0 - g.in_; tip = 0.0; }
    }
    if (wide > 4.0) {
      // The door stands back in a porch, up a few steps on the old houses.
      float sillAt = old ? base : style == 6 ? 0.55 : 0.15;
      float porch = style == 6 ? min(1.6, wide * 0.19) : 0.72;
      Hole d = hole(vec2(dx, y - sillAt - 1.2), vec2(porch, 1.25), style == 6 ? 1.6 : 0.9, style == 5 || style == 1 ? 0.6 : 0.0, vec2(0.0), look, sun_, px);
      if (d.in_ > 0.0) {
        float t = hs(9.0, 5.0);
        vec3 tone = t < 0.25 ? vec3(0.17, 0.08, 0.04) : t < 0.45 ? vec3(0.2, 0.03, 0.025) : t < 0.6 ? vec3(0.03, 0.055, 0.1) : t < 0.72 ? vec3(0.03, 0.08, 0.05) : t < 0.86 ? vec3(0.03) : vec3(0.5, 0.48, 0.43);
        vec3 back_ = mix(paint * 0.6, tone, inbox(d.p - vec2(0.0, -0.15), vec2(0.46, 1.05), px));
        c = mix(c, back_ * (0.35 + 0.65 * d.lit), d.in_);
        lit *= mix(1.0, d.lit, d.in_);
        win.in_ *= 1.0 - d.in_; win.glass *= 1.0 - d.in_; win.frame *= 1.0 - d.in_;
        // Posts on a bungalow's porch.
        if (style == 6) { float post = band(abs(abs(dx) - porch + 0.15), 0.0, 0.16, px.x) * d.in_; c = mix(c, trim, post); lit = mix(lit, 1.0, post); }
      }
      float around = inbox(vec2(dx, y - sillAt - 1.2), vec2(porch + 0.16, 1.42), px) * (1.0 - d.in_);
      c = mix(c, trim, around);
      if ((old || style == 6) && y < sillAt && abs(dx) < (old ? 0.85 : porch * 0.8)) {
        float tread = 1.0 - 0.45 * lines(y, 0.18, 0.05, px.y);
        c = vec3(0.4, 0.36, 0.32) * tread; n = normalize(n + vec3(0, 0.7, 0)); tip = 0.0;
      }
    }
  }
  // The foot of the wall is dirtier, and the sky sees less of it.
  c *= 1.0 - 0.32 * exp(-max(y, 0.0) / 0.7) - 0.06 * noise(vec2(p.x * 0.9, y * 0.25)) * (1.0 - smoothstep(0.0, eaves, y));
  float blind = 0.0;
  if (win.glass > 0.0) {
  // A pane: a blind, or the room behind it, under a dim mirror of the street and the sky.
  blind = step(hs(roomId, 21.0), 0.42) * step(-win.p.y / max(w.y, 0.3) * 0.5 + 0.5, 0.25 + 0.75 * hs(roomId, 22.0));
  if (shop && y < shopTop) blind = 0.0;
  vec3 inside = mix(vec3(0.05, 0.05, 0.052), room(win.p, look, size, roomId + seed), 1.0 - smoothstep(0.05, 0.16, px.x));
  inside = mix(inside, vec3(0.36, 0.34, 0.3) * (1.0 - 0.25 * lines(win.p.y, 0.09, 0.03, px.y)), blind);
  vec3 r = reflect(-v, n);
  vec3 seen = r.y > 0.0 ? mix(skyLow, skyHigh, smoothstep(0.0, 0.5, r.y)) : mix(skyLow, vec3(0.16, 0.16, 0.17), smoothstep(0.0, 0.12, -r.y + 0.05 * noise(spot.xy * 0.25)));
  float fres = 0.06 + 0.7 * pow(1.0 - clamp(look.z, 0.0, 1.0), 4.0);
  o.inside = mix(inside * (0.4 + 0.6 * win.lit) * 0.9, seen, fres);
  }
  c = mix(c, trim * mix(0.55, 1.0, win.lit), win.frame);
  o.paint = c;
  o.n = normalize(n + vec3(0, tip * (1.0 - win.in_), 0));
  o.open = mix(lit, lit * mix(0.25, 1.0, win.lit), win.in_);
  o.glass = win.glass;
  o.glow = step(hs(roomId, 31.0), shop && y < shopTop ? 0.8 : 0.33) * (0.5 + 0.5 * hs(roomId, 32.0)) * mix(1.0, 0.6, blind);
  return o;
}
/** Roofs: rows of shingles on a slope, gravel with seams and stains on a flat one. */
vec3 roofed(vec3 c, float slope, vec3 n) {
  vec2 p = spot.xy;
  float px = max(length(fwidth(p)), 1e-4), k = hs(40.0, 1.0);
  if (slope > 0.5) {
    vec2 down = normalize(n.xz + 1e-5);
    float d = dot(p, down) / max(n.y, 0.3), a = dot(p, vec2(-down.y, down.x)), s = 0.2, row = floor(d / s);
    float near = 1.0 - smoothstep(0.25, 0.7, px / s);
    c *= 1.0 - 0.3 * lines(d, s, 0.03, px);
    c *= 1.0 + 0.35 * near * (hash(vec2(row, floor(a / 0.3 + 0.5 * mod(row, 2.0)))) - 0.5);
  } else {
    float near = 1.0 - smoothstep(0.03, 0.15, px);
    c *= 1.0 + 0.25 * near * (noise(p * 11.0) - 0.5) - 0.12 * lines(p.x + 40.0 * k, 1.05, 0.06, px) * (1.0 - smoothstep(0.1, 0.3, px));
  }
  return c * (1.0 - 0.13 * smoothstep(0.35, 0.85, 0.6 * noise(p * 0.3 + k * 50.0) + 0.4 * noise(p * 1.3 + k * 20.0)));
}
// The towers from here to the next line of dashes: the exact cover of repeated bands, the bays grouped in threes, the
// louvered tops and the leaning panes are adapted from OpenCities (https://github.com/william-wei-zhu/opencities),
// MIT License, Copyright (c) 2026 William Zhu and OpenCities contributors. The license is in THIRD_PARTY_NOTICES.md.
/** How much of a pixel 'w' wide falls between a and b of each repeat. Far away it is the mean, so nothing shimmers. */
float upTo(float x, float a, float b) { return floor(x) * (b - a) + clamp(fract(x) - a, 0.0, b - a); }
float part(float x, float a, float b, float w) {
  w = max(w, 0.001);
  return (upTo(x + w * 0.5, a, b) - upTo(x - w * 0.5, a, b)) / w;
}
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
  stone = mix(stone, vec3(0.06, 0.065, 0.07), 1.0 - smoothstep(-6.0, 6.0, hit.y));
  return mix(sky_, stone, edge * 0.72);
}
/** Whether a wall belongs to a tower. Old houses, brick and civic buildings keep their own fronts. */
bool towers() {
  int style = int(mod(fact.x + 0.5, 16.0));
  // A wall is one step of a tower, from the roof or ground at its foot. The floors are the whole building's.
  return max(spot.w, fact.y * 3.3) > TOWER_FROM && (style == 0 || style == 5 || style == 7 || style == 9);
}
Front tower(vec3 paint, vec3 n, vec3 v) {
  float wide = max(spot.z, 1.0), eaves = spot.w, y = spot.y;
  vec2 m = max(fwidth(spot.xy), vec2(1e-4));
  vec3 along = vec3(-n.z, 0.0, n.x);
  float roll = hs(50.0, 1.0), dark = 1.0 - smoothstep(0.1, 0.2, dot(paint, vec3(0.333)));
  bool glassy = paint.b > paint.r * 1.3 || int(mod(fact.x + 0.5, 16.0)) == 9 && roll < 0.45;
  bool piers = !glassy && roll < 0.72, ribbon = !glassy && !piers && roll < 0.86;
  float floors = max(fact.y, 1.0), storey = eaves / floors;
  // A low step alone doesn't tell how tall a floor is, and it has neither the lobby nor the louvers.
  storey = storey < 2.9 ? 3.6 : min(storey, 4.6);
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
  // On half of the towers louvers hide the machines on top, and the ground floor is a tall lobby.
  float top_ = eaves > max(55.0, 3.25 * floors) && hs(52.0, 3.0) < 0.5 ? smoothstep(eaves - 4.0, eaves - 4.0 + max(m.y, 0.1), y) : 0.0;
  float louver = part(y / 0.9, 0.25, 0.7, m.y / 0.9);
  pane *= 1.0 - top_;
  wall_ = mix(wall_, wall_ * (0.74 + 0.22 * louver), top_);
  float cap = smoothstep(eaves - 1.1 - m.y, eaves - 1.1 + m.y, y);
  wall_ *= 1.0 + 0.16 * cap;
  float lobby = fact.z > 2.5 ? 1.0 - smoothstep(5.2 - m.y, 5.2 + m.y, y) : 0.0;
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
  inside += skyLow * 0.3 * pow(max(dot(reflect(-v, n), sunward), 0.0), 24.0);
  inside *= 1.0 - 0.3 * beside_;
  float room = hash(vec2(floor(at_.x / 4.0), cell.y) + fact.w);
  float glow = mix(0.75 * step(room, 0.33), 0.25, smoothstep(0.35, 0.8, max(px.x / 4.0, px.y)));
  wall_ *= 1.0 - 0.3 * exp(-max(y, 0.0) / 5.0);
  return Front(wall_, n, 1.0, pane, inside, glow);
}
// ------------------------------------------------------------
/** A wall: every part of it close in, and only its blend from afar, where the rest costs time and shimmers. */
Front fronted(vec3 paint, vec3 n, vec3 v) {
  if (towers()) return tower(paint, n, v);
  vec2 w = fwidth(spot.xy);
  float far = smoothstep(0.25, 0.45, max(w.x, w.y));
  if (far >= 1.0) return afar(paint, n, v);
  Front a = front(paint, n, v);
  if (far <= 0.0) return a;
  Front b = afar(paint, n, v);
  return Front(mix(a.paint, b.paint, far), normalize(mix(a.n, b.n, far)), mix(a.open, b.open, far), mix(a.glass, b.glass, far), mix(a.inside, b.inside, far), mix(a.glow, b.glow, far));
}
