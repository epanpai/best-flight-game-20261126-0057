// All drawing: dawn sky, distant peaks, clouds, the pseudo-3D valley, trees,
// gold rings, the plane, the lit HUD and the title/crash/complete screens.
// The world is drawn under a slight roll so a banked turn tilts the horizon.
import { clamp, lerp, noise1 } from './random.js';
import { COURSE, VIEW } from './config.js';
import { centerXAt, cssColor, groundColor, heightAt, mixColor, riverXAt, treeAt, valleyFloorAt } from './terrain.js';
import { nextRingInfo } from './physics.js';

const W = VIEW.width;
const H = VIEW.height;
const FOCAL = (W / 2) / Math.tan(((75 / 2) * Math.PI) / 180);
const HORIZON_Y = H * 0.46;
const SKY_FOG = [216, 192, 162];

function project(cam, p) {
  const dx = p.x - cam.x;
  const dy = p.y - cam.y;
  const dz = p.z - cam.z;
  const rz = dx * cam.fx + dz * cam.fz;
  if (rz < 3) return null;
  const rx = dx * cam.rx + dz * cam.rz;
  return {
    x: W / 2 + (rx / rz) * FOCAL,
    y: HORIZON_Y - (dy / rz + cam.tanPitch) * FOCAL,
    d: rz,
  };
}

function makeCamera(f) {
  const fx = Math.sin(f.heading);
  const fz = Math.cos(f.heading);
  const cam = {
    x: f.x - fx * 16,
    y: f.y + 4.2,
    z: f.z - fz * 16,
    fx,
    fz,
    rx: fz,
    rz: -fx,
    tanPitch: 0,
  };
  const lookY = f.y + 1.0;
  cam.tanPitch = (cam.y - lookY) / 80;
  return cam;
}

function drawSky(ctx, cam, heading, t) {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.75);
  g.addColorStop(0, '#1c2f57');
  g.addColorStop(0.42, '#5d6f9e');
  g.addColorStop(0.6, '#e8a06a');
  g.addColorStop(0.72, '#f7cf9a');
  g.addColorStop(1, '#e8c9a0');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Sun, fixed to the east of the course so it stays in frame while flying.
  const sunAngle = 0.9 - heading;
  const sunX = W / 2 + Math.sin(sunAngle) * W * 0.42;
  const sunY = H * 0.3;
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 150);
  glow.addColorStop(0, 'rgba(255, 236, 190, 0.95)');
  glow.addColorStop(0.25, 'rgba(255, 205, 130, 0.5)');
  glow.addColorStop(1, 'rgba(255, 205, 130, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 160, sunY - 160, 320, 320);
  ctx.fillStyle = '#fff3cf';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 26, 0, Math.PI * 2);
  ctx.fill();
  // Distant peaks, two parallax layers scrolling with the heading.
  drawPeaks(ctx, heading, 0.35, HORIZON_Y - 6, 55, [168, 175, 188]);
  drawPeaks(ctx, heading, 0.8, HORIZON_Y + 4, 130, [104, 112, 128]);
  // Clouds drift slowly with time.
  for (let i = 0; i < 14; i++) {
    const cx = ((i * 397.3 + t * 6) % (W + 480)) - 240;
    const cy = 40 + ((i * 173.7) % 150);
    const s = 0.7 + ((i * 61.1) % 100) / 140;
    ctx.fillStyle = 'rgba(255, 248, 238, 0.85)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 62 * s, 15 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 34 * s, cy + 5 * s, 38 * s, 11 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 36 * s, cy + 5 * s, 40 * s, 12 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPeaks(ctx, heading, parallax, baseY, amp, color) {
  ctx.fillStyle = cssColor(color);
  ctx.beginPath();
  ctx.moveTo(-40, H);
  for (let x = -40; x <= W + 40; x += 36) {
    const n = noise1(x * 0.006 + heading * parallax * 8 + parallax * 40);
    const y = baseY - (0.35 + 0.65 * Math.abs(n)) * amp;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W + 40, H);
  ctx.closePath();
  ctx.fill();
}

function fogMix(rgb, d) {
  const t = 1 - Math.exp(-d / 1500);
  return mixColor(rgb, SKY_FOG, Math.min(0.92, t));
}

