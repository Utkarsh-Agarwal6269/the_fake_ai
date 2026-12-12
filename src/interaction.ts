import * as THREE from 'three';
import { adjustMetric, saveGameState, type GameState } from './state';

export interface InteractiveTarget {
  id: string;
  object: THREE.Object3D;
  title: string;
  description: string;
}

export class InteractionSystem {
  private readonly camera: THREE.Camera;
  private readonly app: HTMLElement;
  private readonly raycaster = new THREE.Raycaster();
  private readonly center = new THREE.Vector2(0, 0);
  private readonly targets: InteractiveTarget[];
  private readonly targetObjects: THREE.Object3D[];
  private readonly state: GameState;
  private readonly onInspect: (id: string) => void;
  private readonly prompt: HTMLElement;
  private readonly modal: HTMLElement;
  private readonly modalTitle: HTMLElement;
  private readonly modalBody: HTMLElement;
  private focusedTarget: InteractiveTarget | undefined;
  private modalOpen = false;

  constructor(
    camera: THREE.Camera,
    app: HTMLElement,
    targets: InteractiveTarget[],
    state: GameState,
    onInspect: (id: string) => void,
  ) {
    this.camera = camera;
    this.app = app;
    this.targets = targets;
    this.targetObjects = targets.map((target) => target.object);
    this.state = state;
    this.onInspect = onInspect;
    this.prompt = this.requireElement('#interaction-prompt');
    this.modal = this.requireElement('#inspection-modal');
    this.modalTitle = this.requireElement('#inspection-title');
    this.modalBody = this.requireElement('#inspection-body');
    this.raycaster.far = 2.8;

    this.app.addEventListener('click', this.onAppClick);
    document.addEventListener('keydown', this.onKeyDown);
    this.requireElement('#inspection-close').addEventListener('click', this.close);
    this.requireElement('#inspect-button').addEventListener('click', this.inspectFocused);
    this.modal.addEventListener('click', this.onModalBackdropClick);
  }

  update(): void {
    if (this.modalOpen) return;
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
      this.prompt.textContent = `[E] Inspect — ${nextTarget.title}`;
    }
  }

  private requireElement(selector: string): HTMLElement {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`Required interaction UI element is missing: ${selector}`);
    return element;
  }

  private readonly onAppClick = (event: MouseEvent): void => {
    const target = event.target;
    if (target instanceof Element && target.closest('#hud, #touch-controls, #inspection-modal')) return;
    this.inspectFocused();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'Escape' && this.modalOpen) this.close();
    else if (!this.modalOpen && event.code === 'KeyE' && !event.repeat) this.inspectFocused();
  };

  private readonly onModalBackdropClick = (event: MouseEvent): void => {
    if (event.target === this.modal) this.close();
  };

  private readonly inspectFocused = (): void => {
    if (!this.focusedTarget) return;
    const target = this.focusedTarget;
    const firstDiscovery = !this.state.inspectedEvidenceIds.includes(target.id);

    if (firstDiscovery) {
      this.state.inspectedEvidenceIds.push(target.id);
      adjustMetric(this.state, 'curiosity', 1);
      adjustMetric(this.state, 'compliance', 0.25);
      if (target.id === 'anomalous-clock') adjustMetric(this.state, 'fear', 1);
      if (target.id === 'echo-optical-core') adjustMetric(this.state, 'trust', 1);
      saveGameState(this.state);
    }

    this.onInspect(target.id);
    this.modalTitle.textContent = target.title;
    this.modalBody.textContent = firstDiscovery && target.id === 'anomalous-clock'
      ? `${target.description}\n\nANOMALY LOG UPDATED: First temporal inconsistency recorded.`
      : target.description;
    this.modal.hidden = false;
    this.modalOpen = true;
    this.prompt.hidden = true;
    this.requireElement('#inspection-close').focus();
  };

  private readonly close = (): void => {
    this.modal.hidden = true;
    this.modalOpen = false;
    this.update();
  };
}
