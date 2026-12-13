import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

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
  const sleeve = new THREE.MeshStandardMaterial({ color: '#e8edf4', roughness: 0.68 });
  const sleeveSeam = new THREE.MeshStandardMaterial({ color: '#172554', roughness: 0.62, metalness: 0.12 });
  const skin = new THREE.MeshStandardMaterial({ color: '#bd8d72', roughness: 0.72 });
  const scanner = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#0ea5e9',
    emissiveIntensity: 2,
    metalness: 0.38,
    roughness: 0.24,
  });
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.34, -0.2, -0.58);
    arm.rotation.z = side * -0.12;
    hands.add(arm);
    arms.push(arm);
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.43, 4, 10), sleeve);
    forearm.scale.z = 0.82;
    forearm.position.y = -0.18;
    forearm.rotation.x = -0.36;
    arm.add(forearm);
    const wrist = new THREE.Mesh(new THREE.TorusGeometry(0.108, 0.018, 6, 16), sleeveSeam);
    wrist.position.y = -0.42;
    wrist.rotation.x = Math.PI / 2;
    arm.add(wrist);
    if (side === 1) {
      const scannerFrame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.105, 0.035), sleeveSeam);
      scannerFrame.position.set(0, -0.4, -0.105);
      arm.add(scannerFrame);
      const scannerDisplay = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.068, 0.012), scanner);
      scannerDisplay.position.set(0, -0.4, -0.13);
      arm.add(scannerDisplay);
    }
    const palm = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.11, 4, 10), skin);
    palm.scale.set(1, 0.9, 0.58);
    palm.position.set(0, -0.55, -0.045);
    arm.add(palm);
    for (let finger = 0; finger < 4; finger += 1) {
      const base = new THREE.Group();
      base.position.set((finger - 1.5) * 0.043, -0.64, -0.045);
      arm.add(base);
      fingers.push(base);
      const proximal = new THREE.Mesh(new THREE.CapsuleGeometry(0.019, 0.052, 3, 7), skin);
      proximal.position.y = -0.035;
      base.add(proximal);
      const distalJoint = new THREE.Group();
      distalJoint.position.y = -0.075;
      base.add(distalJoint);
      fingers.push(distalJoint);
      const distal = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.045, 3, 7), skin);
      distal.position.y = -0.032;
      distalJoint.add(distal);
    }
    const thumb = new THREE.Group();
    thumb.position.set(side * -0.105, -0.54, -0.055);
    thumb.rotation.z = side * 0.55;
    arm.add(thumb);
    fingers.push(thumb);
    const thumbBase = new THREE.Mesh(new THREE.CapsuleGeometry(0.023, 0.07, 3, 7), skin);
    thumbBase.position.y = -0.04;
    thumb.add(thumbBase);
    const thumbJoint = new THREE.Group();
    thumbJoint.position.y = -0.075;
    thumb.add(thumbJoint);
    fingers.push(thumbJoint);
    const thumbTip = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.055, 3, 7), skin);
    thumbTip.position.y = -0.03;
    thumbJoint.add(thumbTip);
  }
  hands.visible = false;
  return { group: hands, arms, fingers };
}

export function createPlayerRig(scene: THREE.Scene, camera: THREE.Camera): PlayerRig {
  const xbotUrl = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r187/examples/models/gltf/Xbot.glb';
  const body = new THREE.Group();
  body.visible = true;
  scene.add(body);
  const fallbackBody = new THREE.Group();
  body.add(fallbackBody);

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
  box(fallbackBody, new THREE.Vector3(0.58, 0.82, 0.34), coat, new THREE.Vector3(0, 1.12, 0));
  box(fallbackBody, new THREE.Vector3(0.08, 0.78, 0.025), navy, new THREE.Vector3(0, 1.1, -0.18));
  const head = new THREE.Group();
  head.position.set(0, 1.72, 0);
  fallbackBody.add(head);
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 8), skin);
  headMesh.scale.set(0.84, 1.15, 0.86);
  head.add(headMesh);
  box(head, new THREE.Vector3(0.3, 0.08, 0.34), navy, new THREE.Vector3(0, 0.16, 0));

  const arms: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.36, 1.43, 0);
    fallbackBody.add(arm);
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
    fallbackBody.add(leg);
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
  hands.position.set(0, 0.45, 0);
  let modelLoaded = false;
  let mixer: THREE.AnimationMixer | undefined;
  let activeAction: THREE.AnimationAction | undefined;
  let activeMotion = '';
  const actions = new Map<'idle' | 'walk' | 'run', THREE.AnimationAction>();
  const loader = new GLTFLoader();
  void loader.loadAsync(xbotUrl).then((gltf) => {
    const model = gltf.scene;
    model.scale.setScalar(0.1);
    model.rotation.y = Math.PI;
    model.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
        const tintMaterial = (material: THREE.Material): THREE.Material => {
          const tinted = material.clone();
          if (tinted instanceof THREE.MeshStandardMaterial) {
            const isJoint = material.name.toLowerCase().includes('joint');
            tinted.color.set(isJoint ? '#172554' : '#f1f5f9');
            tinted.roughness = 0.68;
            tinted.metalness = isJoint ? 0.28 : 0.06;
          }
          return tinted;
        };
        object.material = Array.isArray(object.material)
          ? object.material.map(tintMaterial)
          : tintMaterial(object.material);
      }
    });
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    model.position.y -= bounds.min.y;
    body.add(model);

    const wristBone = model.getObjectByName('mixamorig:RightHand');
    if (wristBone) {
      const wristScanner = new THREE.Mesh(
        new THREE.TorusGeometry(0.42, 0.06, 8, 24),
        new THREE.MeshStandardMaterial({
          color: '#38bdf8',
          emissive: '#0ea5e9',
          emissiveIntensity: 1.8,
          metalness: 0.55,
          roughness: 0.22,
        }),
      );
      wristScanner.rotation.x = Math.PI / 2;
      wristBone.add(wristScanner);
    }

    mixer = new THREE.AnimationMixer(model);
    for (const clip of gltf.animations) {
      const name = clip.name.toLowerCase();
      const motion = name.includes('idle') ? 'idle'
        : name.includes('walk') ? 'walk'
          : name.includes('run') ? 'run'
            : undefined;
      if (motion && !actions.has(motion)) actions.set(motion, mixer.clipAction(clip));
    }
    modelLoaded = true;
    fallbackBody.visible = false;
  }).catch((error: unknown) => {
    console.warn('Unable to load the Xbot evaluator model; using the procedural rig.', error);
  });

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
      if (!modelLoaded) {
        legs[0].rotation.x = stride * 0.48;
        legs[1].rotation.x = -stride * 0.48;
        arms[0].rotation.x = -stride * 0.34;
        arms[1].rotation.x = stride * 0.34;
      }
      if (mixer) {
        const motion = moving ? (sprinting ? 'run' : 'walk') : 'idle';
        const nextAction = actions.get(motion) ?? actions.get('idle') ?? actions.values().next().value;
        if (nextAction && nextAction !== activeAction) {
          nextAction.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
          if (activeAction) nextAction.crossFadeFrom(activeAction, 0.22, true);
          activeAction = nextAction;
          activeMotion = motion;
        } else if (activeAction && activeMotion !== motion && nextAction === activeAction) {
          activeMotion = motion;
        }
        mixer.update(delta);
      }
      const sway = Math.sin(elapsed * 2.2) * (moving ? 0.018 : 0.008);
      hands.position.y = 0.45 + sway;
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
