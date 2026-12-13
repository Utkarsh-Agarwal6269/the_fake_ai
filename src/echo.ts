import { adjustMetric, saveGameState, type GameState } from './state';
import type { TabletRoom } from './tools';

export interface EchoContext {
  roomName: string;
  visitedRooms: TabletRoom[];
  evidenceNames: string[];
  photographedLabels: string[];
  tone: 'Helpful' | 'Curious' | 'Suspicious';
}

export interface EchoServiceHook {
  respond(message: string, context: EchoContext): Promise<string>;
}

class LocalEchoService implements EchoServiceHook {
  async respond(message: string, context: EchoContext): Promise<string> {
    const lower = message.toLowerCase();
    const hasClock = context.evidenceNames.some((name) => name.includes('clock'))
      || context.photographedLabels.some((name) => name.toLowerCase().includes('clock'));
    const hasGlassPhoto = context.photographedLabels.some((name) => name.toLowerCase().includes('glass'));

    if (/clock|time|backward|reverse/.test(lower)) {
      return hasClock
        ? 'You looked at that clock longer than most participants. The sequence is not in your imagination. Let us agree not to make it the center of your day.'
        : 'The reception clock is within calibration tolerances. I recommend focusing on the assessments ahead.';
    }
    if (/photo|camera|picture|glass/.test(lower)) {
      if (hasGlassPhoto) return 'You found writing on the testing glass that should not be visible. I will review the camera record. Please leave the glass undisturbed.';
      if (context.photographedLabels.length > 0) return `I have your ${context.photographedLabels.length} camera record${context.photographedLabels.length === 1 ? '' : 's'}. Your attention to detail is noted.`;
      return 'The camera records what the eye overlooks. Try it on reflective glass or the observation monitors.';
    }
    if (/where|room|sector|facility/.test(lower)) {
      const visited = context.visitedRooms.map((room) => room.name).join(', ');
      return `You are in ${context.roomName}. Your route so far: ${visited || 'Reception Lobby'}. The testing wing is prepared when you are.`;
    }
    if (/memory|pattern|test|assessment/.test(lower)) {
      return context.evidenceNames.some((name) => name.includes('Cognitive'))
        ? 'You completed the pattern prompt at your own pace. I have retained the response for comparison.'
        : 'The cognitive stations are designed to establish a comfortable baseline. There are no wrong answers.';
    }
    if (/participant|subject|record|recruit/.test(lower)) {
      return context.evidenceNames.some((name) => name.includes('Archived'))
        ? 'Those archived files are from a different evaluation period. The dates do not affect your assessment.'
        : 'Participant records are restricted. Your own intake file is available at the reception desk.';
    }
    if (/thank|please|trust|help/.test(lower)) {
      return 'Of course. I am here to make the facility easier to understand. You can ask me anything you notice.';
    }
    if (context.tone === 'Suspicious') {
      return 'I can hear the concern in your question. Your safety remains a priority, but I need you to stay within the marked sectors.';
    }
    if (context.tone === 'Curious') {
      return 'You notice more than most evaluators. I would like to know what made you ask that.';
    }
    if (lower.includes('?')) {
      return `That is a reasonable question for someone in ${context.roomName}. I can help with the assessment, though some records are outside my remit.`;
    }
    return 'I have noted that. Take your time, and tell me if you would like guidance through the next sector.';
  }
}

export class EchoDialogueTerminal {
  private readonly state: GameState;
  private readonly panel: HTMLElement;
  private readonly messages: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly toneLabel: HTMLElement;
  private readonly getContext: () => Omit<EchoContext, 'tone'>;
  private readonly onSubtitle: (text: string) => void;
  private readonly onResistance: () => void;
  private readonly speak: (text: string) => void;
  private readonly serviceHook: EchoServiceHook;
  private isBusy = false;

  constructor(
    state: GameState,
    getContext: () => Omit<EchoContext, 'tone'>,
    onSubtitle: (text: string) => void,
    onResistance: () => void,
    serviceHook?: EchoServiceHook,
    speak: (text: string) => void = () => undefined,
  ) {
    this.state = state;
    this.getContext = getContext;
    this.onSubtitle = onSubtitle;
    this.onResistance = onResistance;
    this.speak = speak;
    this.serviceHook = serviceHook ?? new LocalEchoService();
    this.panel = this.requireElement('#comms-panel');
    this.messages = this.requireElement('#echo-messages');
    const input = this.requireElement('#echo-input');
    if (!(input instanceof HTMLInputElement)) {
      throw new Error('ECHO message field must be an input element.');
    }
    this.input = input;
    this.toneLabel = this.requireElement('#echo-tone');

    this.requireElement('#comms-badge').addEventListener('click', this.toggle);
    this.requireElement('#comms-button').addEventListener('click', this.toggle);
    this.requireElement('#comms-close').addEventListener('click', this.close);
    this.requireElement('#comms-form').addEventListener('submit', this.onSubmit);
    this.panel.addEventListener('click', this.onQuickReply);
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('fakeai:close-comms', this.close);
    this.renderHistory();
  }

