import * as THREE from 'three';
import { adjustMetric, saveGameState, type GameState } from './state';

export interface InteractiveTarget {
  id: string;
  object: THREE.Object3D;
  title: string;
  description: string;
  roomId: string;
  anomaly?: boolean;
  quiet?: boolean;
  trackEvidence?: boolean;
}

export class InteractionSystem {
  private readonly camera: THREE.Camera;
  private readonly app: HTMLElement;
  private readonly raycaster = new THREE.Raycaster();
  private readonly center = new THREE.Vector2(0, 0);
  private readonly targets: InteractiveTarget[];
  private readonly targetObjects: THREE.Object3D[];
  private readonly state: GameState;
  private readonly onInspect: (id: string, firstDiscovery: boolean) => void;
  private readonly prompt: HTMLElement;
  private readonly modal: HTMLElement;
  private readonly modalTitle: HTMLElement;
  private readonly modalBody: HTMLElement;
  private focusedTarget: InteractiveTarget | undefined;
  private modalOpen = false;
  private scanElapsed = 0;

  constructor(
    camera: THREE.Camera,
    app: HTMLElement,
    targets: InteractiveTarget[],
    state: GameState,
    onInspect: (id: string, firstDiscovery: boolean) => void,
  ) {
    this.camera = camera;
    this.app = app;
    this.targets = targets;
    this.targetObjects = targets.map((target) => target.object);
    this.state = state;
    this.onInspect = onInspect;
    this.prompt = this.requireElement('#interaction-prompt');
    this.modal = this.requireElement('#interaction-modal');
    this.modalTitle = this.requireElement('#interaction-title');
    this.modalBody = this.requireElement('#interaction-body');
    this.raycaster.far = 2.8;

    this.app.addEventListener('click', this.onAppClick);
    document.addEventListener('keydown', this.onKeyDown);
    this.requireElement('#interaction-close').addEventListener('click', this.close);
    this.requireElement('#interact-button').addEventListener('click', this.inspectFocused);
    this.modal.addEventListener('click', this.onModalBackdropClick);
  }

  update(delta: number): void {
    if (
      this.modalOpen
      || !this.isElementHidden('#puzzle-panel')
      || !this.isElementHidden('#elevator-panel')
    ) {
      this.prompt.hidden = true;
      return;
    }
    this.scanElapsed += delta;
    if (this.scanElapsed < 0.075) return;
    this.scanElapsed = 0;
    this.raycaster.setFromCamera(this.center, this.camera);
    const intersections = this.raycaster.intersectObjects(this.targetObjects, false);
    const hit = intersections[0];
    const nextTarget = hit
      ? this.targets.find((target) => target.object === hit.object)
      : undefined;
    if (nextTarget === this.focusedTarget) return;

    this.focusedTarget = nextTarget;
    this.prompt.hidden = !nextTarget;
    if (nextTarget) {
      this.prompt.textContent = `[E] Interact — ${nextTarget.title}`;
    }
  }

  private requireElement(selector: string): HTMLElement {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`Required interaction UI element is missing: ${selector}`);
    return element;
  }

  private isElementHidden(selector: string): boolean {
    const element = document.querySelector<HTMLElement>(selector);
    return !element || element.hidden;
  }

  private readonly onAppClick = (event: MouseEvent): void => {
    const target = event.target;
    if (target instanceof Element
      && target.closest('#tool-badges, #fps-toggle, #touch-controls, #tablet-panel, #comms-panel, #interaction-modal, #elevator-panel, #puzzle-panel')) return;
    const pointer = new THREE.Vector2(
      event.clientX / window.innerWidth * 2 - 1,
      -(event.clientY / window.innerHeight) * 2 + 1,
    );
    this.raycaster.setFromCamera(pointer, this.camera);
    const hit = this.raycaster.intersectObjects(this.targetObjects, false)[0];
    const clickedTarget = hit
      ? this.targets.find((entry) => entry.object === hit.object)
      : undefined;
    if (clickedTarget) this.inspectTarget(clickedTarget);
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.isElementHidden('#puzzle-panel') || !this.isElementHidden('#elevator-panel')) return;
    if (event.code === 'Escape' && this.modalOpen) this.close();
    else if (
      !this.modalOpen
      && event.code === 'KeyE'
      && !event.repeat
      && !(event.target instanceof HTMLInputElement)
      && !(event.target instanceof HTMLTextAreaElement)
    ) {
      this.inspectFocused();
    }
  };

  private readonly onModalBackdropClick = (event: MouseEvent): void => {
    if (event.target === this.modal) this.close();
  };

  private readonly inspectFocused = (): void => {
    if (!this.focusedTarget) return;
    this.inspectTarget(this.focusedTarget);
  };

  private inspectTarget(target: InteractiveTarget): void {
    const firstDiscovery = target.trackEvidence === false
      ? false
      : !this.state.discoveredEvidenceIds.includes(target.id);

    if (firstDiscovery && target.trackEvidence !== false) {
      this.state.discoveredEvidenceIds.push(target.id);
      this.state.inspectedEvidenceIds.push(target.id);
      if (target.anomaly && !this.state.discoveredAnomalyIds.includes(target.id)) {
        this.state.discoveredAnomalyIds.push(target.id);
      }
      adjustMetric(this.state, 'curiosity', 1);
      adjustMetric(this.state, 'compliance', 0.25);
      if (target.id === 'anomalous-clock') adjustMetric(this.state, 'fear', 1);
      if (target.id === 'echo-optical-core') adjustMetric(this.state, 'trust', 1);
      saveGameState(this.state);
    }

    this.onInspect(target.id, firstDiscovery);
    if (target.quiet) {
      this.prompt.hidden = true;
      return;
    }
    this.modalTitle.textContent = target.title;
    this.modalBody.textContent = firstDiscovery && target.id === 'anomalous-clock'
      ? `${target.description}\n\nANOMALY LOG UPDATED: First temporal inconsistency recorded.`
      : target.description;
    this.modal.hidden = false;
    this.modalOpen = true;
    this.prompt.hidden = true;
    this.requireElement('#interaction-close').focus();
  }

  private readonly close = (): void => {
    this.modal.hidden = true;
    this.modalOpen = false;
    this.update(0.1);
  };
}
