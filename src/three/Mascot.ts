import { Group, SRGBColorSpace, Sprite, SpriteMaterial, TextureLoader } from 'three';
import { charactersOf } from '../content/characters';
import { getAsset, isReady } from '../content/assets';
import type { Guardian } from '../content/guardians';
import { loadCharacter, poseCharacter, type CharacterRig } from './forest/characters3d';
import { easeOutBack } from './util';

export interface MascotRig {
  group: Group;
  /** appear = seconds since the guardian arrived (-1 = not yet). */
  update(t: number, appear: number, speaking: boolean, motion: number): void;
}

/**
 * A guardian standing in the 3D diorama (the finale): its characters (the team's 3D models), side by side when
 * there are two. Until a sense's characters are modelled, its illustration stands there as a billboard, and the
 * main Tērvete mascot stands in when there is none.
 */
export function buildMascot(guardian: Guardian, scale = 1): MascotRig {
  const key = isReady(guardian.assetKeys.mascot) ? guardian.assetKeys.mascot : 'mascot-default';
  const group = new Group();
  const material = new SpriteMaterial({ transparent: true, depthWrite: false });
  const sprite = new Sprite(material);
  const height = 1.1 * scale;
  sprite.scale.set(height, height, 1);
  sprite.position.y = height / 2;
  group.add(sprite);
  const entry = getAsset(key);
  if (entry) {
    new TextureLoader().load(
      entry.url,
      (texture) => {
        texture.colorSpace = SRGBColorSpace;
        material.map = texture;
        material.needsUpdate = true;
        const img = texture.image as { width: number; height: number };
        sprite.scale.set(height * (img.width / img.height), height, 1);
      },
      undefined,
      () => console.warn('[mascot] art not available'),
    );
  }

  const rigs: CharacterRig[] = [];
  const characters = charactersOf(guardian.id);
  characters.forEach((c, i) => {
    // The finale is in map units (one unit is about 12 cm): characters keep their relative heights.
    void loadCharacter({ ...c, height: (c.height / 1.5) * height }).then((rig) => {
      if (!rig) return;
      rig.holder.position.x = (i - (characters.length - 1) / 2) * 0.42 * scale;
      group.add(rig.holder);
      rigs.push(rig);
      sprite.visible = false;
    });
  });

  return {
    group,
    update(t, appear, speaking, motion) {
      const p = appear < 0 ? 0 : easeOutBack(appear / 0.7);
      group.scale.setScalar(Math.max(0.0001, p));
      sprite.position.y = height / 2 + Math.sin(t * 1.8) * 0.01 * motion;
      rigs.forEach((rig, i) => poseCharacter(rig, { time: t, motion, talking: speaking, react: -1, phase: i * 1.7 }));
    },
  };
}