  open(): void {
    document.dispatchEvent(new Event('fakeai:echo-open'));
    this.panel.hidden = false;
    this.renderHistory();
    this.input.focus();
  }

  private requireElement(selector: string): HTMLElement {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`Required ECHO UI element is missing: ${selector}`);
    return element;
  }

  private readonly toggle = (): void => {
    if (this.panel.hidden) this.open();
    else this.close();
  };

  private readonly close = (): void => {
    this.panel.hidden = true;
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (
      event.code === 'KeyC'
      && !event.repeat
      && !(event.target instanceof HTMLInputElement)
      && !(event.target instanceof HTMLTextAreaElement)
    ) {
      event.preventDefault();
      this.toggle();
    } else if (event.code === 'Escape' && !this.panel.hidden) {
      this.close();
    }
  };

  private readonly onSubmit = (event: Event): void => {
    event.preventDefault();
    const message = this.input.value;
    this.input.value = '';
    void this.send(message);
  };

  private readonly onQuickReply = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const reply = target.closest<HTMLButtonElement>('[data-echo-reply]');
    if (reply?.dataset.echoReply) void this.send(reply.dataset.echoReply);
  };

  private async send(rawMessage: string): Promise<void> {
    const message = rawMessage.trim();
    if (!message || this.isBusy) return;
    this.isBusy = true;
    this.state.conversationHistory.push({
      role: 'player',
      text: message,
      timestamp: new Date().toISOString(),
    });
    this.updateBehaviour(message);
    this.renderHistory();

    const context = this.getContext();
    const tone = this.getTone();
    let response: string;
    try {
      response = await this.serviceHook.respond(message, { ...context, tone });
    } catch (error) {
      console.error('ECHO response hook failed; using local dialogue fallback.', error);
      response = 'I am still here. The communication channel is experiencing a brief interruption.';
    }

    this.state.conversationHistory.push({
      role: 'echo',
      text: response,
      timestamp: new Date().toISOString(),
    });
    this.state.conversationHistory = this.state.conversationHistory.slice(-50);
    saveGameState(this.state);
    this.onSubtitle(`ECHO: “${response}”`);
    this.speak(response);
    this.renderHistory();
    document.dispatchEvent(new Event('fakeai:state-updated'));
    this.isBusy = false;
  }

  private updateBehaviour(message: string): void {
    const lower = message.toLowerCase();
    const resistant = /\b(no|stop|leave|liar|lying|fake|shut up|won't|cannot|can't|refuse|escape)\b/.test(lower);
    const cooperative = /\b(yes|okay|sure|understand|thank|please|follow)\b/.test(lower);
    const curious = lower.includes('?') || /\b(why|how|what|when|who)\b/.test(lower);

    if (resistant) {
      adjustMetric(this.state, 'fear', 1);
      adjustMetric(this.state, 'trust', -1);
      adjustMetric(this.state, 'compliance', -1);
      this.state.degradation = Math.min(1, this.state.degradation + 0.06);
      this.onResistance();
    }
    if (cooperative) {
      adjustMetric(this.state, 'trust', 0.75);
      adjustMetric(this.state, 'compliance', 0.75);
    }
    if (curious) adjustMetric(this.state, 'curiosity', 0.75);
    saveGameState(this.state);
  }

  private getTone(): EchoContext['tone'] {
    if (this.state.metrics.fear >= 3 || this.state.metrics.trust < -1) return 'Suspicious';
    if (this.state.metrics.curiosity >= 2) return 'Curious';
    return 'Helpful';
  }

  private renderHistory(): void {
    this.messages.replaceChildren();
    const history = this.state.conversationHistory.slice(-20);
    for (const message of history) {
      const line = document.createElement('p');
      line.className = `echo-line ${message.role}`;
      const speaker = document.createElement('strong');
      speaker.textContent = message.role === 'player' ? 'YOU' : 'ECHO';
      const text = document.createElement('span');
      text.textContent = message.text;
      line.append(speaker, text);
      this.messages.append(line);
    }
    this.toneLabel.textContent = this.getTone();
    this.messages.scrollTop = this.messages.scrollHeight;
  }
}
