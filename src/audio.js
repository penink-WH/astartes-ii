// Lightweight WebAudio synthesis: no external audio files, everything is generated
// on the first user gesture so the browser autoplay policy is respected.

export function createAudio() {
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  let ctx = null;
  let master = null;
  let ambient = null;
  let muted = false;
  let noiseBuffer = null;

  function ensure() {
    if (!AudioCtor) return null;
    if (!ctx) {
      try {
        ctx = new AudioCtor();
        master = ctx.createGain();
        master.gain.value = muted ? 0 : 0.55;
        master.connect(ctx.destination);
      } catch (err) {
        console.warn('[audio] unavailable', err);
        ctx = null;
        master = null;
      }
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function makeNoise() {
    if (noiseBuffer || !ctx) return noiseBuffer;
    const len = Math.floor(ctx.sampleRate * 1.5);
    noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      // Slightly brown-ish noise for a heavier, industrial character.
      last = (last + white * 0.08) / 1.08;
      data[i] = white * 0.65 + last * 2.2;
    }
    return noiseBuffer;
  }

  function tone({ freq = 440, type = 'sine', duration = 0.2, gain = 0.2, slideTo = null, delay = 0, attack = 0.005 }) {
    const c = ensure();
    if (!c) return;
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + duration);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  function noise({ duration = 0.15, gain = 0.2, filterFreq = 1200, q = 0.8, type = 'bandpass', delay = 0, attack = 0.004 }) {
    const c = ensure();
    if (!c) return;
    const buf = makeNoise();
    if (!buf) return;
    const t0 = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(filterFreq, t0);
    filter.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(t0);
    src.stop(t0 + duration + 0.03);
  }

  function startAmbient() {
    const c = ensure();
    if (!c || ambient) return;
    const bus = c.createGain();
    bus.gain.value = 0.0001;
    bus.connect(master);
    bus.gain.exponentialRampToValueAtTime(0.11, c.currentTime + 1.8);

    const oscA = c.createOscillator();
    oscA.type = 'sine';
    oscA.frequency.value = 41;
    const oscB = c.createOscillator();
    oscB.type = 'sawtooth';
    oscB.frequency.value = 55.5;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 110;
    lp.Q.value = 0.6;
    const gA = c.createGain();
    gA.gain.value = 0.35;
    const gB = c.createGain();
    gB.gain.value = 0.12;
    oscA.connect(gA);
    oscB.connect(gB);
    gA.connect(lp);
    gB.connect(lp);
    lp.connect(bus);

    const buf = makeNoise();
    let noiseSrc = null;
    if (buf) {
      noiseSrc = c.createBufferSource();
      noiseSrc.buffer = buf;
      noiseSrc.loop = true;
      const nf = c.createBiquadFilter();
      nf.type = 'lowpass';
      nf.frequency.value = 240;
      const ng = c.createGain();
      ng.gain.value = 0.16;
      noiseSrc.connect(nf);
      nf.connect(ng);
      ng.connect(bus);
      noiseSrc.start();
    }

    oscA.start();
    oscB.start();
    ambient = { bus, oscA, oscB, noiseSrc };
  }

  function stopAmbient() {
    if (!ambient || !ctx) return;
    const now = ctx.currentTime;
    try {
      ambient.bus.gain.cancelScheduledValues(now);
      ambient.bus.gain.setValueAtTime(ambient.bus.gain.value, now);
      ambient.bus.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
    } catch (_) {}
    const a = ambient;
    ambient = null;
    setTimeout(() => {
      try {
        a.oscA.stop();
        a.oscB.stop();
        if (a.noiseSrc) a.noiseSrc.stop();
      } catch (_) {}
    }, 700);
  }

  return {
    init() {
      ensure();
      startAmbient();
    },
    resume() {
      ensure();
    },
    setMuted(value) {
      muted = !!value;
      if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.55, ctx.currentTime, 0.05);
    },
    isMuted() {
      return muted;
    },
    shot() {
      noise({ duration: 0.16, gain: 0.34, filterFreq: 760, q: 0.7 });
      noise({ duration: 0.07, gain: 0.22, filterFreq: 2600, q: 1.4 });
      tone({ freq: 92, slideTo: 46, type: 'sine', duration: 0.19, gain: 0.32 });
    },
    reload() {
      noise({ duration: 0.035, gain: 0.16, filterFreq: 1800, q: 2, delay: 0.08 });
      noise({ duration: 0.05, gain: 0.2, filterFreq: 900, q: 1.2, delay: 0.95 });
      noise({ duration: 0.03, gain: 0.14, filterFreq: 2400, q: 2.5, delay: 1.38 });
    },
    empty() {
      noise({ duration: 0.03, gain: 0.14, filterFreq: 2600, q: 3 });
      tone({ freq: 210, type: 'square', duration: 0.03, gain: 0.05 });
    },
    hit() {
      noise({ duration: 0.035, gain: 0.12, filterFreq: 3200, q: 2.2 });
      tone({ freq: 880, slideTo: 620, type: 'triangle', duration: 0.05, gain: 0.07 });
    },
    kill() {
      noise({ duration: 0.32, gain: 0.24, filterFreq: 360, q: 0.8 });
      tone({ freq: 130, slideTo: 62, type: 'sawtooth', duration: 0.38, gain: 0.12 });
    },
    hurt() {
      tone({ freq: 70, slideTo: 38, type: 'sine', duration: 0.24, gain: 0.34 });
      noise({ duration: 0.12, gain: 0.16, filterFreq: 420, q: 0.7 });
    },
    pickup() {
      tone({ freq: 620, type: 'triangle', duration: 0.09, gain: 0.12, delay: 0 });
      tone({ freq: 880, type: 'triangle', duration: 0.12, gain: 0.12, delay: 0.08 });
    },
    wave() {
      tone({ freq: 110, type: 'sawtooth', duration: 0.9, gain: 0.12 });
      tone({ freq: 165, type: 'sawtooth', duration: 0.9, gain: 0.08, delay: 0.05 });
      tone({ freq: 220, type: 'triangle', duration: 0.7, gain: 0.06, delay: 0.1 });
    },
    bossRoar() {
      tone({ freq: 58, slideTo: 31, type: 'sawtooth', duration: 1.5, gain: 0.28 });
      tone({ freq: 86, slideTo: 44, type: 'square', duration: 1.2, gain: 0.08, delay: 0.1 });
      noise({ duration: 1.3, gain: 0.2, filterFreq: 260, q: 0.9 });
    },
    gate() {
      noise({ duration: 0.5, gain: 0.26, filterFreq: 220, q: 0.8 });
      tone({ freq: 140, slideTo: 70, type: 'sawtooth', duration: 0.7, gain: 0.12 });
      tone({ freq: 330, type: 'triangle', duration: 0.5, gain: 0.08, delay: 0.15 });
    },
    victory() {
      [220, 277.18, 329.63, 440].forEach((f, i) => {
        tone({ freq: f, type: 'triangle', duration: 0.9, gain: 0.12, delay: i * 0.16 });
      });
      tone({ freq: 110, type: 'sine', duration: 1.6, gain: 0.16, delay: 0.1 });
    },
    defeat() {
      [196, 146.83, 110, 82.41].forEach((f, i) => {
        tone({ freq: f, slideTo: f * 0.82, type: 'sawtooth', duration: 0.8, gain: 0.12, delay: i * 0.18 });
      });
      noise({ duration: 1.1, gain: 0.18, filterFreq: 180, q: 0.7, delay: 0.1 });
    },
    dispose() {
      stopAmbient();
      if (ctx) {
        ctx.close().catch(() => {});
        ctx = null;
        master = null;
        noiseBuffer = null;
      }
    }
  };
}