function drawTerrain(ctx, cam) {
  const slices = 72;
  const dMax = 2400;
  const dMin = 7;
  const samples = 26;
  const spanAt = (d) => d * Math.tan((75 / 2) * (Math.PI / 180)) * (W / H) * 1.28;
  // Projected sample points per slice, far to near.
  let prev = null;
  for (let i = slices; i >= 0; i--) {
    const d = dMin * Math.pow(dMax / dMin, i / slices);
    const span = spanAt(d);
    const pts = [];
    for (let s = 0; s < samples; s++) {
      const lat = -span + (2 * span * s) / (samples - 1);
      const px = cam.x + cam.fx * d + cam.rx * lat;
      const pz = cam.z + cam.fz * d + cam.rz * lat;
      const py = heightAt(px, pz);
      const pr = project(cam, { x: px, y: py, z: pz });
      pts.push({ ...pr, wx: px, wz: pz, h: py, lat });
    }
    if (prev) {
      // A touch of per-slice brightness jitter breaks the flat banding.
      const jitter = 0.94 + 0.12 * noise1(i * 1.7 + 3.1);
      for (let s = 0; s < samples - 1; s++) {
        const a = pts[s];
        const b = pts[s + 1];
        const c = prev[s + 1];
        const e = prev[s];
        if (!a || !b || !c || !e) continue;
        const midH = (a.h + b.h) / 2;
        const slope = Math.abs(a.h - b.h) / Math.max(1, Math.abs(b.wx - a.wx));
        const base = groundColor(midH, slope);
        const rgb = [base[0] * jitter, base[1] * jitter, base[2] * jitter];
        const fogged = fogMix(rgb, d);
        ctx.fillStyle = cssColor(fogged);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(c.x, c.y);
        ctx.lineTo(e.x, e.y);
        ctx.closePath();
        ctx.fill();
      }
    }
    prev = pts;
  }
}

// The runways as ribbons laid on the valley floor, with edge lines and dashes.
function drawRunway(ctx, cam) {
  const strips = [
    [COURSE.runwayStartZ, COURSE.runwayEndZ],
    [COURSE.finishRunwayStartZ, COURSE.finishRunwayEndZ],
  ];
  for (const [startZ, endZ] of strips) {
    drawRunwayStrip(ctx, cam, startZ, endZ);
  }
}

