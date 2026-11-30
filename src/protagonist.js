import * as THREE from 'three';
import { HEROINE_ATLAS_META, HEROINE_ATLAS_URL } from './heroineAtlasData.js';

const ANCHORS = {
  archway: [0.4, 0.15, 22.4],
  sakura: [1.8, 2.24, 2.15],
  library: [1.25, 4.62, -6.75], // measured: fully visible from the tour camera during the library hold
  lingbo: [15.4, 0.642, -7.8],
  overview: [0.4, 0.15, 22.4],
};

// What she does when she arrives at each stop (one-shot, then back to idle)
const ARRIVAL_ANIM = {
  archway: 'wave',
  sakura: 'victory',
  library: 'cast',
  lingbo: 'wave',
  overview: 'victory',
};
// Looping activity while she stays at a stop (instead of plain idle breathing)
const STATION_LOOP = { library: 'read' };

const CHAR_HEIGHT_M = 1.35;
const CHAR_PX = 88;
const CHAR_CENTER_COL = 57;

const IDLE_FRAME_MS = 340;      // calm idle breathing (~340 ms/frame)
const IDLE_ACT_MIN_S = 9;       // while idle: one small action (look around, stretch, wave...) every 9-15 s
const IDLE_ACT_MAX_S = 15;
const SIT_AFTER_S = 30;         // standing still this long: sit down hugging her knees until she moves again
const STATION_DELAY_S = 2.0;    // settle for a moment before starting a stop's looping activity
const RUN_SPEED = 3.2;          // units / s along the route in free-explore mode
const STROLL_SPEED = 1.25;      // calm walk for short hops
const STROLL_MAX_DIST = 7;      // route distances shorter than this are walked, not run
const ARRIVE_WALK_DIST = 2.5;   // ease into a calm walk for the last stretch of every trip
const ROUTE_RESAMPLE = 0.2;     // polyline resample spacing (world units)
const GROUND_MIN_NORMAL_Y = 0.5;
const HOLD_FRAC = 0.4;          // during a tour leg, hold at the stop for the first ~40 %
const BILLBOARD_Z_OFFSET = 0.3; // pull the wide sprite plane toward the camera so it does not clip walls
const ONE_SHOT_LOOPS = { cast: 2, victory: 3, hurt: 1, down: 1, wave: 2, look: 2, stretch: 1 };
// idle actions and their relative weights
const IDLE_ACTS = [['look', 3], ['stretch', 2], ['wave', 1], ['cast', 1], ['victory', 1]];

// Tour stop order must line up with cameraRig.getAutoplayStops() (archway, sakura, library, lingbo, overview).
const ROUTE_STOP_ORDER = ['archway', 'sakura', 'library', 'lingbo'];

/**
 * Route archway -> sakura -> library -> lingbo. Each entry is [x, z, hintedY] or
 * [x, z, hintedY, flightPeakY].
 * - Ground segments are resampled and SNAPPED to real ground (raycast down onto the ground groups,
 *   upward-facing hit closest to the hinted y).
 * - An entry with a 4th value ends a FLIGHT segment: she spreads her wings and glides from the
 *   previous point to this one on a steep-launch arc that peaks at flightPeakY. Used only where no
 *   walkway exists: the terrace balustrade and the sheer east terrace edge above the lake (no stair
 *   to the pier). The dormitory is crossed on foot through its central arch passage and the 百步梯.
 *   Peaks clear the measured obstacles (feet height): dormitory pavilion roofs 6.76, library gate 5.6,
 *   terrace balustrade 5.39, terrace east corner ~5.4, lakeside pavilion roof ~2.0. The rotunda (dome finial ~9.55) is walked around, not flown over: a glide
 *   high enough to clear it leaves the tour camera's frame.
 */
