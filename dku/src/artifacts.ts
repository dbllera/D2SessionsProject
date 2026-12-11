import * as THREE from 'three';
import { box, merge, post, rod, tube } from './geo';
import type { Ctx } from './room';
import { rng } from './textures';

/**
 * Museum artifacts placed in the reading room (the "Floor3 Tea House"). Each one has an
 * invisible hit proxy; aiming at it and pressing E opens its story card (see `STORIES`).
 *
 * - Shaokao stall: a Xinjiang-style charcoal skewer cart by the south-east corner, with
 *   flickering embers and a little smoke.
 * - Landmark tower: a polished-steel scale model of the DKU Phase 2 landmark on a plinth
 *   in the north-east corner.
 */

export type StoryId = 'shaokao' | 'tower';

export interface Story {
  title: string;
  subtitle: string;
  /** Paragraphs of background. */
  about: string[];
  /** A short memory shown in quotes. Placeholder until real participants add their own. */
  memory: string;
  memoryCredit: string;
  /** Conversation starter for the portal session. */
  prompt: string;
  image: string;
  imageAlt: string;
}

const SHAOKAO_POS = { x: 6.62, z: 6.35, yaw: -Math.PI / 2 }; // counter faces west, into the room
const TOWER_POS = { x: 6.35, z: -4.3 };

export class Artifacts {
  readonly proxies: THREE.Mesh[] = [];
  readonly stories: Record<StoryId, Story>;
  private embers: THREE.MeshStandardMaterial;
  private grillLight: THREE.PointLight;
  private smoke: { sprite: THREE.Sprite; t: number; speed: number; x: number; z: number }[] = [];
  private time = 0;

  constructor(ctx: Ctx, envMap: THREE.Texture) {
    const hit = new THREE.MeshBasicMaterial({ visible: false });

    // ---------------------------------------------------------------- shaokao stall
    const stall = new THREE.Group();
    stall.position.set(SHAOKAO_POS.x, 0, SHAOKAO_POS.z);
    stall.rotation.y = SHAOKAO_POS.yaw;
    ctx.scene.add(stall);

    const red = new THREE.MeshStandardMaterial({ color: '#a8231b', roughness: 0.45, metalness: 0.3 });
    const steel = new THREE.MeshStandardMaterial({
      color: '#b9bec4',
      roughness: 0.3,
      metalness: 1,
      envMap,
      envMapIntensity: 0.6,
    });
    const charcoalSteel = new THREE.MeshStandardMaterial({ color: '#1b1a19', roughness: 0.7, metalness: 0.6 });
    const W = 1.7; // along local x
    const D = 0.72; // along local z (front = +z)
    const add = (g: THREE.BufferGeometry, m: THREE.Material, cast = true) => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = cast;
      o.receiveShadow = true;
      stall.add(o);
      return o;
    };

