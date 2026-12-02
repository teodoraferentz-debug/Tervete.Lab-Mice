import {
  AdditiveBlending,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Sprite,
  SpriteMaterial,
  type Texture,
} from 'three';
import type { Interactable } from './interaction';
import { charactersOf, helloClip, type Character } from '../../content/characters';
import type { Guardian, Sense } from '../../content/guardians';
import { mulberry32 } from '../util';
import { loadCharacter, poseCharacter, type CharacterRig } from './characters3d';
import { canvasTexture, signTexture } from './procedural';
import { contactShadow, glowSprite, mesh, planks, shadowTexture } from './propKit';

const HEIGHT = 1.25;

/** The sense emblem painted on the totem's roundel. */
function emblem(sense: Sense, color: string): Texture {
  return canvasTexture(512, 512, (ctx, w) => {
    const c = w / 2;
    ctx.fillStyle = '#3a2416';
    ctx.beginPath();
    ctx.arc(c, c, c, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 14;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(c, c, c - 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#f6e7c3';
    ctx.fillStyle = '#f6e7c3';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 16;
    switch (sense) {
      case 'sight': {
        ctx.beginPath();
        ctx.moveTo(110, c);
        ctx.quadraticCurveTo(c, 150, 402, c);
        ctx.quadraticCurveTo(c, 362, 110, c);
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(c, c, 62, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1b1008';
        ctx.beginPath();
        ctx.arc(c, c, 26, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'hearing': {
        ctx.beginPath();
        ctx.arc(c, c - 12, 100, Math.PI * 0.95, Math.PI * 2.1);
        ctx.bezierCurveTo(c + 108, c + 50, c + 40, c + 70, c + 30, c + 130);
        ctx.bezierCurveTo(c + 20, c + 185, c - 70, c + 175, c - 62, c + 110);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(c + 6, c - 16, 46, Math.PI * 1.05, Math.PI * 1.95);
        ctx.stroke();
        break;
      }
      case 'taste': {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(c, c, 118, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#3a2416';
        ctx.lineWidth = 10;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(c, c);
          ctx.lineTo(c + Math.cos(a) * 118, c + Math.sin(a) * 118);
          ctx.stroke();
        }
        break;
      }
      case 'smell': {
        ctx.beginPath();
        for (let t = 0; t < 4.2 * Math.PI; t += 0.08) {
          const r = 12 + t * 15;
          const x = c + Math.cos(t) * r;
          const y = c + Math.sin(t) * r;
          if (t === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        break;
      }
      default: {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(c, c + 58, 84, 94, 0, 0, Math.PI * 2);
        ctx.fill();
        for (const [dx, dy, a] of [
          [-92, -46, -0.35],
          [-44, -92, -0.12],
          [8, -104, 0],
          [60, -88, 0.14],
          [104, -10, 0.9],
        ] as const) {
          ctx.save();
          ctx.translate(c + dx, c + dy);
          ctx.rotate(a);
          ctx.beginPath();
          ctx.ellipse(0, 0, 22, 56, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }
  });
}

interface Member {
  character: Character;
  holder: Group;
  rig: CharacterRig | null;
  item: Interactable;
  speakUntil: number;
  reactAt: number;
  reactNext: boolean;
  phase: number;
}

/**
 * Who is in the scene: the guardian's characters (the team's 3D models), standing by the table. Each blinks,
 * sways, moves its mouth while its voice plays, and hops and says hello when you point at it and press. A sense
 * whose characters are not modelled yet (Touch, until Sikstulis arrives) has a carved wooden post with the sense
 * emblem instead, which glows while its voice plays.
 */
export class Cast {
  readonly group = new Group();
  /** Everything pointable: one per character (or the post). */
  readonly items: Interactable[] = [];
  private readonly members: Member[] = [];
  private readonly post = new Group();
  private readonly halo: Sprite | null = null;
  private level = 0;
  private postSpeakUntil = -1;
  private nextSpeaker = 0;
  /** A character was poked: the scene plays its greeting. */
  onPoke: ((c: { voice: string; name: string; hello: string; clip: string; member: number }) => void) | null = null;

  constructor(
    private readonly guardian: Guardian,
    glow: Texture,
  ) {
    const characters = charactersOf(guardian.id);
    if (characters.length === 0) {
      this.halo = this.buildPost(glow);
      return;
    }
    characters.forEach((character, index) => {
      const holder = new Group();
      holder.position.set(character.stand.x, 0, character.stand.z);
      holder.rotation.y = character.stand.yaw;
      this.group.add(holder, this.contactShadow(character));
      // An invisible body to point at: it exists from the start, so the pointer system always finds it.
      const hit = new Mesh(new CylinderGeometry(0.34, 0.34, character.height, 10), new MeshBasicMaterial({ visible: false }));
      hit.position.y = character.height / 2;
      holder.add(hit);
      const member: Member = { character, holder, rig: null, item: null as unknown as Interactable, speakUntil: -1, reactAt: -10, reactNext: false, phase: index * 1.7 };
      member.item = {
        id: `character-${character.id}`,
        object: holder,
        kind: 'press',
        label: `Say hello to ${character.name}`,
        accent: guardian.themeColor,
        onPress: () => {
          member.reactNext = true;
          this.onPoke?.({ voice: character.voice, name: character.name, hello: character.hello, clip: helloClip(character.id), member: index });
        },
      };
      this.members.push(member);
      this.items.push(member.item);
      void loadCharacter(character).then((rig) => {
        if (!rig) return;
        member.rig = rig;
        holder.add(rig.holder);
      });
    });
  }

  private contactShadow(c: Character): Mesh {
    const m = contactShadow(shadowTexture(), c.height * 0.55, c.height * 0.55, 0.5);
    m.position.set(c.stand.x, 0.003, c.stand.z);
    return m;
  }

  /** The carved post (a sense with no modelled character yet). */
  private buildPost(glow: Texture): Sprite {
    const guardian = this.guardian;
    const wood = planks('#c9ab88', 0.5, 2.2);
    this.post.add(mesh(new CylinderGeometry(0.15, 0.2, HEIGHT, 14, 1), wood, 0, HEIGHT / 2, 0));
    this.post.add(mesh(new CylinderGeometry(0.0, 0.15, 0.12, 14), wood, 0, HEIGHT + 0.06, 0));
    const roundel = new Mesh(
      new PlaneGeometry(0.4, 0.4),
      new MeshStandardMaterial({ map: emblem(guardian.sense, guardian.themeColor), roughness: 0.8, transparent: true, side: DoubleSide }),
    );
    roundel.position.set(0, HEIGHT * 0.72, 0.178);
    roundel.castShadow = true;
    this.post.add(roundel);
    const plaque = new Mesh(
      new PlaneGeometry(0.34, 0.1),
      new MeshStandardMaterial({ map: signTexture(guardian.name.toUpperCase(), guardian.senseLabel, guardian.themeColor, 768, 224), roughness: 0.85 }),
    );
    plaque.position.set(0, HEIGHT * 0.36, 0.205);
    this.post.add(plaque);
    const rnd = mulberry32(guardian.name.length * 13);
    const moss = new MeshStandardMaterial({ color: '#4f7a31', roughness: 1 });
    for (let i = 0; i < 6; i++) {
      const a = rnd() * Math.PI * 2;
      this.post.add(mesh(new CylinderGeometry(0.05 + rnd() * 0.05, 0.07, 0.03, 7), moss, Math.sin(a) * 0.18, 0.015, Math.cos(a) * 0.18, false));
    }
    this.post.position.set(1.45, 0, -1.75);
    this.post.rotation.y = -0.5;
    this.group.add(this.post);
    const halo = glowSprite(glow, guardian.themeColor, 0.9, 0);
    halo.position.set(1.45, HEIGHT * 0.72 + 0.04, -1.55);
    this.group.add(halo);
    const hit = new Mesh(new CylinderGeometry(0.4, 0.4, 1.4, 10), new MeshBasicMaterial({ visible: false }));
    hit.position.y = 0.7;
    this.post.add(hit);
    const item: Interactable = {
      id: 'guardian',
      object: this.post,
      kind: 'press',
      label: `Say hello to ${guardian.name}`,
      accent: guardian.themeColor,
      onPress: () => this.onPoke?.({ voice: guardian.id, name: guardian.name, hello: `Hello! I'm ${guardian.name}.`, clip: helloClip(guardian.id), member: 0 }),
    };
    this.items.push(item);
    return halo;
  }

  /** The speaker of a line: the character it names, else whoever is next (they take turns). */
  speakerFor(who?: string): { voice: string; member: number } {
    const i = who ? this.members.findIndex((m) => m.character.id === who) : -1;
    if (i >= 0) return { voice: this.members[i]!.character.voice, member: i };
    // no model for this character yet (the carved post speaks for it): use the voice that was asked for
    if (who && this.members.length === 0) return { voice: who, member: 0 };
    return this.pickSpeaker();
  }

  /** Which character speaks the next line (they take turns). */
  pickSpeaker(): { voice: string; member: number } {
    if (this.members.length === 0) return { voice: this.guardian.id, member: 0 };
    const member = this.nextSpeaker++ % this.members.length;
    return { voice: this.members[member]!.character.voice, member };
  }

  /** A character's voice starts now and lasts about `seconds` (its mouth moves for that long). */
  speak(member: number, time: number, seconds: number): void {
    const m = this.members[member];
    if (m) m.speakUntil = time + seconds;
    else this.postSpeakUntil = time + seconds;
  }

  /** The poke animation for a character (called by the scene together with its greeting). */
  react(member: number): void {
    const m = this.members[member];
    if (m) m.reactNext = true;
  }

  /** Resets the cast for a fresh scene. */
  reset(): void {
    this.nextSpeaker = 0;
    this.postSpeakUntil = -1;
    for (const m of this.members) {
      m.speakUntil = -1;
      m.reactAt = -10;
      m.reactNext = false;
    }
  }

  update(time: number, motion: number): void {
    for (const m of this.members) {
      if (m.reactNext) {
        m.reactNext = false;
        m.reactAt = time;
      }
      if (!m.rig) continue;
      poseCharacter(m.rig, { time, motion, talking: time < m.speakUntil, react: time - m.reactAt, phase: m.phase });
    }
    if (this.halo) {
      const talking = time < this.postSpeakUntil;
      this.level += ((talking ? 1 : 0) - this.level) * 0.12;
      (this.halo.material as SpriteMaterial).opacity = 0.1 * (1 + Math.sin(time * 1.6) * 0.25 * motion) + this.level * 0.55;
      this.halo.material.blending = AdditiveBlending;
      this.post.position.y = Math.sin(time * 1.3) * 0.006 * motion;
      this.post.rotation.z = talking ? Math.sin(time * 9) * 0.015 * motion : 0;
    }
  }
}
