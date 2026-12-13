export class EchoVoice {
  private readonly synthesis: SpeechSynthesis | undefined;
  private voice: SpeechSynthesisVoice | undefined;

  constructor() {
    this.synthesis = 'speechSynthesis' in window ? window.speechSynthesis : undefined;
    this.synthesis?.addEventListener('voiceschanged', this.selectVoice);
    this.selectVoice();
  }

  speak(text: string): void {
    if (!this.synthesis || !text.trim()) return;
    this.synthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.96;
    utterance.pitch = 0.92;
    if (this.voice) utterance.voice = this.voice;
    this.synthesis.speak(utterance);
  }

  private readonly selectVoice = (): void => {
    const voices = this.synthesis?.getVoices() ?? [];
    this.voice = voices.find((voice) => /^en(-|_)/i.test(voice.lang) && /natural|premium|enhanced/i.test(voice.name))
      ?? voices.find((voice) => /^en(-|_)/i.test(voice.lang));
  };
}