    // cart body, steel trim and wheels
    add(box(W, 0.78, D, 0, 0.47, 0), red);
    add(merge([box(W + 0.02, 0.03, D + 0.02, 0, 0.87, 0), box(W + 0.02, 0.03, D + 0.02, 0, 0.09, 0)]), steel);
    const wheels: THREE.BufferGeometry[] = [];
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const w = new THREE.CylinderGeometry(0.07, 0.07, 0.04, 16);
        w.rotateZ(Math.PI / 2);
        w.translate(sx * (W / 2 - 0.15), 0.07, sz * (D / 2 - 0.08));
        wheels.push(w);
      }
    }
    add(merge(wheels), charcoalSteel);

    // charcoal trough along the front edge, ember bed inside
    const tw = 1.36;
    const tz = 0.16;
    add(
      merge([
        box(tw, 0.16, 0.025, 0, 0.96, tz + 0.15),
        box(tw, 0.16, 0.025, 0, 0.96, tz - 0.15),
        box(0.025, 0.16, 0.3, -tw / 2, 0.96, tz),
        box(0.025, 0.16, 0.3, tw / 2, 0.96, tz),
        box(tw, 0.02, 0.3, 0, 0.89, tz),
      ]),
      charcoalSteel,
    );
    this.embers = new THREE.MeshStandardMaterial({
      color: '#2a1008',
      emissive: '#ff5a14',
      emissiveIntensity: 2.2,
      roughness: 1,
    });
    const R = rng(77);
    const coals: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 70; i++) {
      const s = 0.025 + R() * 0.025;
      coals.push(box(s, s * 0.7, s, (R() - 0.5) * (tw - 0.08), 0.915 + R() * 0.02, tz + (R() - 0.5) * 0.24, R() * 3));
    }
    add(merge(coals), this.embers, false);

    // lamb skewers resting across the trough
    const stick = new THREE.MeshStandardMaterial({ color: '#d9c39a', roughness: 0.8 });
    const meat = new THREE.MeshStandardMaterial({ color: '#6e2a17', roughness: 0.75 });
    const fat = new THREE.MeshStandardMaterial({ color: '#e8cfa8', roughness: 0.6 });
    const sticks: THREE.BufferGeometry[] = [];
    const meats: THREE.BufferGeometry[] = [];
    const fats: THREE.BufferGeometry[] = [];
    const nSkewers = 16;
    for (let i = 0; i < nSkewers; i++) {
      const x = -tw / 2 + 0.08 + (i / (nSkewers - 1)) * (tw - 0.16);
      const y = 1.055;
      sticks.push(rod(new THREE.Vector3(x, y, tz - 0.2), new THREE.Vector3(x, y, tz + 0.34), 0.004, 5));
      for (let k = 0; k < 5; k++) {
        const z = tz - 0.1 + k * 0.045;
        const g = box(0.03, 0.026, 0.034, x, y, z, 0, (R() - 0.5) * 0.4, (R() - 0.5) * 0.4);
        (k % 2 === 1 && R() > 0.3 ? fats : meats).push(g);
      }
    }
    add(merge(sticks), stick, false);
    add(merge(meats), meat, false);
    add(merge(fats), fat, false);

    // back counter: tray of raw skewers, cumin and chili shakers, a cup of counted sticks
    add(box(0.5, 0.02, 0.22, 0.45, 0.9, -0.2), steel);
    const raw = new THREE.MeshStandardMaterial({ color: '#b5463a', roughness: 0.7 });
    const rawG: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 8; i++) rawG.push(box(0.4, 0.02, 0.016, 0.45, 0.92, -0.28 + i * 0.022));
    add(merge(rawG), raw, false);
    const shaker = (x: number, color: string) =>
      add(post(0.03, 0.03, 0.11, x, 0.885, -0.2), new THREE.MeshStandardMaterial({ color, roughness: 0.6 }), false);
    shaker(-0.15, '#c8942e'); // cumin
    shaker(-0.06, '#b32a18'); // chili
    add(
      post(0.045, 0.04, 0.12, -0.42, 0.885, -0.2),
      new THREE.MeshStandardMaterial({ color: '#dfe6e8', roughness: 0.2, transparent: true, opacity: 0.55 }),
      false,
    );
    const used: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 18; i++) {
      const a = R() * Math.PI * 2;
      const r = R() * 0.03;
      const lean = 0.12;
      const bx = -0.42 + Math.cos(a) * r;
      const bz = -0.2 + Math.sin(a) * r;
      used.push(
        rod(
          new THREE.Vector3(bx, 0.9, bz),
          new THREE.Vector3(bx + Math.cos(a) * lean * 0.3, 1.2 + R() * 0.05, bz + Math.sin(a) * lean * 0.3),
          0.0035,
          4,
        ),
      );
    }
    add(merge(used), stick, false);

    // canopy: four posts, striped awning, lit sign
    const posts: THREE.BufferGeometry[] = [];
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) posts.push(post(0.016, 0.016, 1.45, sx * (W / 2 - 0.03), 0.86, sz * (D / 2 - 0.03), 8));
    add(merge(posts), steel);
    const awning = new THREE.Mesh(
      new THREE.PlaneGeometry(W + 0.2, 0.95),
      new THREE.MeshStandardMaterial({ map: stripeTexture(), roughness: 0.85, side: THREE.DoubleSide }),
    );
    awning.position.set(0, 2.38, 0.1);
    awning.rotation.x = -Math.PI / 2 + 0.55;
    awning.castShadow = true;
    stall.add(awning);
    const signCanvas = signTexture();
    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    signTex.anisotropy = 8;
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(W, W / 4),
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: '#ffffff',
        emissiveMap: signTex,
        emissiveIntensity: 0.55,
        roughness: 0.6,
      }),
    );
    sign.position.set(0, 2.08, D / 2 + 0.03);
    stall.add(sign);

    // two red plastic stools beside the cart
    const stoolMat = new THREE.MeshStandardMaterial({ color: '#c62a22', roughness: 0.5 });
    const stools: THREE.BufferGeometry[] = [];
    const stoolSpots = [
      { x: 6.85, z: 7.85 },
      { x: 6.35, z: 8.2 },
    ];
    for (const s of stoolSpots) {
      stools.push(post(0.15, 0.13, 0.03, s.x, 0.42, s.z, 20));
      stools.push(post(0.13, 0.17, 0.42, s.x, 0, s.z, 20));
      ctx.world.circle(s.x, s.z, 0.18, 'stool');
    }
    const stoolMesh = new THREE.Mesh(merge(stools), stoolMat);
    stoolMesh.castShadow = stoolMesh.receiveShadow = true;
    ctx.scene.add(stoolMesh);

    // warm glow over the grill (flickers in update)
    this.grillLight = new THREE.PointLight('#ff8a3c', 2.2, 4.5, 2);
    this.grillLight.position.set(0, 1.35, tz + 0.1);
    stall.add(this.grillLight);

    // a few soft smoke puffs drifting up from the coals
    const smokeMat = new THREE.SpriteMaterial({
      map: puffTexture(),
      color: '#d8d2cc',
      transparent: true,
      depthWrite: false,
      opacity: 0,
    });
    for (let i = 0; i < 14; i++) {
      const sp = new THREE.Sprite(smokeMat.clone());
      const p = {
        sprite: sp,
        t: i / 14,
        speed: 0.22 + R() * 0.12,
        x: (R() - 0.5) * (tw - 0.2),
        z: tz + (R() - 0.5) * 0.15,
      };
      stall.add(sp);
      this.smoke.push(p);
    }

    // collision and hit proxy (in world space)
    ctx.world.obb(SHAOKAO_POS.x, SHAOKAO_POS.z, D / 2 + 0.02, W / 2 + 0.02, 0, 'shaokao');
    const sp = new THREE.Mesh(new THREE.BoxGeometry(W, 1.9, D + 0.1), hit);
    sp.position.set(0, 1.25, 0);
    sp.userData.story = 'shaokao' satisfies StoryId;
    stall.add(sp);
    this.proxies.push(sp);

    // ---------------------------------------------------------------- landmark tower model
    const tower = new THREE.Group();
    tower.position.set(TOWER_POS.x, 0, TOWER_POS.z);
    tower.rotation.y = -Math.PI / 2 + 0.35; // slit faces the room
    ctx.scene.add(tower);
    const stone = new THREE.MeshStandardMaterial({ color: '#e9e6df', roughness: 0.55 });
    const chrome = new THREE.MeshStandardMaterial({
      color: '#eef1f4',
      metalness: 1,
      roughness: 0.12,
      envMap,
      envMapIntensity: 0.75,
      side: THREE.DoubleSide,
    });
    const plinthH = 0.78;
    const pl = new THREE.Mesh(
      merge([box(0.66, plinthH, 0.66, 0, plinthH / 2, 0), box(0.74, 0.04, 0.74, 0, plinthH + 0.02, 0)]),
      stone,
    );
    pl.castShadow = pl.receiveShadow = true;
    tower.add(pl);
    // stepped base disc, as on the lawn
    const base = new THREE.Mesh(
      merge([post(0.3, 0.31, 0.025, 0, plinthH + 0.04, 0, 40), post(0.24, 0.25, 0.02, 0, plinthH + 0.065, 0, 40)]),
      stone,
    );
    base.receiveShadow = true;
    tower.add(base);

    const y0 = plinthH + 0.085;
    const H = 1.55; // model height above the base
    const waist = 0.36 * H; // where the ribs gather into the closed shell
    const rWaist = 0.1;
    // closed upper shell: a bullet profile, split by a narrow vertical slit
    const prof: THREE.Vector2[] = [];
    const N = 40;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const r = rWaist * Math.pow(1 - t, 0.62) * (1 + 0.18 * Math.sin(t * Math.PI * 0.9));
      prof.push(new THREE.Vector2(Math.max(r, 0.0005), waist + t * (H - waist)));
    }
    const slit = 0.045;
    const shellG: THREE.BufferGeometry[] = [];
    for (const start of [slit, Math.PI + slit]) {
      const g = new THREE.LatheGeometry(prof, 48, start, Math.PI - 2 * slit);
      g.translate(0, y0, 0);
      shellG.push(g);
    }
    // a slim spine standing in the slit
    shellG.push(post(0.006, 0.008, H * 0.97, 0, y0, 0, 8));
    // ribs: fan out from the shell down to a wider ring on the base
    const nRibs = 28;
    for (let i = 0; i < nRibs; i++) {
      const a = (i / nRibs) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      if (Math.abs(c) < 0.12) continue; // keep the slit open at the front and back
      const pts = [
        new THREE.Vector3(c * rWaist * 0.95, y0 + waist + 0.12, s * rWaist * 0.95),
        new THREE.Vector3(c * rWaist * 1.02, y0 + waist, s * rWaist * 1.02),
        new THREE.Vector3(c * 0.13, y0 + waist * 0.45, s * 0.13),
        new THREE.Vector3(c * 0.2, y0 + 0.005, s * 0.2),
      ];
      shellG.push(tube(pts, 0.0045, 20, 5));
    }
    const shell = new THREE.Mesh(merge(shellG), chrome);
    shell.castShadow = true;
    tower.add(shell);
    // small brass plaque on the plinth front
    const plaque = new THREE.Mesh(
      box(0.3, 0.12, 0.008, 0, plinthH - 0.2, 0.334),
      new THREE.MeshStandardMaterial({ color: '#c9a259', metalness: 1, roughness: 0.35 }),
    );
    tower.add(plaque);
    ctx.world.obb(TOWER_POS.x, TOWER_POS.z, 0.38, 0.38, tower.rotation.y, 'tower-model');
    const tp = new THREE.Mesh(new THREE.BoxGeometry(0.8, plinthH + H + 0.1, 0.8), hit);
    tp.position.set(0, (plinthH + H) / 2, 0);
    tp.userData.story = 'tower' satisfies StoryId;
    tower.add(tp);
    this.proxies.push(tp);

    this.stories = {
      shaokao: {
        title: 'Xinjiang shaokao stall',
        subtitle: '新疆烤串 · lamb skewers over charcoal',
        about: [
          'Shaokao (烧烤) is Chinese barbecue. The Xinjiang style is lamb chuanr: small cubes of meat and fat threaded on a skewer, grilled over a long charcoal trough, and dusted with cumin, chili flakes and salt.',
          'It started as the street food of China’s far northwest and became late-night food in almost every Chinese city. Stalls tend to open after dark, and orders are counted by the empty sticks left in a cup on the table.',
        ],
        memory:
          'After the last seminar of finals week, six of us walked off campus to the shaokao place by the bus stop. Someone ordered forty skewers “to start.” Nobody kept count, so the owner did it for us, by the pile of sticks. We sat on red plastic stools until the coals went grey.',
        memoryCredit: 'Sample memory, written for this prototype. Replace it with one from a real session.',
        prompt:
          'What do you eat at midnight after a long week, and who do you eat it with? Is there a place on your campus everyone ends up at?',
        image: shaokaoImage(signCanvas),
        imageAlt: 'Illustration of a red Xinjiang skewer cart with a glowing charcoal trough and lamb skewers',
      },
      tower: {
        title: 'The landmark tower (scale model)',
        subtitle: 'Duke Kunshan University · Phase 2 campus',
        about: [
          'A scale model of the polished stainless-steel tower that rises about 28 metres over the Phase 2 lawn. Its design pays homage to Duke Kunshan’s Chinese and American identities. It stands next to a water feature laid out like a map of the world.',
          'Up close, a single slit runs the full height of the shell. Near the ground the steel opens into a ring of thin ribs, so it reflects the sky and the people walking past.',
        ],
        memory:
          'The upperclassmen tell every new student the same thing: go to the tower at dusk. The steel turns pink, then gold, then grey. I called home from the edge of the lawn at 7 p.m., when it was 7 a.m. there, and turned the camera around so they saw the tower instead of me.',
        memoryCredit: 'Sample memory, written for this prototype. Replace it with one from a real session.',
        prompt: 'Which landmark do people tell you to see first on your campus, and when is the best time to go?',
        image: './reference/dku-tower.jpg',
        imageAlt: 'The stainless-steel landmark tower on the DKU lawn at dusk',
      },
    };
  }

  update(dt: number) {
    this.time += dt;
    const t = this.time;
    const flick = 0.85 + 0.1 * Math.sin(t * 7.3) + 0.06 * Math.sin(t * 13.1 + 1.7) + 0.04 * Math.sin(t * 23.0);
    this.embers.emissiveIntensity = 2.2 * flick;
    this.grillLight.intensity = 2.2 * flick;
    for (const p of this.smoke) {
      p.t += dt * p.speed;
      if (p.t > 1) p.t -= 1;
      const life = p.t;
      p.sprite.position.set(p.x + Math.sin(t * 0.8 + p.x * 9) * 0.05 * life, 1.1 + life * 0.9, p.z + life * 0.08);
      const s = 0.12 + life * 0.35;
      p.sprite.scale.set(s, s, s);
      (p.sprite.material as THREE.SpriteMaterial).opacity = 0.16 * Math.sin(Math.PI * life);
    }
  }
}

