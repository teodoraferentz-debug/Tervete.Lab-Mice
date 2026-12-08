import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Material,
  type Object3D,
} from 'three';
import { charactersOf, helloClip, type Character } from '../../content/characters';
import type { Guardian, GuardianId } from '../../content/guardians';
import { mulberry32 } from '../util';
import type { Interactable } from './interaction';
import { loadCharacter, poseCharacter, type CharacterRig } from './characters3d';
import { canvasTexture } from './procedural';
import { matte, mesh, planks } from './propKit';
import { facingStart, MONUMENT } from './trails';
import type { SceneCtx } from './types';

/**
 * The start of every trail: the guardian carved in wood on a painted stump, with a wooden sign that welcomes you in
 * its own words (the texts of the team's artwork). The statue is the guardian's Blender model dressed as painted
 * wood: faceted flat shading, the colours pulled toward the colour of pine, the outline and eye shine dropped.
 * It is the guardian's voice in the scene: its mouth moves while the guardian speaks, and pointing at it makes it
 * say hello.
 */

interface Spec {
  /** The stump's painted colour. */
  color: string;
  name: string;
  /** How tall the carved figure stands (on top of the stump). */
  height: number;
  title: string;
  body: string;
  icon: 'ladybug' | 'flute' | 'berries' | 'flower' | 'acorn';
}

const SPECS: Record<GuardianId, Spec> = {
  skats: {
    color: '#b8732e',
    name: 'ANNELE',
    height: 1.55,
    title: 'Welcome to the Sight Trail!',
    body: "I'm Annele! I spot little details others miss. Let's look closely at leaves and the forest together.",
    icon: 'ladybug',
  },
  austina: {
    color: '#6b7f9b',
    name: 'SPRĪDĪTIS',
    height: 1.5,
    title: 'Welcome to the Hearing Trail!',
    body: "I'm Sprīdītis! I once met a giant. Playing my flute made him dance until he was so tired he fell. Let's hear what's out there!",
    icon: 'flute',
  },
  odzina: {
    color: '#a8402d',
    name: 'RŪĶI',
    height: 1.3,
    title: 'Welcome to the Taste Trail!',
    body: "I am a forest dwarf. I love looking for little treasures hidden in the woods. Come along and explore with me!",
    icon: 'berries',
  },
  deguntins: {
    color: '#b35a4a',
    name: 'FOREST MOTHER',
    height: 1.9,
    title: 'Welcome to the Smell Trail!',
    body: "I'm the Forest Mother, caring for every scent in the woods. Come closer, breathe in deeply, and discover the aromas around you.",
    icon: 'flower',
  },
  plaukstina: {
    color: '#7a3f6a',
    name: 'FOREST KING',
    height: 2.1,
    title: 'Welcome to the Touch Trail!',
    body: "I'm the Forest King, crowned with branches that reach the sky. Ready to touch and feel the forest?",
    icon: 'acorn',
  },
};

const STUMP_H = 0.4;
const WOOD = new Color('#b88a58');

