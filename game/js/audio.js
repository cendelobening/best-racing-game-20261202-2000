// All sound in Ember Ridge Rally is synthesised with WebAudio: an engine
// hum whose pitch follows speed, filtered noise for skids and dirt, and a
// rising sweep for boost pads. No audio files, no network, nothing to load.

export function createAudio() {
  return {
    context: null,
    engineOscillator: null,
    engineGain: null,
    skidGain: null,
    skidSource: null,
    muted: false,
    started: false,
  };
}

/** Create the audio graph on the first user gesture (browsers require it). */
export function startAudio(audio) {
  if (audio.started) return;
  try {
    const context = new (window.AudioContext || window.webkitAudioContext)();
    audio.context = context;
    // Engine: two detuned sawtooth oscillators through a low-pass filter.
    audio.engineOscillator = context.createOscillator();
    audio.engineOscillator.type = 'sawtooth';
    audio.engineOscillator.frequency.value = 55;
    const engineFilter = context.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    audio.engineGain = context.createGain();
    audio.engineGain.gain.value = 0.0;
    audio.engineOscillator.connect(engineFilter);
    engineFilter.connect(audio.engineGain);
    audio.engineGain.connect(context.destination);
    audio.engineOscillator.start();
    // Skid: a looped noise buffer through a band-pass filter.
    const noiseLength = context.sampleRate;
    const noiseBuffer = context.createBuffer(1, noiseLength, context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < noiseLength; i += 1) data[i] = Math.random() * 2 - 1;
    audio.skidSource = context.createBufferSource();
    audio.skidSource.buffer = noiseBuffer;
    audio.skidSource.loop = true;
    const skidFilter = context.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 900;
    skidFilter.Q.value = 0.8;
    audio.skidGain = context.createGain();
    audio.skidGain.gain.value = 0.0;
    audio.skidSource.connect(skidFilter);
    skidFilter.connect(audio.skidGain);
    audio.skidGain.connect(context.destination);
    audio.skidSource.start();
    audio.started = true;
  } catch {
    // Audio is decoration: a failure here must never stop the game.
    audio.started = false;
  }
}

/** Engine pitch and skid volume follow the car's speed and drift each frame. */
export function updateAudio(audio, speedKmh, skidding, offTrack, racing) {
  if (!audio.started || !audio.context) return;
  const now = audio.context.currentTime;
  const targetEngine = audio.muted || !racing ? 0 : 0.05 + Math.min(0.11, speedKmh / 2400);
  audio.engineGain.gain.setTargetAtTime(targetEngine, now, 0.08);
  audio.engineOscillator.frequency.setTargetAtTime(52 + speedKmh * 0.85, now, 0.06);
  const targetSkid = audio.muted || !racing ? 0 : skidding ? 0.085 : offTrack && speedKmh > 40 ? 0.04 : 0;
  audio.skidGain.gain.setTargetAtTime(targetSkid, now, 0.05);
}

/** A short rising sweep when the car crosses a boost pad. */
export function playBoostSound(audio) {
  if (!audio.started || !audio.context || audio.muted) return;
  try {
    const context = audio.context;
    const oscillator = context.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(220, context.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(880, context.currentTime + 0.45);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.12, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.5);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.5);
  } catch {
    // Ignore: sound must never break the game.
  }
}

/** A dull thud when the car hits a barrier. */
export function playThudSound(audio) {
  if (!audio.started || !audio.context || audio.muted) return;
  try {
    const context = audio.context;
    const oscillator = context.createOscillator();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(110, context.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(45, context.currentTime + 0.15);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.18, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.18);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.2);
  } catch {
    // Ignore: sound must never break the game.
  }
}

/** Three short beeps and a long one for the 3-2-1-GO countdown. */
export function playCountSound(audio, isGo) {
  if (!audio.started || !audio.context || audio.muted) return;
  try {
    const context = audio.context;
    const oscillator = context.createOscillator();
    oscillator.type = 'square';
    oscillator.frequency.value = isGo ? 880 : 440;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.07, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + (isGo ? 0.5 : 0.18));
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + (isGo ? 0.5 : 0.18));
  } catch {
    // Ignore: sound must never break the game.
  }
}

export function toggleMute(audio) {
  audio.muted = !audio.muted;
  return audio.muted;
}
