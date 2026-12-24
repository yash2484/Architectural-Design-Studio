import { LightProbe, SphericalHarmonics3, Vector3 } from "three";

/** Light from one direction of an overcast sky with a brighter patch, over a pale ground. */
function sky(direction: Vector3): Vector3 {
  const { x, y: up, z } = direction, above = Math.min(1, Math.max(0, (up + 0.12) / 0.24)), across = Math.hypot(x, z) || 1;
  const patch = Math.exp(-(((up - 0.55) / 0.3) ** 2)) * Math.max(0, (-0.74 * x + 0.67 * z) / across) ** 3;
  const light = 1.25 - 0.35 * Math.max(0, up) + patch * 1.1;
  return new Vector3(0.8, 0.79, 0.77).lerp(new Vector3(light, light, light * 1.01), above);
}

/**
 * The sky as soft light from all sides, so walls that face different ways keep different tones. An environment
 * map would add reflections, but filtering one takes 300 ms of shader setup when 3D first opens.
 */
export function skyLight(intensity: number) {
  const harmonics = new SphericalHarmonics3(), basis: number[] = [], direction = new Vector3(), count = 800;
  for (let i = 0; i < count; i++) {
    // Evenly spread directions along a spiral from top to bottom.
    const y = 1 - (2 * i + 1) / count, across = Math.sqrt(1 - y * y), turn = i * Math.PI * (3 - Math.sqrt(5));
    direction.set(Math.cos(turn) * across, y, Math.sin(turn) * across);
    SphericalHarmonics3.getBasisAt(direction, basis);
    const light = sky(direction).multiplyScalar(4 * Math.PI / count);
    harmonics.coefficients.forEach((coefficient, k) => { coefficient.addScaledVector(light, basis[k] as number); });
  }
  return new LightProbe(harmonics, intensity);
}
