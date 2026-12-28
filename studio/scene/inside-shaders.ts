import { beamShader } from "./beams.ts";
import { feelVertex, NAMES } from "./furnishings.ts";
import { leafFragment, leafVertex } from "./leaves.ts";
import { lampShader } from "./glow.ts";
import { reliefShader } from "./relief.ts";
import { LEVELS, PANES } from "./roomlight.ts";

/** What everything in a room needs to know about light. The numbers it reads were worked out when the plan changed. */
const lighting = /* glsl */`
uniform sampler2D uRooms, uWalls, uTable;
uniform sampler3D uLight, uClutter;
uniform vec4 uPlan;
/** One texel of the shadow. */
uniform vec2 uSoft;
/** Height of the floor, height of the rooms, and height that no sun reaches past indoors. */
uniform vec3 uLevels, uClutterLow, uClutterSize, uSun;
uniform highp sampler2DShadow uSunShadow;
uniform mat4 uSunView;

#ifdef EVENING
  /** What the sky sends in at dusk. */
  const vec3 DAY = vec3(0.5, 0.75, 1.3);
#else
  const vec3 DAY = vec3(1.0, 0.99, 0.965);
#endif
/** How bright the sky is in a mirror, and the light on what stands outside. */
#ifdef EVENING
  const float OUTSIDE = 0.07;
  const vec3 AWAY = vec3(0.046, 0.05, 0.062);
#else
  const float OUTSIDE = 1.0;
  const vec3 AWAY = DAY;
#endif
const vec3 SUNLIGHT = vec3(1.0, 0.92, 0.79) * 1.9;

/** One more than the number of the room in front of a surface, or 0 outside. */
int roomAt(vec3 place, vec3 facing) {
  vec2 at = (place.xz + facing.xz * 0.03 - uPlan.xy) * uPlan.zw;
  return any(notEqual(at, clamp(at, 0.0, 1.0))) ? 0 : int(textureLod(uRooms, at, 0.0).r * 255.0 + 0.5);
}

/** The light at a place on surfaces that face up and down each axis: daylight and reflected light, then the same the other way. */
struct Air { vec4 x, y, z; vec3 tint; bool sunny; };
Air airAt(int room, vec3 place) {
  vec4 box = texelFetch(uTable, ivec2(0, room - 1), 0), at = texelFetch(uTable, ivec2(1, room - 1), 0), more = texelFetch(uTable, ivec2(2, room - 1), 0);
  vec2 across = at.xy + clamp((place.xz - box.xy) * box.zw, 0.0, 1.0) * at.zw;
  float level = (0.5 + clamp((place.y - uLevels.x) / uLevels.y, 0.0, 1.0) * ${(LEVELS - 1).toFixed(1)}) / ${(3 * LEVELS).toFixed(1)};
  return Air(textureLod(uLight, vec3(across, level), 0.0), textureLod(uLight, vec3(across, level + 1.0 / 3.0), 0.0), textureLod(uLight, vec3(across, level + 2.0 / 3.0), 0.0), more.rgb, more.a > 0.5);
}
vec2 towards(Air air, vec3 way) {
  vec3 part = way * way;
  return part.x * (way.x > 0.0 ? air.x.xy : air.x.zw) + part.y * (way.y > 0.0 ? air.y.xy : air.y.zw) + part.z * (way.z > 0.0 ? air.z.xy : air.z.zw);
}
vec3 coloured(Air air, vec2 light) { return DAY * light.x + air.tint * light.y; }

/** How much light furniture leaves to a surface near it. */
float openness(vec3 place, vec3 facing) {
  vec3 at = (place - uClutterLow).xzy * uClutterSize, way = facing.xzy * uClutterSize;
  float taken = textureLod(uClutter, at + way * 0.16, 0.0).r * 0.2 + textureLod(uClutter, at + way * 0.34, 1.0).r * 0.3 + textureLod(uClutter, at + way * 0.7, 2.0).r * 0.42;
  return 1.0 - 0.75 * taken / (0.6 + taken);
}

#ifndef EVENING
/** The share of the sun that arrives, with a soft edge. */
float sunlight(vec3 place, vec3 facing) {
  vec4 at = uSunView * vec4(place + facing * 0.025, 1.0);
  if (any(notEqual(at.xyz, clamp(at.xyz, 0.0, 1.0)))) return 1.0;
  // One look per texel, the middle ones count for more. Fewer would leave steps along the edge.
  float sum = 0.0;
  #pragma unroll_loop_start
  for ( int i = 0; i < 16; i ++ ) {
    sum += textureLod(uSunShadow, vec3(at.xy + (vec2(UNROLLED_LOOP_INDEX % 4, UNROLLED_LOOP_INDEX / 4) - 1.5) * uSoft, at.z - 0.0004), 0.0)
      * (UNROLLED_LOOP_INDEX % 4 % 3 == 0 ? 0.125 : 0.375) * (UNROLLED_LOOP_INDEX / 4 % 3 == 0 ? 0.125 : 0.375);
  }
  #pragma unroll_loop_end
  return sum;
}
#endif

/** The share of one window in what a surface mirrors. It is on a wall line at pane.y, from pane.z to pane.w along it. */
float paneIn(vec4 pane, vec2 tall, vec3 place, vec3 way, float rough) {
  vec2 from = mix(place.xz, place.zx, pane.x), to = mix(way.xz, way.zx, pane.x);
  float far = (pane.y - from.x) / (abs(to.x) < 1e-5 ? 1e-5 : to.x), soft = 0.012 + abs(far) * rough * rough * 0.9;
  vec2 hit = vec2(from.y, place.y) + vec2(to.y, way.y) * far, middle = vec2(pane.z + pane.w, tall.x + tall.y) * 0.5, wide = vec2(pane.w - pane.z, tall.y - tall.x);
  // A window that blurs into its surroundings spreads the same light over more of them.
  vec2 share = clamp((wide * 0.5 - abs(hit - middle)) / (2.0 * soft) + 0.5, 0.0, 1.0) * min(vec2(1.0), wide / (2.0 * soft));
  return step(0.0, far) * share.x * share.y;
}
/** How much of the sky a polished surface shows, through the largest windows of its room. A rougher one blurs them with distance. */
float windowsIn(int room, vec3 place, vec3 way, float rough) {
  float seen = 0.0;
  // Without branches, because drivers take long to compile those in a loop.
  #pragma unroll_loop_start
  for ( int i = 0; i < ${PANES}; i ++ ) {
    seen += paneIn(texelFetch(uTable, ivec2(4 + 2 * UNROLLED_LOOP_INDEX, room - 1), 0), texelFetch(uTable, ivec2(5 + 2 * UNROLLED_LOOP_INDEX, room - 1), 0).xy, place, way, rough);
  }
  #pragma unroll_loop_end
  return min(seen, 1.0);
}

/** Hides the steps between the few tones of a pale wall. */
float noise() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5; }
#ifdef EVENING
  ${lampShader}
#else
  ${beamShader}
#endif

/** The mood of the picture: a little more depth, warm light and cool shade. Greys and whites hardly move, so finishes keep the colours of their swatches. */
vec3 graded(vec3 color) {
  float bright = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(color, color * color * (3.0 - 2.0 * color), 0.22);
  color = mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, 1.06);
  #ifdef EVENING
    return color * mix(vec3(0.93, 0.985, 1.12), vec3(1.004, 1.0, 0.985), smoothstep(0.02, 0.5, bright));
  #else
    return color * mix(vec3(0.97, 0.995, 1.035), vec3(1.004, 1.0, 0.992), smoothstep(0.05, 0.7, bright));
  #endif
}
`;
/** Everything a pixel goes through once its own light is known. `to` is the place it shows. */
const finish = (to: string) => /* glsl */`
  #ifdef EVENING
    gl_FragColor.rgb += LAMPLIGHT * lampsInAir(cameraPosition, ${to});
  #else
    gl_FragColor.rgb += SUNLIGHT * sunInAir(cameraPosition, ${to});
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb = graded(gl_FragColor.rgb) + noise() / 255.0;`;