const ROUTE_WAYPOINTS = [
  // --- archway plaza, through the central opening of the archway, up the open lower flight ---
  [0.4, 22.4, 0.15],
  [0.5, 20.0, 0.15],
  [0.5, 17.5, 0.15],
  [0.5, 15.5, 0.15],   // through the arch (between pillars at x -2.42 / +2.42)
  [0.5, 13.5, 0.15],
  [0.4, 11.0, 0.14],
  [0.3, 9.5, 0.13],
  [0.2, 8.3, 0.12],    // foot of the open lower flight
  [0.0, 7.6, 0.45],
  [0.0, 6.6, 0.97],
  [0.0, 5.6, 1.50],
  [0.0, 4.8, 1.85],
  [0.0, 4.3, 2.14],    // top of the flight, sakura terrace level
  // --- cross to the sakura terrace stop ---
  [0.6, 3.9, 2.14],
  [1.2, 3.0, 2.13],
  [1.6, 2.5, 2.13],
  [1.8, 2.15, 2.17],   // sakura stop
  // --- on foot through the dormitory's central arch passage and up the 百步梯 onto the library terrace ---
  [1.2, 1.9, 2.17],
  [0.4, 1.45, 2.17],
  [0.0, 1.0, 2.17],        // in front of the central arch (portal face z 0.72)
  [0.0, 0.5, 2.23],        // first passage step
  [0.0, -0.8, 2.48],
  [0.0, -2.14, 2.73],      // last passage step at the north portal (arch crown 4.27)
  [0.0, -2.45, 2.73],      // landing outside the portal
  [0.0, -2.55, 2.80],      // foot of the upper flight
  [0.0, -4.45, 3.91],      // under the bridge beam (soffit 5.48)
  [0.0, -5.62, 4.595],     // top of the flight, flush with the library forecourt
  [0.5, -6.2, 4.60],
  [1.25, -6.75, 4.62],     // library stop
  // --- around the rotunda: terrace south edge -> courtyard -> lakeside promenade -> pier ---
  [3.0, -5.6, 4.59],
  [3.6, -5.0, 4.59],       // terrace south edge, in front of the balustrade (top 5.39)
  [5.0, -3.3, 2.10, 6.4],  // FLIGHT: short glide over the balustrade down into the open courtyard
  [6.5, -3.3, 2.10],
  [7.45, -3.3, 2.12],      // east end of the courtyard, ~0.6 short of the terrace-edge railing (x 8.08)
  // FLIGHT onto the pier deck, over the terrace's east corner (~5.4) and the low roof (~2.0) of the
  // lakeside pavilion, which leaves no walkable gap along the promenade
  [9.8, -7.6, 0.63, 7.0],
  [10.4, -8.2, 0.63],
  [13.0, -8.1, 0.63],
  [15.4, -7.8, 0.64],      // lingbo stop (pier deck)
];

/**
 * Pixel-art heroine driven by the sprite atlas. One camera-facing billboard shows one
 * atlas frame at a time. She now (a) runs along a baked, ground-snapped route during the
 * camera tour instead of teleporting, (b) walks the same route in free-explore mode, and
 * (c) stays calm when idle instead of ping-pong patrolling.
 */
