highp vec3 getSunDirection() { return materialParams.toward; }
/** The clouds and then the mist, over whatever is under them. */
highp vec4 veil(highp vec3 at, highp vec3 v) {
  highp float hidden = cover(at.xz);
  highp float c = materialParams.above * cloud(at.xz + v.xz * (CLOUD_HEIGHT - at.y) / max(v.y, 0.05));
  highp vec4 over = vec4(materialParams.cloudLit * c, c);
  return over * (1.0 - hidden) + vec4(beyond(at, v), 1.0) * hidden;
}