/** Walls, floors, ceilings, doors and furniture. All positions are where they stand in the home. */
export const surfaceShader = {
  vertexShader: /* glsl */`
varying vec3 vPlace, vFacing;
#ifdef FURNITURE
  attribute float finish;
  uniform vec3 uTints[KINDS];
  uniform vec4 uLooks[KINDS];
  flat varying vec3 vTint;
  flat varying vec4 vLook, vFeel;
  flat varying vec3 vFine;
  ${feelVertex}
#endif
varying vec2 vPattern;
void main() {
  vPlace = position;
  vFacing = normal;
  vPattern = uv;
  #ifdef FURNITURE
    vTint = uTints[int(finish)];
    vLook = uLooks[int(finish)];
    vFeel = uFeels[feelOf(finish)];
    vFine = uFines[feelOf(finish)];
  #endif
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: /* glsl */`
varying vec3 vPlace, vFacing;
varying vec2 vPattern;
#ifdef FURNITURE
  uniform vec2 uGrainSize;
  uniform vec3 uGlow;
  flat varying vec3 vTint;
  flat varying vec4 vLook, vFeel;
  flat varying vec3 vFine;
#else
  uniform vec3 uColor;
  uniform float uRough;
#endif
#if defined(SHAPED) || defined(PAINTED)
  uniform vec4 uFeel;
  uniform vec3 uFine;
#endif
#ifdef SHAPED
  uniform sampler2D uOwn;
#endif
#if defined(FURNITURE) || defined(SHAPED) || defined(PAINTED)
  ${reliefShader}
#endif
#if defined(FURNITURE) || defined(PATTERN)
  uniform sampler2D uGrain;
  /** The grain with a finer one over it, so a plank has something to see from near by. Its average is 1. */
  float wood(vec2 at) { return mix(texture(uGrain, at).r, texture(uGrain, at * vec2(2.3, 4.1) + 0.37).r, 0.5) / 0.85; }
#endif
#ifdef PATTERN
  uniform sampler2D uMap;
  uniform vec2 uRepeat;
#endif
${lighting}
void main() {
  // The level is how the surface lies as a whole, and facing how it does here.
  vec3 level = normalize(vFacing), facing = level, glow = vec3(0.0);
  float metal = 0.0;
  #ifdef FURNITURE
    vec3 color = vTint * mix(1.0, wood(vPattern * uGrainSize), vLook.z);
    Touch felt = touch(vFeel, vFine, vPattern, vPlace, level, WHOLE);
    color *= felt.open;
    facing = felt.facing;
    float rough = vLook.x + felt.rough * 0.5;
    metal = vLook.y;
    glow = uGlow * vLook.w;
    #ifdef EVENING
      // The shade of a lamp that is on. Cloth seen from the side is thicker, so it lets less light through.
      if (vLook.w > 0.0) glow *= 1.6 + 5.0 * pow(abs(dot(normalize(vPlace - cameraPosition), facing)), 1.5);
    #endif
  #else
    vec3 color = uColor;
    float rough = uRough;
    #ifdef PATTERN
      #ifdef WOOD
        color *= wood(vPattern * uRepeat) * 0.85;
      #else
        color *= texture(uMap, vPattern * uRepeat).rgb;
      #endif
      #ifdef BOARDS
        color *= 0.7 + 0.3 * texture(uGrain, vPattern * vec2(0.9, 4.3)).r / 0.85;
      #endif
    #endif
    #if defined(SHAPED) || defined(PAINTED)
      #ifdef SHAPED
        vec4 own = texture(uOwn, vPattern * uRepeat);
      #else
        vec4 own = WHOLE;
      #endif
      Touch felt = touch(uFeel, uFine, vPattern, vPlace, level, own);
      color *= felt.open;
      facing = felt.facing;
      rough += felt.rough * 0.5;
    #endif
  #endif
  float gloss = pow(1.0 - clamp(rough, 0.05, 1.0), 1.5);

  int room = roomAt(vPlace, level);
  vec3 light;
  vec3 shine = vec3(0.0);
  #ifndef EVENING
    float direct = dot(facing, uSun);
    bool sunny = true;
  #endif
  if (room == 0) light = AWAY * (0.78 + 0.1 * facing.y);
  else {
    Air air = airAt(room, vPlace);
    float open = openness(vPlace, level);
    #ifdef CEILING
      open *= 1.0 - 0.13 * textureLod(uWalls, (vPlace.xz - uPlan.xy) * uPlan.zw, 0.0).r;
    #endif
    light = coloured(air, towards(air, facing)) * open;
    #ifdef EVENING
      Lamps lamps = lampsAt(room, vPlace, level, facing, gloss);
      light += LAMPLIGHT * lamps.light;
    #else
      sunny = air.sunny && vPlace.y < uLevels.z;
    #endif
    #ifndef MATTE
    if (gloss > 0.01) {
      vec3 view = normalize(vPlace - cameraPosition), way = reflect(view, facing);
      // What it mirrors is the light some way off, which is brighter towards a window.
      Air there = airAt(room, vPlace + way * 1.3);
      float edge = pow(1.0 - max(0.0, -dot(view, facing)), 4.0);
      vec3 seen = coloured(there, towards(there, way)) * open;
      #ifdef POLISHED
        seen += DAY * 2.2 * OUTSIDE * windowsIn(room, vPlace, way, rough) * openness(vPlace + way * 0.35, way);
      #endif
      shine = seen * gloss * (0.05 + 0.6 * edge);
      if (metal > 0.0) shine = mix(shine, seen * color * (0.75 + 0.25 * edge), 0.65 * metal);
      #ifdef EVENING
        shine += LAMPLIGHT * lamps.shine * gloss * (0.4 + 0.6 * edge) * mix(vec3(1.0), color * 2.0, metal);
      #else
      if (sunny) {
        // The sun itself, as a spot that is smaller on a smoother surface.
        float spot = max(0.0, dot(way, uSun));
        if (spot > 0.5) shine += SUNLIGHT * gloss * 0.9 * pow(spot, mix(12.0, 220.0, gloss)) * sunlight(vPlace, level);
      }
      #endif
    }
    #endif
  }
  #ifndef EVENING
    if (sunny && direct > 0.0) light += SUNLIGHT * direct * sunlight(vPlace, level);
  #endif
  gl_FragColor = vec4(color * light * (1.0 - 0.65 * metal) + shine + glow, 1.0);
  ${finish("vPlace")}
}`,
};

/** Clear glass, which mirrors a little of its room and more of it when seen from the side. */
export const glassShader = {
  vertexShader: /* glsl */`
varying vec3 vPlace, vFacing;
void main() {
  vPlace = position;
  vFacing = normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: /* glsl */`
varying vec3 vPlace, vFacing;
uniform float uPane;
${lighting}
void main() {
  vec3 facing = normalize(vFacing), view = normalize(vPlace - cameraPosition);
  int room = roomAt(vPlace, facing);
  vec3 light = AWAY * 0.85;
  if (room > 0) { Air air = airAt(room, vPlace); light = coloured(air, towards(air, reflect(view, facing))); }
  float edge = pow(1.0 - abs(dot(view, facing)), 4.0);
  gl_FragColor = vec4(light * vec3(0.86, 0.92, 0.91), mix(0.07, 0.1, uPane) + 0.55 * edge);
  #ifdef EVENING
    // With the dark behind it a pane shows the room, and every lamp in it as a soft spot.
    if (room > 0) {
      float spot = min(1.0, lampsAt(room, vPlace, facing, facing, 0.97).shine * 0.5);
      gl_FragColor.a = max(gl_FragColor.a, 0.1);
      gl_FragColor = mix(gl_FragColor, vec4(LAMPLIGHT * vec3(1.0, 0.92, 0.75), 1.0), spot * 0.6);
    }
  #endif
  ${finish("vPlace")}
}`,
};

/** A pale sky over level ground, which meet in haze at the height of the eyes. It is the same in every direction. */
export const backdropShader = {
  vertexShader: /* glsl */`
varying vec3 vWay;
void main() {
  vWay = position;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position.z = gl_Position.w;
}`,
  fragmentShader: /* glsl */`
varying vec3 vWay;
${lighting}
void main() {
  vec3 way = normalize(vWay);
  #ifdef EVENING
    // Dusk: deep blue above, and what the sun left behind along the horizon on its side.
    float after = 0.5 + 0.5 * dot(normalize(way.xz + 1e-5), normalize(uSun.xz));
    vec3 haze = mix(vec3(0.13, 0.17, 0.27), vec3(0.62, 0.36, 0.24), after * after * 0.8), color;
    if (way.y > 0.0) color = mix(haze, vec3(0.028, 0.055, 0.13), 1.0 - exp(-way.y * 4.2));
    else color = mix(haze, vec3(0.022, 0.028, 0.032), smoothstep(-0.02, 0.05, -way.y));
  #else
  vec3 haze = vec3(0.97, 0.965, 0.94), color;
  if (way.y > 0.0) color = mix(haze, vec3(0.42, 0.65, 0.86), 1.0 - exp(-way.y * 2.1));
  else {
    // Level ground that gets paler with distance, up to a soft line where it meets the sky.
    float far = max(0.1, cameraPosition.y - uLevels.x + 0.15) / max(1e-4, -way.y);
    color = mix(vec3(0.76, 0.74, 0.65), vec3(0.62, 0.59, 0.48), exp(-far / 22.0));
    color = mix(haze, color, smoothstep(0.0, 0.02, -way.y));
  }
  #endif
  // Brighter than any room, as the eye finds it from inside.
  gl_FragColor = vec4(color * 1.15, 1.0);
  ${finish("cameraPosition + way * 60.0")}
}`,
};

/** Leaves, cut out of their texture. Light that falls on the other side shines through a little. */
export const leafShader = {
  vertexShader: /* glsl */`
varying vec3 vPlace, vFacing;
varying vec2 vAt;
${leafVertex(NAMES.indexOf("warning"))}
void main() {
  vPlace = position;
  vFacing = normal;
  vAt = uv;
  leafOf(uv);
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: /* glsl */`
varying vec3 vPlace, vFacing;
varying vec2 vAt;
uniform sampler2D uLeaves;
${leafFragment}
${lighting}
void main() {
  vec4 leaf = texture(uLeaves, vAt);
  float cover = leafCover(leaf.a);
  vec3 facing = leafFacing(normalize(vFacing), vPlace, vAt, leaf.gb * 2.0 - 1.004, gl_FrontFacing);
  // What the leaf leaves out needs no light.
  if (cover <= 0.0) discard;
  vec3 color = leafColour(leaf.r, gl_FrontFacing), through = leafThrough(leaf.r), light, behind, shine = vec3(0.0);
  int room = roomAt(vPlace, vec3(0.0));
  #ifndef EVENING
    float direct = dot(facing, uSun);
    bool sunny = true;
  #endif
  if (room == 0) light = behind = AWAY * 0.8;
  else {
    Air air = airAt(room, vPlace);
    float open = openness(vPlace, facing) * vLit.x;
    light = coloured(air, towards(air, facing)) * open;
    behind = coloured(air, towards(air, -facing)) * open;
    #ifdef EVENING
      light += LAMPLIGHT * lampsAt(room, vPlace, facing, facing, 0.0).light * vLit.x;
      behind += LAMPLIGHT * lampsAt(room, vPlace, -facing, -facing, 0.0).light * vLit.x;
    #else
      sunny = air.sunny && vPlace.y < uLevels.z;
    #endif
    if (gl_FrontFacing) {
      vec3 view = normalize(vPlace - cameraPosition), way = reflect(view, facing);
      shine = coloured(air, towards(air, way)) * open * (0.03 + 0.3 * pow(1.0 - max(0.0, -dot(view, facing)), 4.0));
    }
  }
  #ifndef EVENING
  if (sunny) {
    vec3 sun = SUNLIGHT * abs(direct) * sunlight(vPlace, facing * sign(direct));
    if (direct > 0.0) light += sun; else behind += sun;
  }
  #endif
  gl_FragColor = vec4(color * light + through * behind * 0.6 + shine, cover);
  ${finish("vPlace")}
}`,
};
