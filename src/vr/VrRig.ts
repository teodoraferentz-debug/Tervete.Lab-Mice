import {
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicMaterial,
  Mesh,
  PlaneGeometry,
  MeshBasicMaterial,
  Object3D,
  Quaternion,
  Raycaster,
  RingGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  type Camera,
  type Intersection,
  type WebGLRenderer,
} from 'three';
import { GUARDIANS, type Guardian, type GuardianId, type PitchBeat } from '../content/guardians';
import { PITCH } from '../content/pitchScript';
import type { SceneClock } from '../experience/SceneClock';
import { allVisited } from '../experience/sceneState';
import { activePrompt } from '../experience/timeline';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import type { InteractionManager, PointerFrame, PointerSource } from '../three/forest/interaction';
import { canvasTexture } from '../three/forest/procedural';
import { planks } from '../three/forest/propKit';
import type { World } from '../three/World';
import { CanvasPanel, FONTS, wrapLines, type PanelButton } from './CanvasPanel';
import { loadComfort, saveComfort, type Comfort } from './comfort';
import { pickSpot, turnBetween, yawToward, type TeleportSpot } from './teleport';
import { Tutorial } from './Tutorial';
import type { VrActions } from './types';

export interface Playback {
  guardian: Guardian | null;
  clock: SceneClock;
  beats: readonly PitchBeat[];
}

export interface VrRigDeps {
  /** Comfort settings to start with (default: the saved ones). */
  comfort?: Comfort;
  /** The visitor changed a setting (seated mode needs the world re-anchored). */
  onComfort?: (now: Comfort, before: Comfort) => void;
  /** Re-anchor the content to where the head is and faces now. */
  recenter?: () => void;
  /** The narrator speaks a line of the lesson (returns its length in seconds). */
  speak?: (voice: string, text: string, clip?: string) => number;
  renderer: WebGLRenderer;
  scene: Object3D;
  world: World;
  actions: VrActions;
  playback: () => Playback | null;
  /** Ends the immersive session. */
  exit: () => void;
}

interface Hover {
  panel: CanvasPanel | null;
  buttonId: string | null;
  zone: GuardianId | null;
  distance: number;
  point: Vector3;
}

type Layout = 'map' | 'story';

