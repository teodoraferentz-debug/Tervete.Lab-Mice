# Note tehnice

## Pe scurt

React 19 + TypeScript + Vite 8, Three.js pentru tot ce se vede în 3D. Fără backend, autentificare,
localizare, GPS, analitice, recunoaștere de obiecte sau colectare de date. În Magic Mode nu se face
nicio cerere de rețea după încărcarea paginii.

```
src/
  content/      date: guardians.ts (sursa unică), pitchScript.ts, assets.ts, brand.ts
  experience/   starea: sceneState.ts (reducer pur), ExperienceController.ts, SceneClock.ts, timeline.ts
  ar/           ArAdapter (contract), MockArAdapter, MindArAdapter (izolat, lazy), createArAdapter
  three/        Stage (render loop, cameră, calitate), World (harta 3D), ZoneRig, SensesTree (finala),
                terrain (relief), landmarks, textures, kit, Mascot (sprite ilustrat)
  three/story/  StoryScene (scena cinematică pe straturi), compositions (datele fiecărei scene), art (ilustrații)
  scripts/      make-relief.py (relief din hartă), compile-marker.cjs (marker AR)
  scenes/       MapScene, AttractionScene, FinaleScene (HUD discret React + comenzi către Stage)
  presentation/ PresenterControls
  components/   Welcome, Scan, ZoneMarkers, PropPrompt, Notice, StageCanvas
  audio/        AudioEngine (WebAudio procedural, fără fișiere)
  app/          App, hooks, useArSession, main
  styles/       tokens.css (brand), base.css, ui.css
  test/         teste (vezi mai jos)
```

## Starea este deterministă

Toată experiența este un singur obiect (`ExperienceState`) care se schimbă doar prin `reduce()`
(`src/experience/sceneState.ts`): funcție pură, fără timere, fără aleatoriu, fără API-uri de browser.
Aceleași acțiuni dau mereu aceeași stare. Pentru repetiții: **Restart** readuce totul la început
(păstrează doar preferința de sunet).

```
welcome ──Start AR──▶ scan ──map found──▶ map ⇄ attraction(skats|austina|odzina|deguntins|plaukstina)
   │                    │                  │
   └──Magic Mode────────┴──────────────────┤ după toate cinci
                                           └──▶ finale
```

- Scenele de atracție rulează pe un `SceneClock` care avansează doar prin `tick(dt)`: determinist și
  testabil. `Stage` îl avansează cu timpul real (max. 0,5 s per cadru), deci o scenă de 30 s durează
  30 s și pe un telefon lent, iar un tab ascuns nu o sare.
- La sfârșitul cronologiei, scena așteaptă 1,2 s (să se citească ultima replică), apoi revine pe hartă
  și aprinde zona. `Next`/`Previous` din panou sunt definite ca inverse exacte unul altuia.
- `nonce` crește la fiecare intrare într-o scenă, așa că reluarea aceleiași scene o repornește.

## Datele ghidează totul

`src/content/guardians.ts` definește fiecare gardian: `id, name, sense, zone, themeColor,
learningGoal, physicalExperience, pitchBeats, propCue, rewardVisual, assetKeys, safetyNote` (plus
`durationSec`, `senseLabel`). Ecranele și scena 3D nu conțin nume, culori, replici sau recuzită scrise
de mână. Cheile din `assetKeys` aleg ce construiește `three/` (reper, activitate, mascotă), iar
testele verifică ca fiecare cheie să aibă implementare.

**Cronologia unei scene** este `pitchBeats`: replici (`mascot`, `narrator`) sau instrucțiuni pentru
prezentator (`presenter`), fiecare cu un moment (`at`) și, opțional, un `cue` (`enter`, `activity`,
`moment`, `prompt`). Vizualurile 3D sunt funcții de timp relative la aceste cue-uri.

## Două moduri

| | Magic Mode | AR mode |
|---|---|---|
| Cameră | nu | da (MindAR) |
| Marker | nu | `public/assets/markers/tervete-map.mind` |
| Randare | `Stage` are propriul renderer și cameră (cu mișcări cinematice) | MindAR deține camera și rendererul; diorama e atașată ancorei hărții |
| Cădere | — | orice eșec → Magic Mode, cu mesaj, fără blocaj |

`?ar=mock` simulează scanarea (fără cameră), ca să repeți fluxul AR sau să-l testezi.

### Integrarea MindAR (opțională și izolată)

- Doar `src/ar/MindArAdapter.ts` o importă, printr-un `import()` dinamic. Magic Mode nu descarcă
  MindAR/TensorFlow (≈1,3 MB, chunk separat).
- Eșecurile (`unsupported`, `denied`, `error`) devin status-uri, nu excepții. Reducerea le transformă
  în Magic Mode. Scanarea are mereu butonul „Continue in Magic Mode".
- `Stage.useHost()` mută diorama în `anchor.group` (1 unitate = lățimea hărții, +Z iese din hârtie) și
  predă bucla de randare lui MindAR.
- **Compatibilitate:** `mind-ar` importă `sRGBEncoding`, scos din three în r162. Un shim de build
  (`src/ar/threeCompat.ts`, activat din `vite.config.ts` doar pentru importurile venite din
  `mind-ar`) rezolvă asta atât la build, cât și în serverul de dev. `mind-ar` aduce și `canvas`
  (modul nativ, folosit doar de compilatorul din Node); `package.json` îl suprascrie cu un stub local
  (`stubs/canvas`) ca instalarea să nu necesite compilare nativă.
