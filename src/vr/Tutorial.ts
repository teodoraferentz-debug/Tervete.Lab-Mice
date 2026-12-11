import {
  AdditiveBlending,
  CircleGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Texture,
} from 'three';
import { TUTORIAL_LINES, TUTORIAL_ORDER, type TutorialLine, type TutorialStepId } from '../content/tutorialLines';
import type { Interactable } from '../three/forest/interaction';
import { glowSprite } from '../three/forest/propKit';

/**
 * The first-time lesson in the headset, before the map: choose standing or seated, choose how to move, then do each thing
 * once for real: select, pick up and carry, teleport, turn, open the menu. Every step waits until the visitor has done it
 * (or they skip the lesson). The props live in front of the player, in the player's own start frame (`place` keeps them
 * there), and only the current step's props are shown.
 */
export class Tutorial {
  readonly group = new Group();
  readonly items: Interactable[] = [];
  /** The lesson is running (the map waits behind it). */
  active = false;
  private index = 0;
  private turns = 0;
  private menuSeen = false;
  private readonly orb = new Group();
  private readonly stand = new Group();
  private readonly ball: Mesh;
  private readonly ring = new Group();
  private readonly ringAt = new Vector3(-0.55, 1.05, -1.7);
  private readonly ballHome = new Vector3(0.55, 1.0, -1.7);
  private readonly floorTarget = new Group();
  private readonly floorAt = new Vector3(1.6, 0, -3.2);
  private caught = false;
  private pulse = 0;
  /** Called when the step changes (the rig speaks the line and redraws its panel). */
  onStep: ((step: TutorialStepId, line: TutorialLine) => void) | null = null;
  /** Called when the lesson ends, finished or skipped. */
  onEnd: ((skipped: boolean) => void) | null = null;

  constructor(
    glow: Texture,
    private readonly sound: (kind: 'chime' | 'pick' | 'drop' | 'tick', index?: number) => void,
  ) {
    const gold = '#ffd27a';
    // 1. the orb: select it with the trigger
    const orb = new Mesh(new SphereGeometry(0.13, 20, 14), new MeshStandardMaterial({ color: '#ffe9b0', emissive: gold, emissiveIntensity: 1.1, roughness: 0.4 }));
    const halo = glowSprite(glow, gold, 0.8, 0.9);
    this.orb.add(orb, halo);
    this.orb.position.set(0, 1.45, -2.0);
    const orbHit = new Mesh(new SphereGeometry(0.22, 8, 6), new MeshBasicMaterial({ visible: false }));
    this.orb.add(orbHit);
    this.items.push({
      id: 'tutorial-orb',
      object: orbHit,
      kind: 'press',
      label: 'The glowing orb: pull the trigger',
      accent: gold,
      enabled: () => this.step === 'point',
      onPress: () => {
        this.sound('chime', 2);
        this.next();
      },
    });

    // 2. a ball to carry to a ring
    const wood = new MeshStandardMaterial({ color: '#b08a62', roughness: 0.85 });
    this.stand.add(new Mesh(new CylinderGeometry(0.1, 0.13, 0.9, 12), wood));
    this.stand.children[0]!.position.set(this.ballHome.x, 0.45, this.ballHome.z);
    this.ball = new Mesh(new SphereGeometry(0.1, 18, 14), new MeshStandardMaterial({ color: '#ffd9a0', emissive: gold, emissiveIntensity: 0.9, roughness: 0.4 }));
    this.ball.position.copy(this.ballHome).add(new Vector3(0, 0.1, 0));
    this.ball.add(glowSprite(glow, gold, 0.5, 0.8));
    this.stand.add(this.ball);
    const ringMesh = new Mesh(new TorusGeometry(0.2, 0.024, 10, 30), new MeshBasicMaterial({ color: gold, transparent: true, opacity: 0.9 }));
    this.ring.add(ringMesh);
    this.ring.add(glowSprite(glow, gold, 0.7, 0.5));
    this.ring.position.copy(this.ringAt);
    const post = new Mesh(new CylinderGeometry(0.03, 0.04, this.ringAt.y - 0.2, 8), wood);
    post.position.set(this.ringAt.x, (this.ringAt.y - 0.2) / 2, this.ringAt.z);
    this.stand.add(post);
    this.items.push({
      id: 'tutorial-ball',
      object: this.ball,
      kind: 'grab',
      label: 'The glowing ball: hold the trigger, carry it to the ring',
      accent: gold,
      enabled: () => this.step === 'grab' && !this.caught,
      onGrab: () => this.sound('pick'),
      onRelease: (world) => {
        const local = this.group.worldToLocal(world.clone());
        if (local.distanceTo(this.ringAt) > 0.42) {
          this.sound('drop');
          return false; // back to its stand
        }
        this.caught = true;
        this.ball.position.copy(this.ringAt);
        this.sound('chime', 3);
        setTimeout(() => this.next(), 700);
        return true;
      },
    });

    // 4. a glowing circle on the ground to teleport onto
    this.floorTarget.add(new Mesh(new TorusGeometry(0.5, 0.03, 8, 40), new MeshBasicMaterial({ color: gold, transparent: true, opacity: 0.95, depthWrite: false })));
    const disc = new Mesh(new CircleGeometry(0.48, 32), new MeshBasicMaterial({ color: gold, transparent: true, opacity: 0.3, blending: AdditiveBlending, depthWrite: false, fog: false }));
    disc.position.z = 0.005;
    this.floorTarget.add(disc);
    this.floorTarget.children.forEach((c) => (c.rotation.x = -Math.PI / 2));
    this.floorTarget.position.copy(this.floorAt).setY(0.03);

    this.group.add(this.orb, this.stand, this.ring, this.floorTarget);
    this.showStepProps();
  }

