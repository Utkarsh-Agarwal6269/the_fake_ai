import * as THREE from 'three';

export class FirstPersonController {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;
  private readonly keys = new Set<string>();
  private yaw = 0;
  private pitch = 0;
  private crouched = false;
  private eyeHeight = 1.65;
  private bobTime = 0;
  private readonly velocity = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();

  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement) {
    this.camera = camera;
    this.domElement = domElement;
    this.camera.rotation.order = 'YXZ';
    this.camera.position.set(0, this.eyeHeight, 12);

    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keyup', this.onKeyUp);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.domElement.addEventListener('click', this.requestPointerLock);
  }

  update(delta: number): void {
    const targetEyeHeight = this.crouched ? 1.05 : 1.65;
    this.eyeHeight = THREE.MathUtils.damp(this.eyeHeight, targetEyeHeight, 8, delta);

    const forwardInput = Number(this.keys.has('KeyW') || this.keys.has('ArrowUp'))
      - Number(this.keys.has('KeyS') || this.keys.has('ArrowDown'));
    const sideInput = Number(this.keys.has('KeyD') || this.keys.has('ArrowRight'))
      - Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft'));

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
    const nextX = THREE.MathUtils.clamp(
      this.camera.position.x + this.velocity.x * speed * delta,
      -5.05,
      5.05,
    );
    const nextZ = THREE.MathUtils.clamp(
      this.camera.position.z + this.velocity.z * speed * delta,
      -15.25,
      15.25,
    );

    this.camera.position.x = nextX;
    this.camera.position.z = nextZ;
    if (moving) this.bobTime += delta * (sprinting ? 13 : 9);
    const headBob = moving ? Math.sin(this.bobTime) * (this.crouched ? 0.012 : 0.026) : 0;
    this.camera.position.y = this.eyeHeight + headBob;
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  private readonly requestPointerLock = (): void => {
    void this.domElement.requestPointerLock();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    this.keys.add(event.code);
    if (event.code === 'KeyC' && !event.repeat) this.crouched = !this.crouched;
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private readonly onMouseMove = (event: MouseEvent): void => {
    if (document.pointerLockElement !== this.domElement) return;
    this.yaw -= event.movementX * 0.002;
    this.pitch = THREE.MathUtils.clamp(this.pitch - event.movementY * 0.002, -1.45, 1.45);
  };

  private readonly onPointerLockChange = (): void => {
    const overlay = document.querySelector<HTMLElement>('#lock-overlay');
    if (overlay) overlay.hidden = document.pointerLockElement === this.domElement;
  };
}