- **Marker:** trebuie compilat din harta A3 finală (vezi `public/assets/markers/README.md`). Până atunci
  `Start AR` revine în Magic Mode cu un mesaj.
- **Testat:** în Chromium, cu cameră falsă ce afișează harta și un marker compilat din harta
  placeholder: MindAR pornește, recunoaște harta, aplicația trece în `AR · tracking`, diorama se
  ancorează și marcajele se aliniază, fără erori în consolă. **Netestat:** pe un telefon real, cu harta
  tipărită (lumină, unghi, hârtie, performanță reală).
- Camera pe telefon cere HTTPS (sau `localhost`): `npm run dev:https`, apoi accepți certificatul
  autosemnat. Pe Android, `adb reverse tcp:5173 tcp:5173` face `localhost` accesibil fără certificat.

## Scenele de atracție: compoziții cinematice pe straturi

Harta 3D este doar **poarta de intrare și ecranul de progres**. Fiecare atracție este o scenă
cinematică, nu un decor 3D: ilustrații plate așezate în adâncime, fără personaje sau obiecte low-poly.

| Strat (de la fundal spre cameră) | Ce este |
|---|---|
| Backdrop fotografic | fotografie reală din parc, defocalizată (Rūķi folosește fotografia „Rūķišu Mežs" clară, cu o familie reală) |
| Siluete de pini decupate din hârtie, lumină prin copaci, particule | adâncime și atmosferă |
| Set de lemn: pergolă, felinare-cuib de viespe (Hornet Garden), masă de atelier, panou tactil, roata de mirosuri etc. | instalațiile fizice |
| Mascota ilustrată | respirație și legănare subtile |
| Recuzita reală | frunze, conuri, semințe, aluat sărat, fire, portocale, fructe de pădure, nuci… |
| Familia | copil și părinte, văzuți din spate, peste umăr |
| **AR, doar ca extensie magică** | contururi luminoase pe obiecte, modele ascunse în natură (spirala conului, forma frunzei din coroana copacilor), culori extrase din obiecte, unde sonore, amprentă |
| Prim-plan estompat | frunze defocalizate în colțuri |

Arcul fiecărei scene: **welcome** (apar decorul și mascota) → **activity** (apar recuzita reală, apoi
evidențierile AR) → **keepsake** (suvenirul călătorește de pe masă în centru și strălucește).
Suvenir există doar unde îl dă brief-ul: ornamentul din aluat sărat (Annele) și colierul (Rūķi).
La celelalte nu se inventează unul.

- **Date, nu cod:** `three/story/compositions.ts` descrie straturile (poziție în „unități de ecran" pe
  un cadru 16 × 9, adâncime `z`, moment de apariție legat de cue-urile din `pitchBeats`), evidențierile
  AR și suvenirul. `three/story/art.ts` desenează ilustrațiile (SVG/canvas) și încarcă fotografiile.
- **Parallax:** în Magic Mode camera derivă lent și înaintează ușor în cadru; câmpul vizual se alege ca
  mijlocul compoziției să încapă pe orice ecran (și pe telefon în portret). Conținutul stă puțin mai sus,
  ca subtitrările să nu acopere recuzita. Fără mișcare dacă `prefers-reduced-motion`.
- **În AR** scena devine un **pop-up** care plutește deasupra zonei, orientat spre cameră (billboard
  complet), cu harta tipărită vizibilă dedesubt. Telefonul mișcat dă parallax real.
- **Annele este scena hero:** pergolă cu felinare-cuib de viespe, masă de atelier cu frunze, conuri,
  semințe, aluat sărat, fire, lupă, copil și părinte, Annele ilustrat care îi ghidează. Celelalte patru
  folosesc același sistem, cu recuzita lor.

**ART PROVIZORIU.** Ilustrațiile de recuzită, familie și decor sunt desenate de cod (vectoriale), ca
direcția să fie demonstrabilă acum. Nu sunt arta finală. Înlocuire fără modificări de cod: pui imaginea
în `public/assets/` și o înregistrezi `ready` în `content/assets.ts` sub aceeași cheie (`loadArt` o
preferă). Mascotele celorlalți patru gardieni folosesc deocamdată mascota principală (băiatul-detectiv).

## VR (WebXR, Quest)

`src/vr/` + `Stage.enterVr()`. Același cod, o sesiune `immersive-vr` în locul adaptorului AR.

- **Pornire:** `Enter VR` apare dacă `navigator.xr.isSessionSupported('immersive-vr')` (HTTPS necesar). Orice
  eșec cade în Magic Mode cu mesaj. Sfârșitul sesiunii (headset scos, meniul Quest, Exit VR) readuce
  aplicația pe ecran, cu progresul păstrat. Starea are modul `vr` (`startVr` / `vrEnded`).
- **Interfața din headset** (`VrRig`): HTML-ul paginii nu se vede în headset, deci subtitrările, mesajul
  „Presenter", nota de siguranță, etichetele zonelor și meniul sunt desenate în 3D (`CanvasPanel`). Raza
  controllerului (Raycaster) alege zone și butoane. Nu mișcă camera niciodată (ar da rău de mișcare).
- **Machetă și trasee:** harta e o machetă de ≈1,9 m pe un piedestal, centrată pe nucleul parcului, iar scenele sunt trasee la scara omului (vezi secțiunile engleze de mai jos).
- **Ancorare:** runtime-urile pun originea spațiului „local" fie la cap, fie la podea, așa că tot conținutul
  se ancorează la poziția și direcția capului, citite după câteva cadre.
- **Quest 2:** profilul de calitate, guvernatorul de cadre, confortul și lecția de început sunt descrise în secțiunea engleză „Meta Quest 2”.
- **Testat:** pe un Quest 2 **emulat** (IWER, Meta) în Chromium: sesiune, buclă de randare, ancorare, raza
  și trigger pe o zonă, butoanele, încheierea sesiunii. **Netestat pe un headset real**: fluiditate,
  confort, lizibilitatea textului, versiunea reală de browser.

## Harta (poartă și progres)

Interimar, harta este **posterul oficial al parcului** (LVM, 2577 × 1851 px, aproape A3), descărcat de pe
atputa.lvm.lv. Diorama o folosește ca textură și o ridică în relief (lacul scobit, teritoriul parcului ca
platou, pădurea din jur mai joasă, copaci doar în pădurea exterioară, ca harta să rămână lizibilă).
Relieful se calculează din culorile hărții cu `scripts/make-relief.py`. Reperele celor 5 zone stau pe
poziții măsurate pe hartă. În Magic Mode camera încadrează nucleul parcului, nu tot posterul.

Markerul AR (`public/assets/markers/tervete-map.mind`) este compilat din aceeași hartă, deci
posterul tipărit poate fi folosit pentru a testa AR **acum**. Când vine harta finală: înlocuiești
imaginea, rulezi `scripts/make-relief.py`, recompilezi markerul (`scripts/compile-marker.cjs`) și
re-măsori `zone.mapPosition`.

## Asset-uri și drepturi

| Ce | Sursă | Stare |
|---|---|---|
| Harta (poster) și fotografiile de backdrop | site-ul oficial LVM (atputa.lvm.lv) | **provizoriu.** Drepturile aparțin LVM; echipa a confirmat că are acordul lor (de păstrat dovada scrisă), deci pot fi publice |
| Annele ilustrat | ilustrația mascotei din board-ul Figma, decupată din pagina albă | provizoriu; marginile decupajului pot fi retușate |
| Recuzită, familie, pergolă, felinare, panouri | desenate în cod | provizoriu, înlocuibile |
| Logo LVM, font Franklin Gothic | — | nu sunt incluse (licențe) |

## Performanță

- Totul se alocă o singură dată; nivelurile de calitate (`high`/`medium`/`low`) schimbă doar cât se
  desenează: pixel ratio, numărul de copaci (instanțiați), particule, umbre, emițătoare de zonă.
- Nivelul inițial vine din `hardwareConcurrency`, `deviceMemory` și tipul de pointer. Un guvernator
  urmărește timpul de cadru și coboară un nivel dacă media depășește ~27 ms. Doar în jos, ca imaginea să
  nu pâlpâie în mijlocul demonstrației.
- Copacii din fața scenei active se retrag în scenă și revin pe hartă.
- Bucla de randare se oprește când tabul e ascuns (rAF). Resursele Three.js sunt eliberate la `dispose()`.
- WebGL indisponibil: scenele, subtitrările și controalele continuă să funcționeze, cu un mesaj.

## Accesibilitate

- `prefers-reduced-motion`: fără legănare de cameră, cu tăieturi în loc de zboruri, particule și bucle
  oprite, fără animații CSS decorative. Informația rămâne (bara de progres și subtitrările).
- Toate replicile au subtitrări (`role="status"`, `aria-live="polite"`); narațiunea despre parc se
  distinge de vocea mascotei. Sunetul este opțional și nu poartă informație.
- Marcajele zonelor sunt butoane reale, cu etichete (`Open Annele: Sight, Hornet Garden. Asleep.`), în
  ordine de tab, cu focus vizibil. Panoul de prezentator se folosește complet de la tastatură.
- Culori din paleta LVM; text pe fundaluri închise opace/semi-opace, peste 7:1.

## Presupuneri (de confirmat)

Conținutul celor cinci zone urmează brief-ul întocmai. Ce urmează este scris pentru preview și marcat
`ASSUMPTION` în cod:

| Presupunere | Unde |
|---|---|
| Formularea tuturor replicilor mascotelor și a naratorului (fără activități noi) | `guardians.ts`, `pitchScript.ts` |
| Momentele vizuale și evidențierile AR (contur luminos, spirala conului, frunza ascunsă, culori, unde, amprentă) | `rewardVisual`, `three/story/compositions.ts` |
| Suvenir doar la Annele (ornament) și Rūķi (colier), cum cere brief-ul; la celelalte nu se inventează | `three/story/compositions.ts` |
| Culorile gardienilor, în afară de auriul brandului la Annele | `guardians.ts` |
| Pozițiile zonelor, măsurate pe posterul oficial; forma de relief și culorile copacilor | `zone.mapPosition`, `scripts/make-relief.py` |
| Mascota principală stă în locul celorlalți patru gardieni până vin ilustrațiile lor | `content/assets.ts` (`mascot-default`) |
| Ilustrațiile de recuzită, familie, decor și locul Arborelui (provizorii) | `three/story/art.ts`, `World.ts` |
| Denumirea locală „Iršu dārzs” (confirmată de poster: „IRŠU DĀRZS”); de validat cu echipa dacă brief-ul sursă folosește altă formă | `guardians.ts` |
| Tagline „Atklāj · Pēti · Sajūti", citit de pe panoul din ilustrația Figma | `content/brand.ts` |
| Numele letone ale zonelor vin de pe atputa.lvm.lv; „Green Classroom" nu are nume leton publicat | `guardians.ts` |
| Finala: text, durată (24 s) și faptul că arată mereu toți cei cinci gardieni | `pitchScript.ts` |
| Revenire pe hartă după scenă: doar când povestea s-a terminat ȘI vizitatorul a făcut activitatea (nu se completează singură) | `AttractionScene.tsx`, `PropSet.completed` |
| Interfața în engleză (o singură limbă, fără sistem de localizare) | tot `src/` |

## Teste

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

- Conținut: toți gardienii au câmpurile, scenele au 20–40 s, cue-urile sunt complete, siguranța la
  Taste, fiecare cheie de asset are implementare.
- Stare: tranziții, `next`/`prev` inverse, restart, determinism, fallback AR.
- Flux integrat (jsdom, cu un `Stage` fals): Magic Mode complet până la finală, controale de
  prezentator, scurtături, mesaje AR și recuperare.
- 3D fără WebGL: zonele de pe hartă și scenele pe straturi rulează pe toată durata, în ecran și în pop-up AR, cu și fără mișcare, fără NaN; compozițiile sunt legate de biblioteca de artă; suvenirurile urmează brief-ul.
- AR: adaptorul Mock și căile de cădere ale MindAR.

Verificarea vizuală (capturi în Chromium cu WebGL software) este descrisă în `docs/test-checklist.md`.
Testarea pe un telefon real rămâne manuală.


## 3D scenes and pointer interaction (VR-first)

Attractions are real 3D scenes (`src/three/forest/`), not layered illustrations:

- `ForestEnvironment`: photographed misty-pine sky dome (also the image-based light), PBR forest floor, pine
  trunks, and decimated CC0 saplings, ferns, rocks and stumps, all placed from a seed. Quest-friendly: instanced
  trunks, no real-time shadows in the headset, fog hides the edge of the world.
- `ForestScene` + `props/*.ts`: one prop set per guardian on a workshop table (or a stand), a `Gateway` (posts,
  sign with the zone name, lanterns) and the guardian's wooden statue at the start of the trail (`Monument`).
- Story timing is still the `SceneClock` and the `pitchBeats` cues: props appear on `activity`, the reward plays
  on `moment`. Interactions are an optional layer on top, so a presenter can run it hands-off.
- `interaction.ts` (`InteractionManager`): one system for headset controllers, the mouse and a finger. Items
  are `press` (tap/trigger), `grab` (carry along the ray, snap or return home) or `drag` (the scent wheel).
  Hover glows, a caption names the item, controllers buzz.
- VR: the player stands on the real floor (`local-floor`; a head-height estimate when the runtime has none). The
  map is a tabletop on a wooden table. Panels and zone labels take priority over scene
  items when they are nearer along the ray.

What each scene lets you do (all drawn from the brief's physical activities, nothing new):

| Guardian | Interactions |
| --- | --- |
| Annele | pick up leaves, cones, seeds; the magnifier reads shape / colour / pattern; press a leaf into the salted dough; the ornament rises and glows |
| Sprīdītis & Lutausis | a music clearing: hit three drums, the rainbow xylophone and a tower of seven tubular bells; each sound flies as a note to a wooden giant who wakes and dances. Behind the gateway, four carved posts (Vilks, Lūsis, Lācis, Stirna) call like a wolf, lynx, bear and roe deer when pointed at. Done when the giant has danced and all four animals have been heard |
| Rūķi | thread orange slices, berries and nuts onto the string; the necklace lifts and glows (tasting is never shown) |
| Forest Mother | spin the scent wheel; ribbons of the chosen family spiral up |
| Forest King | open the five hatches (bark, cones, moss, sand, wood); a hand-print blooms; the sensory trail appears |

In AR the same scene stands as a miniature on the printed map (look only; pointing is for Magic Mode and VR).

### Characters, voices and the forest floor

- **Characters** (`characters3d.ts`, `Monument.ts`): the Blender models, carved as the wooden statue at the start of each trail.
  The statue is the guardian's voice: its face blinks and its mouth moves while the guardian's lines play, and it shivers and
  says hello when you point at it and press. There is no second, standing character.
- **Voices**: every character says who it is and what to do in its scene, with real speech (generated, mono MP3, about
  1 MB in all, in `public/assets/audio/voices/`). `AudioEngine.speak` plays the clip of a beat (`beat.audio`), preloaded after
  the first tap; if a clip is missing it falls back to a generated babble. A line's script is its text,
  the clip, the speaker (`beat.who`) and the time slot are kept in step by `src/test/voices.test.ts`. The clips come from
  `scripts/make-voices.mjs` (Kokoro 82M, Apache-2.0, run locally; each character has its own base voice, speed and pitch)
  reading `src/content/voiceLines.json`, where the spoken text can differ from the written line (names respelled for the
  voice, e.g. "Spree-dee-tis"). To change a line: edit the JSON and the beat in `guardians.ts`, rerun the script, then retime the
  beats (it writes the clip lengths to `src/content/voiceDurations.json`). To replace a voice with a real recording, drop an MP3
  of the same name in that folder. The finale lines are not voiced yet.
- **Sounds**: pick, drop, tap, wooden notes, bird, leaves, wind, knock, plucking a mushroom, basket, lantern bell,
  sign creak, a hop, a tick when something is hovered, and an ambience of wind gusts and a distant woodpecker.
- **Mushrooms** (`mushrooms.ts`): fly agaric, porcini, chanterelle and birch bolete on the forest floor of every
  scene. Grab one to pick it (it leaves a hole), let go over the wicker basket to collect it. The signs say
  "look, never taste" (and "poisonous" for the fly agaric), in line with the Taste scene's safety note. This is an
  addition for VR play, not one of the park's activities from the brief.
- **Everything is pokeable**: lanterns (bell), trail sign (creak), ferns and young pines (rustle), stumps and rocks
  (knock), the guardian, the basket, every prop.

### Walking, the river, the animals and "you do it" (latest round)

- **Chest-height layout**: the workshop table's top is at 1.0 m, 0.95 m ahead (`propKit.ts` `TABLE`), props and
  panels sit on or just above it. In Magic Mode the camera looks at about 1.0 m
  from 1.8 m; in VR the floor is `local-floor` (or the head minus 1.6 m when the runtime reports no floor).
- **A bigger world, no visible circle**: the forest is ~240 m of ground with 380 instanced trunks (9–85 m out, never
  on the river), 260 shrubs, stones and litter; the sky and ground follow the viewer (`ForestEnvironment.follow`) so
  the horizon is always misty forest. Fog (`FogExp2` 0.03) hides the edges.
- **Locomotion in VR** (`VrRig.locomote`): the head's reference space is offset (`getOffsetReferenceSpace`), so the
  whole scene stays put while you move through it. Left stick: smooth walking, relative to where you look; right
  stick left/right: snap turn (30° steps, about the head); right stick pushed forward: a ray to the floor with a
  ring marker, and releasing teleports you there (only to the prepared spots in front of the activities, see "Teleport spots"). The HUD follows the head lazily; the map and menu are world-fixed. Magic Mode has no walking.
- **The map in VR** is a tilted lectern map (`layout.ts`: scale 0.24, 0.3 m below the eyes, 1.15 m ahead, tilt 1 rad
  so it faces the eyes), with an emissive material so the printed text is legible in fog, and a pedestal.
- **River** (`River.ts`): a winding ribbon (`RIVER_PATH`) with scrolling ripple normals, a glint layer, banks, stones
  and reeds. `AudioEngine.startRiver` loops filtered noise through a HRTF `PannerNode` placed at the nearest point of
  the river (`World.riverNearest`), and the `AudioListener` follows the head (`Stage.viewer` → `onSpatial` →
  `AudioEngine.setSpatial`), so the water is louder and from the right side as you walk. It only sounds in the forest
  scenes and fades with distance.
- **Room-scale first** (except the Hearing trail, which is spread out on purpose): in the table scenes everything is within
  about 1–4 m of where you start, so physical steps inside a ~2×2 m play area are enough; stick and teleport are only for
  going further.
- **Animals** (`Fauna.ts`): two roe deer by the river, a squirrel on a log, a hedgehog, a hare, a woodpecker on a
  trunk, and a few birds overhead. They idle (head turn, ear flick, tail, pecking) and every one is pointable: a
  press makes it hop, snort, chatter, snuffle, thump or peck. Their spots (`FAUNA_SPOTS`) are kept free of plants.
  Animal species and sizes are our choice of typical Tērvete fauna, not taken from the brief.
- **Activities do not complete themselves**: each prop set exposes `completed` (Sight: the leaf imprint pressed and the
  ornament risen; Hearing: every sound source found; Taste: the necklace threaded; Smell: every scent landed; Touch: all
  five hatches felt). The story clock still runs on its own (a presenter can still watch hands-off up to the reward
  cue), but the scene ends, and returns to the map, only when the clock has ended **and** `activityDone()` is true. While
  waiting, a hint says so ("do the activity to continue" in the headset prompt and under the stage).
  Covered by `src/test/forest.test.ts` (nothing completes unattended; five hatches complete Touch).

### Hearing: the sound trail (`props/austina.ts`, `hearingKit.ts`)

Built from the team's reference photos (a music park, a bell tower, carved animal sound-posts), laid out like stops along a
real trail rather than in one spot: the stations stand in a line along the path (positions in `trails.ts`): the rainbow
xylophone, three drums, the tower of seven tubular bells, then an avenue of four carved animals (Vilks, Lūsis, Lācis,
Stirna), and the giant sleeps on the far bank of the river. A glowing beacon and a pulse mark each station you have not
played yet; walk or teleport to the next one.
Every hit spawns a ♪ that flies across to the giant and wakes him a little more (more for a different instrument than the
last hit); the meter decays slowly, so steady, varied playing wins. Done when he has danced and all four animals have been
heard. The animal calls, drums and bells are synthesised in `AudioEngine` (no audio files, nothing to license); they are
placeholders for real recordings. The hanging sign of the gateway is slid left so the giant's face is not hidden, the
Nothing floats straight ahead in a scene, and `ForestEnvironment` keeps plants off the
trail and stations. Room-scale note: this scene deliberately needs a few steps or a teleport between stations.

### The Dwarf Town (setting of the Taste scene) (`DwarfTown.ts`)

The Taste scene no longer stands in the forest clearing: `World.playAttraction` switches `ForestEnvironment.setTownMode(true)`
for it, which hides the trees, undergrowth, river and animals and shows Rūķīšu ciems instead (the sky, fog and light stay).
Modelled from an aerial photograph of the real village at dwarf scale (walls ~1.9 m): a round paved plaza (a pattern of
stone bands, scallops and radial joints, a low kerb), nine lamp posts, an octagonal pavilion, and about fifty cottages in
three rings facing the plaza, with plaster walls in cream, rose, mint and brick, roofs in brick red, brown and slate, steep
gables, arched doors, framed windows, chimneys, some with a round tower under a pointed hat, flower beds at the doors, round
garden trees between the houses and pine forest beyond. Two bigger houses at the back echo the red and green houses
in the photograph. All repeated parts are instanced (about 20 draw calls for the whole village). It is a setting only: the
Taste activities (the necklace now; flavour matching and baking next) are to be placed at different houses around the plaza.
The colours, roof shapes and the layout are approximations from one photo, not a survey.

### Trails in a line, and the wooden mascots at the start of each (`trails.ts`, `Monument.ts`)

Every trail is one path that leads straight ahead from the gateway to the river bank, with stations on either side about 5 m
apart, like a real trail (positions in `trails.ts`, shared by the scenes and by the forest, which keeps plants and trunks off
the path). The river bends close on the left of the start and crosses the path ~25 m ahead; the Hearing giant sleeps on the
far bank, 32 m away, and every note you play flies the whole way to him. At the start of each trail stand the guardian's
wooden statue (the Blender model re-dressed as painted, faceted wood on a painted stump with the name) and a welcome sign
with the guardian's own words from the team's artwork. Pointing at the statue makes it say hello. One character per trail:
Annele (Sight), Sprīdītis (Hearing), the Rūķis (Taste), the Forest Mother (Smell) and the Forest King (Touch), which replaced
the earlier Touch guardian.

### Stations along the trails (`props/trailStations.ts`)

Each of the Sight, Smell and Touch trails has its activities in a line along the path, in this order. The entrance comes
first and is kept clear: the player starts on the path facing the gateway, with the wooden statue and the welcome sign just
beyond it. The statue introduces itself and tells what can be done (the second spoken line). The first activity (the
table, the scent wheel or the touch panel) is not in front of the gate any more: `TrailProps` carries it to
`SIDE_STATIONS.first` (right of the path, about 6 m on), turned to face the path, with a sign like the other stations. Then
two stations beside the path. A station is a small self-contained activity with a sign, a beacon that fades when it is done, a
pulse on the first thing to try, and a rule that only the visitor can finish it. A trail is done when all of them (the first activity too, and on the Smell trail the take-home sachet) are.

| Trail | Station 2 (left, ~10 m) | Station 3 (right, ~16 m) |
| --- | --- | --- |
| Sight | **Bug hotel**: tap all seven bugs, then name how many live there | **Lookout**: point at three animals hiding in the forest (fox, owl, hare) |
| Smell | **Sniff-log boxes**: lift a lid (a coloured scent cloud rises), pick the matching card (pine, mint, juniper) | **Rub and sniff**: rub pine needles, spruce needles and oak bark between your hands until they warm and release their scent |
| Touch | **Mystery box**: reach into a hole, read the feel, pick the card (moss, pine cone, stone); the object appears on top | **Build a shelter**: lay seven branches against a ridge pole, then three bundles of moss over them |

The activities follow the team's ideas board (Sniff-Log boxes, Rub and Sniff, the touch-and-feel box with a reveal door, loose
parts and bushcraft, the bug-hotel mission of the Forest Detective handbook, and the spotting idea of Skatis' tower). VR cannot
give a smell or a feel, so the smell and touch stations are recognition games with a visual clue; this is stated on the
stations' words, not hidden. `TrailProps` combines a scene's own props with its stations; `src/test/stations.test.ts` finishes
each station the way a visitor would.

**The take-home sachet (Smell, station 4, `SachetStation`, `SIDE_STATIONS.fourth`, right of the path at ~21 m)** ends the
Smell trail, from the "Take-Home Scented Forest Sachet" idea on the ideas board. A table holds five bowls: pine needles, cedar
shavings and three dried Latvian herbs (chamomile, peppermint, linden blossom). Grab a pinch and let go over the linen pouch
(a drop anywhere else sends it back); each pinch fills the pouch a little and the sign names its smell. When all five are in,
the drawstring pulls tight and the stamp (a press item, enabled only then) swings over, presses the Forest Mother's nose onto
the pouch and releases a puff of scent: the station is done, and so is the Smell trail. In the real park the keepsake is a
physical pouch; in VR it is the print on the pouch plus the sign "take the forest home". There is no new spoken line (the
Smell clips were not re-recorded); the station speaks through its sign. The spot sits on the right because the river bends
toward the path on the left near the end (`layout.test.ts` keeps every station 2.7 m clear of it).

### The Taste trail in the Dwarf Village (`props/tasteStations.ts`)

Six activities, one at each stall around the square (the necklace at the table in the middle is the first; the others stand on a
ring about 6 m out, away from the lamp posts), each with a dwarf who says what to do when you point at them (lines in
`content/tasteLines.ts`, spoken with the Rūķis' voice):

- **Taste board**: eight foods to put in the column of the taste they belong to (sweet, sour, salty, savoury; Latvian headings);
  a knob turns the board over to show the answers.
- **Firebread**: grab a stick with dough on it and hold it over the fire; the dough goes from pale to golden to black. Golden
  (about four seconds) counts; raw or burnt goes back. Three loaves.
- **Covered kitchen** (in the pavilion): a lever makes it rain outside. Add the four ingredients, stir the bowl round and
  round, press the six lumps into balls.
- **Mushroom kitchen**: sort the ranger's basket (good ones in the pan, the others in the crate marked "never"; a wrong
  drop sends it back with a reason), then stir the pan. The sign ends with "never forage alone".
- **Berry tour**: the ranger leads you to three bushes and asks sweet or sour (blueberry, lingonberry, wild strawberry).

The **recipe passport** on a board near the start fills a stamp for each activity done; three stamps finish the trail (the
visitor's choice which). Nothing is tasted in VR. Ideas come from the team's ideas board (Dwarf Village 2.0 with workers at the
houses, trail stations matching fruit to a taste, bad-weather kitchen, mushroom cooking, firebread, ranger taste tour).

### Meta Quest 2: performance profile, comfort and the presenter

The target headset is a **Meta Quest 2** (1832 × 1920 per eye, 72 Hz). Everything below was verified in the IWER emulator and by
measurements of draw calls, not on a physical headset.

- **Profiles** (`vr/layout.ts` `VR_PROFILES`): `balanced` (render scale 1.0, foveation 0.5, medium tier) by default; the frame
  governor (`QualityGovernor` at 15.2 ms, 72 Hz is 13.9) steps down to `performance` (0.85 foveation 1, low tier: fewer trees and
  particles, the animals of the clearing off) if the headset cannot hold the frame, and never steps back up mid-session. The
  resolution scale can only be chosen when the session starts. `visual` (1.15, no foveation) exists for testing.
- **Draw calls**: the still, look-alike parts of each station, post and trail are merged (`forest/bake.ts`); anything pointed at, moving,
  transparent or marked `userData.dynamic`/`noBake` stays whole. Measured in Magic Mode (emulated, shadows pass included): Hearing about
  460 draw units, Taste 430, Sight 400 (before: 520, 510, 440). Open the page with `?debug` to inspect the scene graph from the console
  (`window.__tervete`). The next savings: the animals of the clearing (about 125 units) and the giant.
- **Sound from a place**: effects can carry a world position (`AudioEngine.play(kind, index, at)`), routed through an HRTF panner at that spot, so the drum, the bell and the wolf are heard from where they stand and the giant's thump from across the river (the river itself was already positional). Each trail has its own light (`MOODS` in `ForestEnvironment`): Sight a warm morning, Hearing clear and cool, Taste a golden afternoon, Smell a lilac mist, Touch earthy amber; the light and mist ease over ~1.5 s.
- **Comfort** (`vr/comfort.ts`, saved per visitor in the browser, never sent anywhere; changed from the headset menu with the X button):
  movement is **teleport** by default (right stick forward, let go to jump to a spot in front of an activity), smooth walking with the left stick is optional; a soft
  **vignette** darkens the edges while moving and blinks on teleports and snap turns; **seated mode** lowers the world so the table is
  within reach; **Recenter** (menu, or the A button) re-places the content where the head is and faces.
- **Presenter**: the headset menu is the visitor's (resume, map, recenter, comfort, sound, exit). Next/previous/restart and the
  "raise the prop" cues appear only after "Presenter tools" is switched on in the menu; A and B no longer skip scenes by accident.

### The first-time lesson in the headset (`vr/Tutorial.ts`, `content/tutorialLines.ts`)

The first time someone enters VR (`Comfort.seenIntro` is false in the browser's storage), a short lesson stands in the clearing before the
map (the map table is hidden until it ends). Eight steps, each waiting until the visitor really does the thing: **standing or sitting**
(buttons; sets seated mode), **teleport or smooth walking** (buttons; sets the movement), **select** a glowing orb with the trigger,
**pick up** a glowing ball and carry it to a ring, **teleport** onto a glowing circle on the ground, **snap-turn** twice, **open the
menu (X) and close it**, then **Start**. The panel (`VrRig.drawLesson`, a head-following HUD panel above the props) shows the step, a
hint and a **Skip** button on every step; the narrator says each line (clips `tutorial-*`, generated with the other voices). Finishing or
skipping saves `seenIntro`; **Menu → Show the tutorial** runs it again (and goes back to the map first). The props live in the
player's start frame (`World.vrPose()`), so they stay put while the player moves. Tested in `tutorial.test.ts` (state machine, voice
lines) and `vrRig.test.ts` (opens once, skip, replay, menu step); looked at in the IWER emulator, not on a physical Quest.

### Back button and a HUD that never overlaps itself

- **Back** is always in the same corner: top left of the screen on every screen but the welcome (`components/BackButton.tsx`: scene or
  finale → map, map → welcome, scan → welcome; nobody is un-woken), and a "← Map" panel at the top left of the view in the headset
  (scenes and finale; the map is home, and the menu also has "Back to the map").
- Screen: the title chip makes room for the button; the presenter's prop prompt shows only while the presenter panel is open, and then
  the rest keeps clear of the panel (on a phone the scene text hides behind it); zone names on a small screen show only for the
  zone pointed at; the welcome card scrolls on a short screen instead of being cut off at the top.
- Headset: the map is at table height (about 1 m), the zone labels never reach the "awaken" button, which has the spot below the map once all five are awake, and the menu hides the
  panels behind it. `vrRig.test.ts` checks the panels' rectangles as seen from
  the head. Both were also measured in the emulator (screen: every visible button, chip and zone marker on four window
  sizes; headset: panels and zone labels projected through the headset camera in the lesson, map, menu, scenes, finale, presenter mode).

### Layout test (`src/test/layout.test.ts`)

Nothing may overlap. The test builds each of the five scenes, plays it to its end so everything has popped in, and measures the
ground footprint of every solid thing (props, characters, mushrooms and basket, gateway posts, the animals of
the clearing), then fails on any overlap (touching is fine; tiny things lying on a bigger one and mushroom clusters are
allowed). It also checks that the river and its muddy bank are clear, that the Hearing trail runs between stations rather than
through one, that shrubs and trunks keep off every scene and the trail, that every solid thing is inside a plant keep-out zone
(`isBlocked`), and, for the Dwarf Town, that no two houses (compared as rotated boxes), towers, trees, lamps or the pavilion
overlap and that every house stands off the plaza. When you move something, run it: it names the two things that collide.

### Characters and zones (newer artwork)

The five characters are the team's Blender models (`public/assets/models/characters/*.glb`, decimated for a Quest 2):
Annele (Sight), Sprīdītis (Hearing, Lutausis to come), the Rūķis (Taste), the Forest Mother (Smell) and the Forest King
(Touch). The registry is `src/content/characters.ts`;
`src/three/forest/characters3d.ts` gives the face parts pivots (blink, mouth) and animates the body as one piece.
To add a character: export a GLB from Blender (one file, materials named Ink / EyeShine / MouthLine for the face parts),
drop it in that folder and add an entry to the registry. The model files carry no names: which model is which
character is an assumption (see the header of `characters.ts`). Against the first brief, Hearing and Touch swapped
zones (Hearing: Old Pine Park; Touch: Fairy Tale Forest), as on the newer map. The Taste scene has no mushroom game
(it teaches never to eat what you find in the forest).

### The screen camera follows the same order

On the screen (and in the presenter's view) the scene of Sight, Smell and Touch opens on the entrance (gateway, statue, sign;
the statue's mouth moves with its welcome) and, as the activity line starts, the camera walks on to the first activity beside
the path (`Stage.sceneCamera`). The other scenes keep the table view. Mushrooms, which can be set on the table, follow the
table to its new place (`overFirstTable` in `ForestScene`). `TrailProps.callout` carries the floating labels of the first activity
(the magnifier's reading, the scent wheel's family) to where it now stands.

### No subtitle boxes

The story is told by the voices (the statue, the narrator), so neither the screen nor the headset shows the dark boxes with the
spoken text any more. What stays: the scene title, the back button, the safety note (Taste), the "do the activity to continue"
hint, the presenter's prompt when the presenter panel is open, and the signs standing in the forest. The lines themselves still
live in `guardians.ts` (they are the scripts of the voice clips and what the presenter reads in the notes).

### Teleport spots

Teleporting goes only to prepared **spots in front of the activities**, so you always land at a good distance to reach and see
what you came for, turned toward it. Aiming the right stick forward shows a faint ring on every spot and a bigger one on the spot
the controller's ray picks (the nearest to where it hits the ground, within 2.4 m: `vr/teleport.ts`); where there is none, there
is no destination and letting go does nothing. On arrival the view is turned toward the activity (about the head, so you stay on
the spot). Each scene lists its spots (`PropSet.standSpots`, collected by `ForestScene.standSpots`, put in world coordinates by
`World.standSpots`): the entrance first (where you start), then one per activity: the first activity, each station along the
path (`TrailStation.standSpots`, about 1.3–1.8 m in front, per station), the instruments, the carved animals and the river bank
of the Hearing trail, the stalls, the three bushes of the berry tour and the passport in the Dwarf Village. In the first-time
lesson the spots are the start and its practice circle. `layout.test.ts` checks that every scene has the expected spots, that none
is inside anything solid (30 cm margin) or in the river, and that each is 1–2.6 m from what it faces. Smooth walking (a setting
in the menu, off by default) is not restricted.
