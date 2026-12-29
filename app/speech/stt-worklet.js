/* SPEECH TO TEXT (M TECH Lyrics program): takes the microphone sound and hands it to the speech recogniser
   as 16 kHz mono in blocks of 0.1 s. It also reports the level, for the meter in the speech panel. */
class MtSttTap extends AudioWorkletProcessor {
  constructor() {
    super();
    const rate = sampleRate; // the controller opens its sound at 48 kHz
    let factor = Math.max(1, Math.round(rate / 16000));
    if (Math.abs(rate / factor - 16000) > 1) factor = 1; // other rates go as they are; the recogniser converts them
    this.factor = factor;
    this.outRate = rate / factor;
    this.block = Math.round(this.outRate * 0.1);
    this.out = new Float32Array(this.block);
    this.n = 0;
    this.sumSq = 0;
    this.peak = 0;
    this.phase = 0;
    this.taps = factor > 1 ? MtSttTap.lowpass(factor) : null;
    this.hist = this.taps ? new Float32Array(this.taps.length) : null;
    this.hpos = 0;
    this.stopped = false;
    this.port.onmessage = (e) => { if (e.data === 'stop') this.stopped = true; };
  }

  /** Low-pass filter (windowed sinc) that removes what cannot be kept at the lower rate. Symmetric, so its order does not matter. */
  static lowpass(factor) {
    const L = 31;
    const M = (L - 1) / 2;
    const fc = (0.5 / factor) * 0.9;
    const h = new Float32Array(L);
    let sum = 0;
    for (let n = 0; n < L; n++) {
      const x = n - M;
      const sinc = x === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * x) / (Math.PI * x);
      const w = 0.54 - 0.46 * Math.cos((2 * Math.PI * n) / (L - 1));
      h[n] = sinc * w;
      sum += h[n];
    }
    for (let n = 0; n < L; n++) h[n] /= sum;
    return h;
  }

  process(inputs) {
    if (this.stopped) return false;
    const ch = inputs[0];
    if (!ch || !ch.length) return true;
    const a = ch[0];
    const b = ch.length > 1 ? ch[1] : null;
    for (let i = 0; i < a.length; i++) {
      const x = b ? (a[i] + b[i]) * 0.5 : a[i];
      if (!this.taps) { this.push(x); continue; }
      const h = this.hist;
      h[this.hpos] = x;
      this.hpos = this.hpos + 1 === h.length ? 0 : this.hpos + 1;
      if (++this.phase < this.factor) continue;
      this.phase = 0;
      const t = this.taps;
      let acc = 0;
      let p = this.hpos;
      for (let k = 0; k < t.length; k++) {
        acc += t[k] * h[p];
        p = p + 1 === h.length ? 0 : p + 1;
      }
      this.push(acc);
    }
    return true;
  }

  push(v) {
    this.out[this.n++] = v;
    const av = v < 0 ? -v : v;
    if (av > this.peak) this.peak = av;
    this.sumSq += v * v;
    if (this.n < this.block) return;
    const rms = Math.sqrt(this.sumSq / this.block);
    this.port.postMessage({ pcm: this.out, rate: this.outRate, rms, peak: this.peak }, [this.out.buffer]);
    this.out = new Float32Array(this.block);
    this.n = 0;
    this.sumSq = 0;
    this.peak = 0;
  }
}

registerProcessor('mt-stt-tap', MtSttTap);
