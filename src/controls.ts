import * as THREE from 'three';

export interface WalkableArea {
  roomId: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  isRoom: boolean;
}

export class FirstPersonController {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;
  private readonly walkableAreas: WalkableArea[];
  private readonly keys = new Set<string>();
  private yaw = 0;
  private pitch = 0;
  private crouched = false;
  private eyeHeight = 1.65;
  private bobTime = 0;
  private readonly touchDevice: boolean;
  private readonly touchControls: HTMLElement | null;
  private readonly stickBase: HTMLElement | null;
  private readonly stickKnob: HTMLElement | null;
  private lookPointerId: number | undefined;
  private stickPointerId: number | undefined;
  private lastTouchX = 0;
  private lastTouchY = 0;
  private joystickX = 0;
  private joystickY = 0;
  private pendingLookX = 0;
  private pendingLookY = 0;
  private readonly velocity = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private currentRoomId = 'sector-01';

  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement, walkableAreas: WalkableArea[]) {
    this.camera = camera;
    this.domElement = domElement;
    this.walkableAreas = walkableAreas;
    this.camera.rotation.order = 'YXZ';
    this.camera.position.set(0, this.eyeHeight, 12);
    this.currentRoomId = this.getRoomId();
    this.touchDevice = navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;
    this.touchControls = document.querySelector<HTMLElement>('#touch-controls');
    this.stickBase = document.querySelector<HTMLElement>('#left-stick');
    this.stickKnob = document.querySelector<HTMLElement>('#left-stick-knob');
    if (this.touchControls) this.touchControls.hidden = !this.touchDevice;
    const lockOverlay = document.querySelector<HTMLElement>('#lock-overlay');
    if (lockOverlay && this.touchDevice) lockOverlay.hidden = true;

    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keyup', this.onKeyUp);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('pointermove', this.onPointerMove);
    document.addEventListener('pointerup', this.onPointerEnd);
    document.addEventListener('pointercancel', this.onPointerEnd);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.domElement.addEventListener('click', this.onAppClick);
    this.domElement.addEventListener('pointerdown', this.onTouchLookStart);
    this.stickBase?.addEventListener('pointerdown', this.onStickStart);
    this.stickBase?.addEventListener('pointermove', this.onStickMove);
    this.stickBase?.addEventListener('pointerup', this.onStickEnd);
    this.stickBase?.addEventListener('pointercancel', this.onStickEnd);
  }

  update(delta: number): void {
    this.yaw -= this.pendingLookX * 0.002;
    this.pitch = THREE.MathUtils.clamp(this.pitch - this.pendingLookY * 0.002, -1.45, 1.45);
    this.pendingLookX = 0;
    this.pendingLookY = 0;

    const targetEyeHeight = this.crouched ? 1.05 : 1.65;
    this.eyeHeight = THREE.MathUtils.damp(this.eyeHeight, targetEyeHeight, 8, delta);

    const forwardInput = Number(this.keys.has('KeyW') || this.keys.has('ArrowUp'))
      - Number(this.keys.has('KeyS') || this.keys.has('ArrowDown')) - this.joystickY;
    const sideInput = Number(this.keys.has('KeyD') || this.keys.has('ArrowRight'))
      - Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft')) + this.joystickX;

    this.forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.velocity
      .set(0, 0, 0)
      .addScaledVector(this.forward, forwardInput)
      .addScaledVector(this.right, sideInput);

    const moving = this.velocity.lengthSq() > 0;
    if (moving) this.velocity.normalize();
    const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const speed = this.crouched ? 1.45 : sprinting ? 5.3 : 3.2;
    const currentX = this.camera.position.x;
    const currentZ = this.camera.position.z;
    const nextX = currentX + this.velocity.x * speed * delta;
    const nextZ = currentZ + this.velocity.z * speed * delta;
    if (this.canOccupy(nextX, nextZ)) {
      this.camera.position.x = nextX;
      this.camera.position.z = nextZ;
    } else if (this.canOccupy(nextX, currentZ)) {
      this.camera.position.x = nextX;
    } else if (this.canOccupy(currentX, nextZ)) {
      this.camera.position.z = nextZ;
    }

    this.currentRoomId = this.getRoomId();
    if (moving) this.bobTime += delta * (sprinting ? 13 : 9);
    const headBob = moving ? Math.sin(this.bobTime) * (this.crouched ? 0.012 : 0.026) : 0;
    this.camera.position.y = this.eyeHeight + headBob;
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  getCurrentRoomId(): string {
    return this.currentRoomId;
  }

  private canOccupy(x: number, z: number): boolean {
    const radius = 0.32;
    return this.walkableAreas.some((area) =>
      x >= area.minX + radius
      && x <= area.maxX - radius
      && z >= area.minZ + radius
      && z <= area.maxZ - radius,
    );
  }

  private getRoomId(): string {
    const room = this.walkableAreas.find((area) =>
      area.isRoom
      && this.camera.position.x >= area.minX
      && this.camera.position.x <= area.maxX
      && this.camera.position.z >= area.minZ
      && this.camera.position.z <= area.maxZ,
    );
    return room?.roomId ?? this.currentRoomId;
  }

  private readonly onAppClick = (event: MouseEvent): void => {
    if (this.touchDevice) return;
    const target = event.target;
    if (target instanceof Element
      && target.closest('#tool-badges, #fps-toggle, #touch-controls, #tablet-panel, #comms-panel, #interaction-modal')) return;
    void this.domElement.requestPointerLock();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    this.keys.add(event.code);
    if ((event.code === 'ControlLeft' || event.code === 'ControlRight') && !event.repeat) {
      this.crouched = !this.crouched;
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private readonly onMouseMove = (event: MouseEvent): void => {
    if (document.pointerLockElement !== this.domElement) return;
    this.pendingLookX += event.movementX;
    this.pendingLookY += event.movementY;
  };

  private readonly onTouchLookStart = (event: PointerEvent): void => {
    if (!this.touchDevice || event.pointerType !== 'touch') return;
    const target = event.target;
    if (!(target instanceof Element)
      || target.closest('#tool-badges, #fps-toggle, #touch-controls, #tablet-panel, #comms-panel, #interaction-modal')) return;
    if (event.clientX < window.innerWidth * 0.42) return;
    this.lookPointerId = event.pointerId;
    this.lastTouchX = event.clientX;
    this.lastTouchY = event.clientY;
    this.domElement.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.lookPointerId) return;
    this.pendingLookX += event.clientX - this.lastTouchX;
    this.pendingLookY += event.clientY - this.lastTouchY;
    this.lastTouchX = event.clientX;
    this.lastTouchY = event.clientY;
  };

  private readonly onPointerEnd = (event: PointerEvent): void => {
    if (event.pointerId === this.lookPointerId) this.lookPointerId = undefined;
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
  };

  private readonly onPointerLockChange = (): void => {
    const overlay = document.querySelector<HTMLElement>('#lock-overlay');
    if (overlay) overlay.hidden = document.pointerLockElement === this.domElement;
  };
}