  get step(): TutorialStepId {
    return TUTORIAL_ORDER[Math.min(this.index, TUTORIAL_ORDER.length - 1)]!;
  }

  /** 1-based position and the total (the panel shows "Step 3 of 8"). */
  get progress(): { n: number; of: number } {
    return { n: this.index + 1, of: TUTORIAL_ORDER.length };
  }

  get line(): TutorialLine {
    return TUTORIAL_LINES[this.step];
  }

  /** (Re)starts the lesson from the first step. */
  start(): void {
    this.active = true;
    this.index = 0;
    this.reset();
    this.announce();
  }

  /** Next step; after the last, the lesson ends. */
  next(): void {
    if (!this.active) return;
    this.index++;
    if (this.index >= TUTORIAL_ORDER.length) {
      this.finish(false);
      return;
    }
    this.reset();
    this.announce();
  }

  skip(): void {
    if (this.active) this.finish(true);
  }

  private finish(skipped: boolean): void {
    this.active = false;
    this.group.visible = false;
    this.onEnd?.(skipped);
  }

  private reset(): void {
    this.turns = 0;
    this.menuSeen = false;
    this.caught = false;
    this.ball.position.copy(this.ballHome).add(new Vector3(0, 0.1, 0));
    this.showStepProps();
  }

  private announce(): void {
    this.group.visible = true;
    this.sound('tick');
    this.onStep?.(this.step, this.line);
  }

  private showStepProps(): void {
    this.orb.visible = this.step === 'point';
    this.stand.visible = this.step === 'grab';
    this.ring.visible = this.step === 'grab';
    this.floorTarget.visible = this.step === 'teleport';
  }

  /** Something the visitor did, reported by the rig. */
  event(kind: 'turned' | 'menu-open' | 'menu-close'): void {
    if (!this.active) return;
    if (kind === 'turned' && this.step === 'turn' && ++this.turns >= 2) {
      this.sound('chime', 1);
      this.next();
    } else if (kind === 'menu-open' && this.step === 'menu') this.menuSeen = true;
    else if (kind === 'menu-close' && this.step === 'menu' && this.menuSeen) {
      this.sound('chime', 4);
      this.next();
    }
  }

  /** Keeps the props where the player started (the rig gives the start spot, facing and the floor's height). */
  place(origin: Vector3, yaw: number, floorY: number): void {
    this.group.position.set(origin.x, floorY, origin.z);
    this.group.rotation.y = yaw;
  }

  /** While the teleport step waits: where its glowing circle is (world metres), so the rig can offer it as a spot to jump to. */
  teleportTarget(): { x: number; z: number; name: string } | null {
    if (!this.active || this.step !== 'teleport') return null;
    this.group.updateMatrixWorld(true);
    const at = this.group.localToWorld(this.floorAt.clone());
    return { x: at.x, z: at.z, name: 'Practice circle' };
  }

  /** Every frame: pulses, and the teleport step ends when the head is over the circle. */
  update(dt: number, head: Vector3): void {
    if (!this.active) return;
    this.pulse += dt;
    const k = 1 + Math.sin(this.pulse * 3) * 0.08;
    this.orb.scale.setScalar(k);
    this.ring.scale.setScalar(k);
    this.floorTarget.scale.setScalar(1 + Math.sin(this.pulse * 2.5) * 0.06);
    if (this.step === 'teleport') {
      this.group.updateMatrixWorld(true);
      const local = this.group.worldToLocal(head.clone());
      if (Math.hypot(local.x - this.floorAt.x, local.z - this.floorAt.z) < 0.85) {
        this.sound('chime', 3);
        this.next();
      }
    }
  }
}
