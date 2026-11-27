// Headless mission test: flies the whole course with a simple autopilot in
// Node (no browser) and reports whether the mission is completable.
//   node mission-test.mjs
import { newFlight, stepFlight } from './game/src/physics.js';
import { centerXAt, heightAt, valleyFloorAt } from './game/src/terrain.js';
import { COURSE } from './game/src/config.js';

const DT = 1 / 60;
const f = newFlight();
let lastRing = 0;
let event = '';
let simTime = 0;

function normAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

function autopilot() {
  const input = { pitch: 0, roll: 0, throttle: 0 };
  let tx;
  let ty;
  let tz;
  if (f.ringIndex < 10) {
    const ring = f.rings[f.ringIndex];
    tx = ring.x;
    ty = ring.y;
    tz = ring.z;
  } else if (f.z < 12300) {
    // Final: first the approach gate, lined up with the strip, then the strip.
    tx = centerXAt(12300);
    ty = valleyFloorAt(12300) + 40;
    tz = 12300;
  } else {
    tx = centerXAt(12950);
    ty = valleyFloorAt(12950) + 2.5;
    tz = 12950;
  }
  const bearing = Math.atan2(tx - f.x, tz - f.z);
  const err = normAngle(bearing - f.heading);
  // Slow down for hard turns: turn rate grows as speed falls. After the last
  // ring, slow to landing speed.
  const cruise = f.ringIndex >= 10 ? 48 : Math.abs(err) > 0.25 ? 52 : 68;
  if (f.speed < cruise - 3) input.throttle = 1;
  else if (f.speed > cruise + 4) input.throttle = -1;
  input.roll = Math.max(-0.9, Math.min(0.9, err * 2.2));
  const dist = Math.hypot(tx - f.x, tz - f.z);
  const dy = ty - f.y;
  // Terrain guard: never trade altitude for a ring when the ground is close.
  // It stands down on final approach, where descending to the strip is the job.
  const clearance = f.y - heightAt(f.x, f.z);
  const onFinal = f.ringIndex >= 10 && f.z >= 12000;
  if (clearance < 30 && !f.onGround && !onFinal) {
    input.pitch = 0.9;
  } else if (f.ringIndex >= 10 && dist < 1200) {
    // Landing: descend to the strip, flare at the end.
    input.pitch = dy > 6 ? 0.25 : dy < -20 ? -0.5 : dy < -2 ? -0.25 : 0;
    if (dist < 350) input.throttle = f.speed > 46 ? -1 : 0;
  } else {
    input.pitch = dy > 15 ? 0.5 : dy < -15 ? -0.5 : 0;
  }
  return input;
}

while (simTime < 600 && !f.crashed && !f.landed) {
  event = stepFlight(f, autopilot(), DT);
  simTime += DT;
  if (f.ringIndex > lastRing) {
    console.log(
      `ring ${f.ringIndex}/10 at t=${simTime.toFixed(1)}s z=${f.z.toFixed(0)} ` +
        `speed=${(f.speed * 1.944).toFixed(0)}kt fuel=${f.fuel.toFixed(0)} score=${f.score}`,
    );
    lastRing = f.ringIndex;
  }
  if (event === 'crash') break;
}

console.log('---');
console.log(`result: ${f.landed ? 'LANDED — MISSION COMPLETE' : f.crashed ? `CRASHED (${f.crashReason})` : 'TIMEOUT'}`);
console.log(`time: ${simTime.toFixed(1)}s  rings: ${f.ringIndex}/10  score: ${f.score}`);
console.log(`fuel left: ${f.fuel.toFixed(1)}  pos: x=${f.x.toFixed(0)} y=${f.y.toFixed(0)} z=${f.z.toFixed(0)}`);
console.log(`ground here: ${heightAt(f.x, f.z).toFixed(1)}  speed: ${(f.speed * 1.944).toFixed(0)}kt`);
process.exit(f.landed ? 0 : 1);
