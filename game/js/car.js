// Car physics for Ember Ridge Rally: a simple arcade bicycle model with a
// velocity vector that lags the heading, so the car drifts, and a grip model
// that falls off with speed and on dirt. The same step function drives the
// player, the ghost replay and the screenshot autopilot.

import {
  BARRIER_MARGIN,
  TRACK_HALF_WIDTH,
  boostPadAt,
  isOnShortcut,
  isOnTrack,
  nearestOnTrack,
} from './track.js';

export const CAR_LENGTH = 46;
export const CAR_WIDTH = 24;

// Tuning: top speed in world pixels per second, accel, and grip.
const TOP_SPEED = 460;
const BOOST_SPEED = 640;
const ACCELERATION = 320;
const BRAKE_FORCE = 620;
const REVERSE_SPEED = 170;
const DRAG = 0.55;
const DIRT_DRAG = 2.1;
const STEER_RATE = 2.6;
const GRIP_ROAD = 8.5;
const GRIP_DIRT = 4.2;

/** A fresh car sitting on the start line, pointing down the main straight. */
export function createCar(start) {
  return {
    x: start.x,
    y: start.y,
    angle: start.angle,
    speed: 0,
    velocityX: 0,
    velocityY: 0,
    drift: 0,
    offTrack: false,
    onBoost: false,
    boostTimer: 0,
    hitBarrier: false,
  };
}

/**
 * Advance the car one step. `input` is { throttle: -1..1, steer: -1..1 }.
 * Returns an events object the game uses for sound, particles and shake.
 */
export function stepCar(car, input, dt) {
  const events = { barrierHit: false, boostStart: false, skidding: false };
  const onTrack = isOnTrack(car.x, car.y);
  const onShortcut = !onTrack && isOnShortcut(car.x, car.y);
  car.offTrack = !onTrack && !onShortcut;
  const surface = car.offTrack ? 'dirt' : 'road';

  // Throttle and braking along the car's heading.
  const forwardX = Math.cos(car.angle);
  const forwardY = Math.sin(car.angle);
  const forwardSpeed = car.velocityX * forwardX + car.velocityY * forwardY;
  if (input.throttle > 0) {
    car.speed = Math.min(car.boostTimer > 0 ? BOOST_SPEED : TOP_SPEED, car.speed + ACCELERATION * input.throttle * dt);
  } else if (input.throttle < 0) {
    if (forwardSpeed > 12) car.speed = Math.max(0, car.speed - BRAKE_FORCE * dt);
    else car.speed = Math.max(-REVERSE_SPEED, car.speed - ACCELERATION * 0.6 * dt);
  }

  // Steering bites less the faster the car goes, and less again on dirt.
  const steerAuthority = Math.min(1, Math.abs(forwardSpeed) / 140) * (surface === 'dirt' ? 0.62 : 1);
  const steer = input.steer * STEER_RATE * steerAuthority * (forwardSpeed >= 0 ? 1 : -1);
  car.angle += steer * dt * (car.speed >= 0 ? 1 : -1) * (1 - Math.min(0.45, Math.abs(car.speed) / 1600));

  // Drag: gentle on the road, heavy on the dirt, so the shortcut costs speed.
  const drag = surface === 'dirt' ? DIRT_DRAG : DRAG;
  car.speed -= car.speed * drag * dt;
  if (car.speed < 0.5 && car.speed > -0.5 && input.throttle === 0) car.speed = 0;

  // Velocity follows the heading through grip: high grip snaps the velocity
  // to the heading, low grip lets the tail hang out and the car drift.
  const grip = (surface === 'dirt' ? GRIP_DIRT : GRIP_ROAD) * dt;
  const targetVelocityX = forwardX * car.speed;
  const targetVelocityY = forwardY * car.speed;
  car.velocityX += (targetVelocityX - car.velocityX) * Math.min(1, grip);
  car.velocityY += (targetVelocityY - car.velocityY) * Math.min(1, grip);

  car.x += car.velocityX * dt;
  car.y += car.velocityY * dt;

  // Drift is the angle between where the car points and where it travels.
  const travelSpeed = Math.hypot(car.velocityX, car.velocityY);
  if (travelSpeed > 60) {
    const travelAngle = Math.atan2(car.velocityY, car.velocityX);
    let diff = travelAngle - car.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    car.drift = diff;
  } else {
    car.drift = 0;
  }
  events.skidding = Math.abs(car.drift) > 0.24 && travelSpeed > 220;

  // Boost pads: a short burst past the normal top speed, with a flash.
  const pad = boostPadAt(car.x, car.y);
  if (pad && car.boostTimer <= 0 && forwardSpeed > 40) {
    car.boostTimer = 0.9;
    car.speed = Math.max(car.speed, 500);
    events.boostStart = true;
  }
  if (car.boostTimer > 0) {
    car.boostTimer -= dt;
    car.onBoost = true;
    car.speed = Math.min(BOOST_SPEED, car.speed + 420 * dt);
  } else {
    car.onBoost = false;
  }

  // Barriers: past the track edge plus a margin the car bounces off the wall
  // instead of stopping dead or resetting, so a mistake costs speed, not the race.
  const nearest = nearestOnTrack(car.x, car.y);
  const limit = TRACK_HALF_WIDTH + BARRIER_MARGIN;
  if (nearest.lateral > limit) {
    const nx = (car.x - nearest.x) / nearest.lateral;
    const ny = (car.y - nearest.y) / nearest.lateral;
    const intoWall = car.velocityX * nx + car.velocityY * ny;
    if (intoWall > 0) {
      car.velocityX -= 1.7 * intoWall * nx;
      car.velocityY -= 1.7 * intoWall * ny;
      car.speed *= 0.55;
      events.barrierHit = true;
      car.hitBarrier = true;
    }
    car.x = nearest.x + nx * limit;
    car.y = nearest.y + ny * limit;
  } else {
    car.hitBarrier = false;
  }

  return events;
}

/** Speed in km/h for the HUD: world pixels per second scaled to feel real. */
export function speedKmh(car) {
  return Math.round(Math.hypot(car.velocityX, car.velocityY) * 0.42);
}

/**
 * A ghost lap: positions sampled every step of the best lap, replayed by
 * index so the ghost car drives exactly the line the player drove.
 */
export function createGhostRecorder() {
  return { samples: [], recording: false };
}

export function ghostStartRecording(recorder) {
  recorder.samples = [];
  recorder.recording = true;
}

export function ghostRecordStep(recorder, car) {
  if (recorder.recording) recorder.samples.push({ x: car.x, y: car.y, angle: car.angle });
}

export function ghostStopRecording(recorder) {
  recorder.recording = false;
  return recorder.samples;
}

/** Ghost position at a given race time, from a recorded lap's samples. */
export function ghostPositionAt(samples, stepIndex) {
  if (!samples || samples.length === 0) return null;
  const clamped = Math.max(0, Math.min(samples.length - 1, stepIndex));
  return samples[clamped];
}
