highp vec3 getSunDirection() { return materialParams.toward; }
/** The clouds and then the mist, over whatever is under them. Most of the map has neither, and works out neither. */
highp vec4 veil(highp vec3 at, highp vec3 v) {
  highp vec4 over = vec4(0.0);
  if (materialParams.above > 0.0) {
    highp float c = materialParams.above * cloud(at.xz + v.xz * (CLOUD_HEIGHT - at.y) / max(v.y, 0.05));
    over = vec4(materialParams.cloudLit * c, c);
  }
  highp float hidden = cover(at.xz);
  return hidden > 0.0 ? over * (1.0 - hidden) + vec4(beyond(at, v), 1.0) * hidden : over;
}
