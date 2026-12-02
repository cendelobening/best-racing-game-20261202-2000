// Ember Ridge Rally: game state, race rules and the main loop.
// The race is 3 laps of the Ember Ridge circuit. Lap progress is unwrapped
// distance along the centreline, so a lap only counts after the car has
// actually travelled the whole loop; the ghost replays the best lap's
// recorded positions, and the finish screen ranks the total time.

import { CENTRELINE, START_POINT, TOTAL_LAPS, TRACK_LENGTH, nearestOnTrack } from './track.js';
import {
  createCar,
  ghostPositionAt,
  ghostRecordStep,
  ghostStartRecording,
  ghostStopRecording,
  speedKmh,
  stepCar,
} from './car.js';
import {
  SCREEN_COUNTDOWN,
  SCREEN_FINISH,
  SCREEN_PAUSED,
  SCREEN_RACE,
  SCREEN_TITLE,
  cameraFollow,
  cameraScreenToWorld,
  createCamera,
  createEffects,
  pointInButton,
  renderFrame,
  screenButtons,
  updateEffects,
} from './render.js';
import { attachInput, createInput, endFrameInput, readDriveInput, wasPressed } from './input.js';
import { createAudio, playBoostSound, playCountSound, playThudSound, startAudio, toggleMute, updateAudio } from './audio.js';
import { createSeededRandom } from './random.js';
import { autopilotDrive, autopilotStep, stageShot } from './shots.js';

const STEP = 1 / 60;
const RESET_PENALTY_SECONDS = 3;
const COUNTDOWN_SECONDS = 3;

/** A fresh race: car on the start line, no laps, no ghost yet. */
export function createRace() {
  return {
    car: createCar(START_POINT),
    screen: SCREEN_TITLE,
    lap: 1,
    raceTime: 0,
    lapStartTime: 0,
    lapProgress: 0,
    lastTrackDistance: 0,
    lastTrackIndex: 0,
    bestLap: null,
    bestGhostSamples: null,
    ghostSamples: null,
    lapTimes: [],
    totalTime: null,
    finished: false,
    countdown: 0,
    countdownShown: '',
    stepIndex: 0,
    ghostDelta: null,
    message: '',
    messageTimer: 0,
  };
}

/**
 * The world helper: the shared rules behind the live game and the staged
 * screenshots. shots.js drives a race through these functions so a staged
 * frame can never drift from the real rules.
 */