// ---------------------------------------------------------------- canvas art

function stripeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? '#f1ece2' : '#b8261c';
    g.fillRect(i * 32, 0, 32, 64);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function signTexture(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#c8261b');
  grad.addColorStop(1, '#8e1610');
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 256);
  g.strokeStyle = '#f3c24a';
  g.lineWidth = 8;
  g.strokeRect(14, 14, 996, 228);
  g.fillStyle = '#ffe9a8';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 118px "PingFang SC", "Noto Sans SC", "Microsoft YaHei", "Heiti SC", sans-serif';
  g.fillText('新疆烤串', 512, 104);
  g.font = '600 38px system-ui, -apple-system, "Segoe UI", sans-serif';
  g.fillStyle = '#ffffff';
  g.fillText('XINJIANG SHAOKAO  ·  LAMB CHUANR  ·  OPEN LATE', 512, 200);
  return c;
}

function puffTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** A small illustration for the story card (no photo exists yet): night sky, cart, embers, sign. */
function shaokaoImage(sign: HTMLCanvasElement): string {
  const c = document.createElement('canvas');
  c.width = 800;
  c.height = 600;
  const g = c.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, 600);
  sky.addColorStop(0, '#0d1424');
  sky.addColorStop(1, '#2a1a1a');
  g.fillStyle = sky;
  g.fillRect(0, 0, 800, 600);
  const glow = g.createRadialGradient(400, 380, 10, 400, 380, 330);
  glow.addColorStop(0, 'rgba(255,120,40,0.55)');
  glow.addColorStop(1, 'rgba(255,120,40,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, 800, 600);
  g.drawImage(sign, 120, 70, 560, 140);
  // cart
  g.fillStyle = '#a8231b';
  g.fillRect(150, 400, 500, 150);
  g.fillStyle = '#c3c8cc';
  g.fillRect(140, 395, 520, 8);
  // trough + embers
  g.fillStyle = '#1b1a19';
  g.fillRect(180, 350, 440, 50);
  const R = rng(5);
  for (let i = 0; i < 160; i++) {
    g.fillStyle = `rgba(255,${80 + Math.floor(R() * 110)},20,${0.6 + R() * 0.4})`;
    g.fillRect(185 + R() * 430, 362 + R() * 30, 5 + R() * 6, 4 + R() * 4);
  }
  // skewers
  for (let i = 0; i < 14; i++) {
    const x = 200 + i * 30;
    g.strokeStyle = '#d9c39a';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(x, 300);
    g.lineTo(x + 12, 375);
    g.stroke();
    for (let k = 0; k < 4; k++) {
      g.fillStyle = k % 2 ? '#e8cfa8' : '#6e2a17';
      g.fillRect(x + k * 2.2 - 4, 310 + k * 14, 11, 11);
    }
  }
  // smoke
  for (let i = 0; i < 26; i++) {
    g.fillStyle = `rgba(220,215,210,${0.05 + R() * 0.06})`;
    g.beginPath();
    g.arc(220 + R() * 360, 180 + R() * 150, 20 + R() * 40, 0, Math.PI * 2);
    g.fill();
  }
  return c.toDataURL('image/jpeg', 0.85);
}
