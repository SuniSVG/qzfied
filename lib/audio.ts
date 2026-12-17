import type { MusicMood, RoomStatus } from './types';

class QuizAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private loopTimer: ReturnType<typeof setInterval> | null = null;
  private customAudioEl: HTMLAudioElement | null = null;
  private customAudioUrl: string | null = null;
  private muted = false;
  private activePhase: RoomStatus | null = null;
  private activeMood: MusicMood = 'energetic';
  private step = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.65;
      this.masterGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.22;
      this.musicGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.55;
      this.sfxGain.connect(this.masterGain);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock() {
    this.ensureContext();
  }

  public setMuted(mute: boolean) {
    this.muted = mute;
    const ctx = this.ctx;
    if (ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.65, ctx.currentTime, 0.08);
    }
    if (this.customAudioEl) {
      this.customAudioEl.muted = mute;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setCustomMp3(file: File | null) {
    if (this.customAudioEl) {
      this.customAudioEl.pause();
      this.customAudioEl = null;
    }
    if (this.customAudioUrl) {
      URL.revokeObjectURL(this.customAudioUrl);
      this.customAudioUrl = null;
    }
    if (!file) return;

    this.customAudioUrl = URL.createObjectURL(file);
    this.customAudioEl = new Audio(this.customAudioUrl);
    this.customAudioEl.loop = true;
    this.customAudioEl.volume = 0.35;
    this.customAudioEl.muted = this.muted;
    this.customAudioEl.play().catch(() => {});
  }

  public syncPhaseMusic(phase: RoomStatus, mood: MusicMood) {
    if (this.activePhase === phase && this.activeMood === mood && this.loopTimer) return;
    this.activePhase = phase;
    this.activeMood = mood;

    if (this.customAudioEl) {
      if (phase === 'ENDED') {
        this.customAudioEl.pause();
      } else if (this.customAudioEl.paused && !this.muted) {
        this.customAudioEl.play().catch(() => {});
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain) return;

    // Crossfade transition
    const now = ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setValueAtTime(this.musicGain.gain.value, now);
    this.musicGain.gain.linearRampToValueAtTime(0.01, now + 0.35);
    this.musicGain.gain.linearRampToValueAtTime(phase === 'LOBBY' ? 0.18 : 0.24, now + 1.1);

    if (this.loopTimer) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }

    this.step = 0;

    const scales: Record<MusicMood, number[]> = {
      energetic: [261.63, 329.63, 392.0, 440.0, 523.25, 392.0, 329.63, 293.66],
      focused: [220.0, 261.63, 329.63, 392.0, 329.63, 261.63, 246.94, 220.0],
      chill: [196.0, 246.94, 293.66, 369.99, 293.66, 246.94, 220.0, 196.0],
      dramatic: [146.83, 174.61, 220.0, 207.65, 174.61, 146.83, 130.81, 146.83],
    };

    const tempoMs =
      phase === 'QUESTION'
        ? mood === 'dramatic'
          ? 340
          : 380
        : phase === 'LOBBY'
        ? 460
        : phase === 'ENDED'
        ? 420
        : 550;

    const notes = scales[mood] || scales.energetic;

    this.loopTimer = setInterval(() => {
      if (this.muted || !this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
      if (this.activePhase === 'REVEAL') return;

      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const noteGain = this.ctx.createGain();
      const freq = notes[this.step % notes.length];

      osc.type = this.activePhase === 'QUESTION' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);

      noteGain.gain.setValueAtTime(0.001, t);
      noteGain.gain.exponentialRampToValueAtTime(0.28, t + 0.03);
      noteGain.gain.exponentialRampToValueAtTime(0.001, t + tempoMs / 1000 * 0.85);

      osc.connect(noteGain);
      noteGain.connect(this.musicGain);

      osc.start(t);
      osc.stop(t + tempoMs / 1000);
      this.step += 1;
    }, tempoMs);
  }

  public stopMusic() {
    if (this.loopTimer) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
    if (this.customAudioEl) {
      this.customAudioEl.pause();
    }
    this.activePhase = null;
  }

  public playDing() {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const t = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + idx * 0.06);
      g.gain.setValueAtTime(0.001, t + idx * 0.06);
      g.gain.exponentialRampToValueAtTime(0.45, t + idx * 0.06 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.06 + 0.35);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t + idx * 0.06);
      osc.stop(t + idx * 0.06 + 0.38);
    });
  }

  public playBuzz() {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(175, t);
    osc.frequency.linearRampToValueAtTime(125, t + 0.25);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  public playTick(urgent = false) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(urgent ? 880 : 620, t);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(urgent ? 0.35 : 0.18, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  public playJoinPop() {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, t);
    osc.frequency.exponentialRampToValueAtTime(660, t + 0.08);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  public playFanfare() {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const t = ctx.currentTime;
    const notes = [
      { f: 392.0, at: 0, d: 0.14 },
      { f: 523.25, at: 0.14, d: 0.14 },
      { f: 659.25, at: 0.28, d: 0.14 },
      { f: 783.99, at: 0.44, d: 0.45 },
    ];
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.f, t + n.at);
      g.gain.setValueAtTime(0.001, t + n.at);
      g.gain.exponentialRampToValueAtTime(0.42, t + n.at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + n.at + n.d);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t + n.at);
      osc.stop(t + n.at + n.d + 0.03);
    }
  }
}

export const quizAudio = new QuizAudioEngine();