/** The welcome sign's face: a title, a little ornament with the trail's symbol, and the guardian's words. */
function signFace(spec: Spec) {
  return canvasTexture(640, 560, (ctx, w, h) => {
    const rnd = mulberry32(spec.name.length * 29);
    const wood = ctx.createLinearGradient(0, 0, 0, h);
    wood.addColorStop(0, '#c99a62');
    wood.addColorStop(1, '#b3834d');
    ctx.fillStyle = wood;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 110; i++) {
      ctx.strokeStyle = `rgba(${rnd() > 0.5 ? '90,55,25' : '230,190,140'},${0.08 + rnd() * 0.14})`;
      ctx.lineWidth = 1 + rnd() * 2;
      const y = rnd() * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.3, y + (rnd() - 0.5) * 10, w * 0.7, y + (rnd() - 0.5) * 10, w, y + (rnd() - 0.5) * 8);
      ctx.stroke();
    }
    const wrap = (text: string, maxW: number): string[] => {
      const out: string[] = [];
      let line = '';
      for (const word of text.split(' ')) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > maxW && line) {
          out.push(line);
          line = word;
        } else line = test;
      }
      if (line) out.push(line);
      return out;
    };
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#4a2a14';
    ctx.font = '800 54px "Nunito", "Trebuchet MS", Arial, sans-serif';
    const title = wrap(spec.title, w - 90);
    title.forEach((l, i) => ctx.fillText(l, w / 2, 62 + i * 60));
    // ornament: leaves either side of the trail's symbol
    const oy = 62 + title.length * 60 + 26;
    ctx.strokeStyle = '#4a2a14';
    ctx.fillStyle = '#4a2a14';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(w / 2 + s * 70, oy);
      ctx.quadraticCurveTo(w / 2 + s * 150, oy - 22, w / 2 + s * 230, oy);
      ctx.stroke();
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.ellipse(w / 2 + s * (110 + k * 40), oy - 14 + (k % 2) * 6, 14, 6, s * 0.6, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.lineWidth = 5;
    const cx = w / 2;
    if (spec.icon === 'ladybug') {
      ctx.beginPath();
      ctx.ellipse(cx, oy, 22, 26, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, oy - 26);
      ctx.lineTo(cx, oy + 26);
      ctx.stroke();
      for (const [dx, dy] of [[-9, -6], [9, 6], [-9, 10]] as const) ctx.fillRect(cx + dx - 3, oy + dy - 3, 6, 6);
    } else if (spec.icon === 'flute') {
      ctx.beginPath();
      ctx.roundRect(cx - 62, oy - 9, 124, 18, 9);
      ctx.stroke();
      for (let k = 0; k < 4; k++) {
        ctx.beginPath();
        ctx.arc(cx - 20 + k * 20, oy, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (spec.icon === 'berries') {
      for (const [dx, dy] of [[-17, 10], [17, 10], [0, -14]] as const) {
        ctx.beginPath();
        ctx.arc(cx + dx, oy + dy, 17, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (spec.icon === 'flower') {
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * 18, oy + Math.sin(a) * 18, 12, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(cx, oy, 7, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.ellipse(cx, oy + 8, 16, 21, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, oy - 12, 20, 11, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
    ctx.font = '700 38px "Nunito", "Trebuchet MS", Arial, sans-serif';
    const lines = wrap(spec.body, w - 80);
    const top = oy + 62;
    lines.slice(0, 8).forEach((l, i) => ctx.fillText(l, w / 2, top + i * 44));
  });
}

/** The name painted on the stump: big cream capitals on the stump's own colour. */
function stumpFace(spec: Spec) {
  return canvasTexture(1024, 256, (ctx, w, h) => {
    const rnd = mulberry32(spec.name.length * 7 + 3);
    ctx.fillStyle = spec.color;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      ctx.strokeStyle = `rgba(${rnd() > 0.5 ? '0,0,0' : '255,255,255'},${0.05 + rnd() * 0.1})`;
      ctx.lineWidth = 1 + rnd() * 3;
      const x = rnd() * w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + (rnd() - 0.5) * 18, h);
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let px = 150;
    ctx.font = `900 ${px}px "Nunito", "Trebuchet MS", Arial, sans-serif`;
    while (ctx.measureText(spec.name).width > w - 160 && px > 40) {
      px -= 6;
      ctx.font = `900 ${px}px "Nunito", "Trebuchet MS", Arial, sans-serif`;
    }
    ctx.fillStyle = 'rgba(40,20,10,.45)';
    ctx.fillText(spec.name, w / 2 + 5, h / 2 + 7);
    ctx.fillStyle = '#f1d9a8';
    ctx.fillText(spec.name, w / 2, h / 2);
  });
}

/** The model as painted, carved wood: faceted, warm, with no baked outline. */
function woodify(model: Object3D): void {
  model.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const mats = (Array.isArray(m.material) ? m.material : [m.material]) as Material[];
    const out = mats.map((mat) => {
      const name = mat.name ?? '';
      if (/^Outline/.test(name) || /^Outline/.test(m.name)) {
        m.visible = false;
        return mat;
      }
      if (/^EyeShine/.test(name)) {
        m.visible = false;
        return mat;
      }
      const own = (mat as unknown as { color?: Color }).color;
      const base = own ? own.clone() : new Color('#c8a070');
      if (/^(Ink|MouthLine)/.test(name)) return new MeshStandardMaterial({ color: '#3a2112', roughness: 0.8, flatShading: true });
      const hsl = { h: 0, s: 0, l: 0 };
      base.getHSL(hsl);
      base.setHSL(hsl.h, hsl.s * 0.82, Math.min(0.62, hsl.l * 0.95 + 0.04)).lerp(WOOD, 0.18);
      return new MeshStandardMaterial({ color: base, map: (mat as { map?: null }).map ?? null, roughness: 0.88, metalness: 0, flatShading: true, envMapIntensity: 0.45 });
    });
    m.material = Array.isArray(m.material) ? out : out[0]!;
    m.castShadow = true;
  });
}

export class Monument {
  readonly group = new Group();
  readonly items: Interactable[] = [];
  private readonly spec: Spec;
  private readonly statue = new Group();
  private reactAt = -10;
  private speakUntil = -1;
  private rig: CharacterRig | null = null;
  private disposed = false;
  /** The voice it speaks with (the guardian's character). */
  readonly voice: string;

  constructor(
    guardian: Guardian,
    ctx: SceneCtx,
  ) {
    const spec = SPECS[guardian.id];
    this.spec = spec;
    const where = MONUMENT.statue;
    this.statue.position.set(where.x, 0, where.z);
    this.statue.rotation.y = facingStart(where.x, where.z);
    this.group.add(this.statue);

    const bark = planks('#9a7a58', 0.6, 1);
    const stump = mesh(new CylinderGeometry(0.4, 0.46, STUMP_H, 28), bark, 0, STUMP_H / 2, 0);
    stump.material = matte(spec.color, 0.9, { flatShading: false });
    this.statue.add(stump);
    // the painted name, on a slice of the stump's front
    const face = new Mesh(
      new CylinderGeometry(0.468, 0.468 + 0.04, STUMP_H * 0.86, 36, 1, true, -0.95, 1.9),
      new MeshStandardMaterial({ map: stumpFace(spec), roughness: 0.9 }),
    );
    face.position.y = STUMP_H * 0.5;
    face.scale.set(1.01, 1, 1.01);
    this.statue.add(face);
    this.statue.add(mesh(new CylinderGeometry(0.44, 0.44, 0.03, 28), matte(spec.color, 0.8), 0, STUMP_H + 0.01, 0));

    // a hit proxy so the statue can be pointed at before its model arrives
    const hit = new Mesh(new CylinderGeometry(0.45, 0.45, STUMP_H + spec.height, 10), new MeshBasicMaterial({ visible: false }));
    hit.position.y = (STUMP_H + spec.height) / 2;
    this.statue.add(hit);
    const character = charactersOf(guardian.id)[0];
    this.voice = character?.voice ?? guardian.id;
    const item: Interactable = {
      id: 'monument',
      object: this.statue,
      kind: 'press',
      label: `${character?.name ?? guardian.name}, carved in wood`,
      accent: guardian.themeColor,
      onPress: () => {
        this.reactAt = this.clock;
        ctx.sound('knock');
        if (character) this.say(ctx.speak(character.voice, character.hello, helloClip(character.id)));
      },
    };
    this.items.push(item);
    if (character) void this.loadFigure(character);

    // the welcome sign on a log post, on the other side of the path
    const s = MONUMENT.sign;
    const sign = new Group();
    sign.position.set(s.x, 0, s.z);
    sign.rotation.y = facingStart(s.x, s.z);
    const edge = matte('#6a4a2c');
    const board = new Mesh(new BoxGeometry(1.15, 1.0, 0.07), [edge, edge, edge, edge, new MeshStandardMaterial({ map: signFace(spec), roughness: 0.85 }), edge]);
    board.position.y = 1.4;
    board.castShadow = true;
    sign.add(board);
    sign.add(mesh(new CylinderGeometry(0.07, 0.08, 1.95, 10), planks('#a47c55', 0.2, 2), 0, 0.97, -0.06));
    sign.add(mesh(new CylinderGeometry(0.085, 0.085, 0.08, 10), planks('#a47c55', 0.2, 0.3), 0, 1.96, -0.06));
    this.group.add(sign);
    const signHit = new Mesh(new BoxGeometry(1.2, 1.05, 0.2), new MeshBasicMaterial({ visible: false }));
    signHit.position.y = 1.4;
    sign.add(signHit);
    this.items.push({
      id: 'welcome-sign',
      object: signHit,
      kind: 'press',
      label: spec.title.replace('!', ''),
      accent: guardian.themeColor,
      onPress: () => ctx.sound('creak'),
    });
  }

  private clock = 0;

  private async loadFigure(c: Character): Promise<void> {
    const rig = await loadCharacter({ ...c, height: this.spec.height });
    if (!rig || this.disposed) return;
    woodify(rig.model);
    // it stands on the stump at the carved height
    rig.holder.position.y = STUMP_H;
    this.statue.add(rig.holder);
    this.rig = rig;
  }

  /** The statue speaks for `seconds` (its mouth moves). */
  say(seconds: number): void {
    this.speakUntil = this.clock + seconds;
  }

  /** Back to silence for a fresh scene. */
  reset(): void {
    this.speakUntil = -1;
    this.reactAt = -10;
  }

  update(time: number, motion: number): void {
    this.clock = time;
    const react = time - this.reactAt;
    // a poked statue gives a small, wooden shiver
    this.statue.rotation.z = react >= 0 && react < 0.6 ? Math.sin(react * 30) * 0.02 * (1 - react / 0.6) * motion : 0;
    // the face: a slow blink and the mouth while it talks (the body stays still, it is carved)
    if (this.rig) poseCharacter(this.rig, { time, motion: motion * 0.4, talking: time < this.speakUntil && motion > 0, react: -1, phase: 0 });
  }

  dispose(): void {
    this.disposed = true;
  }
}
