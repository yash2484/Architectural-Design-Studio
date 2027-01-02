import { Box3, DirectionalLight, type Sphere, Vector3 } from "three";

/** High sun over the viewer's left shoulder. Steep enough to reach the floor of most rooms, and slanted enough for the home to throw a shadow on the ground. */
const SUN = new Vector3(-0.56, 1.5, 0.6).normalize();
/** Room for the soft edge of the shadow around the home. */
const SOFT_M = 0.4;

export function sunlight(): DirectionalLight {
  const sun = new DirectionalLight(0xfffaf3, 1.35);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 4;
  sun.shadow.blurSamples = 8;
  // Rooms are deep relative to their width. Lighter shadows keep interiors legible.
  sun.shadow.intensity = 0.7;
  return sun;
}

/** Puts the sun over a home. It is fixed to the building, so its shadows only change with the geometry. What casts a shadow can reach down to `foot` metres, and the home itself ends at its bounds. */
export function aimSun(sun: DirectionalLight, sphere: Sphere, bounds: Box3 | undefined, foot?: number) {
  const radius = sphere.radius;
  sun.position.copy(sphere.center).addScaledVector(SUN, radius * 3);
  sun.target.position.copy(sphere.center);
  sun.target.updateMatrixWorld();
  const shadow = sun.shadow.camera;
  // The map covers no more than the home as the sun sees it, so its shadows are as sharp as they can be. Its axes follow the walls.
  shadow.up.set(0, 0, -1);
  shadow.position.copy(sun.position);
  shadow.lookAt(sphere.center);
  shadow.updateMatrixWorld();
  const seen = new Box3().copy(bounds && !bounds.isEmpty() ? bounds : new Box3().setFromCenterAndSize(sphere.center, new Vector3(1, 1, 1)));
  if (foot !== undefined) seen.min.y = Math.min(seen.min.y, foot);
  seen.applyMatrix4(shadow.matrixWorldInverse);
  const wide = (seen.max.x - seen.min.x) / 2 + SOFT_M, high = (seen.max.y - seen.min.y) / 2 + SOFT_M, x = (seen.max.x + seen.min.x) / 2, y = (seen.max.y + seen.min.y) / 2;
  // A long narrow home keeps shadows that are about as soft along it as across.
  const across = Math.max(wide, high / 1.6), up = Math.max(high, wide / 1.6);
  shadow.left = x - across;
  shadow.right = x + across;
  shadow.bottom = y - up;
  shadow.top = y + up;
  shadow.near = radius * 0.5;
  shadow.far = radius * 5;
  shadow.updateProjectionMatrix();
}