function drawRunwayStrip(ctx, cam, startZ, endZ) {
  const z0 = Math.max(cam.z + 8, startZ);
  const z1 = endZ;
  if (z1 <= z0) return;
  const edge = (z, off) => {
    const cx = centerXAt(z);
    const y = valleyFloorAt(z) + 0.4;
    return project(cam, { x: cx + off, y, z });
  };
  const left = [];
  const right = [];
  for (let z = z0; z <= z1; z += 25) {
    left.push(edge(z, -COURSE.runwayHalfWidth));
    right.push(edge(z, COURSE.runwayHalfWidth));
  }
  const strip = [...left, ...right.reverse()].filter(Boolean);
  if (strip.length < 4) return;
  ctx.fillStyle = '#3a3e46';
  ctx.beginPath();
  ctx.moveTo(strip[0].x, strip[0].y);
  for (const p of strip) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  ctx.fill();
  // White edge lines.
  ctx.strokeStyle = 'rgba(240, 240, 230, 0.9)';
  ctx.lineWidth = 2;
  for (const side of [left, right]) {
    ctx.beginPath();
    side.forEach((p, i) => {
      if (!p) return;
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
  }
  // Centre dashes.
  ctx.fillStyle = 'rgba(240, 240, 230, 0.9)';
  for (let z = Math.ceil(z0 / 55) * 55; z <= z1; z += 110) {
    const p = edge(z, 0);
    if (p) ctx.fillRect(p.x - 2, p.y - 3, 4, 6);
  }
}

// The river as a ribbon winding down the valley floor.
function drawRiver(ctx, cam) {
  const ptsL = [];
  const ptsR = [];
  const z0 = cam.z + 10;
  const z1 = cam.z + 2400;
  for (let z = z0; z <= z1; z += 40) {
    const rx = riverXAt(z);
    const y = valleyFloorAt(z) + 0.2;
    ptsL.push(project(cam, { x: rx - 12, y, z }));
    ptsR.push(project(cam, { x: rx + 12, y, z }));
  }
  const strip = [...ptsL, ...ptsR.reverse()].filter(Boolean);
  if (strip.length < 4) return;
  ctx.fillStyle = '#3f6f9e';
  ctx.beginPath();
  ctx.moveTo(strip[0].x, strip[0].y);
  for (const p of strip) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  ctx.fill();
  // Sun glint down the middle.
  ctx.strokeStyle = 'rgba(190, 220, 245, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let z = z0; z <= z1; z += 40) {
    const p = project(cam, { x: riverXAt(z), y: valleyFloorAt(z) + 0.3, z });
    if (!p) continue;
    if (z === z0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
}

function drawTrees(ctx, cam) {
  const list = [];
  for (let d = 30; d < 900; d += 34) {
    const bx = cam.x + cam.fx * d;
    const bz = cam.z + cam.fz * d;
    for (let lat = -420; lat <= 420; lat += 34) {
      const tx = bx + cam.rx * lat;
      const tz = bz + cam.rz * lat;
      const tree = treeAt(tx, tz);
      if (tree) list.push({ ...tree, d });
    }
  }
  list.sort((a, b) => b.d - a.d);
  for (const tree of list.slice(0, 130)) {
    const h = heightAt(tree.x, tree.z);
    const base = project(cam, { x: tree.x, y: h, z: tree.z });
    const top = project(cam, { x: tree.x, y: h + tree.height, z: tree.z });
    if (!base || !top) continue;
    const w = Math.max(2, (top.y - base.y) * 0.42);
    const greens = ['#2c5230', '#356038', '#28482a'];
    ctx.fillStyle = greens[tree.shade];
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(base.x - w, base.y);
    ctx.lineTo(base.x + w, base.y);
    ctx.closePath();
    ctx.fill();
  }
}

function drawRings(ctx, cam, rings, now) {
  const sorted = [...rings].sort((a, b) => {
    const da = Math.hypot(a.x - cam.x, a.z - cam.z);
    const db = Math.hypot(b.x - cam.x, b.z - cam.z);
    return db - da;
  });
  for (const ring of sorted) {
    const c = project(cam, ring);
    if (!c || c.d < 8 || c.d > 2400) continue;
    const r = (ring.radius * FOCAL) / c.d;
    if (r < 2) continue;
    const passed = ring.passed;
    ctx.save();
    ctx.shadowColor = passed ? '#4ade80' : '#fbbf24';
    ctx.shadowBlur = 18;
    ctx.strokeStyle = passed ? '#22c55e' : '#f59e0b';
    ctx.lineWidth = Math.max(2, r * 0.16);
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, r, r * 0.92, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = passed ? '#bbf7d0' : '#fde68a';
    ctx.lineWidth = Math.max(1, r * 0.05);
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, r * 0.82, r * 0.75, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    if (!passed) {
      const pulse = 0.6 + 0.4 * Math.sin(now * 3 + ring.index);
      ctx.fillStyle = `rgba(253, 230, 138, ${0.55 + 0.35 * pulse})`;
      ctx.font = `bold ${Math.max(11, Math.min(22, r * 0.5))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(`R${ring.index + 1}`, c.x, c.y - r - 6);
    }
  }
}

function drawPlaneShadow(ctx, cam, f) {
  const ground = heightAt(f.x, f.z);
  const p = project(cam, { x: f.x, y: ground + 1.5, z: f.z });
  if (!p) return;
  const alt = Math.max(0, f.y - ground);
  const size = clamp(90 - alt * 0.12, 18, 90);
  ctx.fillStyle = `rgba(20, 25, 35, ${clamp(0.34 - alt * 0.0006, 0.06, 0.34)})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, size, size * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
}

// The plane itself, drawn in screen space: rear three-quarter view, banking
// with the roll, propeller spinning, nav lights lit.
function drawPlane(ctx, f, now) {
  const px = W / 2;
  const py = H * 0.6 - f.pitch * 130;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-f.roll * 0.85);
  const s = 1 + clamp(f.speed, 0, 95) * 0.0012;
  ctx.scale(s, s);
  // Soft shadow under the sprite.
  ctx.fillStyle = 'rgba(10, 14, 22, 0.25)';
  ctx.beginPath();
  ctx.ellipse(4, 26, 150, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  // Wings.
  ctx.fillStyle = '#c22424';
  ctx.beginPath();
  ctx.moveTo(-168, 6);
  ctx.quadraticCurveTo(-120, -16, -18, -8);
  ctx.lineTo(18, -8);
  ctx.quadraticCurveTo(120, -16, 168, 6);
  ctx.quadraticCurveTo(120, 16, 20, 12);
  ctx.lineTo(-20, 12);
  ctx.quadraticCurveTo(-120, 16, -168, 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e8e4da';
  ctx.beginPath();
  ctx.moveTo(-168, 6);
  ctx.quadraticCurveTo(-120, -16, -18, -8);
  ctx.lineTo(-18, -2);
  ctx.quadraticCurveTo(-110, -6, -160, 8);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(168, 6);
  ctx.quadraticCurveTo(120, -16, 18, -8);
  ctx.lineTo(18, -2);
  ctx.quadraticCurveTo(110, -6, 160, 8);
  ctx.closePath();
  ctx.fill();
  // Tail: vertical fin and small stabilisers at the near (bottom) end,
  // as seen from a chase camera behind the plane.
  ctx.fillStyle = '#8f1d1d';
  ctx.beginPath();
  ctx.moveTo(-8, 26);
  ctx.lineTo(-13, 58);
  ctx.lineTo(0, 66);
  ctx.lineTo(13, 58);
  ctx.lineTo(8, 26);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c22424';
  ctx.beginPath();
  ctx.moveTo(-72, 22);
  ctx.quadraticCurveTo(-40, 14, -12, 20);
  ctx.lineTo(-12, 30);
  ctx.quadraticCurveTo(-40, 30, -72, 28);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(72, 22);
  ctx.quadraticCurveTo(40, 14, 12, 20);
  ctx.lineTo(12, 30);
  ctx.quadraticCurveTo(40, 30, 72, 28);
  ctx.closePath();
  ctx.fill();
  // Fuselage.
  const body = ctx.createLinearGradient(0, -86, 0, 34);
  body.addColorStop(0, '#f3efe6');
  body.addColorStop(0.55, '#e2543e');
  body.addColorStop(1, '#a11f1f');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -88);
  ctx.quadraticCurveTo(26, -70, 30, -30);
  ctx.quadraticCurveTo(32, 6, 16, 30);
  ctx.quadraticCurveTo(0, 40, -16, 30);
  ctx.quadraticCurveTo(-32, 6, -30, -30);
  ctx.quadraticCurveTo(-26, -70, 0, -88);
  ctx.closePath();
  ctx.fill();
  // Gold cheatline.
  ctx.strokeStyle = '#f5c542';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-29, -18);
  ctx.quadraticCurveTo(0, -8, 29, -18);
  ctx.stroke();
  // Canopy.
  ctx.fillStyle = '#9fd8ef';
  ctx.beginPath();
  ctx.ellipse(0, -52, 15, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.ellipse(-5, -60, 5, 9, -0.4, 0, Math.PI * 2);
  ctx.fill();
  // Propeller disc + blades, soft so they read as motion, not a mast.
  const propAngle = now * 22;
  ctx.fillStyle = 'rgba(225, 232, 240, 0.28)';
  ctx.beginPath();
  ctx.ellipse(0, -92, 13, 46, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(200, 208, 218, 0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, -92 - 42 * Math.cos(propAngle));
  ctx.lineTo(0, -92 + 42 * Math.cos(propAngle));
  ctx.stroke();
  // Nav lights.
  ctx.fillStyle = '#ff3b30';
  ctx.beginPath();
  ctx.arc(-168, 6, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#34d399';
  ctx.beginPath();
  ctx.arc(168, 6, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCompass(ctx, heading) {
  const cx = W / 2;
  const cy = 30;
  ctx.save();
  ctx.fillStyle = 'rgba(10, 16, 28, 0.55)';
  ctx.fillRect(cx - 190, 8, 380, 44);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.strokeRect(cx - 190, 8, 380, 44);
  const deg = ((heading * 180) / Math.PI % 360 + 360) % 360;
  const labels = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let off = -60; off <= 60; off += 5) {
    const d = Math.round((deg + off) / 5) * 5;
    const dd = ((d % 360) + 360) % 360;
    const x = cx + off * 3;
    const isCard = dd % 45 === 0;
    ctx.strokeStyle = isCard ? '#f5c542' : 'rgba(255,255,255,0.6)';
    ctx.lineWidth = isCard ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, 18);
    ctx.lineTo(x, isCard ? 34 : 28);
    ctx.stroke();
    if (isCard) {
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText(labels[dd] ?? String(dd), x, 42);
    }
  }
  ctx.fillStyle = '#f5c542';
  ctx.beginPath();
  ctx.moveTo(cx - 7, 8);
  ctx.lineTo(cx + 7, 8);
  ctx.lineTo(cx, 18);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBar(ctx, x, y, w, h, frac, color, label) {
  ctx.fillStyle = 'rgba(10, 16, 28, 0.55)';
  ctx.fillRect(x - 6, y - 20, w + 12, h + 34);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  const fh = h * clamp(frac, 0, 1);
  ctx.fillRect(x, y + h - fh, w, fh);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y - 8);
}

function drawHud(ctx, f, now) {
  const knots = Math.round(f.speed * 1.944);
  const feet = Math.round(f.y * 3.281);
  const vsFpm = Math.round(f.verticalSpeed * 196.85);
  drawCompass(ctx, f.heading);
  // Airspeed, left.
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(10, 16, 28, 0.55)';
  ctx.fillRect(14, 66, 132, 64);
  ctx.fillStyle = '#9fb4d8';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText('AIRSPEED', 22, 82);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(String(knots), 22, 116);
  ctx.font = 'bold 12px sans-serif';
  ctx.fillStyle = '#9fb4d8';
  ctx.fillText('KT', 96, 116);
  // Altitude, right.
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(10, 16, 28, 0.55)';
  ctx.fillRect(W - 146, 66, 132, 64);
  ctx.fillStyle = '#9fb4d8';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText('ALTITUDE', W - 22, 82);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(String(feet), W - 22, 116);
  ctx.font = 'bold 12px sans-serif';
  ctx.fillStyle = '#9fb4d8';
  ctx.fillText('FT', W - 22, 128);
  ctx.textAlign = 'left';
  ctx.fillStyle = vsFpm >= 0 ? '#7ee2a8' : '#f0a35e';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(`${vsFpm >= 0 ? '▲ +' : '▼ '}${vsFpm} FPM`, W - 138, 148);
  // Throttle + fuel, bottom left.
  drawBar(ctx, 26, H - 128, 22, 84, f.throttle, '#f5c542', 'THR');
  const fuelColor = f.fuel > 40 ? '#4ade80' : f.fuel > 15 ? '#fbbf24' : Math.sin(now * 8) > 0 ? '#ef4444' : '#7f1d1d';
  drawBar(ctx, 62, H - 128, 22, 84, f.fuel / 100, fuelColor, 'FUEL');
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(`${Math.round(f.fuel)}%`, 96, H - 84);
  ctx.fillStyle = '#9fb4d8';
  ctx.font = '11px sans-serif';
  ctx.fillText('SCORE', 96, H - 60);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(String(f.score), 96, H - 38);
  // Objective, top centre under the compass.
  const info = nextRingInfo(f);
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(10, 16, 28, 0.55)';
  ctx.fillRect(W / 2 - 210, 60, 420, 34);
  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 15px sans-serif';
  if (info) {
    const arrow = info.relBearing > 0.35 ? '▶' : info.relBearing < -0.35 ? '◀' : '▲';
    ctx.fillText(`RING ${f.ringIndex + 1}/10  ${arrow}  ${Math.round(info.dist)} m`, W / 2, 77);
  } else {
    ctx.fillText('ALL RINGS DONE — LAND AT SKYCREST FIELD', W / 2, 77);
  }
  // Timer.
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13px sans-serif';
  const mm = String(Math.floor(f.timeSec / 60)).padStart(2, '0');
  const ss = String(Math.floor(f.timeSec % 60)).padStart(2, '0');
  ctx.fillText(`${mm}:${ss}`, W / 2, 108);
  // Transient message.
  if (f.timeSec < f.messageUntil && f.message) {
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(f.message, W / 2, 150);
  }
  // Warnings.
  const ground = heightAt(f.x, f.z);
  const clearance = f.y - ground;
  if (!f.onGround && clearance < 26 && f.verticalSpeed < 0) {
    ctx.fillStyle = Math.sin(now * 10) > 0 ? '#ef4444' : '#991b1b';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('⚠ PULL UP — TERRAIN', W / 2, H * 0.42);
  } else if (f.stalled) {
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('STALL — NOSE DOWN, ADD THROTTLE', W / 2, H * 0.42);
  } else if (f.fuel < 20 && f.fuel > 0) {
    ctx.fillStyle = Math.sin(now * 8) > 0 ? '#ef4444' : '#991b1b';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('LOW FUEL', W / 2, H * 0.42);
  }
  drawAttitude(ctx, f);
  drawMinimap(ctx, f);
}

function drawAttitude(ctx, f) {
  const cx = W / 2;
  const cy = H - 62;
  const r = 40;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-f.roll);
  ctx.translate(0, f.pitch * 90);
  ctx.fillStyle = '#7fb3e8';
  ctx.fillRect(-r, -r * 2, r * 2, r * 2);
  ctx.fillStyle = '#8a6b46';
  ctx.fillRect(-r, 0, r * 2, r * 2);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-r, 0);
  ctx.lineTo(r, 0);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#f5c542';
  ctx.beginPath();
  ctx.moveTo(cx - 16, cy);
  ctx.lineTo(cx + 16, cy);
  ctx.lineTo(cx, cy + 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#9fb4d8';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ATT', cx, cy + r + 12);
}

function drawMinimap(ctx, f) {
  const mx = W - 196;
  const my = H - 150;
  const mw = 178;
  const mh = 132;
  ctx.fillStyle = 'rgba(10, 16, 28, 0.6)';
  ctx.beginPath();
  ctx.roundRect(mx, my, mw, mh, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.stroke();
  const mapX = (x) => mx + 14 + ((x + 700) / 1400) * (mw - 28);
  const mapZ = (z) => my + mh - 10 - (z / COURSE.length) * (mh - 20);
  // Course line.
  ctx.strokeStyle = '#9fb4d8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let z = 0; z <= COURSE.length; z += 300) {
    const x = mapX(centerXAt(z));
    const y = mapZ(z);
    if (z === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  // Runways.
  ctx.strokeStyle = '#f5c542';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(mapX(centerXAt(0)), mapZ(0));
  ctx.lineTo(mapX(centerXAt(900)), mapZ(900));
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(mapX(centerXAt(COURSE.finishRunwayStartZ)), mapZ(COURSE.finishRunwayStartZ));
  ctx.lineTo(mapX(centerXAt(COURSE.finishRunwayEndZ)), mapZ(COURSE.finishRunwayEndZ));
  ctx.stroke();
  // Rings.
  for (const ring of f.rings) {
    ctx.fillStyle = ring.passed ? '#22c55e' : '#f59e0b';
    ctx.beginPath();
    ctx.arc(mapX(ring.x), mapZ(ring.z), 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Plane.
  ctx.fillStyle = '#fff';
  ctx.save();
  ctx.translate(mapX(f.x), mapZ(f.z));
  ctx.rotate(Math.PI - f.heading);
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(5, 6);
  ctx.lineTo(-5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#9fb4d8';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('MAP', mx + 8, my + 13);
}

function overlay(ctx, title, lines, accent) {
  ctx.fillStyle = 'rgba(8, 12, 22, 0.5)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = accent;
  ctx.font = 'bold 54px sans-serif';
  ctx.fillText(title, W / 2, H * 0.34);
  ctx.fillStyle = '#e8eef7';
  ctx.font = '19px sans-serif';
  lines.forEach((line, i) => {
    ctx.fillText(line, W / 2, H * 0.34 + 44 + i * 30);
  });
}

export function render(ctx, game) {
  const { f, mode, now, best } = game;
  const cam = makeCamera(f);
  ctx.save();
  // The whole world tilts a little with the bank.
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-f.roll * 0.22);
  ctx.translate(-W / 2, -H / 2);
  drawSky(ctx, cam, f.heading, now);
  drawTerrain(ctx, cam);
  drawRunway(ctx, cam);
  drawRiver(ctx, cam);
  drawTrees(ctx, cam);
  drawRings(ctx, cam, f.rings, now);
  drawPlaneShadow(ctx, cam, f);
  ctx.restore();
  drawPlane(ctx, f, now);
  drawHud(ctx, f, now);
  if (mode === 'title') {
    overlay(ctx, 'SKYCREST RIDGE RUN', [
      'A dawn flight down a mountain valley — 10 gold rings, then land her at Skycrest Field, 13 km down the valley.',
      '↑ ↓ pitch   ← → / A D bank and turn   W / S throttle   Mouse steers too',
      'P pause   M mute   R restart',
      'CLICK OR PRESS SPACE TO FLY',
      best > 0 ? `Best score: ${best}` : 'Fly through every ring. Mind the fuel. Mind the mountains.',
    ], '#f5c542');
  } else if (mode === 'pause') {
    overlay(ctx, 'PAUSED', ['Press P or click to keep flying.'], '#e8eef7');
  } else if (mode === 'crash') {
    overlay(ctx, 'CRASHED', [
      f.crashReason,
      `Rings: ${f.ringIndex}/10    Score: ${f.score}`,
      'Press SPACE to fly again.',
    ], '#ef4444');
  } else if (mode === 'done') {
    overlay(ctx, 'MISSION COMPLETE', [
      `All 10 rings, wheels down at Skycrest Field.`,
      `Rings ${f.ringIndex * 500}  +  Landing 1000  +  Time & fuel bonus`,
      `Final score: ${f.score}`,
      'Press SPACE to fly again.',
    ], '#4ade80');
  }
}
