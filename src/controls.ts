import * as THREE from 'three';
import { createPlayerRig, type PlayerRig } from './playerMesh';

export interface WalkableArea {
  roomId: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorY?: number;
  isRoom: boolean;
}

interface DoorBarrier {
  id: string;
  floorY: number;
  z: number;
  unlocked: boolean;
}

const UI_TARGETS = '#tool-badges, #fps-toggle, #touch-controls, #tablet-panel, #comms-panel, #interaction-modal';

export class FirstPersonController {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;
  private readonly walkableAreas: WalkableArea[];
  private readonly doorBarriers = new Map<string, DoorBarrier>();
  private readonly keys = new Set<string>();
  private readonly touchDevice: boolean;
  private readonly touchControls: HTMLElement | null;
  private readonly stickBase: HTMLElement | null;
  private readonly stickKnob: HTMLElement | null;
  private readonly rig: PlayerRig;
  private readonly playerPosition = new THREE.Vector3(0, 0, 12);
  private readonly velocity = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();
  private cameraYaw = 0;
  private cameraPitch = -0.08;
  private orbitYaw = 0;
  private orbitPitch = -0.08;
  private characterYaw = 0;
  private crouched = false;
  private eyeHeight = 1.65;
  private bobTime = 0;
  private lookPointerId: number | undefined;
  private stickPointerId: number | undefined;
  private pointerStartX = 0;
  private pointerStartY = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private dragging = false;
  private suppressNextClick = false;
  private joystickX = 0;
  private joystickY = 0;
  private pendingLookX = 0;
  private pendingLookY = 0;
  private currentRoomId = 'sector-01';
  private firstPerson = false;
  private floorY = 0;
  private elevatorFromY = 0;
  private elevatorToY = 0;
  private elevatorProgress = 1;
  private reachingUntil = 0;

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    walkableAreas: WalkableArea[],
    scene?: THREE.Scene,
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.walkableAreas = walkableAreas;
    if (!scene) throw new Error('The player controller requires the facility scene for its character rig.');
    scene.add(camera);
    this.rig = createPlayerRig(scene, camera);
    this.camera.position.set(0, 1.65, 12);
    this.playerPosition.set(0, 0, 12);
    this.currentRoomId = this.getRoomId();
    this.touchDevice = navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;
    this.touchControls = document.querySelector<HTMLElement>('#touch-controls');
    this.stickBase = document.querySelector<HTMLElement>('#left-stick');
    this.stickKnob = document.querySelector<HTMLElement>('#left-stick-knob');
    if (this.touchControls) this.touchControls.hidden = !this.touchDevice;

    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keyup', this.onKeyUp);
    document.addEventListener('pointermove', this.onPointerMove);
    document.addEventListener('pointerup', this.onPointerEnd);
    document.addEventListener('pointercancel', this.onPointerEnd);
    this.domElement.addEventListener('pointerdown', this.onPointerStart);
    this.domElement.addEventListener('click', this.onCapturedClick, true);
    this.domElement.addEventListener('contextmenu', this.onContextMenu);
    this.stickBase?.addEventListener('pointerdown', this.onStickStart);
    this.stickBase?.addEventListener('pointermove', this.onStickMove);
    this.stickBase?.addEventListener('pointerup', this.onStickEnd);
    this.stickBase?.addEventListener('pointercancel', this.onStickEnd);
    document.querySelector<HTMLElement>('#view-toggle')?.addEventListener('click', this.toggleView);
  }

  update(delta: number): void {
    const interfaceOpen = ['#tablet-panel', '#comms-panel', '#interaction-modal', '#elevator-panel', '#puzzle-panel']
      .some((selector) => {
        const element = document.querySelector<HTMLElement>(selector);
        return element !== null && !element.hidden;
      });
    if (this.pendingLookX || this.pendingLookY) {
      this.cameraYaw -= this.pendingLookX * 0.002;
      this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch - this.pendingLookY * 0.002, -1.25, 1.25);
      this.pendingLookX = 0;
      this.pendingLookY = 0;
    }
    this.orbitYaw = THREE.MathUtils.damp(this.orbitYaw, this.cameraYaw, 18, delta);
    this.orbitPitch = THREE.MathUtils.damp(this.orbitPitch, this.cameraPitch, 18, delta);

    const targetEyeHeight = this.crouched ? 1.05 : 1.65;
    this.eyeHeight = THREE.MathUtils.damp(this.eyeHeight, targetEyeHeight, 8, delta);
    const forwardInput = interfaceOpen ? 0
      : Number(this.keys.has('KeyW') || this.keys.has('ArrowUp'))
        - Number(this.keys.has('KeyS') || this.keys.has('ArrowDown')) - this.joystickY;
    const sideInput = interfaceOpen ? 0
      : Number(this.keys.has('KeyD') || this.keys.has('ArrowRight'))
        - Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft')) + this.joystickX;
    this.forward.set(-Math.sin(this.cameraYaw), 0, -Math.cos(this.cameraYaw));
    this.right.set(Math.cos(this.cameraYaw), 0, -Math.sin(this.cameraYaw));
    this.velocity
      .set(0, 0, 0)
      .addScaledVector(this.forward, forwardInput)
      .addScaledVector(this.right, sideInput);

    const moving = this.velocity.lengthSq() > 0;
    if (moving) {
      this.velocity.normalize();
      const targetYaw = Math.atan2(-this.velocity.x, -this.velocity.z);
      const yawDelta = Math.atan2(
        Math.sin(targetYaw - this.characterYaw),
        Math.cos(targetYaw - this.characterYaw),
      );
      this.characterYaw += yawDelta * (1 - Math.exp(-12 * delta));
    }
    const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const speed = this.crouched ? 1.45 : sprinting ? 5.3 : 3.2;
    if (this.elevatorProgress >= 1) this.movePlayer(moving ? speed * delta : 0);
    else {
      this.elevatorProgress = Math.min(1, this.elevatorProgress + delta / 1.5);
      const eased = this.elevatorProgress * this.elevatorProgress * (3 - 2 * this.elevatorProgress);
      this.floorY = THREE.MathUtils.lerp(this.elevatorFromY, this.elevatorToY, eased);
    }

    this.currentRoomId = this.getRoomId();
    if (moving) this.bobTime += delta * (sprinting ? 13 : 9);
    const headBob = moving ? Math.sin(this.bobTime) * (this.crouched ? 0.012 : 0.026) : 0;
    const reaching = performance.now() < this.reachingUntil;
    this.rig.body.position.set(this.playerPosition.x, this.floorY, this.playerPosition.z);
    this.rig.body.rotation.y = this.characterYaw;
    this.rig.update(delta, moving, sprinting, reaching);

    if (this.firstPerson) {
      this.camera.position.set(
        this.playerPosition.x,
        this.floorY + this.eyeHeight + headBob,
        this.playerPosition.z,
      );
      this.camera.rotation.set(this.cameraPitch, this.cameraYaw, 0, 'YXZ');
    } else {
      const horizontalDistance = 3.2 * Math.cos(this.orbitPitch);
      const targetY = this.floorY + 1.35;
      this.lookTarget.set(this.playerPosition.x, targetY, this.playerPosition.z);
      this.camera.position.set(
        this.playerPosition.x + Math.sin(this.orbitYaw) * horizontalDistance,
        targetY + 3.2 * Math.sin(this.orbitPitch),
        this.playerPosition.z + Math.cos(this.orbitYaw) * horizontalDistance,
      );
      this.clampCameraToRoom();
      this.camera.lookAt(this.lookTarget);
    }
  }

  getCurrentRoomId(): string {
    return this.currentRoomId;
  }

  getPlayerPosition(): THREE.Vector3 {
    return this.playerPosition.clone().setY(this.floorY);
  }

  getFloorY(): number {
    return this.floorY;
  }

  getMapPose(): { x: number; z: number; yaw: number; floorY: number } {
    return {
      x: this.playerPosition.x,
      z: this.playerPosition.z,
      yaw: this.cameraYaw,
      floorY: this.floorY,
    };
  }

  moveToFloor(floorY: number): void {
    if (!this.walkableAreas.some((area) => Math.abs((area.floorY ?? 0) - floorY) < 0.01)) return;
    this.elevatorFromY = this.floorY;
    this.elevatorToY = floorY;
    this.elevatorProgress = floorY === this.floorY ? 1 : 0;
  }

  addDoorBarrier(id: string, z: number, floorY: number): void {
    this.doorBarriers.set(id, { id, z, floorY, unlocked: false });
  }

  setDoorUnlocked(id: string): void {
    const door = this.doorBarriers.get(id);
    if (door) door.unlocked = true;
  }

  reach(): void {
    this.reachingUntil = performance.now() + 430;
  }

  private movePlayer(distance: number): void {
    if (distance <= 0) return;
    const currentX = this.playerPosition.x;
    const currentZ = this.playerPosition.z;
    const nextX = currentX + this.velocity.x * distance;
    const nextZ = currentZ + this.velocity.z * distance;
    if (this.canOccupy(nextX, nextZ)) {
      this.playerPosition.x = nextX;
      this.playerPosition.z = nextZ;
    } else if (this.canOccupy(nextX, currentZ)) {
      this.playerPosition.x = nextX;
    } else if (this.canOccupy(currentX, nextZ)) {
      this.playerPosition.z = nextZ;
    }
  }

  private canOccupy(x: number, z: number): boolean {
    const radius = 0.32;
    if (Math.hypot(x, z - 2.12) < 1.9) return false;
    if (
      Math.abs(this.floorY + 4.5) < 0.01
      && Math.abs(x) < 3.5
      && z > -42
      && z < -34
      && Math.abs(x) > 0.72
    ) return false;
    for (const door of this.doorBarriers.values()) {
      if (!door.unlocked && Math.abs(door.floorY - this.floorY) < 0.01 && Math.abs(z - door.z) < radius) {
        return false;
      }
    }
    return this.walkableAreas.some((area) =>
      Math.abs((area.floorY ?? 0) - this.floorY) < 0.01
      && x >= area.minX + radius
      && x <= area.maxX - radius
      && z >= area.minZ + radius
      && z <= area.maxZ - radius,
    );
  }

  private clampCameraToRoom(): void {
    const area = this.walkableAreas.find((entry) =>
      Math.abs((entry.floorY ?? 0) - this.floorY) < 0.01
      && this.playerPosition.x >= entry.minX
      && this.playerPosition.x <= entry.maxX
      && this.playerPosition.z >= entry.minZ
      && this.playerPosition.z <= entry.maxZ,
    );
    if (!area) return;
    this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, area.minX + 0.4, area.maxX - 0.4);
    this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, area.minZ + 0.4, area.maxZ - 0.4);
  }

  private getRoomId(): string {
    const room = this.walkableAreas.find((area) =>
      area.isRoom
      && Math.abs((area.floorY ?? 0) - this.floorY) < 0.01
      && this.playerPosition.x >= area.minX
      && this.playerPosition.x <= area.maxX
      && this.playerPosition.z >= area.minZ
      && this.playerPosition.z <= area.maxZ,
    );
    return room?.roomId ?? this.currentRoomId;
  }

  private readonly toggleView = (): void => {
    this.firstPerson = !this.firstPerson;
    this.rig.setFirstPerson(this.firstPerson);
    const button = document.querySelector<HTMLElement>('#view-toggle');
    if (button) button.textContent = this.firstPerson ? 'VIEW: 1ST' : 'VIEW: 3RD';
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'KeyV' && !event.repeat && !(event.target instanceof HTMLInputElement)) {
      this.toggleView();
    }
    this.keys.add(event.code);
    if ((event.code === 'ControlLeft' || event.code === 'ControlRight') && !event.repeat) {
      this.crouched = !this.crouched;
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private readonly onPointerStart = (event: PointerEvent): void => {
    const target = event.target;
    if (!(target instanceof Element) || !target.closest('canvas') || target.closest(UI_TARGETS)) return;
    if (event.pointerType === 'touch') {
      if (event.clientX < window.innerWidth * 0.42) return;
      this.lookPointerId = event.pointerId;
      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;
      this.dragging = true;
      this.domElement.setPointerCapture(event.pointerId);
      return;
    }
    if (event.pointerType !== 'mouse' || (event.button !== 0 && event.button !== 2)) return;
    this.lookPointerId = event.pointerId;
    this.pointerStartX = this.lastPointerX = event.clientX;
    this.pointerStartY = this.lastPointerY = event.clientY;
    this.dragging = false;
    this.domElement.setPointerCapture(event.pointerId);
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (event.pointerId === this.lookPointerId) {
      if (event.pointerType === 'touch') {
        this.pendingLookX += event.clientX - this.lastPointerX;
        this.pendingLookY += event.clientY - this.lastPointerY;
      } else {
        const totalDistance = Math.hypot(event.clientX - this.pointerStartX, event.clientY - this.pointerStartY);
        if (totalDistance >= 5) this.dragging = true;
        if (this.dragging) {
          this.pendingLookX += event.clientX - this.lastPointerX;
          this.pendingLookY += event.clientY - this.lastPointerY;
        }
      }
      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;
      event.preventDefault();
    }
    if (event.pointerId !== this.lookPointerId && event.pointerId !== this.stickPointerId) return;
    if (event.pointerId === this.stickPointerId) return;
  };

  private readonly onPointerEnd = (event: PointerEvent): void => {
    if (event.pointerId !== this.lookPointerId) return;
    if (this.dragging) this.suppressNextClick = true;
    this.lookPointerId = undefined;
  };

  private readonly onCapturedClick = (event: MouseEvent): void => {
    if (!this.suppressNextClick) return;
    this.suppressNextClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  private readonly onContextMenu = (event: MouseEvent): void => {
    if (event.target instanceof Element && event.target.closest('canvas')) event.preventDefault();
  };

  private readonly onStickStart = (event: PointerEvent): void => {
    if (!this.touchDevice || event.pointerType !== 'touch') return;
    this.stickPointerId = event.pointerId;
    this.stickBase?.setPointerCapture(event.pointerId);
    this.updateJoystick(event);
    event.preventDefault();
  };

  private readonly onStickMove = (event: PointerEvent): void => {
    if (event.pointerId === this.stickPointerId) this.updateJoystick(event);
  };

  private readonly onStickEnd = (event: PointerEvent): void => {
    if (event.pointerId !== this.stickPointerId) return;
    this.stickPointerId = undefined;
    this.joystickX = 0;
    this.joystickY = 0;
    if (this.stickKnob) this.stickKnob.style.transform = 'translate(0, 0)';
  };

  private updateJoystick(event: PointerEvent): void {
    if (!this.stickBase) return;
    const bounds = this.stickBase.getBoundingClientRect();
    const maxOffset = Math.min(bounds.width, bounds.height) * 0.34;
    const dx = event.clientX - (bounds.left + bounds.width / 2);
    const dy = event.clientY - (bounds.top + bounds.height / 2);
    this.joystickX = THREE.MathUtils.clamp(dx / maxOffset, -1, 1);
    this.joystickY = THREE.MathUtils.clamp(dy / maxOffset, -1, 1);
    if (this.stickKnob) {
      this.stickKnob.style.transform = `translate(${this.joystickX * maxOffset}px, ${this.joystickY * maxOffset}px)`;
    }
  }
}
