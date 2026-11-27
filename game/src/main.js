// Skycrest Ridge Run — bootstrap, fixed-step loop and mode machine.
// Modes: title → fly ⇄ pause → crash | done. ?shot=<name> freezes a
// deterministic scene for screenshots instead of playing.
import { VIEW } from './config.js';
import { newFlight, stepFlight } from './physics.js';
import { render } from './render.js';
import { Input } from './input.js';
import { AudioSys } from './audio.js';
import { applyShot, freshFlightForShot, shotInput } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW.width;
canvas.height = VIEW.height;

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const statusEl = document.getElementById('status');

const input = new Input(canvas);
const audio = new AudioSys();

const game = {
  f: newFlight(),
  mode: 'title',
  now: 0,
  best: Number(window.localStorage.getItem('skycrest-best') || 0),
};
// Debug handle for the headless playtest (state reads only, no cheats).
window.__skycrest = game;

let frozen = false;

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

function startFlying() {
  audio.ensure();
  game.mode = 'fly';
  announce('Flying. Fly through the gold rings, then land on the runway.');
}

function resetFlight() {
  game.f = newFlight();
  game.mode = 'title';
  announce('Skycrest Ridge Run. Press Space to fly.');
}

function onEvent(event) {
  if (event === 'ring') {
    audio.chime();
    announce(`Ring ${game.f.ringIndex} of 10.`);
  } else if (event === 'crash') {
    audio.thud();
    audio.duck();
    game.mode = 'crash';
    game.best = Math.max(game.best, game.f.score);
    window.localStorage.setItem('skycrest-best', String(game.best));
    announce(`Crashed: ${game.f.crashReason}. Score ${game.f.score}.`);
  } else if (event === 'landed') {
    audio.fanfare();
    game.mode = 'done';
    game.best = Math.max(game.best, game.f.score);
    window.localStorage.setItem('skycrest-best', String(game.best));
    announce(`Mission complete. Final score ${game.f.score}.`);
  }
}

function frame(dt) {
  game.now += dt;
  const key = input.consumeKey();
  if (key === 'p' && (game.mode === 'fly' || game.mode === 'pause')) {
    game.mode = game.mode === 'fly' ? 'pause' : 'fly';
  } else if (key === 'm') {
    audio.ensure();
    audio.toggleMute();
  } else if (key === 'r' && game.mode !== 'title') {
    resetFlight();
  }
  if (input.consumeSpace()) {
    if (game.mode === 'title' || game.mode === 'crash' || game.mode === 'done') {
      if (game.mode !== 'title') resetFlight();
      startFlying();
    } else if (game.mode === 'pause') {
      game.mode = 'fly';
    }
  }
  if (game.mode === 'fly') {
    const control = input.read();
    const event = stepFlight(game.f, control, dt);
    if (event) onEvent(event);
    audio.setEngine(game.f.throttle, game.f.speed, game.f.onGround);
  }
  render(ctx, game);
}

// Fixed-step loop so physics and screenshots stay deterministic.
let last = performance.now();
let accumulator = 0;
const STEP = 1 / 60;
function loop(nowMs) {
  const elapsed = Math.min(0.1, (nowMs - last) / 1000);
  last = nowMs;
  if (!frozen) {
    accumulator += elapsed;
    while (accumulator >= STEP) {
      frame(STEP);
      accumulator -= STEP;
    }
  }
  requestAnimationFrame(loop);
}

if (shotName) {
  // Screenshot mode: settle the scripted scene, then freeze the frame.
  const { f, shot } = freshFlightForShot(shotName);
  if (shot) {
    game.f = f;
    game.mode = shot.mode;
    for (let i = 0; i < shot.steps; i++) {
      stepFlight(game.f, shotInput(shotName, i), STEP);
      game.now += STEP;
    }
    game.f.message = shotName === 'play' ? 'RING 3/10  +612' : game.f.message;
    render(ctx, game);
    frozen = true;
    document.title = `Skycrest Ridge Run — shot ${shotName}`;
  } else {
    resetFlight();
    requestAnimationFrame(loop);
  }
} else {
  resetFlight();
  requestAnimationFrame(loop);
}
