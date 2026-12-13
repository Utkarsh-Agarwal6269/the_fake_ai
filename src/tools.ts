import * as THREE from 'three';
import { saveGameState, type GameState, type PhotoEvidence } from './state';

export interface TabletRoom {
  id: string;
  name: string;
}

export interface CameraRevealTarget {
  object: THREE.Object3D;
  overlay: THREE.Object3D;
  evidenceId: string;
  label: string;
}

export interface MapPose {
  x: number;
  z: number;
  yaw: number;
  floorY: number;
}

export class InvestigationTools {
  private readonly app: HTMLElement;
  private readonly camera: THREE.Camera;
  private readonly rendererCanvas: HTMLCanvasElement;
  private readonly state: GameState;
  private readonly rooms: TabletRoom[];
  private readonly revealTargets: CameraRevealTarget[];
  private readonly getCurrentRoom: () => string;
  private readonly onAnomalyPhotographed: (id: string, firstDiscovery: boolean) => void;
  private readonly tablet: HTMLElement;
  private readonly viewfinder: HTMLElement;
  private readonly flash: HTMLElement;
  private readonly evidenceList: HTMLElement;
  private readonly mapLocation: HTMLElement;
  private readonly blueprint: SVGSVGElement;
  private readonly getMapPose: () => MapPose;
  private readonly fpsPanel: HTMLElement;
  private readonly raycaster = new THREE.Raycaster();
  private readonly center = new THREE.Vector2(0, 0);
  private cameraRaised = false;
  private lastRoom = '';
  private selectedFloor = 0;
  private mapUpdateElapsed = 0;

  constructor(
    app: HTMLElement,
    camera: THREE.Camera,
    rendererCanvas: HTMLCanvasElement,
    state: GameState,
    rooms: TabletRoom[],
    revealTargets: CameraRevealTarget[],
    getCurrentRoom: () => string,
    onAnomalyPhotographed: (id: string, firstDiscovery: boolean) => void,
    getMapPose: () => MapPose = () => ({ x: 0, z: 0, yaw: 0, floorY: 0 }),
  ) {
    this.app = app;
    this.camera = camera;
    this.rendererCanvas = rendererCanvas;
    this.state = state;
    this.rooms = rooms;
    this.revealTargets = revealTargets;
    this.getCurrentRoom = getCurrentRoom;
    this.onAnomalyPhotographed = onAnomalyPhotographed;
    this.getMapPose = getMapPose;
    this.tablet = this.requireElement('#tablet-panel');
    this.viewfinder = this.requireElement('#camera-viewfinder');
    this.flash = this.requireElement('#camera-flash');
    this.evidenceList = this.requireElement('#evidence-list');
    this.mapLocation = this.requireElement('#map-location');
    const blueprint = document.querySelector<SVGSVGElement>('#facility-blueprint');
    if (!blueprint) throw new Error('Required facility blueprint is missing.');
    this.blueprint = blueprint;
    this.fpsPanel = this.requireElement('#fps-panel');
    this.raycaster.far = 24;

    this.requireElement('#tablet-badge').addEventListener('click', this.toggleTablet);
    this.requireElement('#tablet-button').addEventListener('click', this.toggleTablet);
    this.requireElement('#camera-badge').addEventListener('click', this.toggleCamera);
    this.requireElement('#camera-button').addEventListener('click', this.onTouchCameraButton);
    this.requireElement('#tablet-close').addEventListener('click', this.closeTablet);
    this.requireElement('#fps-toggle').addEventListener('click', this.toggleFps);
    this.requireElement('#tablet-panel').addEventListener('click', this.onTabletClick);
    this.requireElement('#tablet-panel').addEventListener('click', this.onFloorMapClick);
    document.addEventListener('fakeai:echo-open', this.onEchoOpen);
    document.addEventListener('fakeai:state-updated', this.refresh);
    this.app.addEventListener('click', this.onCameraClick, true);
    document.addEventListener('keydown', this.onKeyDown);
    this.renderEvidence();
    this.renderObjectives();
  }

  update(roomId: string): void {
    if (roomId !== this.lastRoom) {
      this.lastRoom = roomId;
      const room = this.rooms.find((entry) => entry.id === roomId);
      this.mapLocation.textContent = room?.name ?? 'Unknown sector';
      const pose = this.getMapPose();
      this.selectedFloor = pose.floorY;
      this.updateFloorButtons();
      this.renderObjectives();
    }
    this.mapUpdateElapsed += 1 / 60;
    if (this.mapUpdateElapsed >= 0.1 && !this.tablet.hidden) {
      this.mapUpdateElapsed = 0;
      this.updateBlueprint();
    }
  }

  readonly refresh = (): void => {
    this.renderEvidence();
    this.renderObjectives();
  };

