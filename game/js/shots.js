// Deterministic staged screenshots for Ember Ridge Rally.
// ?shot=title|race|finish&seed=1 plays the real rules forward from a fresh
// race with a simple autopilot (steer toward a lookahead point on the
// centreline, brake for sharp corners, take the boost pads), so each frame
// is what a short game really looks like and the same seed always gives the
// same frame. The autopilot never touches the live game.

import { CENTRELINE, TOTAL_LAPS, nearestOnTrack } from './track.js';
import { stepCar } from './car.js';
import { SCREEN_FINISH, SCREEN_RACE, SCREEN_TITLE } from './render.js';

const STEP = 1 / 60;
const TITLE_SECONDS = 4;
const RACE_SECONDS = 34;
const FINISH_MAX_SECONDS = 600;

/**
 * Steer toward a point a short way ahead on the centreline and brake when
 * the corner ahead is sharp. The lookahead grows with speed, so the car
 * aims far down a straight and close through a hairpin; a moderate corner
 * means lifting off, only a sharp one means braking. Returns
 * { throttle, steer } like live input.
 */
export function autopilotDrive(car, lookaheadIndex) {
  const speed = Math.hypot(car.velocityX, car.velocityY);
  const target = CENTRELINE[lookaheadIndex % CENTRELINE.length];
  const desired = Math.atan2(target.y - car.y, target.x - car.x);
  let diff = desired - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));
  // Look further ahead for the corner after this one: a sharp turn means
  // lifting off, a very sharp one at speed means braking.
  const far = CENTRELINE[(lookaheadIndex + 14) % CENTRELINE.length];
  const farAngle = Math.atan2(far.y - car.y, far.x - car.x);
  let farDiff = farAngle - car.angle;
  while (farDiff > Math.PI) farDiff -= Math.PI * 2;
  while (farDiff < -Math.PI) farDiff += Math.PI * 2;
  let throttle = 1;
  if (Math.abs(farDiff) > 1.15 && speed > 240) throttle = -1;
  else if (Math.abs(farDiff) > 0.75 && speed > 300) throttle = 0;
  return { throttle, steer };
}

/**
 * Advance a race object one autopilot step: move the car, count laps and
 * checkpoints exactly like the live game does, and record ghost samples.
 * The race object is the one main.js builds (see createRace there).
 */
export function autopilotStep(race, world) {
  const nearest = nearestOnTrack(race.car.x, race.car.y);
  const speed = Math.hypot(race.car.velocityX, race.car.velocityY);
  // Lookahead grows with speed: close through the hairpin, far down a straight.
  const lookaheadSamples = Math.round(12 + speed / 45);
  const lookahead = (nearest.index + lookaheadSamples) % CENTRELINE.length;
  const input = autopilotDrive(race.car, lookahead);
  const events = stepCar(race.car, input, STEP);
  world.onCarStep(race, events, STEP);
  return events;
}

/**
 * Set a fresh race to the named scene and return the screen to draw and the
 * HUD numbers for it. `world` is the live-game helper from main.js that owns
 * lap counting, particles and the ghost; staging reuses it so the shots can
 * never drift from the real rules.
 */
export function stageShot(name, race, world) {
  world.resetRace(race);
  if (name !== 'race' && name !== 'finish') {
    // Title: let the car idle on the start line for a few seconds so the
    // embers drift and the dust settles, then show the title screen.
    for (let i = 0; i < TITLE_SECONDS / STEP; i += 1) world.idleStep(race, STEP);
    return { screen: SCREEN_TITLE, countdownText: '' };
  }
  world.beginRace(race);
  const limit = name === 'finish' ? FINISH_MAX_SECONDS : RACE_SECONDS;
  for (let i = 0; i < limit / STEP; i += 1) {
    autopilotStep(race, world);
    if (race.finished) break;
  }
  if (race.finished) return { screen: SCREEN_FINISH, countdownText: '' };
  return { screen: SCREEN_RACE, countdownText: '' };
}

export { TOTAL_LAPS };