export function createProtagonist(textures) {
  const group = new THREE.Group();
  group.name = 'oursongs-protagonist';

  const { cell: [CELL_W, CELL_H], columns: COLS, baseline: BASELINE, frames: FRAME_COUNT, animations: ATLAS_ANIMS } = HEROINE_ATLAS_META;
  // gliding over obstacles: the dedicated wide-wing glide frames (wings up / wings down)
  const ANIMS = { ...ATLAS_ANIMS, fly: ATLAS_ANIMS.glide || { frames: [11, 9], ms: 170 } };
  const ROWS = Math.ceil(FRAME_COUNT / COLS);
  const PX = CHAR_HEIGHT_M / CHAR_PX;

  const atlas = new THREE.TextureLoader().load(HEROINE_ATLAS_URL);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.magFilter = THREE.NearestFilter;
  atlas.minFilter = THREE.NearestFilter;
  atlas.generateMipmaps = false;
  atlas.wrapS = THREE.ClampToEdgeWrapping;
  atlas.wrapT = THREE.ClampToEdgeWrapping;
  const ATLAS_W = CELL_W * COLS;
  const ATLAS_H = CELL_H * ROWS;
  atlas.repeat.set(1 / COLS - 1 / ATLAS_W, 1 / ROWS - 1 / ATLAS_H);

  const mat = new THREE.MeshStandardMaterial({
    map: atlas,
    color: new THREE.Color('#ffffff'),
    emissive: new THREE.Color('#202636'),
    emissiveMap: atlas,
    emissiveIntensity: 0.12,
    roughness: 0.90,
    metalness: 0.0,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  });
  // Same flat sprite lighting as the old rig: a fixed up-and-toward-camera normal, desaturated light
  mat.customProgramCacheKey = () => 'heroine_atlas_norm_v1';
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <normal_fragment_begin>',
        `
        #include <normal_fragment_begin>
        normal = normalize((viewMatrix * vec4(0.0, 0.88, 0.47, 0.0)).xyz);
        nonPerturbedNormal = normal;
        `
      )
      .replace(
        '#include <lights_fragment_end>',
        `
        #include <lights_fragment_end>
        float directLum = dot(reflectedLight.directDiffuse, vec3(0.299, 0.587, 0.114));
        reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, vec3(directLum), 0.45);
        float indirectLum = dot(reflectedLight.indirectDiffuse, vec3(0.299, 0.587, 0.114));
        reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, vec3(indirectLum), 0.35);
        reflectedLight.indirectDiffuse = max(reflectedLight.indirectDiffuse, diffuseColor.rgb * 0.34);
        `
      );
  };

  const rigBillboard = new THREE.Group();
  group.add(rigBillboard);
  const rigFlip = new THREE.Group();
  rigBillboard.add(rigFlip);

  // One plane the size of an atlas cell, shifted so the feet sit on y≈0.02 and the body is centred.
  // A small +z offset pulls the plane toward the camera so the wide billboard does not slice walls behind her.
  const planeW = CELL_W * PX;
  const planeH = CELL_H * PX;
  const spriteGeo = new THREE.PlaneGeometry(planeW, planeH);
  const feetY = planeH / 2 - (BASELINE + 1) * PX;
  const centreX = (CELL_W / 2 - (CHAR_CENTER_COL + 0.5)) * PX;
  spriteGeo.translate(centreX, 0.02 - feetY, 0);
  const sprite = new THREE.Mesh(spriteGeo, mat);
  sprite.name = 'heroine-sprite';
  sprite.castShadow = false;
  sprite.receiveShadow = true;
  sprite.position.z = BILLBOARD_Z_OFFSET;
  rigFlip.add(sprite);

  function showFrame(index) {
    const i = THREE.MathUtils.clamp(index | 0, 0, FRAME_COUNT - 1);
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    atlas.offset.set(col / COLS + 0.5 / ATLAS_W, 1 - (row + 1) / ROWS + 0.5 / ATLAS_H);
  }

  // Soft radial contact AO under the feet (stays on the ground)
  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = 48;
  aoCanvas.height = 48;
  const aoCtx = aoCanvas.getContext('2d');
  const aoGrad = aoCtx.createRadialGradient(24, 24, 2, 24, 24, 22);
  aoGrad.addColorStop(0.0, 'rgba(14, 20, 38, 0.68)');
  aoGrad.addColorStop(0.55, 'rgba(14, 20, 38, 0.34)');
  aoGrad.addColorStop(1.0, 'rgba(14, 20, 38, 0.0)');
  aoCtx.fillStyle = aoGrad;
  aoCtx.fillRect(0, 0, 48, 48);
  const contactAoMat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(aoCanvas),
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const contactAoGeo = new THREE.PlaneGeometry(0.56, 0.40);
  contactAoGeo.rotateX(-Math.PI / 2);
  const contactAoMesh = new THREE.Mesh(contactAoGeo, contactAoMat);
  contactAoMesh.position.y = 0.020;
  group.add(contactAoMesh);

  // Directional silhouette shadow matching the key light's cast direction (stays on the ground)
  const dirShadowGeo = new THREE.PlaneGeometry(0.68, 1.48);
  dirShadowGeo.rotateX(-Math.PI / 2);
  dirShadowGeo.translate(0, 0, 0.62);
  const dirShadowMat = new THREE.MeshBasicMaterial({
    map: textures.chibiShadowMap(),
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    toneMapped: false,
  });
  const dirShadowMesh = new THREE.Mesh(dirShadowGeo, dirShadowMat);
  dirShadowMesh.position.y = 0.025;
  dirShadowMesh.rotation.y = Math.atan2(9.5, -30);
  group.add(dirShadowMesh);

  // ---- ground route baking ---------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  const downDir = new THREE.Vector3(0, -1, 0);
  const rayOrigin = new THREE.Vector3();
  // Sprites need a camera reference to raycast (and must be skipped as ground anyway).
  raycaster.camera = new THREE.PerspectiveCamera();

  let groundTargets = null;
  let obstacleMeshes = [];      // extra meshes for the lineOfSight debug probe only (never ground)
  let groundMeshes = null;    // flat list of Mesh objects used for ground raycasts
  let route = null;           // { points: Vector3[], cum: Float64Array, total: number, stopFrac: {id:frac} }
  let routed = false;

  function collectGroundMeshes() {
    const meshes = [];
    if (!groundTargets) return meshes;
    for (const g of groundTargets) {
      if (!g) continue;
      g.updateMatrixWorld(true);
      g.traverse((o) => {
        if (o && o.isMesh && o.matrixWorld) meshes.push(o);
      });
    }
    return meshes;
  }

  const snapNormalMat = new THREE.Matrix3();
  const snapNormal = new THREE.Vector3();
  function snapToGround(x, z, hintY) {
    if (!groundMeshes || groundMeshes.length === 0) return hintY;
    rayOrigin.set(x, hintY + 60, z);
    raycaster.set(rayOrigin, downDir);
    raycaster.far = 120;
    const hits = raycaster.intersectObjects(groundMeshes, false);
    let bestY = hintY;
    let bestD = Infinity;
    for (const h of hits) {
      if (!h.face) continue;
      snapNormalMat.getNormalMatrix(h.object.matrixWorld);
      snapNormal.copy(h.face.normal).applyMatrix3(snapNormalMat).normalize();
      if (snapNormal.y < GROUND_MIN_NORMAL_Y) continue;
      const d = Math.abs(h.point.y - hintY);
      if (d < bestD) { bestD = d; bestY = h.point.y; }
    }
    return bestY;
  }

  function bakeRoute() {
    if (!groundTargets || groundTargets.length === 0) return;
    groundMeshes = collectGroundMeshes();
    if (!groundMeshes.length) return;
    // Resample the polyline at ROUTE_RESAMPLE spacing, then snap each point to real ground.
    let totalLen = 0;
    const segLens = [];
    for (let i = 0; i < ROUTE_WAYPOINTS.length - 1; i++) {
      const a = ROUTE_WAYPOINTS[i];
      const b = ROUTE_WAYPOINTS[i + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      segLens.push(len);
      totalLen += len;
    }
    const points = [];
    const flying = [];
    const src0 = new THREE.Vector3();
    const src1 = new THREE.Vector3();
    let cum = 0;
    for (let i = 0; i < ROUTE_WAYPOINTS.length - 1; i++) {
      const a = ROUTE_WAYPOINTS[i];
      const b = ROUTE_WAYPOINTS[i + 1];
      const len = segLens[i];
      src0.set(a[0], a[1], a[2]);
      src1.set(b[0], b[1], b[2]);
      const nSteps = Math.max(1, Math.round(len / ROUTE_RESAMPLE));
      const peak = b.length > 3 ? b[3] : null;
      // flight endpoints sit on real ground; the arc between them is free-form
      const yA = peak != null ? snapToGround(a[0], a[1], a[2]) : 0;
      const yB = peak != null ? snapToGround(b[0], b[1], b[2]) : 0;
      for (let s = 0; s < nSteps; s++) {
        const t = s / nSteps;
        const x = THREE.MathUtils.lerp(a[0], b[0], t);
        const z = THREE.MathUtils.lerp(a[1], b[1], t);
        let y;
        if (peak != null) {
          // steep launch and landing: semicircle-like lift profile that peaks mid-flight
          const mid = (yA + yB) / 2;
          const lift = Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2));
          y = THREE.MathUtils.lerp(yA, yB, t) + (peak - mid) * lift;
        } else {
          y = snapToGround(x, z, THREE.MathUtils.lerp(a[2], b[2], t));
        }
        const p = new THREE.Vector3(x, y, z);
        if (points.length === 0 || p.distanceTo(points[points.length - 1]) > 1e-4) {
          points.push(p);
          flying.push(peak != null && s > 0 ? 1 : 0);
        }
      }
    }
    // the last waypoint (each segment only runs up to t < 1)
    const lastW = ROUTE_WAYPOINTS[ROUTE_WAYPOINTS.length - 1];
    points.push(new THREE.Vector3(lastW[0], snapToGround(lastW[0], lastW[1], lastW[2]), lastW[1]));
    flying.push(0);
    const cumArr = new Float64Array(points.length);
    for (let i = 1; i < points.length; i++) {
      cum += points[i - 1].distanceTo(points[i]);
      cumArr[i] = cum;
    }
    // Map each stop in ROUTE_STOP_ORDER to the nearest route fraction.
    const stopFrac = {};
    for (const id of ROUTE_STOP_ORDER) {
      const c = ANCHORS[id];
      if (!c) continue;
      let bi = 0;
      let bd = Infinity;
      for (let i = 0; i < points.length; i++) {
        const d = Math.hypot(points[i].x - c[0], points[i].z - c[2]);
        if (d < bd) { bd = d; bi = i; }
      }
      stopFrac[id] = cumArr[bi] / (cum || 1);
    }
    stopFrac.overview = 1;
    route = { points, flying: Uint8Array.from(flying), cum: cumArr, total: cum || 1, stopFrac };
    routed = true;
  }

  function routePointAtFraction(frac, out) {
    if (!route || route.points.length === 0) { out.copy(group.position); return; }
    const f = THREE.MathUtils.clamp(frac, 0, 1);
    const target = f * route.total;
    const arr = route.cum;
    const pts = route.points;
    if (target <= 0) { out.copy(pts[0]); return; }
    if (target >= arr[arr.length - 1]) { out.copy(pts[pts.length - 1]); return; }
    let lo = 0;
    let hi = pts.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid] <= target) lo = mid; else hi = mid;
    }
    const span = arr[hi] - arr[lo];
    const t = span > 1e-9 ? (target - arr[lo]) / span : 0;
    out.lerpVectors(pts[lo], pts[hi], t);
  }

  function routeIndexAt(frac) {
    const target = THREE.MathUtils.clamp(frac, 0, 1) * route.total;
    const arr = route.cum;
    let lo = 0;
    let hi = arr.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid] <= target) lo = mid; else hi = mid;
    }
    return lo;
  }

  // true while the given route fraction lies on a flight segment
  function routeFlyingAt(frac) {
    if (!route) return false;
    const i = routeIndexAt(frac);
    if (route.flying[i]) return true;
    const next = Math.min(i + 1, route.flying.length - 1);
    const pastStart = THREE.MathUtils.clamp(frac, 0, 1) * route.total - route.cum[i];
    return !!route.flying[next] && pastStart > 0.05;
  }

  // local horizontal travel direction at a route fraction (dir = +1 forward, -1 backward)
  const tanA = new THREE.Vector3();
  const tanB = new THREE.Vector3();
  function routeTangentAt(frac, dir, out) {
    const eps = 0.6 / (route ? route.total : 1);
    routePointAtFraction(frac - eps * dir, tanA);
    routePointAtFraction(frac + eps * dir, tanB);
    out.copy(tanB).sub(tanA);
    out.y = 0;
    if (out.lengthSq() > 1e-10) out.normalize();
    return out;
  }

  function travelAnim() {
    if (routeFlyingAt(curFrac)) return 'fly';
    return strolling ? 'walk' : 'run';
  }

  function routeFracNearest(pos, outDist) {
    if (!route || route.points.length < 2) return { frac: 0, dist: 0 };
    let bi = 0;
    let bd = Infinity;
    for (let i = 0; i < route.points.length; i++) {
      const d = Math.hypot(route.points[i].x - pos.x, route.points[i].z - pos.z);
      if (d < bd) { bd = d; bi = i; }
    }
    return { frac: route.cum[bi] / route.total, dist: bd };
  }

  // ---- state --------------------------------------------------------------------
  const targetPos = new THREE.Vector3(...ANCHORS.archway);
  const tmpDir = new THREE.Vector3();
  group.position.copy(targetPos);

  let currentStopId = 'archway';
  let currentMoodName = 'amber';
  let poseOverride = null;
  let facing = 1;

  // route-tour deterministic state
  let tourStops = null;         // [{ id, index, label, tStart }] from cameraRig.getAutoplayStops()
  let tourActive = false;
  let lastTourHoldId = null;
  let lastTourFrac = null;      // previous tour route fraction, to tell forward from reverse playback
  const moveDir = new THREE.Vector3();   // world travel direction (xz) while running
  let moving = false;
  let curFrac = 0;               // where along the route she currently is

  // free-explore walking state (along the route)
  let walkToFrac = null;        // target route fraction while walking
  let walkFromFrac = 0;
  let walkDir = 1;

  // animation state
  let anim = 'idle';
  let animStart = 0;
  let oneShot = null;           // { name, start } while a cast / victory plays
  let pendingArrival = null;    // stop id whose arrival animation should play once she gets there
  let idleSince = 0;
  let restSince = 0;            // when she last stopped moving (one-shot actions do not reset it)
  let nextIdleActAt = 8;
  let strolling = false;        // free mode: calm walk instead of a run
  let restartRest = false;      // set by placement/snap: restart the rest timer on the next update

  function pickIdleAct() {
    const total = IDLE_ACTS.reduce((n, [, w]) => n + w, 0);
    let r = Math.random() * total;
    for (const [name, w] of IDLE_ACTS) { if ((r -= w) < 0) return name; }
    return 'look';
  }

  function frameOf(name, t) {
    const a = ANIMS[name] || ANIMS.idle;
    const ms = name === 'idle' ? IDLE_FRAME_MS : a.ms;
    const step = Math.floor((t * 1000) / ms);
    return a.frames[step % a.frames.length];
  }
  function oneShotLength(name) {
    const a = ANIMS[name];
    return (a.frames.length * a.ms * (ONE_SHOT_LOOPS[name] || 1)) / 1000;
  }
  function playOnce(name, elapsed) {
    if (!ANIMS[name]) return;
    oneShot = { name, start: elapsed };
  }

  function refreshShadowState() {
    const isNight = currentMoodName === 'night' || currentMoodName === 'sunset' || currentMoodName === 'convergence';
    const inPorchShade = currentStopId === 'library';
    dirShadowMat.opacity = isNight ? 0.32 : inPorchShade ? 0.36 : 0.72;
    contactAoMat.opacity = isNight ? 0.62 : 0.68;
  }

  function setMood(mood) {
    currentMoodName = mood;
    const isNight = mood === 'night' || mood === 'sunset' || mood === 'convergence';
    if (isNight) {
      mat.color.set('#cfdcf5');
      mat.emissive.set('#445888');
      mat.emissiveIntensity = 0.24;
      dirShadowMesh.rotation.y = Math.atan2(-26, -5);
      dirShadowMesh.scale.set(1.0, 1.0, 0.85);
    } else {
      mat.color.set('#ffffff');
      mat.emissive.set('#202636');
      mat.emissiveIntensity = 0.12;
      dirShadowMesh.rotation.y = Math.atan2(9.5, -30);
      dirShadowMesh.scale.set(1.0, 1.0, 1.0);
    }
    refreshShadowState();
  }

  /**
   * Show a pose. Accepts the old rig's shape ({ walking, elapsed, facingX }) and, new,
   * { anim: 'idle'|'run'|'cast'|'hurt'|'down'|'victory', elapsed, facingX } or { frame: n }.
   */
  function applyPose({ walking = false, anim: name, frame, elapsed = 0, facingX = facing } = {}) {
    rigFlip.scale.x = facingX < -0.02 ? -1 : 1;
    if (Number.isInteger(frame)) { showFrame(frame); return; }
    showFrame(frameOf(name || (walking ? 'run' : 'idle'), elapsed));
  }

  // Face the direction of travel on screen, using the billboard's local +x axis (screen-right).
  function updateTravelFacing(camera) {
    if (!camera) return;
    const dx = camera.position.x - group.position.x;
    const dz = camera.position.z - group.position.z;
    const len = Math.hypot(dx, dz) || 1;
    const rx = dz / len;
    const rz = -dx / len;
    const dot = moveDir.x * rx + moveDir.z * rz;
    facing = dot < -0.02 ? -1 : 1;
  }

  function arriveAtStop(id) {
    if (!id || id === 'overview') return;
    pendingArrival = id;
  }

  // ---- tour follow (deterministic, seekable) -------------------------------------
  function followTour(progress) {
    tourActive = true;
    strolling = false;
    const p = THREE.MathUtils.clamp(progress, 0, 1);
    if (!route && groundTargets) bakeRoute();

    // Default stop table if main.js hasn't provided one yet.
    const stops = tourStops || [
      { id: 'archway', tStart: 0 },
      { id: 'sakura', tStart: 0.25 },
      { id: 'library', tStart: 0.5 },
      { id: 'lingbo', tStart: 0.75 },
      { id: 'overview', tStart: 1 },
    ];

    let seg = stops.length - 2;
    for (let i = 0; i < stops.length - 1; i++) {
      if (p < stops[i + 1].tStart) { seg = i; break; }
    }

    let atStop = null;
    moving = false;

    if (seg >= stops.length - 2 && seg === stops.length - 2) {
      // lingbo -> overview: stay at the end of the route
      const end = route ? route.stopFrac.lingbo : 1;
      routePointAtFraction(end, targetPos);
      curFrac = end;
      atStop = 'lingbo';
    } else {
      const t0 = stops[seg].tStart;
      const t1 = stops[seg + 1].tStart;
      const local = t1 > t0 ? (p - t0) / (t1 - t0) : 1;
      const f0 = route ? (route.stopFrac[stops[seg].id] ?? 0) : 0;
      const f1 = route ? (route.stopFrac[stops[seg + 1].id] ?? f0 + 0.01) : (seg + 1) / (stops.length - 1);
      if (local < HOLD_FRAC) {
        routePointAtFraction(f0, targetPos);
        curFrac = f0;
        atStop = stops[seg].id;
      } else {
        const runFrac = (local - HOLD_FRAC) / (1 - HOLD_FRAC);
        const frac = THREE.MathUtils.lerp(f0, f1, runFrac);
        routePointAtFraction(frac, targetPos);
        // face the way she is actually moving along the route: forward normally, backward when the
        // tour is scrubbed/played in reverse (e.g. the ping-pong profile banner)
        const dirSign = lastTourFrac == null || Math.abs(frac - lastTourFrac) < 1e-6
          ? (f1 >= f0 ? 1 : -1)
          : Math.sign(frac - lastTourFrac);
        routeTangentAt(frac, dirSign, moveDir);
        lastTourFrac = frac;
        curFrac = frac;
        moving = true;
      }
    }

    group.position.copy(targetPos);

    if (atStop) currentStopId = atStop;
    // arrival celebration: when we first come to rest at a new stop
    if (atStop && atStop !== 'overview') {
      if (atStop !== lastTourHoldId) {
        if (lastTourHoldId !== null) arriveAtStop(atStop);
        lastTourHoldId = atStop;
      }
    }

    const travel = travelAnim();
    if (moving && anim !== travel) { anim = travel; animStart = 0; }
    else if (!moving && anim !== 'idle' && !oneShot) { anim = 'idle'; animStart = 0; }
  }

  function setTourStops(stops) {
    if (Array.isArray(stops) && stops.length) tourStops = stops;
  }

  function setGroundTargets(groups) {
    groundTargets = Array.isArray(groups) ? groups.filter(Boolean) : [];
    route = null;
    routed = false;
    if (groundTargets.length) {
      bakeRoute();
    }
  }

  /**
   * Free-explore mode: walk along the baked route (either direction) to a stop.
   * 'overview' means stay put. Only the very first placement may snap.
   */
  function setAnchor(stopId = 'archway', snap = false) {
    tourActive = false;
    const next = stopId || 'archway';
    currentStopId = next;
    refreshShadowState();

    if (next === 'overview') {
      walkToFrac = null;
      moving = false;
      if (anim !== 'idle' && !oneShot) { anim = 'idle'; animStart = 0; }
      return;
    }

    if (!route && groundTargets) bakeRoute();

    const frac = route ? (route.stopFrac[next] ?? 0) : 0;
    const hereFrac = route ? routeFracNearest(group.position).frac : 0;

    if (snap) {
      routePointAtFraction(frac, targetPos);
      curFrac = frac;
      restartRest = true;
      group.position.copy(targetPos);
      walkToFrac = null;
      moving = false;
      if (anim !== 'idle' && !oneShot) { anim = 'idle'; animStart = 0; }
      return;
    }

    if (Math.abs(frac - hereFrac) < 1e-3) {
      walkToFrac = null;
      moving = false;
      arriveAtStop(next);
      return;
    }

    walkFromFrac = hereFrac;
    walkToFrac = frac;
    walkDir = frac > hereFrac ? 1 : -1;
    strolling = route ? Math.abs(frac - hereFrac) * route.total < STROLL_MAX_DIST : false;
    curFrac = hereFrac;
    moving = true;
    if (anim !== travelAnim()) { anim = travelAnim(); animStart = 0; }
  }

  // The sprite plane sits BILLBOARD_Z_OFFSET toward the camera. Where the route rises toward the
  // camera (looking down a stair at her, or a step just ahead of a landing) that shifted plane would
  // sink her feet into the next tread, so lift it by the route's rise over the shifted distance.
  const liftA = new THREE.Vector3();
  const liftB = new THREE.Vector3();
  function billboardLift(dx, dz) {
    if (!route || routeFlyingAt(curFrac)) return 0;
    const d = Math.hypot(dx, dz);
    if (d < 1e-4) return 0;
    const ux = dx / d;
    const uz = dz / d;
    const eps = 0.15 / route.total;
    routePointAtFraction(curFrac - eps, liftA);
    routePointAtFraction(curFrac + eps, liftB);
    const tx = liftB.x - liftA.x;
    const tz = liftB.z - liftA.z;
    const th = Math.hypot(tx, tz);
    if (th < 1e-4) return 0;
    const along = ((ux * tx + uz * tz) / th) * BILLBOARD_Z_OFFSET;   // signed distance along the route
    routePointAtFraction(curFrac, liftA);
    routePointAtFraction(curFrac + along / route.total, liftB);
    return THREE.MathUtils.clamp(liftB.y - liftA.y + 0.01, 0, 0.35);
  }

  function update(dt, elapsed, camera) {
    if (camera) {
      const dx = camera.position.x - group.position.x;
      const dz = camera.position.z - group.position.z;
      rigBillboard.rotation.y = Math.atan2(dx, dz);
      sprite.position.y = billboardLift(dx, dz);
    }

    if (poseOverride) {
      applyPose({ elapsed, ...poseOverride });
      return;
    }

    if (moving) updateTravelFacing(camera);

    if (dt <= 0) {
      // paused / scrubbed render: hold the current pose (run while moving, else idle)
      applyPose({ anim: moving ? travelAnim() : 'idle', elapsed: 0, facingX: facing });
      return;
    }

    // free-explore walking along the route
    if (walkToFrac != null && route) {
      const flyingNow = routeFlyingAt(curFrac);
      if (!flyingNow && Math.abs(walkToFrac - walkFromFrac) * route.total < ARRIVE_WALK_DIST) strolling = true;
      const speed = strolling && !flyingNow ? STROLL_SPEED : RUN_SPEED;
      const step = speed * dt / route.total;
      let next = walkFromFrac + walkDir * step;
      let arrived = false;
      if (walkDir > 0) { if (next >= walkToFrac) { next = walkToFrac; arrived = true; } }
      else { if (next <= walkToFrac) { next = walkToFrac; arrived = true; } }
      walkFromFrac = next;
      curFrac = next;
      routePointAtFraction(next, targetPos);
      routeTangentAt(next, walkDir, moveDir);
      group.position.copy(targetPos);
      if (arrived) {
        walkToFrac = null;
        moving = false;
        arriveAtStop(currentStopId);
      }
    }

    if (!walkToFrac && !tourActive) {
      moving = false;
    }

    // arrival celebration: fire once, at rest, before returning to idle
    if (!moving && pendingArrival && !oneShot) {
      playOnce(ARRIVAL_ANIM[pendingArrival] || 'victory', elapsed);
      pendingArrival = null;
    }

    if (moving || routeFlyingAt(curFrac)) {
      const travel = travelAnim();
      if (anim !== travel) { anim = travel; animStart = elapsed; }
      idleSince = elapsed;
      restSince = elapsed;
      nextIdleActAt = elapsed + IDLE_ACT_MIN_S;
    } else if (!oneShot) {
      if (restartRest) { restSince = elapsed; nextIdleActAt = elapsed + IDLE_ACT_MIN_S; restartRest = false; }
      // at rest: a stop's looping activity, sitting after a long wait, or calm idle with small actions
      const rest = elapsed - restSince;
      const station = STATION_LOOP[currentStopId];
      let base = 'idle';
      if (station && rest > STATION_DELAY_S) base = station;
      else if (!tourActive && rest > SIT_AFTER_S) base = 'sit';
      if (anim !== base) { anim = base; animStart = elapsed; }
      if (base === 'idle' && !tourActive && elapsed >= nextIdleActAt) {
        nextIdleActAt = elapsed + IDLE_ACT_MIN_S + Math.random() * (IDLE_ACT_MAX_S - IDLE_ACT_MIN_S);
        playOnce(pickIdleAct(), elapsed);
      }
    }

    if (oneShot) {
      const t = elapsed - oneShot.start;
      if (t >= oneShotLength(oneShot.name)) {
        oneShot = null;
        idleSince = elapsed;
      } else {
        applyPose({ anim: oneShot.name, elapsed: t, facingX: facing });
        return;
      }
    }
    applyPose({ anim, elapsed: elapsed - animStart, facingX: facing });
  }

  showFrame(0);

  return {
    group,
    setAnchor,
    setMood,
    setTourStops,
    setGroundTargets,
    followTour,
    setPoseOverride: (pose) => {
      poseOverride = pose || null;
      if (poseOverride) applyPose(poseOverride);
    },
    update,
    // Debug/test hooks
    getRoute: () => (route ? route.points.map((p) => [p.x, p.y, p.z]) : []),
    getStopFracs: () => (route ? { ...route.stopFrac } : {}),
    getAnimState: () => ({
      anim: poseOverride && poseOverride.anim ? poseOverride.anim : (oneShot ? oneShot.name : anim),
      moving,
      flying: routeFlyingAt(curFrac),
      facing,
      stopId: currentStopId,
      tourActive,
      routeFrac: +curFrac.toFixed(4),
    }),
    setObstacleTargets: (groups) => {
      obstacleMeshes = [];
      for (const g of groups || []) {
        if (!g) continue;
        g.updateMatrixWorld(true);
        g.traverse((o) => { if (o && o.isMesh) obstacleMeshes.push(o); });
      }
    },
    // every obstacle (trees, archway) surface in a vertical column: [y]
    probeObstacleColumn: (x, z) => {
      rayOrigin.set(x, 40, z);
      raycaster.set(rayOrigin, downDir);
      raycaster.far = 80;
      return raycaster.intersectObjects(obstacleMeshes, false).map((h) => +h.point.y.toFixed(2));
    },
    // world positions of every instance of the instanced obstacle meshes (tree crown cards etc.)
    obstacleInstancePoints: () => {
      const out = [];
      const m = new THREE.Matrix4();
      const v = new THREE.Vector3();
      for (const o of obstacleMeshes) {
        if (!o.isInstancedMesh) continue;
        for (let k = 0; k < o.count; k++) {
          o.getMatrixAt(k, m);
          v.setFromMatrixPosition(m).applyMatrix4(o.matrixWorld);
          out.push([+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2), o.name || '']);
        }
      }
      return out;
    },
    // route fraction of the route point nearest to (x, z), measured the same way the route is
    routeFracNear: (x, z) => {
      if (!route && groundTargets) bakeRoute();
      return routeFracNearest(new THREE.Vector3(x, 0, z)).frac;
    },
    // distance to the first ground/building/obstacle hit from `from` towards `to` (null = clear line of sight)
    lineOfSight: (from, to) => {
      if (!groundMeshes) groundMeshes = collectGroundMeshes();
      const a = new THREE.Vector3(...from);
      const d = new THREE.Vector3(...to).sub(a);
      const len = d.length();
      raycaster.set(a, d.normalize());
      raycaster.far = len;
      const hit = raycaster.intersectObjects(groundMeshes.concat(obstacleMeshes), false)[0];
      return hit ? +hit.distance.toFixed(3) : null;
    },
    probeGround: (x, z, hintY) => snapToGround(x, z, hintY),
    // every surface in a vertical column, top-down: [y, worldNormalY]
    probeColumn: (x, z) => {
      if (!groundMeshes) groundMeshes = collectGroundMeshes();
      rayOrigin.set(x, 40, z);
      raycaster.set(rayOrigin, downDir);
      raycaster.far = 80;
      const nm = new THREE.Matrix3();
      const wn = new THREE.Vector3();
      return raycaster.intersectObjects(groundMeshes, false).map((h) => {
        nm.getNormalMatrix(h.object.matrixWorld);
        wn.copy(h.face.normal).applyMatrix3(nm).normalize();
        return [+h.point.y.toFixed(2), +wn.y.toFixed(2)];
      });
    },
    placeAtRouteFraction: (frac) => {
      if (!route && groundTargets) bakeRoute();
      tourActive = false;
      moving = false;
      walkToFrac = null;
      routePointAtFraction(frac, targetPos);
      curFrac = frac;
      restartRest = true;
      group.position.copy(targetPos);
      const pose = routeFlyingAt(frac) ? 'fly' : 'idle';
      if (anim !== pose && !oneShot) { anim = pose; animStart = 0; }
    },
  };
}