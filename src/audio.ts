export interface AudioSettings {
  muted: boolean;
  volume: number;
}

export class FacilityAudio {
  private context: AudioContext | undefined;
  private masterGain: GainNode | undefined;
  private settings: AudioSettings;

  constructor(settings: AudioSettings) {
    this.settings = { ...settings };
  }

  start(): void {
    if (!this.context) {
      const AudioContextConstructor = window.AudioContext;
      if (!AudioContextConstructor) {
        console.warn('Web Audio is unavailable; facility ambience is disabled.');
        return;
      }

      try {
        this.context = new AudioContextConstructor();
        this.masterGain = this.context.createGain();
        this.masterGain.gain.value = 0;
        this.masterGain.connect(this.context.destination);
        this.addDrone(48, 'sine', 0.52);
        this.addDrone(51.5, 'sine', 0.24);
        this.addDrone(120, 'triangle', 0.06);
      } catch (error) {
        console.error('Unable to initialize facility ambience.', error);
        this.context = undefined;
        this.masterGain = undefined;
        return;
      }
    }

    if (this.context.state === 'suspended') {
      void this.context.resume().catch((error: unknown) => {
        console.error('Unable to resume facility ambience.', error);
      });
    }
    this.applySettings();
  }

  setSettings(settings: AudioSettings): void {
    this.settings = { ...settings };
    this.applySettings();
  }

  play(frequency = 520, duration = 0.09): void {
    if (!this.context || !this.masterGain || this.settings.muted) return;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    const now = this.context.currentTime;
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(80, frequency * 0.62), now + duration);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(gain);
    gain.connect(this.masterGain);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }

  private addDrone(frequency: number, type: OscillatorType, level: number): void {
    if (!this.context || !this.masterGain) return;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.value = level;
    oscillator.connect(gain);
    gain.connect(this.masterGain);
    oscillator.start();
  }

  private applySettings(): void {
    if (!this.context || !this.masterGain) return;
    const volume = this.settings.muted ? 0 : Math.min(1, Math.max(0, this.settings.volume));
    this.masterGain.gain.setTargetAtTime(volume * 0.035, this.context.currentTime, 0.15);
  }
}