export function createWorld(camera, effects, audio) {
  return {
    resetRace(race) {
      race.car = createCar(START_POINT);
      race.screen = SCREEN_TITLE;
      race.lap = 1;
      race.raceTime = 0;
      race.lapStartTime = 0;
      race.lapProgress = 0;
      race.lastTrackDistance = 0;
      race.lastTrackIndex = 0;
      race.bestLap = null;
      race.bestGhostSamples = null;
      race.ghostSamples = null;
      race.lapTimes = [];
      race.totalTime = null;
      race.finished = false;
      race.countdown = 0;
      race.stepIndex = 0;
      race.ghostDelta = null;
      race.message = '';
      race.messageTimer = 0;
      effects.skids = [];
      effects.dust = [];
      effects.flash = 0;
      camera.x = START_POINT.x;
      camera.y = START_POINT.y;
    },

    idleStep(race, dt) {
      updateEffects(effects, dt, Math.random);
      cameraFollow(camera, race.car.x, race.car.y, dt);
    },

    beginRace(race) {
      race.screen = SCREEN_RACE;
      race.countdown = 0;
      ghostStartRecording(race.ghostRecorder);
    },

    /**
     * After the car moves one step: dust and skid marks, lap progress,
     * ghost recording, the boost flash, and the lap/finish bookkeeping.
     */
    onCarStep(race, events, dt) {
      race.stepIndex += 1;
      // Race time advances here, once per step, so the staged screenshots
      // (which drive steps without the live frame loop) keep real time too.
      race.raceTime += dt;
      const car = race.car;
      if (events.skidding) {
        const rearX = car.x - Math.cos(car.angle) * 18;
        const rearY = car.y - Math.sin(car.angle) * 18;
        effects.skids.push({ x: rearX, y: rearY, angle: car.angle, alpha: 0.55 });
        if (effects.skids.length > 700) effects.skids.splice(0, effects.skids.length - 700);
        if (Math.random() < 0.5) {
          effects.dust.push({
            x: rearX, y: rearY,
            velocityX: -car.velocityX * 0.1 + (Math.random() * 2 - 1) * 24,
            velocityY: -car.velocityY * 0.1 + (Math.random() * 2 - 1) * 24,
            radius: 5 + Math.random() * 6, life: 0.9, maxLife: 1.2,
          });
        }
      }
      if (car.offTrack && Math.hypot(car.velocityX, car.velocityY) > 120 && Math.random() < 0.6) {
        effects.dust.push({
          x: car.x, y: car.y,
          velocityX: (Math.random() * 2 - 1) * 30, velocityY: (Math.random() * 2 - 1) * 30,
          radius: 6 + Math.random() * 8, life: 0.8, maxLife: 1.2,
        });
      }
      if (events.boostStart) {
        effects.flash = 1;
        playBoostSound(audio);
      }
      if (events.barrierHit) {
        camera.shake = 1;
        playThudSound(audio);
      }
      updateEffects(effects, dt, Math.random);

      // Lap progress: unwrapped distance along the centreline, clamped per
      // step so a teleport or a shortcut jump cannot skip the loop.
      const nearest = nearestOnTrack(car.x, car.y);
      let delta = nearest.distanceAlong - race.lastTrackDistance;
      const half = TRACK_LENGTH / 2;
      if (delta > half) delta -= TRACK_LENGTH;
      if (delta < -half) delta += TRACK_LENGTH;
      if (Math.abs(delta) > 60) delta = 0;
      if (delta > 0) race.lapProgress += delta;
      race.lastTrackDistance = nearest.distanceAlong;
      race.lastTrackIndex = nearest.index;

      // Ghost: record this lap's line, and work out the gap to the best lap.
      ghostRecordStep(race.ghostRecorder, car);
      if (race.bestLap !== null && race.bestGhostSamples) {
        const progressFraction = Math.min(1, race.lapProgress / TRACK_LENGTH);
        const ghostTimeAtProgress = progressFraction * race.bestLap;
        race.ghostDelta = (race.raceTime - race.lapStartTime) - ghostTimeAtProgress;
      } else {
        race.ghostDelta = null;
      }

      // A lap completes when the car has travelled the whole loop.
      if (race.lapProgress >= TRACK_LENGTH) {
        const lapTime = race.raceTime - race.lapStartTime;
        race.lapTimes.push(lapTime);
        if (race.bestLap === null || lapTime < race.bestLap) {
          race.bestLap = lapTime;
          race.bestGhostSamples = ghostStopRecording(race.ghostRecorder);
          race.message = 'NEW BEST LAP!';
          race.messageTimer = 2.5;
        }
        ghostStartRecording(race.ghostRecorder);
        race.lapProgress = 0;
        race.lapStartTime = race.raceTime;
        race.stepIndex = 0;
        race.lap += 1;
        if (race.lap > TOTAL_LAPS) {
          race.finished = true;
          race.totalTime = race.raceTime;
          race.screen = SCREEN_FINISH;
        }
      }
      if (race.messageTimer > 0) race.messageTimer -= dt;
      // The camera follows the car from inside the step, so the staged
      // screenshots (which drive steps without the live frame loop) frame
      // the car exactly like the live game does.
      cameraFollow(camera, car.x, car.y, dt);
    },
  };
}

/** Put the car back on the nearest point of the track; it costs 3 seconds. */
function resetCarToTrack(race) {
  const nearest = nearestOnTrack(race.car.x, race.car.y);
  race.car.x = nearest.x;
  race.car.y = nearest.y;
  race.car.angle = nearest.angle;
  race.car.speed = 0;
  race.car.velocityX = 0;
  race.car.velocityY = 0;
  race.raceTime += RESET_PENALTY_SECONDS;
  race.message = `RESET TO TRACK  +${RESET_PENALTY_SECONDS}s`;
  race.messageTimer = 2;
}

function ghostCarFor(race) {
  if (!race.bestGhostSamples || race.screen === SCREEN_TITLE) return null;
  return ghostPositionAt(race.bestGhostSamples, race.stepIndex);
}

function startCountdown(race, audio) {
  race.screen = SCREEN_COUNTDOWN;
  race.countdown = COUNTDOWN_SECONDS;
  race.countdownShown = '3';
  playCountSound(audio, false);
  startAudio(audio);
}

