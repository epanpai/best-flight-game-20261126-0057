// Deterministic screenshot scenes: ?shot=start|play|rush|end&seed=1 sets the
// plane to an exact state and flies it with scripted inputs, then freezes the
// frame so the screenshot is the same every run.
import { centerXAt, valleyFloorAt } from './terrain.js';
import { newFlight } from './physics.js';

const SHOTS = {
  // On the runway, title screen up, dawn mountains behind.
  start: { mode: 'title', z: 60, y: null, speed: 0, throttle: 0.55, heading: 0, steps: 0 },
  // Mid-flight, third ring dead ahead over the river valley.
  play: { mode: 'fly', z: 3300, y: null, speed: 68, throttle: 0.72, heading: 0, steps: 120 },
  // Low and fast between the peaks, ring six filling the frame.
  rush: { mode: 'fly', z: 6550, y: null, speed: 82, throttle: 0.9, heading: 0, steps: 120 },
  // Final approach over the far runway, mission complete screen.
  end: { mode: 'done', z: 12900, y: null, speed: 0, throttle: 0, heading: 0, steps: 0 },
};

export function shotNames() {
  return Object.keys(SHOTS);
}

// Place the flight at the shot's starting state. `y: null` means valley floor
// plus the shot's flying height above it.
export function applyShot(f, name) {
  const shot = SHOTS[name];
  if (!shot) return null;
  const z = shot.z;
  f.x = centerXAt(z);
  f.z = z;
  f.heading = shot.heading;
  f.speed = shot.speed;
  f.throttle = shot.throttle;
  f.pitch = 0;
  f.roll = 0;
  if (name === 'play') {
    f.y = valleyFloorAt(z) + 105;
    f.rings.forEach((r, i) => {
      if (i < 2) r.passed = true;
    });
    f.ringIndex = 2;
    f.score = 1100;
    f.timeSec = 46;
    // Point the nose at the next ring so it sits centred in frame.
    const ring = f.rings[2];
    f.heading = Math.atan2(ring.x - f.x, ring.z - f.z);
  } else if (name === 'rush') {
    f.y = valleyFloorAt(z) + 62;
    f.rings.forEach((r, i) => {
      if (i < 5) r.passed = true;
    });
    f.ringIndex = 5;
    f.score = 2900;
    f.timeSec = 108;
    const ring = f.rings[5];
    f.heading = Math.atan2(ring.x - f.x, ring.z - f.z);
  } else if (name === 'end') {
    f.y = valleyFloorAt(z) + 2.5;
    f.rings.forEach((r) => {
      r.passed = true;
    });
    f.ringIndex = 10;
    f.score = 7300;
    f.timeSec = 214;
    f.landed = true;
    f.onGround = true;
    f.fuel = 34;
  } else {
    f.y = valleyFloorAt(z) + 2.5;
    f.onGround = true;
    f.fuel = 100;
  }
  return shot;
}

// Scripted inputs while a shot settles: the nose already points at the ring
// (applyShot), so hold a level line with a touch of pitch.
export function shotInput(name, step) {
  if (name === 'play') {
    return { pitch: step < 60 ? 0.08 : -0.04, roll: 0, throttle: 0 };
  }
  if (name === 'rush') {
    return { pitch: -0.06, roll: 0, throttle: 0 };
  }
  return { pitch: 0, roll: 0, throttle: 0 };
}

export function freshFlightForShot(name) {
  const f = newFlight();
  const shot = applyShot(f, name);
  return { f, shot };
}
