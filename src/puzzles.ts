import { saveGameState, type GameState } from './state';

type DoorId = 'door-01' | 'door-02' | 'door-03';

function isDoorId(id: string): id is DoorId {
  return id === 'door-01' || id === 'door-02' || id === 'door-03';
}

export class SecurityPuzzles {
  private readonly state: GameState;
  private readonly panel: HTMLElement;
  private readonly title: HTMLElement;
  private readonly body: HTMLElement;
  private readonly controls: HTMLElement;
  private readonly onDoorUnlocked: (id: DoorId) => void;
  private sequence: number[] = [];

  constructor(state: GameState, onDoorUnlocked: (id: DoorId) => void) {
    this.state = state;
    this.onDoorUnlocked = onDoorUnlocked;
    this.panel = this.requireElement('#puzzle-panel');
    this.title = this.requireElement('#puzzle-title');
    this.body = this.requireElement('#puzzle-body');
    this.controls = this.requireElement('#puzzle-controls');
    this.requireElement('#puzzle-close').addEventListener('click', this.close);
    this.panel.addEventListener('click', this.onPanelClick);
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('fakeai:state-updated', this.refreshDoorThree);
    for (const id of this.state.unlockedDoorIds) {
      if (isDoorId(id)) this.onDoorUnlocked(id);
    }
  }

  open(id: DoorId): void {
    this.controls.replaceChildren();
    this.panel.hidden = false;
    if (this.state.unlockedDoorIds.includes(id)) {
      this.title.textContent = `${id.toUpperCase()} // UNLOCKED`;
      this.body.textContent = 'Security clearance accepted. The door is open.';
      return;
    }

    if (id === 'door-01') this.openKeypad();
    else if (id === 'door-02') this.openSequence();
    else this.openEvidenceLock();
  }

  private openKeypad(): void {
    this.title.textContent = 'F02 TESTING WING // OBSERVATION KEYPAD';
    this.body.textContent = 'Enter the two-digit arrival hour followed by the seconds on the backwards clock.';
    const input = document.createElement('input');
    input.id = 'keypad-code';
    input.inputMode = 'numeric';
    input.maxLength = 4;
    input.placeholder = '••••';
    input.setAttribute('aria-label', 'Four-digit security code');
    const submit = this.makeButton('UNLOCK', 'keypad-submit');
    const status = document.createElement('p');
    status.id = 'puzzle-status';
    status.setAttribute('aria-live', 'polite');
    this.controls.append(input, submit, status);
    input.focus();
  }

  private openSequence(): void {
    this.title.textContent = 'F02 OBSERVATION DECK // HARMONIC SEQUENCE';
    this.body.textContent = 'Repeat the four-node harmonic sequence shown on the testing console: 2 → 4 → 1 → 3.';
    this.sequence = [];
    for (let index = 1; index <= 4; index += 1) {
      this.controls.append(this.makeButton(`NODE ${index}`, `sequence-${index}`));
    }
    const status = document.createElement('p');
    status.id = 'puzzle-status';
    status.textContent = 'Sequence: —';
    this.controls.append(status);
  }

  private openEvidenceLock(): void {
    this.title.textContent = 'B1 DATA CENTER // ECHO INTERROGATION LOCK';
    this.body.textContent = 'Log at least two anomalies or photographs, then question ECHO through the [C] comms terminal.';
    const status = document.createElement('p');
    status.id = 'puzzle-status';
    this.controls.append(status, this.makeButton('CHECK REQUIREMENTS', 'evidence-check'));
    this.updateEvidenceStatus();
  }

  private readonly onPanelClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('#puzzle-close')) this.close();
    else if (target.closest('#keypad-submit')) this.submitCode();
    else if (target.closest('#evidence-check')) this.checkEvidenceLock();
    else {
      const node = target.closest<HTMLButtonElement>('[data-sequence-node]');
      if (node?.dataset.sequenceNode) this.selectSequenceNode(Number(node.dataset.sequenceNode));
    }
  };

  private submitCode(): void {
    const input = this.requireElement('#keypad-code');
    const status = this.requireElement('#puzzle-status');
    if (!(input instanceof HTMLInputElement)) return;
    if (input.value === '0959') this.unlock('door-01');
    else {
      status.textContent = 'ACCESS DENIED — check the arrival log.';
      input.value = '';
      input.focus();
    }
  }

  private selectSequenceNode(node: number): void {
    this.sequence.push(node);
    const status = this.requireElement('#puzzle-status');
    status.textContent = `Sequence: ${this.sequence.join(' → ')}`;
    if (this.sequence.length < 4) return;
    if (this.sequence.join(',') === '2,4,1,3') this.unlock('door-02');
    else {
      status.textContent = 'HARMONIC MISMATCH — try again.';
      this.sequence = [];
    }
  }

  private checkEvidenceLock(): void {
    const evidenceCount = this.state.discoveredAnomalyIds.length + this.state.photoEvidence.length;
    const questionedEcho = this.state.conversationHistory.some((message) =>
      message.role === 'player' && (message.text.includes('?') || /\b(what|why|how|where|when|who)\b/i.test(message.text)),
    );
    if (evidenceCount >= 2 && questionedEcho) this.unlock('door-03');
    else this.updateEvidenceStatus();
  }

  private readonly refreshDoorThree = (): void => {
    if (!this.panel.hidden && this.title.textContent?.startsWith('B1 DATA CENTER')) {
      this.updateEvidenceStatus();
    }
  };

  private updateEvidenceStatus(): void {
    const status = this.requireElement('#puzzle-status');
    const evidenceCount = this.state.discoveredAnomalyIds.length + this.state.photoEvidence.length;
    const questionedEcho = this.state.conversationHistory.some((message) =>
      message.role === 'player' && (message.text.includes('?') || /\b(what|why|how|where|when|who)\b/i.test(message.text)),
    );
    status.textContent = `Evidence: ${Math.min(evidenceCount, 2)}/2 · ECHO questioned: ${questionedEcho ? 'YES' : 'NO'}`;
  }

  private unlock(id: DoorId): void {
    if (!this.state.unlockedDoorIds.includes(id)) {
      this.state.unlockedDoorIds.push(id);
      saveGameState(this.state);
      this.onDoorUnlocked(id);
    }
    this.title.textContent = `${id.toUpperCase()} // UNLOCKED`;
    this.body.textContent = 'Security clearance accepted. The door is open.';
    this.controls.replaceChildren();
  }

  private makeButton(label: string, id: string): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.id = id;
    button.textContent = label;
    if (id.startsWith('sequence-')) button.dataset.sequenceNode = id.slice('sequence-'.length);
    return button;
  }

  private readonly close = (): void => {
    this.panel.hidden = true;
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'Escape' && !this.panel.hidden) this.close();
  };

  private requireElement(selector: string): HTMLElement {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`Required security puzzle UI element is missing: ${selector}`);
    return element;
  }
}
