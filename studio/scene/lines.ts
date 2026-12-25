import { BufferAttribute, BufferGeometry, Color, DoubleSide, ShaderMaterial, type Vector2 } from "three";

interface Look { readonly color: number; readonly width: number; readonly opacity: number; /** Whether it also shows through what stands in front. */ readonly through?: boolean }

/** Each end of a segment knows the other end and which side of the line it is on. An end behind the camera moves to where the view starts. */
const VERTEX = `
  attribute vec3 other;
  attribute float side;
  uniform vec2 size;
  uniform float width;
  void main() {
    vec4 here = modelViewMatrix * vec4(position, 1.0), there = modelViewMatrix * vec4(other, 1.0);
    float near = -projectionMatrix[3][2] / (projectionMatrix[2][2] - 1.0);
    if (here.z > near && there.z < near) here = mix(here, there, (here.z - near) / (here.z - there.z));
    else if (there.z > near && here.z < near) there = mix(there, here, (there.z - near) / (there.z - here.z));
    gl_Position = projectionMatrix * here;
    vec4 end = projectionMatrix * there;
    vec2 way = (end.xy / end.w - gl_Position.xy / gl_Position.w) * size;
    way = length(way) > 0.0001 ? normalize(way) : vec2(1.0, 0.0);
    // Half a width past the end closes the corners.
    gl_Position.xy += (vec2(-way.y, way.x) * side - way) * width / size * gl_Position.w;
  }`;
const FRAGMENT = `
  uniform vec3 color;
  uniform float opacity;
  void main() {
    gl_FragColor = vec4(color, opacity);
    #include <colorspace_fragment>
  }`;

/** Lines of the same width in pixels at any distance, which WebGL itself cannot draw. `size` is the picture in the same pixels and is shared. */
export function lineMaterial({ color, width, opacity, through = false }: Look, size: Vector2): ShaderMaterial {
  return new ShaderMaterial({
    name: "mark-line", vertexShader: VERTEX, fragmentShader: FRAGMENT,
    uniforms: { color: { value: new Color(color) }, opacity: { value: opacity }, width: { value: width }, size: { value: size } },
    side: DoubleSide, transparent: true, depthWrite: false, depthTest: !through, toneMapped: false,
    // This lifts a line off the floor by about its own width at any distance, so half of it does not sink in.
    polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -800,
  });
}

/** Segments of six numbers each, for `lineMaterial`. */
export function lineGeometry(segments: readonly number[]): BufferGeometry {
  const count = segments.length / 6, position = new Float32Array(count * 12), other = new Float32Array(count * 12), side = new Float32Array(count * 4), index: number[] = [];
  for (let i = 0; i < count; i++) {
    const from = segments.slice(i * 6, i * 6 + 3), to = segments.slice(i * 6 + 3, i * 6 + 6), base = i * 4;
    position.set([...from, ...from, ...to, ...to], i * 12);
    other.set([...to, ...to, ...from, ...from], i * 12);
    // Seen from the other end, left and right trade places.
    side.set([1, -1, 1, -1], base);
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return new BufferGeometry().setAttribute("position", new BufferAttribute(position, 3)).setAttribute("other", new BufferAttribute(other, 3))
    .setAttribute("side", new BufferAttribute(side, 1)).setIndex(index);
}
