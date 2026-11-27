// Arcade flight model: throttle sets target speed, roll banks the turn, pitch
// climbs and dives, lift fades below flying speed. Also: rings, fuel, terrain
// collision, runway touchdown and the mission score.
import { clamp } from './random.js';
import { COURSE, PLANE, SCORING, buildRings } from './config.js';
import { centerXAt, heightAt, isOnRunway, valleyFloorAt } from './terrain.js';

export function newFlight() {
  const startZ = 60;
  return {
    x: centerXAt(startZ),
    y: valleyFloorAt(startZ) + 2.5,
    z: startZ,
    heading: 0, // +z is north on the compass
    pitch: 0,
    roll: 0,
    speed: 0,
    throttle: 0,
    fuel: PLANE.startFuel,
    verticalSpeed: 0,
    onGround: true,
    airborne: false,
    stalled: false,
    rings: buildRings(centerXAt, valleyFloorAt),
    ringIndex: 0,
    score: 0,
    timeSec: 0,
    landed: false,
    crashed: false,
    crashReason: '',
    message: '',
    messageUntil: 0,
  };
}

function turnRate(roll, speed) {
  return (9.81 * Math.tan(roll)) / Math.max(speed, 25);
}

// One fixed step of the flight model. `input` is { pitch, roll, throttle } in
// -1..1 (throttle -1..1 nudges the lever). Returns an event string or ''.
export function stepFlight(f, input, dt) {
  f.timeSec += dt;

  // Throttle lever.
  f.throttle = clamp(f.throttle + input.throttle * dt * 0.9, 0, 1);
  const targetSpeed = 18 + f.throttle * (PLANE.maxSpeed - 18);
  f.speed += (targetSpeed - f.speed) * (f.onGround ? 0.5 : 0.32) * dt;

  // Pitch and roll chase their targets. On the runway the plane rotates by
  // itself past flying speed, so throttle alone gets you airborne.
  let pitchInput = input.pitch;
  if (f.onGround && f.speed > PLANE.takeoffSpeed && pitchInput <= 0) {
    pitchInput = 0.4;
  }
  let targetPitch = pitchInput * PLANE.maxPitch;
  // Terrain following: hands off the stick, the plane climbs gently rather
  // than sinking into a rising valley floor. A deliberate descent (stick
  // held down) still answers, and landing stays the pilot's call.
  if (!f.onGround && Math.abs(input.pitch) < 0.05) {
    const clearance = f.y - heightAt(f.x, f.z);
    if (clearance < 28) targetPitch = Math.max(targetPitch, 0.14);
  }
  const targetRoll = input.roll * PLANE.maxRoll;
  f.pitch += clamp(targetPitch - f.pitch, -PLANE.pitchRate * dt, PLANE.pitchRate * dt);
  f.roll += clamp(targetRoll - f.roll, -PLANE.rollRate * dt, PLANE.rollRate * dt);

  // Banked turn: heading follows the roll, speed bleeds a little in the turn.
  const rate = turnRate(f.roll, f.speed);
  f.heading += rate * dt;
  f.speed -= Math.abs(rate) * f.speed * 0.06 * dt;

  // Lift: full above flying speed, fading to a sink below it.
  const lift = clamp(f.speed / 34, 0, 1);
  const climb = f.speed * Math.sin(f.pitch) * (0.35 + 0.65 * lift);
  f.verticalSpeed = climb - (f.speed < PLANE.minFlySpeed ? (PLANE.minFlySpeed - f.speed) * 0.35 : 0);
  f.stalled = f.speed < PLANE.minFlySpeed && !f.onGround;

  const forward = Math.cos(f.pitch);
  f.x += Math.sin(f.heading) * f.speed * forward * dt;
  f.z += Math.cos(f.heading) * f.speed * forward * dt;
  f.y += f.verticalSpeed * dt;

  // Fuel burns with throttle; empty tanks mean a glide to the nearest runway.
  if (f.throttle > 0 && f.fuel > 0) {
    f.fuel = Math.max(0, f.fuel - (0.12 + f.throttle * PLANE.fuelDrainCruise) * dt);
    if (f.fuel <= 0) {
      f.throttle = 0;
      f.message = 'FUEL EMPTY — GLIDE TO THE RUNWAY';
      f.messageUntil = f.timeSec + 4;
    }
  }

  // Rings: crossing a ring's plane inside its radius collects it.
  const ring = f.rings[f.ringIndex];
  if (ring && !ring.passed) {
    const dz = f.z - ring.z;
    if (Math.abs(dz) < 26) {
      const dx = f.x - ring.x;
      const dy = f.y - ring.y;
      if (dx * dx + dy * dy < ring.radius * ring.radius) {
        ring.passed = true;
        f.ringIndex += 1;
        const bonus = SCORING.ringPoints + Math.max(0, Math.round(100 - f.timeSec * 0.2));
        f.score += bonus;
        f.message = `RING ${f.ringIndex}/10  +${bonus}`;
        f.messageUntil = f.timeSec + 2.5;
        return 'ring';
      }
    }
  }

  // Ground contact. While the wheels are down the plane rolls on the strip:
  // brakes bite only when the throttle is idle, and it lifts off once it is
  // fast enough with the nose up. An airborne plane meeting the ground either
  // lands gently or crashes.
  const ground = heightAt(f.x, f.z);
  if (f.onGround) {
    f.y = ground + 2.5;
    f.verticalSpeed = 0;
    if (f.throttle < 0.2) {
      f.speed = Math.max(0, f.speed - 26 * dt);
    }
    if (f.speed > PLANE.takeoffSpeed && f.pitch > 0.06) {
      f.onGround = false;
      f.airborne = true;
      f.y += 0.5;
    }
    return f.landed ? 'landed' : '';
  }
  if (f.y <= ground + 2.5) {
    f.y = ground + 2.5;
    const onRunway = isOnRunway(f.x, f.z);
    // On a strip, wings level and nose near level is a landing at any speed
    // — the rollout just takes longer. Anywhere else, the ground is a crash.
    const gentle = Math.abs(f.roll) < 0.3 && Math.abs(f.pitch) < 0.2;
    if (onRunway && gentle) {
      if (!f.onGround) {
        f.message = f.ringIndex >= 10 ? 'TOUCHDOWN — MISSION COMPLETE' : 'TOUCHDOWN — REFUELLED, GO AGAIN';
        f.messageUntil = f.timeSec + 3;
        f.fuel = PLANE.fuelMax;
        if (f.ringIndex >= 10 && !f.landed) {
          f.landed = true;
          const timeBonus = Math.max(0, Math.round((SCORING.parTimeSec - f.timeSec) * SCORING.timeBonusPerSec));
          const fuelBonus = Math.round(f.fuel * 2);
          f.score += SCORING.landingPoints + timeBonus + fuelBonus;
          return 'landed';
        }
      }
      f.onGround = true;
      f.airborne = false;
      // Rolling on the runway: brakes bite, speed falls off.
      f.speed = Math.max(0, f.speed - 26 * dt);
      f.verticalSpeed = 0;
      return f.landed ? 'landed' : '';
    }
    // Anything else touching the ground is a crash.
    f.crashed = true;
    f.crashReason = f.speed < 12 ? 'STALLED INTO THE GROUND' : onRunway ? 'HARD LANDING — GEAR COLLAPSED' : 'TERRAIN STRIKE';
    return 'crash';
  }
  f.onGround = false;
  if (f.speed > PLANE.takeoffSpeed) f.airborne = true;

  // Out of the valley: the course ends past the last ring.
  if (f.z > COURSE.length + 400) {
    f.crashed = true;
    f.crashReason = 'FLEW PAST THE COURSE';
    return 'crash';
  }
  return '';
}

// Where the next ring is, for the HUD arrow: bearing and distance.
export function nextRingInfo(f) {
  const ring = f.rings[f.ringIndex];
  if (!ring) return null;
  const dx = ring.x - f.x;
  const dz = ring.z - f.z;
  const dist = Math.hypot(dx, dz);
  const bearing = Math.atan2(dx, dz);
  let rel = bearing - f.heading;
  while (rel > Math.PI) rel -= 2 * Math.PI;
  while (rel < -Math.PI) rel += 2 * Math.PI;
  return { dist, relBearing: rel, ring };
}
