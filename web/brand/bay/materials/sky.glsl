// The clouds, and what shows where there is no map, as web/src/lib/client/bay-look.ts draws them.
#include "mist.glsl"
#define CLOUD_HEIGHT 0.07
/** How thick the cloud layer is over a place, from 0 to 1. */
highp float cloud(highp vec2 at) {
  highp float n = clouds(at * 7.0 + materialParams.drift);
  highp float edge = 0.86 - 0.62 * materialParams.cloudy;
  return smoothstep(edge, edge + 0.22, n);
}
/** What shows where there is no map: mist down to the water, and the sky with its clouds above it. */
highp vec3 beyond(highp vec3 eye, highp vec3 toEye) {
  highp float down = toEye.y;
  if (down <= 0.0) {
    highp vec3 sky = mix(materialParams.mistThin, materialParams.high, smoothstep(0.0, 0.4, -down));
    highp vec2 up = eye.xz - toEye.xz * (CLOUD_HEIGHT * 1.6 - eye.y) / max(-down, 0.02);
    return mix(sky, materialParams.cloudLit, 0.8 * cloud(up * 0.8) * smoothstep(0.02, 0.16, -down));
  }
  highp vec2 at = eye.xz - toEye.xz * eye.y / down;
  highp float n = smoothstep(0.2, 0.8, clouds(at * 5.0));
  return mix(materialParams.mistThin, mix(materialParams.mistDense, materialParams.mistThin, n), smoothstep(0.02, 0.2, down));
}
