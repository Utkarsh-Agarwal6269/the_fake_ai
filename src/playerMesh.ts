import * as THREE from 'three';

export interface PlayerRig {
  body: THREE.Group;
  hands: THREE.Group;
  update: (delta: number, moving: boolean, sprinting: boolean, reaching: boolean) => void;
  setFirstPerson: (enabled: boolean) => void;
}

function box(
  parent: THREE.Object3D,
  size: THREE.Vector3,
  material: THREE.Material,
  position: THREE.Vector3,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), material);
  mesh.position.copy(position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function limb(
  parent: THREE.Object3D,
  material: THREE.Material,
  length: number,
  radius: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CapsuleGeometry(radius, Math.max(0.01, length - radius * 2), 3, 7),
    material,
  );
  mesh.position.y = -length / 2;
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeHands(): { group: THREE.Group; arms: THREE.Group[]; fingers: THREE.Group[] } {
  const hands = new THREE.Group();
  const arms: THREE.Group[] = [];
  const fingers: THREE.Group[] = [];
  const sleeve = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.72 });
  const skin = new THREE.MeshStandardMaterial({ color: '#d8a78a', roughness: 0.7 });
  const cuff = new THREE.MeshStandardMaterial({
    color: '#0ea5e9',
    emissive: '#0284c7',
    emissiveIntensity: 1.6,
    metalness: 0.35,
    roughness: 0.25,
  });
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.34, -0.34, -0.62);
    arm.rotation.z = side * -0.12;
    hands.add(arm);
    arms.push(arm);
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.14, 0.63, 8), sleeve);
    forearm.position.y = -0.25;
    forearm.rotation.x = -0.36;
    arm.add(forearm);
    const wrist = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 6, 12), cuff);
    wrist.position.y = -0.54;
    wrist.rotation.x = Math.PI / 2;
    arm.add(wrist);
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.09), skin);
    palm.position.set(0, -0.68, -0.02);
    arm.add(palm);
    for (let finger = 0; finger < 4; finger += 1) {
      const joint = new THREE.Group();
      joint.position.set((finger - 1.5) * 0.043, -0.78, -0.04);
      arm.add(joint);
      fingers.push(joint);
      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.075, 2, 5), skin);
      upper.position.y = -0.05;
      joint.add(upper);
      const tip = new THREE.Mesh(new THREE.CapsuleGeometry(0.019, 0.055, 2, 5), skin);
      tip.position.y = -0.105;
      joint.add(tip);
    }
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.09, 2, 5), skin);
    thumb.position.set(side * -0.12, -0.7, -0.07);
    thumb.rotation.z = side * 0.55;
    arm.add(thumb);
  }
  hands.visible = false;
  return { group: hands, arms, fingers };
}

export function createPlayerRig(scene: THREE.Scene, camera: THREE.Camera): PlayerRig {
  const body = new THREE.Group();
  body.visible = true;
  scene.add(body);

  const navy = new THREE.MeshStandardMaterial({ color: '#172554', roughness: 0.68 });
  const coat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.76,
    metalness: 0.02,
  });
  const skin = new THREE.MeshStandardMaterial({ color: '#d8a78a', roughness: 0.7 });
  const cyan = new THREE.MeshStandardMaterial({
    color: '#0ea5e9',
    emissive: '#0284c7',
    emissiveIntensity: 1.8,
    metalness: 0.4,
    roughness: 0.25,
  });
  box(body, new THREE.Vector3(0.58, 0.82, 0.34), coat, new THREE.Vector3(0, 1.12, 0));
  box(body, new THREE.Vector3(0.08, 0.78, 0.025), navy, new THREE.Vector3(0, 1.1, -0.18));
  const head = new THREE.Group();
  head.position.set(0, 1.72, 0);
  body.add(head);
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 8), skin);
  headMesh.scale.set(0.84, 1.15, 0.86);
  head.add(headMesh);
  box(head, new THREE.Vector3(0.3, 0.08, 0.34), navy, new THREE.Vector3(0, 0.16, 0));

  const arms: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.36, 1.43, 0);
    body.add(arm);
    limb(arm, coat, 0.66, 0.12);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), skin);
    hand.position.y = -0.68;
    arm.add(hand);
    if (side === 1) {
      const wrist = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.026, 6, 12), cyan);
      wrist.position.y = -0.56;
      wrist.rotation.x = Math.PI / 2;
      arm.add(wrist);
    }
    arms.push(arm);
  }

  const legs: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.16, 0.72, 0);
    body.add(leg);
    limb(leg, navy, 0.68, 0.13);
    const shoe = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.11, 0.32),
      new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.8 }),
    );
    shoe.position.set(0, -0.68, -0.055);
    leg.add(shoe);
    legs.push(leg);
  }

  const articulatedHands = makeHands();
  const hands = articulatedHands.group;
  camera.add(hands);
  hands.position.set(0, 0.3, 0);
  let elapsed = 0;
  return {
    body,
    hands,
    setFirstPerson(enabled) {
      body.visible = !enabled;
      hands.visible = enabled;
    },
    update(delta, moving, sprinting, reaching) {
      elapsed += delta;
      const speed = sprinting ? 13 : 9;
      const stride = moving ? Math.sin(elapsed * speed) : 0;
      legs[0].rotation.x = stride * 0.48;
      legs[1].rotation.x = -stride * 0.48;
      arms[0].rotation.x = -stride * 0.34;
      arms[1].rotation.x = stride * 0.34;
      const sway = Math.sin(elapsed * 2.2) * (moving ? 0.018 : 0.008);
      hands.position.y = 0.3 + sway;
      hands.rotation.x = reaching ? -0.2 : sway * 0.7;
      hands.position.z = reaching ? -0.2 : 0;
      articulatedHands.arms.forEach((arm, index) => {
        arm.rotation.x = (moving ? stride * 0.08 : 0) + (reaching && index === 1 ? -0.55 : 0);
      });
      articulatedHands.fingers.forEach((finger, index) => {
        finger.rotation.x = reaching ? -0.35 + (index % 2) * 0.12 : 0;
      });
      head.rotation.y = Math.sin(elapsed * 0.7) * 0.025;
    },
  };
}
