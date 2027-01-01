import { backdropShader } from "./inside-shaders.ts";

/**
 * The building of an apartment. Its light is worked out here, because nothing in the scene lights the outside during a walk.
 * Positions are in metres from the floor of the home.
 */
export const towerShader = {
  vertexShader: /* glsl */`
varying vec3 vAt, vSeen, vFacing;
varying vec2 vUv;
void main() {
  vec4 at = modelMatrix * vec4(position, 1.0);
  vAt = position;
  vSeen = at.xyz - cameraPosition;
  vFacing = normal;
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * at;
}`,
  fragmentShader: /* glsl */`
varying vec3 vAt, vSeen, vFacing;
varying vec2 vUv;
uniform sampler2D uMap, uRelief;
uniform vec3 uTint, uSun, uAway;
uniform float uSize, uDark;
/** The landing as least x and z and most x and z, and the face behind it as its way out and how far out it is. */
uniform vec4 uLanding, uFront;
uniform vec2 uLamps[3];
uniform int uLit;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float soft(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
void main() {
  vec3 n = normalize(vFacing), color = uTint, glow = vec3(0.0);
  #ifdef PANE
    // A curtained room behind glass that reflects the sky.
    vec3 seen = normalize(vSeen);
    float edge = pow(1.0 - abs(dot(seen, n)), 3.0);
    vec3 sky = mix(vec3(0.55, 0.66, 0.78), vec3(0.05, 0.08, 0.17), uDark) * (0.5 + 0.5 * clamp(reflect(seen, n).y * 1.5 + 0.5, 0.0, 1.0));
    color = mix(texture2D(uMap, vUv).rgb * 0.45, sky, 0.28 + 0.6 * edge);
    glow = uDark * texture2D(uRelief, vUv).rgb * vec3(1.5, 1.1, 0.75);
  #else
    #ifdef PATTERN
      vec3 relief = texture2D(uRelief, vUv / uSize).xyz * 2.0 - 1.0, pattern = texture2D(uMap, vUv / uSize).rgb;
      color *= mix(vec3(dot(pattern, vec3(0.3, 0.6, 0.1))), pattern, 0.62);
      if (abs(n.y) < 0.5) n = normalize(n + (normalize(cross(vec3(0.0, 1.0, 0.0), n)) * relief.x + vec3(0.0, 1.0, 0.0) * relief.y) * 0.7);
    #endif
    // Weather: soft large patches, and a little dirt that runs down.
    color *= 0.86 + 0.2 * soft(vUv * 0.55) + 0.08 * (soft(vUv * vec2(5.0, 0.35)) - 0.5);
  #endif
  // Shade under slabs and sills, and towards the foot of the building. Under the landing above only part of the sky shows.
  float open = mix(1.0, 0.68, smoothstep(0.80, 1.0, fract((vAt.y + 0.55) / STOREY)) * step(abs(n.y), 0.5)) * mix(0.72, 1.0, smoothstep(STREET, STREET + 4.9, vAt.y));
  bool sheltered = all(greaterThan(vAt.xz, uLanding.xy - 0.06)) && all(lessThan(vAt.xz, uLanding.zw + 0.06));
  if (sheltered) open *= n.y < -0.5 ? 0.62 : 0.9;
  float direct = sheltered ? 0.0 : max(0.0, dot(n, uSun));
  vec3 day = vec3(0.50, 0.56, 0.64) * (0.62 + 0.38 * n.y) * open + vec3(0.86, 0.76, 0.62) * direct + vec3(0.13, 0.12, 0.10) * open;
  // In the evening the sky is blue, and the lamps of the street light the lower floors.
  vec3 dusk = vec3(0.27, 0.33, 0.52) * (0.75 + 0.25 * n.y) * open + vec3(0.75, 0.42, 0.18) * exp(-(vAt.y - STREET) / 3.2) * step(n.y, 0.9);
  // The lamps on the landing of this floor.
  if (dot(vAt.xz, uFront.xy) > uFront.z - 0.03) {
    float level = floor((vAt.y + 0.3) / STOREY) * STOREY + 2.45;
    for (int i = 0; i < uLit; i++) {
      vec3 to = vec3(uLamps[i].x, level, uLamps[i].y) - vAt;
      float far = dot(to, to);
      dusk += vec3(1.0, 0.60, 0.28) * 1.5 * (0.25 + 0.75 * max(0.0, dot(n, to / sqrt(far + 1e-3)))) / (far + 0.35);
    }
  }
  #ifdef LAMP
    gl_FragColor = vec4(mix(vec3(0.9, 0.86, 0.78), vec3(3.2, 2.1, 1.1), uDark), 1.0);
  #else
    gl_FragColor = vec4(color * mix(day, dusk, uDark) + glow, 1.0);
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #ifdef PALE
    // From outside the home is what counts, so its building fades towards the street.
    vec4 away = sRGBTransferOETF(vec4(uAway, 1.0));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, away.rgb, 0.8 * smoothstep(0.4, STREET + 0.4, vAt.y));
  #endif
}`,
};

/** The street as six finished pictures. They have their own exposure and colours, so nothing of the light in the scene touches them. */
export const streetShader = {
  vertexShader: backdropShader.vertexShader,
  fragmentShader: /* glsl */`
varying vec3 vWay;
uniform samplerCube uOutside;
uniform vec3 uBoxLow, uBoxHigh, uTaken;
void main() {
  vec3 way = normalize(vWay);
  // The pictures were taken from one place. Looking up where a view meets a box around the home keeps the street and the houses in place while someone walks.
  vec3 wall = (mix(uBoxLow, uBoxHigh, step(0.0, way)) - cameraPosition) / (way + 1e-6), meets = cameraPosition + way * min(wall.x, min(wall.y, wall.z)) - uTaken;
  gl_FragColor = vec4(textureCube(uOutside, meets * vec3(-1.0, 1.0, 1.0)).rgb, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
}`,
};