function main() {
  // Collect page errors for the headless play test to read back.
  window.__emberErrors = [];
  window.addEventListener('error', (event) => {
    window.__emberErrors.push(String(event.message || event.error || 'unknown error'));
  });
  const canvas = document.getElementById('game');
  const context = canvas.getContext('2d');
  const params = new URLSearchParams(window.location.search);
  const shotName = params.get('shot');
  const seed = Number(params.get('seed') || '1');

  const input = createInput();
  attachInput(input, canvas);
  const camera = createCamera();
  const effects = createEffects();
  const audio = createAudio();
  const race = createRace();
  race.ghostRecorder = { samples: [], recording: false };
  const world = createWorld(camera, effects, audio);

  const stateForRender = () => ({
    car: race.car,
    ghostCar: ghostCarFor(race),
    effects,
    camera,
    screen: race.screen,
    lap: race.lap,
    raceTime: race.raceTime,
    bestLap: race.bestLap,
    speed: speedKmh(race.car),
    ghostDelta: race.ghostDelta,
    countdownText: race.countdownShown,
    totalTime: race.totalTime,
    raceProgress: Math.min(1, race.lapProgress / TRACK_LENGTH),
  });

  // Exposed for the screenshot driver and for play-testing: the live state.
  window.__emberRidge = {
    race,
    get screen() { return race.screen; },
    get lap() { return race.lap; },
    get raceTime() { return race.raceTime; },
    get bestLap() { return race.bestLap; },
    get finished() { return race.finished; },
    get lapTimes() { return race.lapTimes.slice(); },
    get speed() { return speedKmh(race.car); },
  };

  function resizeCanvas() {
    canvas.width = 1280;
    canvas.height = 800;
  }
  resizeCanvas();

  // Deterministic staged screenshots: run the real rules forward, then hold
  // the frame still so the capture is exactly the staged moment.
  if (shotName) {
    const seeded = createSeededRandom(seed * 7919 + 13);
    const staged = stageShot(shotName, race, world);
    race.screen = staged.screen;
    race.countdownShown = staged.countdownText;
    updateEffects(effects, 0.5, seeded);
    renderFrame(context, stateForRender());
    return;
  }

  let lastTime = performance.now();
  let lastCountSecond = -1;

  function frame(now) {
    const dt = Math.min(1 / 30, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    // Global keys.
    if (wasPressed(input, 'KeyM')) toggleMute(audio);
    if (wasPressed(input, 'KeyP') && (race.screen === SCREEN_RACE || race.screen === SCREEN_PAUSED)) {
      race.screen = race.screen === SCREEN_PAUSED ? SCREEN_RACE : SCREEN_PAUSED;
    }

    if (race.screen === SCREEN_TITLE) {
      if (wasPressed(input, 'Enter') || wasPressed(input, 'Space')) startCountdown(race, audio);
      if (input.mouseDown) {
        const buttons = screenButtons(SCREEN_TITLE);
        if (buttons.start && pointInButton(buttons.start, input.mouseX, input.mouseY)) {
          startCountdown(race, audio);
          input.mouseDown = false;
        }
      }
      world.idleStep(race, dt);
    } else if (race.screen === SCREEN_COUNTDOWN) {
      race.countdown -= dt;
      const second = Math.ceil(race.countdown);
      if (second !== lastCountSecond) {
        lastCountSecond = second;
        if (race.countdown > 0) {
          race.countdownShown = String(second);
          playCountSound(audio, false);
        }
      }
      if (race.countdown <= 0) {
        race.countdownShown = 'GO!';
        race.screen = SCREEN_RACE;
        playCountSound(audio, true);
        race.raceTime = 0;
        race.lapStartTime = 0;
        race.stepIndex = 0;
        ghostStartRecording(race.ghostRecorder);
        lastCountSecond = -1;
      }
      cameraFollow(camera, race.car.x, race.car.y, dt);
      updateEffects(effects, dt, Math.random);
    } else if (race.screen === SCREEN_RACE) {
      // Debug autopilot (window.__emberRidgeAuto, set by the headless test
      // driver): the same steering the staged screenshots use, so a live
      // play test can complete real laps through the real input path.
      const nearest = nearestOnTrack(race.car.x, race.car.y);
      const liveSpeed = Math.hypot(race.car.velocityX, race.car.velocityY);
      const lookaheadSamples = Math.round(12 + liveSpeed / 45);
      const drive = window.__emberRidgeAuto
        ? autopilotDrive(race.car, (nearest.index + lookaheadSamples) % CENTRELINE.length)
        : readDriveInput(input, race.car, { screenToWorld: (x, y) => cameraScreenToWorld(camera, x, y) });
      // Race time advances in world.onCarStep, once per step.
      const events = stepCar(race.car, drive, dt);
      world.onCarStep(race, events, dt);
      if (wasPressed(input, 'KeyR')) resetCarToTrack(race);
      updateAudio(audio, speedKmh(race.car), events.skidding, race.car.offTrack, true);
      cameraFollow(camera, race.car.x, race.car.y, dt);
    } else if (race.screen === SCREEN_FINISH) {
      if (wasPressed(input, 'KeyR') || wasPressed(input, 'Enter') || wasPressed(input, 'Space')) {
        world.resetRace(race);
        startCountdown(race, audio);
      }
      if (input.mouseDown) {
        const buttons = screenButtons(SCREEN_FINISH);
        if (buttons.restart && pointInButton(buttons.restart, input.mouseX, input.mouseY)) {
          world.resetRace(race);
          startCountdown(race, audio);
          input.mouseDown = false;
        }
      }
      updateAudio(audio, 0, false, false, false);
      cameraFollow(camera, race.car.x, race.car.y, dt);
      updateEffects(effects, dt, Math.random);
    } else if (race.screen === SCREEN_PAUSED) {
      updateAudio(audio, 0, false, false, false);
    }

    renderFrame(context, stateForRender());
    endFrameInput(input);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

main();
