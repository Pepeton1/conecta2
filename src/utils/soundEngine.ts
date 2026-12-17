class SoundEngine {
  private ctx: AudioContext | null = null;
  private countdownAudio: HTMLAudioElement | null = null;
  private timesupAudio: HTMLAudioElement | null = null;
  private muted = false;
  private unlocked = false;

  public initAudio(): void {
    if (typeof window === 'undefined') return;
    if (!this.countdownAudio) {
      this.countdownAudio = new Audio('/sounds/countdown.mp3');
      this.countdownAudio.preload = 'auto';
    }
    if (!this.timesupAudio) {
      this.timesupAudio = new Audio('/sounds/timesup.mp3');
      this.timesupAudio.preload = 'auto';
    }
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    this.initAudio();
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.unlocked && this.countdownAudio && this.timesupAudio) {
      this.unlocked = true;
      // Silent prime on user gesture so iOS/Safari permits later programmatic playback
      this.countdownAudio.muted = true;
      this.countdownAudio
        .play()
        .then(() => {
          this.countdownAudio?.pause();
          if (this.countdownAudio) {
            this.countdownAudio.currentTime = 0;
            this.countdownAudio.muted = this.muted;
          }
        })
        .catch(() => {});
    }
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.countdownAudio) this.countdownAudio.muted = mute;
    if (this.timesupAudio) this.timesupAudio.muted = mute;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    gainVal = 0.14,
    delaySec = 0
  ): void {
    if (this.muted || !this.ctx) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    const start = this.ctx.currentTime + delaySec;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainVal, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  }

  public playPlayerJoin(): void {
    this.playTone(523.25, 0.12, 'triangle', 0.12, 0);
    this.playTone(659.25, 0.16, 'triangle', 0.12, 0.08);
  }

  public playTurnIntro(): void {
    this.playTone(392, 0.14, 'sine', 0.1, 0);
    this.playTone(523.25, 0.18, 'sine', 0.12, 0.1);
  }

  public playLockIn(): void {
    this.playTone(440, 0.09, 'triangle', 0.14, 0);
    this.playTone(587.33, 0.14, 'triangle', 0.12, 0.06);
  }

  public playRevealFlip(): void {
    this.playTone(330, 0.1, 'sine', 0.1, 0);
    this.playTone(494, 0.15, 'sine', 0.12, 0.08);
  }

  public playCorrect(): void {
    this.playTone(523.25, 0.14, 'triangle', 0.15, 0);
    this.playTone(659.25, 0.14, 'triangle', 0.15, 0.09);
    this.playTone(783.99, 0.28, 'triangle', 0.16, 0.18);
  }

  public playIncorrect(): void {
    this.playTone(280, 0.18, 'sawtooth', 0.08, 0);
    this.playTone(210, 0.32, 'sawtooth', 0.08, 0.14);
  }

  public playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.playTone(n, 0.26, 'triangle', 0.15, i * 0.11);
    });
  }

  public playCountdown(): void {
    if (this.muted) return;
    this.initAudio();
    if (this.countdownAudio) {
      this.countdownAudio.currentTime = 0;
      this.countdownAudio.play().catch(() => {
        this.playTone(880, 0.06, 'sine', 0.1, 0);
      });
    }
  }

  public stopCountdown(): void {
    if (this.countdownAudio && !this.countdownAudio.paused) {
      this.countdownAudio.pause();
      this.countdownAudio.currentTime = 0;
    }
  }

  public playTimesUp(): void {
    this.stopCountdown();
    if (this.muted) return;
    this.initAudio();
    if (this.timesupAudio) {
      this.timesupAudio.currentTime = 0;
      this.timesupAudio.play().catch(() => {
        this.playTone(440, 0.35, 'square', 0.1, 0);
      });
    }
  }
}

export const soundEngine = new SoundEngine();