  private requireElement(selector: string): HTMLElement {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`Required investigation UI element is missing: ${selector}`);
    return element;
  }

  private readonly toggleTablet = (): void => {
    const opening = this.tablet.hidden;
    this.tablet.hidden = !opening;
    if (opening) {
      this.closeComms();
      this.cameraRaised = false;
      this.viewfinder.hidden = true;
      this.renderObjectives();
      this.renderEvidence();
    }
  };

  private readonly closeTablet = (): void => {
    this.tablet.hidden = true;
  };

  private readonly toggleFps = (): void => {
    this.fpsPanel.hidden = !this.fpsPanel.hidden;
  };

  private readonly onEchoOpen = (): void => {
    this.tablet.hidden = true;
    this.cameraRaised = false;
    this.viewfinder.hidden = true;
  };

  private readonly toggleCamera = (): void => {
    this.cameraRaised = !this.cameraRaised;
    this.viewfinder.hidden = !this.cameraRaised;
    const cameraBadge = this.requireElement('#camera-badge');
    cameraBadge.setAttribute('aria-pressed', String(this.cameraRaised));
    this.requireElement('#camera-button').textContent = this.cameraRaised ? 'PHOTO' : 'CAMERA';
    if (this.cameraRaised) {
      this.tablet.hidden = true;
      this.closeComms();
    }
  };

  private readonly onTouchCameraButton = (): void => {
    if (this.cameraRaised) this.capturePhoto();
    else this.toggleCamera();
  };

  private readonly onCameraClick = (event: MouseEvent): void => {
    if (!this.cameraRaised) return;
    const target = event.target;
    if (target instanceof Element
      && target.closest('#tool-badges, #fps-toggle, #tablet-panel, #comms-panel, #camera-button, #elevator-panel, #puzzle-panel')) {
      if (target.closest('#camera-button')) {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.capturePhoto();
      }
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    this.capturePhoto();
  };

  private readonly onTabletClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const tab = target.closest<HTMLButtonElement>('[data-tablet-tab]');
    if (tab) this.selectTab(tab.dataset.tabletTab ?? 'objectives');
  };

  private readonly onFloorMapClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>('[data-map-floor]');
    if (!button) return;
    const floor = Number(button.dataset.mapFloor);
    if (!Number.isFinite(floor)) return;
    this.selectedFloor = floor;
    this.updateFloorButtons();
    this.updateBlueprint();
  };

  private updateFloorButtons(): void {
    for (const button of this.tablet.querySelectorAll<HTMLButtonElement>('[data-map-floor]')) {
      const active = Number(button.dataset.mapFloor) === this.selectedFloor;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    }
  }

  private updateBlueprint(): void {
    const pose = this.getMapPose();
    const player = this.blueprint.querySelector<SVGCircleElement>('#map-player');
    const look = this.blueprint.querySelector<SVGPathElement>('#map-look');
    if (!player || !look) return;
    const x = 30 + ((pose.x + 8) / 16) * 660;
    const y = 24 + ((18 - pose.z) / 65) * 210;
    const isCurrentFloor = Math.abs(pose.floorY - this.selectedFloor) < 0.01;
    player.setAttribute('cx', String(x));
    player.setAttribute('cy', String(y));
    player.style.display = isCurrentFloor ? '' : 'none';
    look.setAttribute('transform', `translate(${x} ${y}) rotate(${-pose.yaw * 180 / Math.PI})`);
    look.style.display = isCurrentFloor ? '' : 'none';
    for (const marker of this.blueprint.querySelectorAll<SVGCircleElement>('[data-map-door]')) {
      marker.classList.toggle('unlocked', this.state.unlockedDoorIds.includes(marker.dataset.mapDoor ?? ''));
      marker.style.display = Number(marker.dataset.mapFloorDoor) === this.selectedFloor ? '' : 'none';
    }
    const floor = this.requireElement('#map-floor-name');
    floor.textContent = this.selectedFloor < 0
      ? 'B1 — SUB-LEVEL DATA CENTER'
      : this.selectedFloor > 0
        ? 'F02 — COGNITIVE TESTING & OBSERVATION MEZZANINE'
        : 'F01 — RECEPTION & CENTRAL ATRIUM';
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'Tab') {
      event.preventDefault();
      this.toggleTablet();
    } else if (
      event.code === 'KeyF'
      && !event.repeat
      && !(event.target instanceof HTMLInputElement)
      && !(event.target instanceof HTMLTextAreaElement)
    ) {
      event.preventDefault();
      this.toggleCamera();
    } else if (event.code === 'Escape') {
      if (!this.tablet.hidden) this.closeTablet();
      else if (this.cameraRaised) {
        this.cameraRaised = false;
        this.viewfinder.hidden = true;
      }
    }
  };

  private selectTab(tab: string): void {
    for (const button of this.tablet.querySelectorAll<HTMLButtonElement>('[data-tablet-tab]')) {
      const active = button.dataset.tabletTab === tab;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    }
    for (const panel of this.tablet.querySelectorAll<HTMLElement>('[data-tablet-panel]')) {
      panel.hidden = panel.dataset.tabletPanel !== tab;
    }
  }

  private renderObjectives(): void {
    const objectives = [
      {
        id: 'sector-02',
        label: 'Enter the Cognitive Testing Wing',
        done: this.state.visitedRooms.includes('sector-02'),
      },
      {
        id: 'clock',
        label: 'Record the backwards clock anomaly',
        done: this.state.discoveredEvidenceIds.includes('anomalous-clock'),
      },
      {
        id: 'photo',
        label: 'Photograph anomalous evidence',
        done: this.state.photoEvidence.some((photo) => photo.anomalyId !== undefined),
      },
      {
        id: 'sector-03',
        label: 'Reach the Observation Room',
        done: this.state.visitedRooms.includes('sector-03'),
      },
      {
        id: 'echo',
        label: 'Open a channel with ECHO',
        done: this.state.conversationHistory.some((message) => message.role === 'player'),
      },
    ];
    const list = this.requireElement('#objective-list');
    list.replaceChildren(...objectives.map((objective) => {
      const item = document.createElement('li');
      item.className = objective.done ? 'complete' : '';
      item.textContent = `${objective.done ? '✓' : '○'}  ${objective.label}`;
      return item;
    }));
  }

  private renderEvidence(): void {
    const evidenceNames: Record<string, string> = {
      'reception-security-terminal': 'Arrival log — SUBJECT #04',
      'anomalous-clock': 'Anomaly — reverse-running clock',
      'echo-optical-core': "ECHO's optical core",
      'pattern-memory-terminal': 'Cognitive test — memory sequence',
      'pattern-shape-terminal': 'Cognitive test — pattern response',
      'archived-subject-file': 'Archived participant file — dated before recruitment',
    };
    const entries: HTMLElement[] = [];
    for (const id of this.state.discoveredEvidenceIds) {
      const item = document.createElement('li');
      item.textContent = evidenceNames[id] ?? id.replaceAll('-', ' ');
      entries.push(item);
    }
    for (const photo of this.state.photoEvidence) {
      const item = document.createElement('li');
      item.className = 'photo-evidence';
      item.append(document.createTextNode(photo.label));
      if (photo.thumbnail) {
        const image = document.createElement('img');
        image.src = photo.thumbnail;
        image.alt = `Saved snapshot: ${photo.label}`;
        item.append(image);
      }
      entries.push(item);
    }
    if (entries.length === 0) {
      const empty = document.createElement('li');
      empty.textContent = 'No evidence collected yet.';
      entries.push(empty);
    }
    this.evidenceList.replaceChildren(...entries);
  }

  private capturePhoto(): void {
    this.flash.hidden = false;
    this.flash.classList.remove('flash');
    requestAnimationFrame(() => this.flash.classList.add('flash'));
    window.setTimeout(() => {
      this.flash.hidden = true;
      this.flash.classList.remove('flash');
    }, 420);

    this.raycaster.setFromCamera(this.center, this.camera);
    const intersections = this.raycaster.intersectObjects(
      this.revealTargets.map((target) => target.object),
      false,
    );
    const hit = intersections[0];
    const target = hit
      ? this.revealTargets.find((entry) => entry.object === hit.object)
      : undefined;
    const roomId = this.getCurrentRoom();
    const index = this.state.photoEvidence.length + 1;
    const id = `camera-photo-${Date.now().toString(36)}`;
    const label = target ? `Anomaly photograph — ${target.label}` : `Facility photograph ${index}`;
    const photo: PhotoEvidence = {
      id,
      label,
      roomId,
      timestamp: new Date().toISOString(),
      thumbnail: this.createThumbnail(),
      ...(target ? { anomalyId: target.evidenceId } : {}),
    };

    if (target) {
      target.overlay.visible = true;
      const newDiscovery = !this.state.discoveredEvidenceIds.includes(target.evidenceId);
      if (newDiscovery) {
        this.state.discoveredEvidenceIds.push(target.evidenceId);
      }
      const newAnomalyDiscovery = !this.state.discoveredAnomalyIds.includes(target.evidenceId);
      if (newAnomalyDiscovery) {
        this.state.discoveredAnomalyIds.push(target.evidenceId);
      }
      this.onAnomalyPhotographed(target.evidenceId, newAnomalyDiscovery);
    }
    this.state.photoEvidence.push(photo);
    this.state.photoEvidence = this.state.photoEvidence.slice(-12);
    saveGameState(this.state);
    this.renderEvidence();
    this.renderObjectives();
    this.showToast(label);
  }

  private createThumbnail(): string | undefined {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 90;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas 2D context is unavailable for photo thumbnails.');
      context.drawImage(this.rendererCanvas, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.48);
    } catch (error) {
      console.warn('Photo saved without a thumbnail.', error);
      return undefined;
    }
  }

  private showToast(message: string): void {
    const toast = this.requireElement('#photo-toast');
    toast.textContent = `${message} · saved to Tablet`;
    toast.hidden = false;
    window.setTimeout(() => {
      toast.hidden = true;
    }, 2200);
  }

  private closeComms(): void {
    document.dispatchEvent(new Event('fakeai:close-comms'));
  }
}
