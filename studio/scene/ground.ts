import { CircleGeometry, type Color, Mesh, ShaderMaterial, type Sphere, UniformsLib, UniformsUtils } from "three";
import { BACKGROUND, GROUND } from "./finishes.ts";

/** Metres between the fine and the strong lines, and how wide each is drawn. */
const FINE = { every: 1, width: 0.012 }, STRONG = { every: 5, width: 0.03 };
/** Where the ground starts to fade and where it is gone, in radii of the home around its middle. */
const FADE = { from: 1.3, to: 7 } as const;
/** Small plans still get a piece of ground that reads as one. */
const SMALLEST_M = 4;
/** How far the ground reaches around a home with this radius. */
export const groundReach = (radius: number) => Math.max(SMALLEST_M, radius) * FADE.to;

const vertexShader = /* glsl */`
varying vec3 vPlace;
#include <common>
#include <shadowmap_pars_vertex>
void main() {
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <project_vertex>
  #include <worldpos_vertex>
  #include <shadowmap_vertex>
  vPlace = (modelMatrix * vec4(position, 1.0)).xyz;
}`;

/**
 * A line covers its share of each pixel: the width of a pixel on the ground comes from derivatives, and a line thinner
 * than a pixel gets fainter instead of breaking up. Lines close to each other fade to their average before they shimmer.
 */
const fragmentShader = /* glsl */`
uniform vec3 uGround, uAway, uLine;
uniform vec4 uFade;
varying vec3 vPlace;
#include <common>
#include <bsdfs>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
float lines(vec2 place, float every, float width) {
  vec2 at = place / every, pixel = max(fwidth(at), 1e-6), drawn = max(vec2(width / every), pixel);
  vec2 away = abs(fract(at - 0.5) - 0.5);
  vec2 line = smoothstep(drawn * 0.5 + pixel * 0.75, drawn * 0.5 - pixel * 0.75, away) * clamp(width / every / drawn, 0.0, 1.0);
  line = mix(line, vec2(width / every), smoothstep(0.25, 0.5, pixel));
  return line.x + line.y - line.x * line.y;
}
void main() {
  float gone = smoothstep(uFade.z, uFade.w, distance(vPlace.xz, uFade.xy));
  vec3 color = mix(uGround, uAway, gone);
  float line = max(lines(vPlace.xz, ${FINE.every.toFixed(1)}, ${FINE.width}) * 0.5, lines(vPlace.xz, ${STRONG.every.toFixed(1)}, ${STRONG.width}) * 0.8);
  color = mix(color, uLine, line * (1.0 - gone));
  // Shade is a little cool, because only the sky lights it.
  color *= mix(vec3(0.63, 0.655, 0.69), vec3(1.0), getShadowMask());
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}`;

/** A level plane with a metre grid under the home. It ends in the background, so it has no edge and no horizon. It belongs to the view, not to the plan. */
export class Ground {
  readonly mesh: Mesh<CircleGeometry, ShaderMaterial>;

  constructor(line: Color) {
    const material = new ShaderMaterial({
      name: "grid", lights: true, vertexShader, fragmentShader,
      uniforms: UniformsUtils.merge([UniformsLib.lights, { uGround: { value: GROUND }, uAway: { value: BACKGROUND }, uLine: { value: line }, uFade: { value: [0, 0, 1, 2] } }]),
      // Everything else at this height wins, such as the foot of the walls and the shade around them.
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4,
    });
    this.mesh = new Mesh(new CircleGeometry(1, 48).rotateX(-Math.PI / 2), material);
    this.mesh.name = "grid";
    this.mesh.receiveShadow = true;
    // Drawn after the home, which hides much of it.
    this.mesh.renderOrder = 1;
    this.mesh.raycast = () => {};
  }

  /** Lies under a home with these bounds, at `height` metres. */
  place({ center: { x, z }, radius }: Sphere, height: number) {
    const size = Math.max(SMALLEST_M, radius);
    this.mesh.position.set(x, height, z);
    this.mesh.scale.set(groundReach(radius), 1, groundReach(radius));
    (this.mesh.material.uniforms.uFade as { value: number[] }).value = [x, z, size * FADE.from, groundReach(radius)];
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
