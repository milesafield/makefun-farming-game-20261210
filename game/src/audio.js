// WebAudio 合成音效：全部用振荡器与噪声现场合成，不加载任何音频文件。
// Synthesised sound effects with plain WebAudio: oscillators + filtered noise, no audio files.

export function createSound() {
  let ctx = null;
  let muted = false;

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  }

  function tone(freq, dur, type = 'sine', vol = 0.12, when = 0, slideTo = null) {
    const ac = ensure();
    if (!ac || muted) return;
    const t0 = ac.currentTime + when;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noise(dur, vol = 0.1, filterFreq = 1200, when = 0) {
    const ac = ensure();
    if (!ac || muted) return;
    const t0 = ac.currentTime + when;
    const len = Math.max(1, Math.floor(ac.sampleRate * dur));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource();
    src.buffer = buf;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(ac.destination);
    src.start(t0);
  }

  return {
    get muted() { return muted; },
    toggleMute() { muted = !muted; return muted; },
    unlock() { ensure(); },
    hoe() { noise(0.12, 0.12, 500); tone(140, 0.1, 'triangle', 0.08, 0, 90); },
    plant() { tone(520, 0.09, 'sine', 0.1); tone(780, 0.12, 'sine', 0.09, 0.07); },
    water() { noise(0.45, 0.09, 2400); tone(300, 0.4, 'sine', 0.03, 0, 520); },
    harvest() { tone(660, 0.1, 'triangle', 0.11); tone(880, 0.12, 'triangle', 0.11, 0.08); tone(1320, 0.2, 'sine', 0.09, 0.16); },
    coin() { tone(988, 0.08, 'square', 0.05); tone(1319, 0.22, 'square', 0.05, 0.07); },
    error() { tone(180, 0.16, 'sawtooth', 0.06, 0, 120); },
    day() { tone(392, 0.12, 'sine', 0.09); tone(523, 0.18, 'sine', 0.09, 0.1); },
    season() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.1, i * 0.11)); },
    win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.3, 'triangle', 0.11, i * 0.13)); },
  };
}
