import { CylinderGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import type { Interactable } from './interaction';
import { charactersOf, helloClip, type Character } from '../../content/characters';
import type { Guardian } from '../../content/guardians';
import { loadCharacter, poseCharacter, type CharacterRig } from './characters3d';
import { contactShadow, shadowTexture } from './propKit';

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
 * sways, moves its mouth while its voice plays, and hops and says hello when you point at it and press.
 */
export class Cast {
  readonly group = new Group();
  /** Everything pointable: one per character. */
  readonly items: Interactable[] = [];
  private readonly members: Member[] = [];
  private nextSpeaker = 0;
  /** A character was poked: the scene plays its greeting. */
  onPoke: ((c: { voice: string; name: string; hello: string; clip: string; member: number }) => void) | null = null;

  constructor(guardian: Guardian) {
    charactersOf(guardian.id).forEach((character, index) => {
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

  /** The speaker of a line: the character it names, else whoever is next (they take turns). */
  speakerFor(who?: string): { voice: string; member: number } {
    const i = who ? this.members.findIndex((m) => m.character.id === who) : -1;
    if (i >= 0) return { voice: this.members[i]!.character.voice, member: i };
    return this.pickSpeaker();
  }

  /** Which character speaks the next line (they take turns). */
  pickSpeaker(): { voice: string; member: number } {
    const member = this.nextSpeaker++ % this.members.length;
    return { voice: this.members[member]!.character.voice, member };
  }

  /** A character's voice starts now and lasts about `seconds` (its mouth moves for that long). */
  speak(member: number, time: number, seconds: number): void {
    const m = this.members[member];
    if (m) m.speakUntil = time + seconds;
  }

  /** The poke animation for a character (called by the scene together with its greeting). */
  react(member: number): void {
    const m = this.members[member];
    if (m) m.reactNext = true;
  }

  /** Resets the cast for a fresh scene. */
  reset(): void {
    this.nextSpeaker = 0;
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
  }
}