/** Zone label size in metres. */
const LABEL_W = 0.34;
const LABEL_H = 0.1;
const GOLD = '#e2aa18';
const CREAM = '#f9f2de';
const DARK = 'rgba(0,26,17,.9)';
const UP = new Vector3(0, 1, 0);
/** Walking: speed (m/s), snap-turn angle, the most you can wander from the clearing's centre, the teleport reach. */
const WALK_SPEED = 1.5;
const SNAP_TURN = Math.PI / 6;
const WORLD_RADIUS = 55;
const TELEPORT_REACH = 18;
const wrapPi = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Everything the wearer sees and touches that is not the scene itself, all drawn in 3D because the page's
 * HTML does not exist inside a headset: the presenter prompt, zone labels you point at, a
 * floating menu, and the controller rays. Controls (Quest Touch):
 *   trigger  select what the ray points at / grab
 *   A  recenter      X  menu        Y  sound      (B, and A as next, are the presenter's, off for visitors)
 *   right stick  turn (left / right, in steps) and, pushed forward, aim a teleport (let go to jump)
 *   left stick  walk, only if "smooth movement" is switched on in the menu (comfort settings: see comfort.ts)
 * The prompt and the title float in front of you and follow your head gently; the map, its labels and the menu stay
 * where they are in the clearing.
 */
export class VrRig {
  /** The map table, zone targets and the menu: fixed in the clearing (world coordinates). */
  readonly group = new Group();
  /** Prompt and title: they follow the player's head (lazily) as they walk. */
  readonly hud = new Group();
  /** Controllers live in the headset's own coordinates, so they must not move with the anchored content. */
  readonly inputGroup = new Group();
  /** Locked exactly to the head every frame: the comfort vignette lives here. */
  readonly lock = new Group();
  private readonly raycaster = new Raycaster();
  private readonly prompt = new CanvasPanel(1.5, 0.2, 1200, 160);
  private readonly title = new CanvasPanel(0.9, 0.12, 900, 120);
  private readonly note = new CanvasPanel(1.3, 0.1, 1300, 100);
  private readonly awaken = new CanvasPanel(1.0, 0.18, 800, 144);
  private readonly menu = new CanvasPanel(0.62, 1.0, 620, 1000);
  private readonly lesson = new CanvasPanel(1.2, 0.6, 960, 480);
  /** The back button: always in the same corner of the view (it returns to the map; on the map itself there is nowhere to go back to). */
  private readonly back = new CanvasPanel(0.42, 0.15, 420, 150);
  private readonly tutorial: Tutorial;
  private tutorialRegistered = false;
  private readonly pedestal = new Group();
  private readonly zoneProxies: Array<{ id: GuardianId; hit: Mesh; label: Sprite; texture: CanvasTexture; key: string }> = [];
  private readonly controllers: Array<{
    ray: Group;
    line: Line;
    dot: Mesh;
    hover: Hover | null;
    down: boolean;
    connected: boolean;
    source: XRInputSource | null;
  }> = [];
  private readonly column: Mesh;
  private readonly pedestalBase: Mesh;
  private readonly marker: Mesh;
  /** A faint ring on every spot you can jump to, shown while you aim a teleport. */
  private readonly pads: Mesh[] = [];
  private teleportSpot: TeleportSpot | null = null;
  /** Walking state: where the reference space's origin is in the clearing, and how it is turned. */
  private baseSpace: XRReferenceSpace | null = null;
  private px = 0;
  private pz = 0;
  private pyaw = 0;
  private floorY = 0;
  private snapReady = true;
  private teleporting = false;
  private teleportTo: Vector3 | null = null;
  private readonly hudPos = new Vector3();
  private hudYaw = 0;
  private hudStarted = false;
  private readonly tmpHead = new Vector3();
  private readonly tmpQuat = new Quaternion();
  private readonly padState = new Map<string, boolean>();
  private layout: Layout | null = null;
  private menuOpen = false;
  private walking = false;
  private comfort: Comfort;
  private readonly vignette: Mesh;
  private vignetteLevel = 0;
  private pulseUntil = 0;
  private onMapNow = true;
  private confirmRestartUntil = 0;
  private now = 0;
  private readonly cleanups: Array<() => void> = [];

  constructor(private readonly deps: VrRigDeps) {
    const { renderer, world } = deps;
    this.comfort = deps.comfort ? { ...deps.comfort } : loadComfort();

    // The comfort vignette: a soft dark ring just in front of the eyes, only visible while moving.
    const vtex = canvasTexture(256, 256, (ctx, w) => {
      const g = ctx.createRadialGradient(w / 2, w / 2, w * 0.18, w / 2, w / 2, w * 0.5);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.6, 'rgba(0,0,0,0.55)');
      g.addColorStop(1, 'rgba(0,0,0,0.96)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, w);
    });
    this.vignette = new Mesh(new PlaneGeometry(1.1, 1.1), new MeshBasicMaterial({ map: vtex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false }));
    this.vignette.position.set(0, 0, -0.3);
    this.vignette.renderOrder = 100000;
    this.vignette.visible = false;
    this.vignette.frustumCulled = false;
    this.lock.add(this.vignette);

    // The first-time lesson: shown before the map until it is done or skipped (and again from the menu)
    const glow = canvasTexture(64, 64, (ctx, w) => {
      const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, w);
    });
    this.tutorial = new Tutorial(glow, (kind, index) => world.onSound?.(kind, index));
    this.tutorial.onStep = (_step, line) => {
      this.lesson.invalidate();
      this.deps.speak?.('narrator', line.text, line.clip);
    };
    this.tutorial.onEnd = () => {
      this.lesson.invalidate();
      world.diorama.visible = true;
      if (!this.comfort.seenIntro) this.setComfort({ seenIntro: true });
    };
    this.group.add(this.tutorial.group);
    this.tutorial.group.visible = false;

    // The map stands on a round wooden table in the clearing (its height follows the real floor, see setAnchor).
    const wood = planks('#d9c3a8', 0.8, 2);
    this.column = new Mesh(new CylinderGeometry(0.3, 0.42, 1, 20), wood);
    this.pedestalBase = new Mesh(new CylinderGeometry(0.85, 0.95, 0.06, 28), wood);
    this.pedestal.add(this.column, this.pedestalBase);
    this.group.add(this.pedestal);

    for (const p of [this.prompt, this.title, this.note, this.awaken, this.lesson, this.back]) this.hud.add(p.mesh);
    this.lesson.mesh.position.set(0, 0.4, -1.6);
    this.lesson.mesh.scale.setScalar(0.92);
    this.lesson.mesh.visible = false;
    this.group.add(this.menu.mesh);
    this.menu.mesh.visible = false;

    // Where a teleport would land: a ring on the ground
    this.marker = new Mesh(new RingGeometry(0.18, 0.26, 28), new MeshBasicMaterial({ color: '#9ad7e6', transparent: true, opacity: 0.85, depthTest: false }));
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.renderOrder = 1003;
    this.marker.visible = false;

    // Zone targets on the map: an invisible sphere to point at and a label above it.
    let n = 0;
    for (const g of GUARDIANS) {
      const zone = world.zones.get(g.id);
      if (!zone) continue;
      const hit = new Mesh(new SphereGeometry(0.11, 12, 8), new MeshBasicMaterial({ visible: false }));
      hit.userData.zone = g.id;
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 150;
      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      const label = new Sprite(new SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }));
      label.renderOrder = 1001;
      // Labels sit at alternating heights so neighbouring zones do not hide each other.
      label.userData.lift = 0.27 + (n++ % 2) * 0.09;
      label.scale.set(LABEL_W, LABEL_H, 1);
      this.group.add(hit, label);
      this.zoneProxies.push({ id: g.id, hit, label, texture, key: '' });
    }

    // Controllers: the real controller model, a ray and a dot where it lands. The trigger selects or grabs.
    const models = new XRControllerModelFactory();
    for (let i = 0; i < 2; i++) {
      const ray = renderer.xr.getController(i);
      const line = new Line(
        new BufferGeometry().setAttribute('position', new Float32BufferAttribute([0, 0, 0, 0, 0, -1], 3)),
        new LineBasicMaterial({ color: GOLD, transparent: true, opacity: 0.85 }),
      );
      line.scale.z = 2.5;
      const dot = new Mesh(new SphereGeometry(0.012, 8, 6), new MeshBasicMaterial({ color: '#fff2c4' }));
      dot.visible = false;
      ray.add(line);
      const grip = renderer.xr.getControllerGrip(i);
      grip.add(models.createControllerModel(grip));
      this.inputGroup.add(ray, grip, dot, this.marker);
      const ctl = { ray, line, dot, hover: null as Hover | null, down: false, connected: false, source: null as XRInputSource | null };
      const onStart = () => {
        ctl.down = true;
        this.activate(i);
      };
      const onEnd = () => {
        ctl.down = false;
      };
      const onConnected = (e: { data?: XRInputSource }) => {
        ctl.connected = true;
        ctl.source = e.data ?? null;
      };
      const onDisconnected = () => {
        ctl.connected = false;
        ctl.down = false;
        ctl.source = null;
      };
      ray.addEventListener('selectstart', onStart);
      ray.addEventListener('selectend', onEnd);
      ray.addEventListener('connected', onConnected as never);
      ray.addEventListener('disconnected', onDisconnected);
      this.cleanups.push(() => {
        ray.removeEventListener('selectstart', onStart);
        ray.removeEventListener('selectend', onEnd);
        ray.removeEventListener('connected', onConnected as never);
        ray.removeEventListener('disconnected', onDisconnected);
      });
      this.controllers.push(ctl);
    }
    if (!this.comfort.seenIntro) this.tutorial.start();
  }

  // ── per frame ──────────────────────────────────────────────────────────────

  /** Where the floor is: the map table stands on it, reaching up to just under the map. */
  setAnchor(floorY: number): void {
    this.floorY = floorY;
    const c = this.deps.world.mapCenterWorld();
    const top = c.y - 0.12;
    const height = Math.max(0.3, top - floorY);
    this.column.scale.y = height;
    this.column.position.set(c.x, floorY + height / 2, c.z);
    this.pedestalBase.position.set(c.x, floorY + 0.03, c.z);
    this.group.updateMatrixWorld(true);
  }

  /** Remember the headset's own reference space, which walking and turning offset (call once, before moving). */
  captureBase(): void {
    this.baseSpace = this.deps.renderer.xr.getReferenceSpace() as XRReferenceSpace | null;
  }

  /** A short buzz on a controller (0 = left, 1 = right as the runtime numbers them). */
  haptic(id: number, strength: number, ms: number): void {
    const actuator = (this.controllers[id]?.source?.gamepad as (Gamepad & { hapticActuators?: Array<{ pulse(v: number, d: number): void }> }) | undefined)?.hapticActuators?.[0];
    try {
      actuator?.pulse(strength, ms);
    } catch {
      // not every runtime supports it
    }
  }

  update(dt: number, time: number): void {
    this.now = time;
    this.followHud(dt);
    this.updateVignette(dt);
    const { actions, world, playback } = this.deps;
    const state = actions.getState();
    const pb = playback();
    const lessonOn = this.tutorial.active;
    const inScene = !lessonOn && world.mode === 'attraction' && pb?.guardian != null;
    const inFinale = !lessonOn && world.mode === 'finale';
    const onMap = !lessonOn && state.scene === 'map' && !inScene && !inFinale;
    if (lessonOn) {
      // the lesson stands in the clearing; the map waits until it is done
      world.diorama.visible = false;
      const pose = world.vrPose();
      this.tutorial.place(pose.origin, pose.yaw, pose.floorY);
      this.tutorial.update(dt, this.deps.renderer.xr.getCamera().getWorldPosition(this.tmpHead));
    }
    this.applyLayout(!lessonOn && (onMap || inFinale) ? 'map' : 'story');
    this.pedestal.visible = world.diorama.visible;

    // Prompt, title, safety note (the story is told by the voices: there are no subtitle boxes)
    const t = pb?.clock.time ?? 0;
    let promptText = '';
    let titleText: string;
    let accent = GOLD;
    let noteText = '';
    if (inScene && pb?.guardian) {
      const g = pb.guardian;
      accent = g.themeColor;
      promptText = this.comfort.presenter ? (activePrompt(pb.beats, t)?.text ?? '') : '';
      // the story is over but the activity is not done: the scene waits for you
      if (pb.clock.ended && !(world.activityDone?.() ?? true)) promptText = this.comfort.presenter ? 'Do the activity to finish this stop (A skips it)' : 'Do the activity to finish this stop';
      titleText = `${g.name} · ${g.senseLabel} · ${g.zone.name}`;
      const activityAt = g.pitchBeats.find((b) => b.cue === 'activity')?.at;
      if (g.safetyNote && activityAt !== undefined && t >= activityAt) noteText = g.safetyNote;
    } else if (inFinale && pb) {
      promptText = this.comfort.presenter ? (activePrompt(pb.beats, t)?.text ?? '') : '';
      titleText = PITCH.finale.title;
    } else {
      titleText = PITCH.map.progress(state.visited.length, GUARDIANS.length);
    }
    if (lessonOn || (onMap && allVisited(state))) {
      promptText = '';
      noteText = '';
    }
    this.drawPrompt(promptText, accent);
    this.drawTitle(titleText, accent);
    this.drawNote(noteText);
    this.drawLesson();
    this.drawBack(!lessonOn && !onMap);
    if (this.menuOpen) {
      // the menu is in front of everything: the captions and buttons behind it step aside (it has its own "Back to the map")
      for (const p of [this.prompt, this.title, this.note, this.awaken, this.back]) p.mesh.visible = false;
    }
    this.drawAwaken(onMap && allVisited(state));
    this.drawMenu(state.muted);
    this.title.mesh.visible = !inScene && !lessonOn && !this.menuOpen; // in a scene the sign in the clearing is the title
    this.placeZoneTargets();
    this.updateZoneLabels(onMap && !this.menuOpen, state.visited); // the menu is in front of the labels, so they step aside
    this.onMapNow = onMap;
  }

  dispose(): void {
    this.cleanups.forEach((c) => c());
    this.lock.parent?.remove(this.lock);
    this.group.parent?.remove(this.group);
    this.hud.parent?.remove(this.hud);
    this.inputGroup.parent?.remove(this.inputGroup);
    for (const root of [this.group, this.hud, this.inputGroup, this.lock]) root.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      const mat = m.material as { map?: { dispose(): void }; dispose(): void } | undefined;
      mat?.map?.dispose();
      mat?.dispose();
    });
  }

  // ── head-locked HUD, zone targets, walking ───────────────────────────────

  /** The HUD stays in front of the player, trailing their head gently: it turns only once they look well away. */
  private followHud(dt: number): void {
    const cam = this.deps.renderer.xr.getCamera();
    const head = cam.getWorldPosition(this.tmpHead);
    const fwd = new Vector3(0, 0, -1).applyQuaternion(cam.getWorldQuaternion(this.tmpQuat));
    fwd.y = 0;
    const yaw = fwd.lengthSq() < 1e-6 ? this.hudYaw : Math.atan2(-fwd.x, -fwd.z);
    if (!this.hudStarted) {
      this.hudStarted = true;
      this.hudPos.copy(head);
      this.hudYaw = yaw;
    }
    this.hudPos.lerp(head, 1 - Math.exp(-dt * 6));
    const diff = wrapPi(yaw - this.hudYaw);
    const slack = 0.6;
    if (Math.abs(diff) > slack) this.hudYaw += (diff - Math.sign(diff) * slack) * (1 - Math.exp(-dt * 6));
    this.hud.position.copy(this.hudPos);
    this.hud.rotation.set(0, this.hudYaw, 0);
  }

  /** The zones' targets and labels sit above their places on the (tilted) map. */
  private placeZoneTargets(): void {
    const world = this.deps.world;
    for (const z of this.zoneProxies) {
      const p = world.zoneWorld(z.id);
      z.hit.position.copy(p).add(new Vector3(0, 0.14, 0));
      z.label.position.copy(p).add(new Vector3(0, z.label.userData.lift as number, 0));
    }
  }

  /** Puts the player back at the start position, facing the way they faced when the session began. */
  recenter(): void {
    this.px = this.pz = this.pyaw = 0;
    this.applyOffset();
  }

  private applyOffset(): void {
    const base = this.baseSpace;
    if (!base || typeof XRRigidTransform === 'undefined') return;
    // The reference space's origin is turned by -yaw and shifted by -R(-yaw)·P, so the head ends up at R(yaw)·b + P.
    const q = new Quaternion().setFromAxisAngle(UP, -this.pyaw);
    const t = new Vector3(-this.px, 0, -this.pz).applyQuaternion(q);
    this.deps.renderer.xr.setReferenceSpace(base.getOffsetReferenceSpace(new XRRigidTransform({ x: t.x, y: 0, z: t.z, w: 1 }, { x: q.x, y: q.y, z: q.z, w: q.w })));
  }

  /**
   * Walking: the left stick moves you (the way your head faces), the right stick turns you in steps, and pushing it
   * forward aims a teleport (rings show the spots in front of the activities, the big one is where you land; let go to jump there).
   */
  private locomote(dt: number): void {
    const session = this.deps.renderer.xr.getSession();
    if (!session || !this.baseSpace) return;
    const cam = this.deps.renderer.xr.getCamera();
    const head = cam.getWorldPosition(this.tmpHead).clone();
    const centre = this.deps.world.vrCenter();
    let lx = 0;
    let ly = 0;
    let rx = 0;
    let ry = 0;
    session.inputSources.forEach((src) => {
      const axes = src.gamepad?.axes;
      if (!axes) return;
      if (src.handedness === 'left') {
        lx = axes[2] ?? 0;
        ly = axes[3] ?? 0;
      } else if (src.handedness === 'right') {
        rx = axes[2] ?? 0;
        ry = axes[3] ?? 0;
      }
    });
    let moved = false;
    const inside = (x: number, z: number) => Math.hypot(x - centre.x, z - centre.z) < WORLD_RADIUS;

    let walking = false;
    if (this.comfort.movement === 'smooth' && Math.hypot(lx, ly) > 0.18) {
      const fwd = new Vector3(0, 0, -1).applyQuaternion(cam.getWorldQuaternion(this.tmpQuat));
      fwd.y = 0;
      if (fwd.lengthSq() > 1e-6) {
        const yaw = Math.atan2(-fwd.x, -fwd.z);
        const v = new Vector3(lx, 0, ly).applyAxisAngle(UP, yaw).multiplyScalar(WALK_SPEED * dt);
        if (inside(head.x + v.x, head.z + v.z)) {
          this.px += v.x;
          this.pz += v.z;
          head.add(v);
          moved = true;
          walking = true;
        }
      }
    }

    // Snap turn about the head, so you stay where you are
    if (Math.abs(rx) > 0.75 && this.snapReady) {
      this.snapReady = false;
      const d = rx > 0 ? -SNAP_TURN : SNAP_TURN;
      const rel = new Vector3(head.x - this.px, 0, head.z - this.pz).applyAxisAngle(UP, d);
      this.px = head.x - rel.x;
      this.pz = head.z - rel.z;
      this.pyaw += d;
      moved = true;
      this.pulseUntil = this.now + 0.25;
      this.tutorial.event('turned');
    } else if (Math.abs(rx) < 0.3) this.snapReady = true;

    // Teleport: only to the prepared spots in front of the activities (the ray picks the nearest to where it points)
    const right = this.controllers.find((c) => c.source?.handedness === 'right');
    if (ry < -0.65 && right) {
      this.teleporting = true;
      right.ray.updateMatrixWorld(true);
      const o = new Vector3().setFromMatrixPosition(right.ray.matrixWorld);
      const dir = new Vector3(0, 0, -1).applyQuaternion(right.ray.getWorldQuaternion(this.tmpQuat));
      const spots = this.teleportSpots();
      this.teleportTo = null;
      this.teleportSpot = null;
      if (dir.y < -0.04) {
        const s = (this.floorY - o.y) / dir.y;
        if (s > 0.3 && s < TELEPORT_REACH) {
          const aim = o.clone().addScaledVector(dir, s);
          const spot = pickSpot(spots, aim.x, aim.z, head.x, head.z);
          if (spot && inside(spot.x, spot.z)) {
            this.teleportSpot = spot;
            this.teleportTo = new Vector3(spot.x, this.floorY, spot.z);
          }
        }
      }
      this.showPads(spots);
      this.marker.visible = this.teleportTo !== null;
      this.marker.scale.setScalar(2); // the spot you would land on: a bigger, brighter ring than the others
      if (this.teleportTo) this.marker.position.set(this.teleportTo.x, this.floorY + 0.02, this.teleportTo.z);
    } else if (this.teleporting) {
      this.teleporting = false;
      this.marker.visible = false;
      this.showPads([]);
      if (this.teleportTo) {
        this.px += this.teleportTo.x - head.x;
        this.pz += this.teleportTo.z - head.z;
        const spot = this.teleportSpot;
        if (spot?.lookX !== undefined && spot.lookZ !== undefined) {
          // turned toward the activity on arrival (about the new head position, so you stay on the spot)
          const fwd = new Vector3(0, 0, -1).applyQuaternion(cam.getWorldQuaternion(this.tmpQuat));
          const d = turnBetween(Math.atan2(-fwd.x, -fwd.z), yawToward(spot.x, spot.z, spot.lookX, spot.lookZ));
          const rel = new Vector3(this.teleportTo.x - this.px, 0, this.teleportTo.z - this.pz).applyAxisAngle(UP, d);
          this.px = this.teleportTo.x - rel.x;
          this.pz = this.teleportTo.z - rel.z;
          this.pyaw += d;
        }
        moved = true;
        this.pulseUntil = this.now + 0.4; // a brief blink as you arrive
      }
      this.teleportTo = null;
      this.teleportSpot = null;
    }
    this.walking = walking;
    if (moved) this.applyOffset();
  }

  /** Where a teleport may land now (world metres): the scene's spots; during the lesson, its practice circle too. */
  private teleportSpots(): TeleportSpot[] {
    const spots: TeleportSpot[] = [...(this.deps.world.standSpots?.() ?? [])];
    const practice = this.tutorial.teleportTarget();
    if (practice) spots.push(practice);
    return spots;
  }

  /** A faint ring on each spot while a teleport is aimed (none when `spots` is empty). */
  private showPads(spots: readonly TeleportSpot[]): void {
    while (this.pads.length < spots.length) {
      const pad = new Mesh(new RingGeometry(0.3, 0.4, 28), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.7, depthTest: false }));
      pad.rotation.x = -Math.PI / 2;
      pad.renderOrder = 1002;
      this.inputGroup.add(pad);
      this.pads.push(pad);
    }
    this.pads.forEach((pad, i) => {
      const s = spots[i];
      pad.visible = s !== undefined && s !== this.teleportSpot;
      if (s) pad.position.set(s.x, this.floorY + 0.02, s.z);
    });
  }

  // ── layout ─────────────────────────────────────────────────────────────────

  private applyLayout(mode: Layout): void {
    if (mode === this.layout) return;
    // Going between the map and a scene is a scene cut: you are put back at the start, facing the table
    if (this.layout !== null) this.recenter();
    this.layout = mode;
    if (mode === 'map') {
      this.prompt.mesh.position.set(0, 0.64, -1.6);
      this.title.mesh.position.set(-0.28, 0.82, -1.6);
      this.back.mesh.position.set(-0.98, 0.82, -1.6);
      this.note.mesh.position.set(0, 0.16, -1.6);
      this.awaken.mesh.position.set(0, 0.4, -1.6); 
    } else {
      // In a scene the clearing is all around: nothing floats straight ahead (the giant, the carved animals); the prompt sits above.
      this.prompt.mesh.position.set(0, 0.34, -1.7);
      this.title.mesh.position.set(-0.45, 0.74, -1.7);
      this.back.mesh.position.set(-1.12, 0.74, -1.7);
      this.note.mesh.position.set(0, -0.68, -1.7);
      this.awaken.mesh.position.set(0, 0, -1.3);
    }
    for (const p of [this.prompt, this.title, this.note, this.awaken, this.back]) p.mesh.rotation.set(mode === 'map' ? -0.22 : 0, 0, 0);
  }

  // ── drawing ────────────────────────────────────────────────────────────────

  private drawPrompt(text: string, accent: string): void {
    this.prompt.mesh.visible = text.length > 0;
    this.prompt.redraw(`${text}|${accent}`, (ctx, p) => {
      p.roundRect(4, 4, p.pxW - 8, p.pxH - 8, 30);
      ctx.fillStyle = GOLD;
      ctx.fill();
      ctx.fillStyle = '#1b1300';
      ctx.textAlign = 'left';
      ctx.font = `700 28px ${FONTS.sans}`;
      ctx.fillText('PRESENTER', 44, 50);
      ctx.font = `700 44px ${FONTS.sans}`;
      const lines = wrapLines(ctx, text, p.pxW - 88);
      lines.slice(0, 2).forEach((l, i) => ctx.fillText(l, 44, 102 + i * 48));
    });
  }

  private drawTitle(text: string, accent: string): void {
    this.title.redraw(`${text}|${accent}`, (ctx, p) => {
      p.roundRect(4, 4, p.pxW - 8, p.pxH - 8, 56);
      ctx.fillStyle = 'rgba(0,26,17,.88)';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = accent;
      ctx.stroke();
      ctx.fillStyle = CREAM;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `600 42px ${FONTS.serif}`;
      ctx.fillText(text, p.pxW / 2, p.pxH / 2 + 2, p.pxW - 60);
      ctx.textBaseline = 'alphabetic';
    });
  }

  private drawNote(text: string): void {
    this.note.mesh.visible = text.length > 0;
    this.note.redraw(text, (ctx, p) => {
      p.roundRect(4, 4, p.pxW - 8, p.pxH - 8, 44);
      ctx.fillStyle = DARK;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#f08a24';
      ctx.stroke();
      ctx.fillStyle = CREAM;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `500 36px ${FONTS.sans}`;
      ctx.fillText(text, p.pxW / 2, p.pxH / 2 + 2, p.pxW - 70);
      ctx.textBaseline = 'alphabetic';
    });
  }

  private drawAwaken(show: boolean): void {
    this.awaken.mesh.visible = show;
    this.awaken.hover = this.hoverButton(this.awaken);
    this.awaken.redraw(`awaken|${this.awaken.hover}`, (_ctx, p) => {
      p.addButton({ id: 'awaken', label: PITCH.map.awakenTree, x: 6, y: 6, w: p.pxW - 12, h: p.pxH - 12, primary: true });
    });
  }

  private drawBack(show: boolean): void {
    this.back.mesh.visible = show;
    if (!show) return;
    this.back.hover = this.hoverButton(this.back);
    this.back.redraw(`back|${this.back.hover}`, (_ctx, p) => {
      p.addButton({ id: 'back', label: '← Map', x: 4, y: 4, w: p.pxW - 8, h: p.pxH - 8 });
    });
  }

  private drawLesson(): void {
    const on = this.tutorial.active;
    this.lesson.mesh.visible = on;
    if (!on) return;
    const step = this.tutorial.step;
    const line = this.tutorial.line;
    const { n, of } = this.tutorial.progress;
    const c = this.comfort;
    this.lesson.hover = this.hoverButton(this.lesson);
    this.lesson.redraw(`${step}|${this.lesson.hover}|${c.seated}|${c.movement}`, (ctx, p) => {
      p.card('rgba(0,26,17,.94)', GOLD);
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(249,242,222,.75)';
      ctx.font = `600 26px ${FONTS.sans}`;
      ctx.fillText(`STEP ${n} OF ${of}`, 44, 56);
      ctx.textAlign = 'center';
      ctx.fillStyle = GOLD;
      ctx.font = `700 52px ${FONTS.serif}`;
      ctx.fillText(line.title, p.pxW / 2, 120, p.pxW - 80);
      ctx.fillStyle = CREAM;
      ctx.font = `500 36px ${FONTS.sans}`;
      const lines = wrapLines(ctx, line.text, p.pxW - 100);
      lines.slice(0, 3).forEach((l, i) => ctx.fillText(l, p.pxW / 2, 190 + i * 46));
      ctx.fillStyle = 'rgba(249,242,222,.7)';
      ctx.font = `400 26px ${FONTS.sans}`;
      ctx.fillText(line.hint, p.pxW / 2, 350, p.pxW - 80);
      const y = 386;
      const h = 70;
      const choice = (id: string, label: string, x: number, primary: boolean) => p.addButton({ id, label, x, y, w: 330, h, primary });
      if (step === 'posture') {
        choice('posture-stand', 'Standing', 40, !c.seated);
        choice('posture-sit', 'Sitting', 390, c.seated);
      } else if (step === 'movement') {
        choice('move-tp', 'Teleport', 40, c.movement === 'teleport');
        choice('move-smooth', 'Smooth walking', 390, c.movement === 'smooth');
      } else if (step === 'done') {
        p.addButton({ id: 'lesson-start', label: 'Start', x: 40, y, w: 680, h, primary: true });
      }
      if (step !== 'done') p.addButton({ id: 'lesson-skip', label: 'Skip', x: 760, y, w: 160, h });
    });
  }

  private drawMenu(muted: boolean): void {
    this.menu.mesh.visible = this.menuOpen;
    if (!this.menuOpen) return;
    const confirming = this.now < this.confirmRestartUntil;
    const c = this.comfort;
    this.menu.hover = this.hoverButton(this.menu);
    this.menu.redraw(`${muted}|${confirming}|${this.menu.hover}|${c.movement}|${c.vignette}|${c.seated}|${c.presenter}`, (ctx, p) => {
      p.card('rgba(0,26,17,.94)', GOLD);
      ctx.fillStyle = GOLD;
      ctx.textAlign = 'center';
      ctx.font = `700 32px ${FONTS.sans}`;
      ctx.fillText('MENU', p.pxW / 2, 62);
      const on = (v: boolean) => (v ? 'on' : 'off');
      const base: Array<Omit<PanelButton, 'x' | 'y' | 'w' | 'h'>> = [
        { id: 'resume', label: 'Resume', primary: true },
        { id: 'map', label: 'Back to the map' },
        { id: 'recenter', label: 'Recenter' },
        { id: 'loco', label: `Movement: ${c.movement === 'smooth' ? 'smooth walking' : 'teleport'}` },
        { id: 'vig', label: `Comfort vignette: ${on(c.vignette)}` },
        { id: 'seat', label: `Seated mode: ${on(c.seated)}` },
        { id: 'mute', label: muted ? 'Sound: off' : 'Sound: on' },
        { id: 'presenter', label: `Presenter tools: ${on(c.presenter)}` },
        { id: 'tutorial', label: 'Show the tutorial' },
      ];
      if (c.presenter) base.push({ id: 'next', label: 'Next →' }, { id: 'prev', label: '← Previous' }, { id: 'restart', label: confirming ? 'Press again to restart' : 'Restart' });
      base.push({ id: 'exit', label: 'Exit VR' });
      const rows: PanelButton[] = base.map((b, i) => ({ ...b, x: 40, y: 88 + i * 66, w: p.pxW - 80, h: 56 }));
      rows.forEach((b) => p.addButton(b));
      ctx.fillStyle = 'rgba(249,242,222,.7)';
      ctx.font = `400 24px ${FONTS.sans}`;
      ctx.fillText('A recenter · X menu · Y sound', p.pxW / 2, p.pxH - 24);
    });
  }

  private updateZoneLabels(visible: boolean, visited: readonly GuardianId[]): void {
    for (const z of this.zoneProxies) {
      z.label.visible = visible;
      z.hit.visible = visible;
      if (!visible) continue;
      const g = GUARDIANS.find((x) => x.id === z.id)!;
      const awake = visited.includes(z.id);
      const hovered = this.controllers.some((c) => c.hover?.zone === z.id);
      const key = `${awake}|${hovered}`;
      if (key !== z.key) {
        z.key = key;
        const canvas = z.texture.image as HTMLCanvasElement;
        const ctx = canvas.getContext('2d')!;
        ctx.clearRect(0, 0, 512, 150);
        const r = 40;
        ctx.beginPath();
        ctx.moveTo(r, 6);
        ctx.arcTo(506, 6, 506, 144, r);
        ctx.arcTo(506, 144, 6, 144, r);
        ctx.arcTo(6, 144, 6, 6, r);
        ctx.arcTo(6, 6, 506, 6, r);
        ctx.closePath();
        ctx.fillStyle = hovered ? 'rgba(20,60,42,.97)' : 'rgba(0,26,17,.9)';
        ctx.fill();
        ctx.lineWidth = hovered ? 9 : 5;
        ctx.strokeStyle = awake || hovered ? g.themeColor : '#9aa59b';
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.fillStyle = CREAM;
        ctx.font = `700 52px ${FONTS.serif}`;
        ctx.fillText(g.name, 256, 66, 440);
        ctx.fillStyle = awake ? g.themeColor : 'rgba(249,242,222,.75)';
        ctx.font = `500 31px ${FONTS.sans}`;
        ctx.fillText(awake ? `✓ ${g.zone.name}` : g.zone.name, 256, 112, 450);
        z.texture.needsUpdate = true;
      }
      const k = hovered ? 1.14 : 1;
      z.label.scale.set(LABEL_W * k, LABEL_H * k, 1);
    }
  }

  // ── pointing and input ─────────────────────────────────────────────────────

  private hoverButton(panel: CanvasPanel): string | null {
    for (const c of this.controllers) if (c.hover?.panel === panel && c.hover.buttonId) return c.hover.buttonId;
    return null;
  }

  private targets(onMap: boolean): Object3D[] {
    const list: Object3D[] = [];
    for (const p of [this.awaken, this.menu, this.lesson, this.back]) if (p.mesh.visible) list.push(p.mesh);
    if (onMap) for (const z of this.zoneProxies) list.push(z.hit);
    return list;
  }

  /**
   * Aims every controller: menu panels and zone targets first (they hover in front), then the scene's items
   * through the interaction manager. Returns the scene's pointer frames (the scene shows captions from them).
   */
  point(dt: number, interaction: InteractionManager): PointerFrame[] {
    this.locomote(dt);
    if (this.tutorial.active !== this.tutorialRegistered) {
      this.tutorialRegistered = this.tutorial.active;
      interaction.setItems(this.tutorial.active ? this.tutorial.items : []);
    }
    // Targets are aimed at before the renderer has updated them this frame, so bring their matrices current.
    this.group.updateMatrixWorld(true);
    this.hud.updateMatrixWorld(true);
    const targets = this.targets(this.onMapNow);
    const origin = new Vector3();
    const dir = new Vector3();
    const quat = new Quaternion();
    const sources: PointerSource[] = [];
    const limits = new Map<number, number>();
    this.controllers.forEach((c, i) => {
      c.ray.updateMatrixWorld(true);
      origin.setFromMatrixPosition(c.ray.matrixWorld);
      c.ray.getWorldQuaternion(quat);
      dir.set(0, 0, -1).applyQuaternion(quat);
      this.raycaster.set(origin, dir);
      const hits = this.raycaster.intersectObjects(targets, false).filter((h) => h.object.visible || h.object.userData.zone);
      const hit: Intersection | undefined = hits[0];
      if (!hit) {
        c.hover = null;
        c.line.scale.z = 2.5;
        c.dot.visible = false;
      } else {
        const panel = (hit.object.userData.panel as CanvasPanel | undefined) ?? null;
        const buttonId = panel && hit.uv ? (panel.buttonAt(hit.uv)?.id ?? null) : null;
        c.hover = { panel, buttonId, zone: (hit.object.userData.zone as GuardianId | undefined) ?? null, distance: hit.distance, point: hit.point };
        limits.set(i, hit.distance);
      }
      if (c.connected) sources.push({ id: i, origin: origin.clone(), direction: dir.clone(), down: c.down });
    });

    const frames = interaction.update(dt, sources, limits);
    for (const f of frames) {
      const c = this.controllers[f.id]!;
      if (f.hovered || f.holding) c.hover = null; // the scene's item is in front of any panel
      const hit = c.hover;
      const distance = hit ? hit.distance : f.distance;
      const point = hit ? hit.point : f.point;
      if (distance === null || !point) {
        c.line.scale.z = 2.5;
        c.dot.visible = false;
      } else {
        c.line.scale.z = distance;
        c.dot.position.copy(point);
        c.dot.visible = true;
      }
    }

    // Quest Touch buttons (xr-standard mapping): 4 = A / X, 5 = B / Y.
    const session = this.deps.renderer.xr.getSession();
    session?.inputSources.forEach((src) => {
      const pad = src.gamepad;
      if (!pad) return;
      const edge = (index: number, fire: () => void) => {
        const key = `${src.handedness}${index}`;
        const down = !!pad.buttons[index]?.pressed;
        if (down && !this.padState.get(key)) fire();
        this.padState.set(key, down);
      };
      if (src.handedness === 'right') {
        edge(4, () => (this.comfort.presenter ? this.deps.actions.next() : this.recenterNow()));
        edge(5, () => {
          if (this.comfort.presenter) this.deps.actions.prev();
        });
      } else if (src.handedness === 'left') {
        edge(4, () => this.toggleMenu());
        edge(5, () => this.deps.actions.toggleMute());
      }
    });
    return frames;
  }

  /** Called when the trigger is pulled on controller `i`. */
  private activate(i: number): void {
    const hover = this.controllers[i]?.hover;
    if (!hover) return;
    if (hover.zone) {
      this.deps.actions.selectZone(hover.zone);
      return;
    }
    if (hover.buttonId) this.press(hover.buttonId);
  }

  press(id: string): void {
    const { actions } = this.deps;
    switch (id) {
      case 'next':
        actions.next();
        break;
      case 'prev':
        actions.prev();
        break;
      case 'map':
      case 'back':
        actions.goTo('map');
        break;
      case 'mute':
        actions.toggleMute();
        break;
      case 'resume':
        this.setMenu(false);
        break;
      case 'posture-stand':
      case 'posture-sit':
        this.setComfort({ seated: id === 'posture-sit' });
        this.tutorial.next();
        break;
      case 'move-tp':
      case 'move-smooth':
        this.setComfort({ movement: id === 'move-smooth' ? 'smooth' : 'teleport' });
        this.tutorial.next();
        break;
      case 'lesson-start':
        this.tutorial.next();
        break;
      case 'lesson-skip':
        this.tutorial.skip();
        break;
      case 'tutorial':
        this.setMenu(false);
        if (actions.getState().scene !== 'map') actions.goTo('map');
        this.tutorial.start();
        break;
      case 'recenter':
        this.recenterNow();
        break;
      case 'loco':
        this.setComfort({ movement: this.comfort.movement === 'smooth' ? 'teleport' : 'smooth' });
        break;
      case 'vig':
        this.setComfort({ vignette: !this.comfort.vignette });
        break;
      case 'seat':
        this.setComfort({ seated: !this.comfort.seated });
        break;
      case 'presenter':
        this.setComfort({ presenter: !this.comfort.presenter });
        break;
      case 'awaken':
        actions.goTo('finale');
        break;
      case 'restart':
        if (this.now < this.confirmRestartUntil) {
          this.confirmRestartUntil = 0;
          actions.restart();
        } else this.confirmRestartUntil = this.now + 3.5;
        this.menu.invalidate();
        break;
      case 'exit':
        this.deps.exit();
        break;
    }
  }

  /** The current comfort settings. */
  get comfortSettings(): Comfort {
    return { ...this.comfort };
  }

  private setComfort(patch: Partial<Comfort>): void {
    const before = this.comfort;
    this.comfort = { ...before, ...patch };
    saveComfort(this.comfort);
    this.menu.invalidate();
    this.deps.onComfort?.({ ...this.comfort }, { ...before });
  }

  /** Back to the start spot, with the content re-placed where the head is and faces now. */
  recenterNow(): void {
    this.recenter();
    this.deps.recenter?.();
  }

  /** The vignette fades in while you move and out when you stop, and stays locked to the head. */
  private updateVignette(dt: number): void {
    const cam = this.deps.renderer.xr.getCamera();
    cam.getWorldPosition(this.lock.position);
    cam.getWorldQuaternion(this.lock.quaternion);
    const goal = this.comfort.vignette && (this.walking || this.now < this.pulseUntil) ? 1 : 0;
    this.vignetteLevel += (goal - this.vignetteLevel) * (1 - Math.exp(-dt * (goal > this.vignetteLevel ? 14 : 5)));
    const mat = this.vignette.material as MeshBasicMaterial;
    mat.opacity = this.vignetteLevel * 0.95;
    this.vignette.visible = this.vignetteLevel > 0.01;
    this.vignette.scale.setScalar(1.2 - 0.4 * this.vignetteLevel);
  }

  private setMenu(open: boolean): void {
    if (open === this.menuOpen) return;
    this.menuOpen = open;
    this.tutorial.event(open ? 'menu-open' : 'menu-close');
  }

  toggleMenu(): void {
    this.setMenu(!this.menuOpen);
    if (!this.menuOpen) return;
    // Open it in front of the player, a little to the left, turned toward them, and leave it there.
    const cam: Camera = this.deps.renderer.xr.getCamera();
    const head = cam.getWorldPosition(new Vector3());
    const forward = new Vector3(0, 0, -1).applyQuaternion(cam.getWorldQuaternion(new Quaternion()));
    forward.y = 0;
    forward.normalize();
    const left = new Vector3().crossVectors(UP, forward).normalize();
    const world = head.clone().addScaledVector(forward, 0.8).addScaledVector(left, 0.3).setY(head.y - 0.05);
    this.menu.mesh.position.copy(world);
    this.menu.mesh.lookAt(head.x, world.y, head.z);
    this.menu.invalidate();
  }
}

