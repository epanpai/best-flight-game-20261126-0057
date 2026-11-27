// Terrain of the Skycrest valley: a winding valley floor, forested slopes and
// snowy ridges, with a river and a runway carved into it. All deterministic.
import { clamp, noise1, noise2, smoothstep } from './random.js';
import { COURSE } from './config.js';

// Valley centreline x as a function of distance z down the course.
export function centerXAt(z) {
  return 220 * Math.sin(z * 0.0009) + 120 * Math.sin(z * 0.0023 + 1.7);
}

// Valley floor height (the runway and the river sit on this).
export function valleyFloorAt(z) {
  return 28 + 10 * Math.sin(z * 0.00045) + 4 * Math.sin(z * 0.0013 + 0.8);
}

// The river meanders a little east of the centreline.
export function riverXAt(z) {
  return centerXAt(z) + 85 + 25 * Math.sin(z * 0.0013 + 2.1);
}

// Height of the ground at world (x, z). Flat near the centreline, hills on the
// slopes, tall snowy ridges further out.
export function heightAt(x, z) {
  const cx = centerXAt(z);
  const d = Math.abs(x - cx);
  const floor = valleyFloorAt(z);
  const hills =
    26 * Math.sin(x * 0.004 + 1.3) * Math.sin(z * 0.0016 + 0.5) +
    18 * Math.sin(x * 0.011 + 4.0) * Math.cos(z * 0.0029) +
    22 * noise2(x * 0.006, z * 0.006);
  const ridge =
    (150 + 120 * noise1(z * 0.0011 + 7.7) + 60 * noise1(z * 0.0031 + 2.2)) *
    smoothstep(200, 750, d);
  const blend = smoothstep(50, 240, d);
  let h = floor + blend * (hills + ridge);
  // Carve the river channel into the valley floor.
  const riverD = Math.abs(x - riverXAt(z));
  h -= 3.5 * Math.exp(-(riverD * riverD) / (2 * 12 * 12));
  // Flatten the runway strips (home strip and Skycrest Field).
  const onStrip =
    (z >= COURSE.runwayStartZ && z <= COURSE.runwayEndZ) ||
    (z >= COURSE.finishRunwayStartZ && z <= COURSE.finishRunwayEndZ);
  if (onStrip) {
    const runwayD = Math.abs(x - cx);
    const runwayBlend = smoothstep(COURSE.runwayHalfWidth, COURSE.runwayHalfWidth + 30, runwayD);
    h = floor + (h - floor) * runwayBlend;
  }
  return h;
}

export function isOnRunway(x, z) {
  const cx = centerXAt(z);
  if (Math.abs(x - cx) > COURSE.runwayHalfWidth) return false;
  return (
    (z >= COURSE.runwayStartZ && z <= COURSE.runwayEndZ) ||
    (z >= COURSE.finishRunwayStartZ && z <= COURSE.finishRunwayEndZ)
  );
}

export function isRiver(x, z) {
  return Math.abs(x - riverXAt(z)) < 13 && heightAt(x, z) < valleyFloorAt(z) + 1.5;
}

// A tree stands here when the hash says so, on grassy slopes off the runway.
export function treeAt(x, z) {
  const cx = centerXAt(z);
  const d = Math.abs(x - cx);
  if (d < 70 || d > 520) return null;
  const h = heightAt(x, z);
  if (h < valleyFloorAt(z) + 2 || h > 150) return null;
  const gx = Math.floor(x / 34);
  const gz = Math.floor(z / 34);
  const r = ((gx * 374761393 + gz * 668265263) ^ 0x5bf03635) >>> 0;
  const pick = (r % 1000) / 1000;
  if (pick > 0.42) return null;
  const jx = gx * 34 + 17 + (((r >>> 9) % 1000) / 1000 - 0.5) * 26;
  const jz = gz * 34 + 17 + (((r >>> 19) % 1000) / 1000 - 0.5) * 26;
  return { x: jx, z: jz, height: 9 + ((r >>> 4) % 1000) / 1000 * 7, shade: (r >>> 14) % 3 };
}

// Ground colour by height and slope, before fog is applied.
export function groundColor(h, slope) {
  if (h > 235) return [232, 236, 242]; // snow
  if (h > 165) return [122, 110, 96]; // bare rock
  if (h > 120) return [96, 104, 74]; // scrub
  if (h > 70) return [74, 102, 58]; // forest floor
  if (h > 42) return [86, 122, 62]; // meadow
  if (slope > 0.35) return [104, 96, 70];
  return [94, 134, 66]; // valley grass
}

export function mixColor(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

export function cssColor(rgb, alpha = 1) {
  return alpha >= 1
    ? `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`
    : `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`;
}

export function slopeAt(x, z) {
  const e = 6;
  const dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
  const dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
  return Math.sqrt(dx * dx + dz * dz);
}
