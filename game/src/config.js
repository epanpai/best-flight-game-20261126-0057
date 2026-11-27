// Course and tuning constants for Skycrest Ridge Run.
// All distances in metres, speeds in m/s, angles in radians.

export const VIEW = { width: 1280, height: 720 };
export const FOV_DEG = 75;

export const COURSE = {
  seed: 20261127,
  // Winding valley centreline: gentle S-curves the runway and the rings follow.
  length: 13500,
  runwayStartZ: 0,
  runwayEndZ: 900,
  runwayHalfWidth: 20,
  // The finish strip, Skycrest Field, waits at the far end of the valley.
  finishRunwayStartZ: 12500,
  finishRunwayEndZ: 13400,
  valleyHalfWidth: 260,
  // Rings: 10 gold rings down the valley, then the runway again for landing.
  ringSpacing: [1600, 2600, 3600, 4700, 5800, 7000, 8200, 9400, 10700, 12000],
  ringRadius: 20,
};

export const PLANE = {
  maxSpeed: 95, // m/s at full throttle (~185 kt)
  cruiseSpeed: 65,
  minFlySpeed: 26, // below this the wing stalls
  takeoffSpeed: 38, // rotate speed on the runway
  landingMaxSpeed: 48,
  maxPitch: 0.38,
  maxRoll: 0.95,
  pitchRate: 1.4,
  rollRate: 2.8,
  fuelMax: 100,
  fuelDrainCruise: 0.3, // units per second at cruise throttle
  startFuel: 100,
};

export const SCORING = {
  ringPoints: 500,
  landingPoints: 1000,
  parTimeSec: 240,
  timeBonusPerSec: 5,
};

// Ring definitions, computed from the valley centreline at build time.
export function buildRings(centerXAt, valleyFloorAt) {
  return COURSE.ringSpacing.map((z, i) => {
    const side = i % 2 === 0 ? -1 : 1;
    // Rings stay near the racing line so the course reads as a line to fly,
    // not a slalom across the whole valley.
    const lateral = side * (35 + 25 * Math.sin(i * 1.31));
    return {
      index: i,
      z,
      x: centerXAt(z) + lateral,
      y: valleyFloorAt(z) + 95 + 38 * Math.sin(i * 1.31 + 0.6),
      radius: COURSE.ringRadius,
      passed: false,
    };
  });
}
