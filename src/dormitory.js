import * as THREE from 'three';
import { mergeSafe, xform, lockStatic, roofGroup, fitBoxFacadeUVs } from './geo.js';
import { applyWorldPlanarUVs } from './materials.js';

function buildArchedGateTower(w, h, d, archR, archH) {
  const shape = new THREE.Shape();
  const hw = w * 0.5;
  const openR = archR + 0.025;
  const openH = archH + 0.025;
  shape.moveTo(-hw, 0);
  shape.lineTo(-openR, 0);
  shape.lineTo(-openR, openH - openR);
  shape.absarc(0, openH - openR, openR, Math.PI, 0, true);
  shape.lineTo(openR, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, h);
  shape.lineTo(-hw, h);
  shape.closePath();

  const g = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.015,
    bevelSegments: 2,
    curveSegments: 24,
  });
  g.translate(0, 0, -d * 0.5);
  return g;
}

function buildArchTunnelLiner(archR, archH, depth, thickness = 0.075) {
  // Solid double-sided inverted-U stone jambs + barrel-vault soffit liner (no culled strips or Z-fighting)
  const outerR = archR + thickness;
  const springY = archH - archR;
  const shape = new THREE.Shape();
  shape.moveTo(-outerR, 0);
  shape.lineTo(-outerR, springY);
  shape.absarc(0, springY, outerR, Math.PI, 0, true);
  shape.lineTo(outerR, 0);
  shape.lineTo(archR, 0);
  shape.lineTo(archR, springY);
  shape.absarc(0, springY, archR, 0, Math.PI, false);
  shape.lineTo(-archR, 0);
  shape.closePath();

  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 24,
  });
  g.translate(0, 0, -depth * 0.5);
  return g;
}

/**
 * Independent component: Old Dormitory (老斋舍) with:
 * - 4 courtyard wings featuring open skywells (天井) & sloped turquoise front glazed eaves
 * - 3 completely OPEN Roman vaulted through-archways (zero blocked doors or wing overlap!)
 * - Continuous 108-step staircase (百步梯) rising cleanly through the central arch straight up to 樱顶
 * - 3 enclosed cream-stone rooftop pavilion halls (千字文/学生会亭) with crimson windows & circular oculus gables
 */
export function createDormitoryComponent(textures, palette) {
  const group = new THREE.Group();
  group.name = 'component-old-dormitory';

  // Paving slabs get world-scale UVs matching the archway plaza's flagstone size (~1.4 units per
  // flag); default box UVs squeezed 16x22 flags into every slab, so long narrow walks read as deck boards
  const pavingGeo = (w, h, d) => applyWorldPlanarUVs(new THREE.BoxGeometry(w, h, d), 0.045, 0.038);
  const graniteGeos = [];
  const noShadowTrimGeos = [];
  const warmStoneGeos = [];
  const noShadowWarmGeos = [];
  const warmPoolMats = [];
  const poolTex = textures.bokehDot('dorm-arch-pool');

  const dormGroup = new THREE.Group();
  dormGroup.position.set(0, 2.15, -0.8);
  group.add(dormGroup);

  // Strictly confined outside gatehouse pier envelopes ([-5.52,-3.68], [-0.92,+0.92], [+3.68,+5.52])
  const wingSpecs = [
    // outer wings run from x 5.54 to x 7.14 (exactly 4 window columns, none cut); the end piers
    // butt against them, so the building stands back from the terrace edge (wall face x 8.20)
    // with a planted shrub strip in front of each end (see foliage.js)
    { wx: -6.34, wLen: 1.60 },
    { wx: -2.30, wLen: 2.72 },
    { wx: 2.30, wLen: 2.72 },
    { wx: 6.34, wLen: 1.60 },
  ];
  // Facade window grid on the wing walls, matching fitBoxFacadeUVs(…, 3.5) and the dorm facade
  // texture (4 columns per tile, map.repeat.x = 2): window columns = 8 × quarter-snapped repeats.
  // Window rows (local wall height 0..2.46): ground 0.31–0.73, first 1.12–1.54, top 1.92–2.35.
  const facadeColumns = (len) => 8 * Math.max(0.25, Math.round((len / 3.5) * 4) / 4);
  // Top-surface height (dormGroup-local y) of the pent eave at dormGroup-local z; eaves are 0.09 thick
  // boxes centred at y 1.78, z +1.32 (front, tilted +0.36 rad) / z -1.30 (rear, tilted -0.36 rad)
  const eaveTopY = (zLocal, side) => {
    const th = side > 0 ? 0.36 : -0.36;
    const zc = side > 0 ? 1.32 : -1.30;
    const dz = (zLocal - zc - 0.045 * Math.sin(th)) / Math.cos(th);
    return 1.78 + 0.045 * Math.cos(th) - dz * Math.sin(th);
  };
  wingSpecs.forEach(({ wx, wLen }) => {
    // Wing walls keep receiveShadow=true but castShadow=false so facade moldings never show sawtooth shadow acne
    const frontBarGeo = fitBoxFacadeUVs(new THREE.BoxGeometry(wLen, 2.46, 0.88), wLen, 2.46, 0.88, 3.5);
    const frontBar = new THREE.Mesh(frontBarGeo, palette.dormWallMat);
    frontBar.position.set(wx, 1.23, 0.82);
    frontBar.castShadow = false;
    frontBar.receiveShadow = true;
    dormGroup.add(frontBar);

    const rearBarGeo = fitBoxFacadeUVs(new THREE.BoxGeometry(wLen, 2.46, 0.72), wLen, 2.46, 0.72, 3.5);
    const rearBar = new THREE.Mesh(rearBarGeo, palette.dormWallMat);
    rearBar.position.set(wx, 1.23, -0.88);
    rearBar.castShadow = false;
    rearBar.receiveShadow = true;
    dormGroup.add(rearBar);

    for (const sx of [-1, 1]) {
      // End caps sit just INSIDE both facade planes (faces at z +0.46 / -2.04) and 1 cm in from the
      // wing end, so they never share a surface with a facade (that z-fought the outermost windows)
      const endWall = new THREE.BoxGeometry(0.44, 2.46, 2.40);
      xform(endWall, [wx + sx * (wLen * 0.5 - 0.23), 2.15 + 1.23, -0.8]);
      applyWorldPlanarUVs(endWall, 0.45, 0.45);
      warmStoneGeos.push(endWall);
    }

    // Recessed courtyard deck at mid-height
    const skywellFloor = new THREE.BoxGeometry(wLen - 0.75, 0.14, 1.0);
    xform(skywellFloor, [wx, 2.15 + 1.78, -0.8 + 0.02]);
    applyWorldPlanarUVs(skywellFloor, 0.45, 0.45);
    graniteGeos.push(skywellFloor);

    // Separate castShadow=false trim batch prevents shadow-map sawtooth acne on the vertical facade walls
    for (const bandY of [0.88, 1.72]) {
      const band = new THREE.BoxGeometry(wLen, 0.09, 2.60);
      xform(band, [wx, 2.15 + bandY, -0.8]);
      applyWorldPlanarUVs(band, 0.45, 0.45);
      noShadowWarmGeos.push(band); // warm sandstone: grey granite tops caught sky light as a pale blue seam line
    }
    // Pilasters stand in the gaps BETWEEN window columns (next to each end, and at the centre),
    // never across a window
    // Slim pilasters (0.10 wide, ~0.05 proud of the wall) leave a wall margin either side of the gap
    const colW = wLen / facadeColumns(wLen);
    for (const pxOff of [-wLen * 0.5 + colW, 0, wLen * 0.5 - colW]) {
      for (const sz of [-1, 1]) {
        if (pxOff !== 0) {
          // End pilasters run full height; the pent eave runs between them and dies into their sides
          const dPil = new THREE.BoxGeometry(0.10, 2.46, 0.10);
          xform(dPil, [wx + pxOff, 2.15 + 1.23, -0.8 + sz * 1.26]);
          applyWorldPlanarUVs(dPil, 0.45, 0.45);
          noShadowWarmGeos.push(dPil);
        } else {
          // Centre pilaster passes behind the eave: the lower shaft ends inside the eave body, and the
          // upper shaft's foot is cut to the eave's sloping top so it stands on the eave with no gap
          // and no shaft poking up through the tiles
          const lower = new THREE.BoxGeometry(0.10, 1.80, 0.10);
          xform(lower, [wx, 2.15 + 0.90, -0.8 + sz * 1.26]);
          applyWorldPlanarUVs(lower, 0.45, 0.45);
          noShadowWarmGeos.push(lower);
          const upper = new THREE.BoxGeometry(0.10, 2.46 - 1.80, 0.10);
          xform(upper, [wx, 2.15 + (1.80 + 2.46) * 0.5, -0.8 + sz * 1.26]);
          const up = upper.attributes.position;
          for (let i = 0; i < up.count; i++) {
            if (up.getY(i) < 2.15 + 1.81) up.setY(i, 2.15 + eaveTopY(up.getZ(i) + 0.8, sz) + 0.001);
          }
          up.needsUpdate = true;
          applyWorldPlanarUVs(upper, 0.45, 0.45);
          noShadowWarmGeos.push(upper);
        }
      }
    }
    const eaveCornice = new THREE.BoxGeometry(wLen, 0.12, 2.76);
    xform(eaveCornice, [wx, 2.15 + 2.53, -0.8]);
    applyWorldPlanarUVs(eaveCornice, 0.45, 0.45);
    noShadowTrimGeos.push(eaveCornice);

    // Pent eaves run from end pilaster to end pilaster (not into the end bays or the gate towers)
    // Eave (with its end caps) stops on the end pilasters' centre lines, so even from close perspective
    // its ends land on the pilasters rather than reading as overrunning onto the outer window columns
    const eaveLen = wLen - 2 * colW - 0.04;
    const eaveMat = palette.glazedEaveMat || palette.glazedTileMat;
    const capMat = palette.glazedEaveCapMat || eaveMat;
    // Each eave end gets a ridge-tile end cap (hides the flat-cut tile ends) ...
    const addEaveEndCaps = (eave, depth) => {
      for (const ex of [-1, 1]) {
        // plain ridge-tile glaze (the fluted tile map squeezed onto a 4 cm box read as a grille), and only
        // 1 cm proud of the eave above and below so the cap no longer dangles under the eave body
        // 8 cm wide, reaching the outer edge of the end pilaster/corbel (pilaster centre +0.05), so the
        // corbel's lit top no longer peeks out beside the cap as a bright sliver
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, depth + 0.04), capMat);
        cap.position.x = ex * (eaveLen * 0.5 + 0.03);
        eave.add(cap);
      }
    };
    // ... and rests on a small stone corbel on the pilaster beneath it
    for (const ex of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const corbel = new THREE.BoxGeometry(0.10, 0.12, 0.14);
        xform(corbel, [wx + ex * (wLen * 0.5 - colW), 2.15 + 1.675, -0.8 + sz * 1.38]);
        applyWorldPlanarUVs(corbel, 0.45, 0.45);
        noShadowWarmGeos.push(corbel);
      }
    }
    // Signature sloped peacock-turquoise glazed tile front wing eaves (02054597.jpg)
    const wingGlazeEave = new THREE.Mesh(new THREE.BoxGeometry(eaveLen, 0.09, 0.42), eaveMat);
    // pent eave between the first-floor and top-floor window rows (spans ~1.66–1.90), clear of both
    wingGlazeEave.position.set(wx, 1.78, 1.32);
    wingGlazeEave.rotation.x = 0.36;
    wingGlazeEave.castShadow = true;
    addEaveEndCaps(wingGlazeEave, 0.42);
    dormGroup.add(wingGlazeEave);

    const rearGlazeEave = new THREE.Mesh(new THREE.BoxGeometry(eaveLen, 0.09, 0.38), eaveMat);
    rearGlazeEave.position.set(wx, 1.78, -1.30);
    rearGlazeEave.rotation.x = -0.36;
    addEaveEndCaps(rearGlazeEave, 0.38);
    dormGroup.add(rearGlazeEave);

    // Small glazed saddle where the centre pilaster rises out of each eave, so the tiles read as
    // turning up against the pilaster instead of the shaft punching through the roof
    for (const side of [1, -1]) {
      const sz0 = side * 1.335;
      const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.07), capMat);
      saddle.position.set(wx, eaveTopY(sz0, side) + 0.016, sz0);
      saddle.rotation.x = side * 0.36;
      dormGroup.add(saddle);
    }

    // Flat roof terrace laid in flagstones inside the parapet (the cornice top's granite coursing
    // lines ran the full wing length and read as boarding)
    const roofDeck = new THREE.Mesh(pavingGeo(wLen, 0.012, 2.38), palette.plazaMat);
    roofDeck.position.set(wx, 2.15 + 2.59 + 0.006, -0.8);
    roofDeck.receiveShadow = true;
    group.add(roofDeck);

    for (const sz of [-1, 1]) {
      const rail = new THREE.BoxGeometry(wLen, 0.28, 0.12);
      xform(rail, [wx, 2.15 + 2.74, -0.8 + sz * 1.25]);
      applyWorldPlanarUVs(rail, 0.45, 0.45);
      graniteGeos.push(rail);
    }
  });

  // Outer wing end stone piers closing the east and west flanks cleanly with matching facade glazing
  // The pier butts against the outer wing's end (x 7.14) instead of overlapping it; its outer face is
  // at x 7.50. Windows only on the outer END face; its narrow front/back faces are plain wall (no slit
  // windows folded around the corner).
  for (const sx of [-1, 1]) {
    const flankGeo = fitBoxFacadeUVs(new THREE.BoxGeometry(0.36, 2.46, 2.56), 0.36, 2.46, 2.56, 3.2);
    const fNor = flankGeo.attributes.normal;
    const fUv = flankGeo.attributes.uv;
    for (let i = 0; i < fUv.count; i++) {
      if (Math.abs(fNor.getZ(i)) > 0.5) fUv.setX(i, 0.02); // sample plain wall between window columns
    }
    fUv.needsUpdate = true;
    const flankWall = new THREE.Mesh(flankGeo, palette.dormWallMat);
    flankWall.position.set(sx * 7.32, 2.15 + 1.23, -0.8);
    flankWall.castShadow = true;
    flankWall.receiveShadow = true;
    group.add(flankWall);
    const flankCoping = new THREE.BoxGeometry(0.44, 0.14, 2.74);
    xform(flankCoping, [sx * 7.30, 2.15 + 2.54, -0.8]);
    applyWorldPlanarUVs(flankCoping, 0.45, 0.45);
    graniteGeos.push(flankCoping);

    // Warm-stone facings on the pier's front and back, standing 5 cm proud, so the blank bay at the
    // corner reads as a corner pier (like the gate towers) rather than a missing window column
    for (const sz of [-1, 1]) {
      const facing = new THREE.BoxGeometry(0.36, 2.46, 0.05);
      xform(facing, [sx * 7.32, 2.15 + 1.23, -0.8 + sz * (1.28 + 0.025)]);
      applyWorldPlanarUVs(facing, 0.45, 0.45);
      warmStoneGeos.push(facing);
    }
    // String courses return around the pier (same heights/depth as the wing bands) instead of
    // stopping raw at the corner
    for (const bandY of [0.88, 1.72]) {
      // 2.68 deep: wraps OVER the pier's warm-stone facings (outer face at ±1.33), which used to hide it
      const band = new THREE.BoxGeometry(0.40, 0.09, 2.68);
      xform(band, [sx * 7.32, 2.15 + bandY, -0.8]);
      applyWorldPlanarUVs(band, 0.45, 0.45);
      noShadowWarmGeos.push(band); // warm sandstone: grey granite tops caught sky light as a pale blue seam line
    }
    // Roof parapet continues over the pier and closes across the end face (the long-side parapets
    // used to stop at the wing end, and the end had none)
    for (const sz of [-1, 1]) {
      const railExt = new THREE.BoxGeometry(0.36, 0.28, 0.12);
      xform(railExt, [sx * 7.32, 2.15 + 2.74, -0.8 + sz * 1.25]);
      applyWorldPlanarUVs(railExt, 0.45, 0.45);
      graniteGeos.push(railExt);
    }
    const railEnd = new THREE.BoxGeometry(0.12, 0.28, 2.62);
    xform(railEnd, [sx * 7.44, 2.15 + 2.74, -0.8]);
    applyWorldPlanarUVs(railEnd, 0.45, 0.45);
    graniteGeos.push(railEnd);
  }

  // Three completely OPEN Roman vaulted through-archways + ascending stairs + enclosed rooftop pavilion halls
  const gateOffsets = [-4.60, 0, 4.60];
  gateOffsets.forEach((gx) => {
    const worldX = gx;
    const worldY = 2.15;
    const worldZ = -0.8;
    const archR = 0.56;
    const archH = 2.12;
    const gateDepth = 3.04;

    const towerGeo = buildArchedGateTower(1.84, 2.94, gateDepth, archR, archH);
    xform(towerGeo, [worldX, worldY, worldZ]);
    warmStoneGeos.push(towerGeo);

    // Projecting granite archivolt rings & keystones on both front & back arch portals (tunnel left completely OPEN!)
    for (const faceZ of [worldZ + gateDepth * 0.5 + 0.02, worldZ - gateDepth * 0.5 - 0.02]) {
      const archRing = new THREE.TorusGeometry(archR + 0.03, 0.055, 6, 18, Math.PI);
      xform(archRing, [worldX, worldY + archH - archR, faceZ]);
      graniteGeos.push(archRing);
      // Impost blocks at the springing line give the archivolt's ends something to land on
      for (const ix of [-1, 1]) {
        const impost = new THREE.BoxGeometry(0.17, 0.08, 0.14);
        xform(impost, [worldX + ix * (archR + 0.03), worldY + archH - archR - 0.04, faceZ]);
        graniteGeos.push(impost);
      }

      const keystone = new THREE.BoxGeometry(0.16, 0.22, 0.10);
      xform(keystone, [worldX, worldY + archH + 0.04, faceZ]);
      graniteGeos.push(keystone);

      const medallion = new THREE.CylinderGeometry(0.11, 0.11, 0.06, 12);
      xform(medallion, [worldX, worldY + 2.48, faceZ], [Math.PI / 2, 0, 0]);
      graniteGeos.push(medallion);
    }

    // Solid watertight granite barrel-vault & jamb liner inside the open archway + framed paneled crimson side doors
    const linerGeo = buildArchTunnelLiner(archR, archH, gateDepth + 0.02, 0.075);
    xform(linerGeo, [worldX, worldY, worldZ]);
    graniteGeos.push(linerGeo);

    for (const sx of [-1, 1]) {
      const doorX = worldX + sx * (archR - 0.012);
      const doorZ = worldZ + 0.36;
      const doorFrame = new THREE.BoxGeometry(0.042, 1.28, 0.54);
      xform(doorFrame, [doorX, worldY + 0.64, doorZ]);
      applyWorldPlanarUVs(doorFrame, 0.45, 0.45);
      graniteGeos.push(doorFrame);

      const doorLintel = new THREE.BoxGeometry(0.068, 0.10, 0.60);
      xform(doorLintel, [doorX, worldY + 1.32, doorZ]);
      applyWorldPlanarUVs(doorLintel, 0.45, 0.45);
      graniteGeos.push(doorLintel);

      const timberReveal = new THREE.Mesh(
        new THREE.BoxGeometry(0.050, 1.18, 0.44),
        palette.darkTimberMat
      );
      timberReveal.position.set(doorX, worldY + 0.61, doorZ);
      group.add(timberReveal);

      for (const dz of [-0.10, 0.10]) {
        const leaf = new THREE.Mesh(
          new THREE.BoxGeometry(0.058, 1.12, 0.18),
          palette.crimsonColumnMat
        );
        leaf.position.set(doorX, worldY + 0.60, doorZ + dz);
        group.add(leaf);
      }

      const handlePlate = new THREE.Mesh(
        new THREE.BoxGeometry(0.068, 0.08, 0.05),
        palette.warmStoneMat
      );
      handlePlate.position.set(doorX, worldY + 0.58, doorZ);
      group.add(handlePlate);

      const wallSconce = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 0.11, 0.07),
        palette.lampGlowMat
      );
      wallSconce.position.set(doorX - sx * 0.01, worldY + 1.48, doorZ);
      group.add(wallSconce);
    }

    // Soft additive threshold lantern pool inside each Roman archway for night atmosphere
    const archPoolMat = new THREE.MeshBasicMaterial({
      map: poolTex,
      color: new THREE.Color('#ffba66'),
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    warmPoolMats.push(archPoolMat);
    const archPool = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 2.35), archPoolMat);
    archPool.rotation.x = -Math.PI / 2;
    archPool.position.set(worldX, worldY + 0.075, worldZ + 0.65);
    group.add(archPool);

    // Interior tunnel steps (rising in center arch toward 百步梯; flat unobstructed stone floor in side arches)
    const isCenter = gx === 0;
    if (isCenter) {
      const tunnelStepN = 10;
      for (let s = 0; s < tunnelStepN; s++) {
        const ft = s / (tunnelStepN - 1);
        // Rises 0.50 (was 1.02) under the level vault so a person (1.35 tall) clears the north portal's
        // arch crown (4.27) with ~0.19 to spare; each step is solid down to the passage floor
        const stepY = worldY + 0.04 + ft * 0.50;
        const stepZ = worldZ + 1.34 - ft * 2.68;
        const stepTop = stepY + 0.04;
        const stepBot = worldY - 0.02;
        const step = new THREE.BoxGeometry(1.10, stepTop - stepBot, 0.30);
        xform(step, [worldX, (stepTop + stepBot) * 0.5, stepZ]);
        graniteGeos.push(step);
      }
    } else {
      const tunnelFloor = new THREE.BoxGeometry(1.10, 0.12, gateDepth + 0.18);
      xform(tunnelFloor, [worldX, worldY - 0.02, worldZ]);
      graniteGeos.push(tunnelFloor);
    }

    const tunnelLantern = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.16), palette.lampGlowMat);
    tunnelLantern.position.set(worldX, worldY + archH - 0.14, worldZ + 0.45);
    group.add(tunnelLantern);

    const cornice = new THREE.BoxGeometry(1.94, 0.18, 3.16);
    xform(cornice, [worldX, worldY + 2.94, worldZ]);
    graniteGeos.push(cornice);

    // Enclosed Cream-Stone Rooftop Pavilion Hall (千字文/学生会亭 e72c464a.jpg)
    const pavY = worldY + 3.03;
    const hallPlinth = new THREE.BoxGeometry(1.86, 0.12, 2.24);
    xform(hallPlinth, [worldX, pavY + 0.06, worldZ]);
    graniteGeos.push(hallPlinth);

    // South & North 5-bay crimson-mullioned glazed hall core
    const hallCore = new THREE.Mesh(
      fitBoxFacadeUVs(new THREE.BoxGeometry(1.52, 0.88, 1.96), 1.52, 0.88, 1.96, 2.4),
      palette.libWallMat
    );
    hallCore.position.set(worldX, pavY + 0.52, worldZ);
    hallCore.castShadow = true;
    hallCore.receiveShadow = true;
    group.add(hallCore);

    // Solid East & West cream stone end walls + stepped frieze & corner pilasters
    for (const sx of [-1, 1]) {
      const endStone = new THREE.BoxGeometry(0.18, 0.90, 2.02);
      xform(endStone, [worldX + sx * 0.72, pavY + 0.52, worldZ]);
      warmStoneGeos.push(endStone);

      // Crimson entrance door on end wall (e72c464a.jpg)
      const sideDoor = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.62, 0.36),
        palette.crimsonColumnMat
      );
      sideDoor.position.set(worldX + sx * 0.82, pavY + 0.42, worldZ + 0.56);
      group.add(sideDoor);
    }

    // Exterior crimson-columned loggia trim & white granite 柱础 drum bases
    for (const px of [-0.74, 0.74]) {
      for (const pz of [-0.94, 0, 0.94]) {
        const plinth = new THREE.BoxGeometry(0.24, 0.08, 0.24);
        xform(plinth, [worldX + px, pavY + 0.12, worldZ + pz]);
        graniteGeos.push(plinth);
        const col = new THREE.CylinderGeometry(0.055, 0.06, 0.78, 8);
        col.translate(worldX + px, pavY + 0.54, worldZ + pz);
        const colMesh = new THREE.Mesh(col, palette.crimsonColumnMat);
        colMesh.castShadow = true;
        group.add(colMesh);
      }
    }

    const pavRoof = roofGroup(
      {
        halfW: 1.24,
        halfD: 1.38,
        H: 0.90,
        mode: 'xieshan',
        inset: 0.54,
        lift: 0.24,
        segU: 16,
        segV: 10,
        soffitInward: 0.54,
        rafters: true,
      },
      palette.roofMats
    );
    pavRoof.position.set(worldX, pavY + 0.96, worldZ);
    group.add(pavRoof);

    // Twin signature circular gable oculus vents (双圆气窗) on East & West 山花 gables (e72c464a.jpg)
    for (const sx of [-1, 1]) {
      for (const oz of [-0.20, 0.20]) {
        const oculus = new THREE.Mesh(
          new THREE.CylinderGeometry(0.07, 0.07, 0.05, 10),
          palette.darkTimberMat
        );
        oculus.rotation.z = Math.PI / 2;
        oculus.position.set(worldX + sx * 0.71, pavY + 1.32, worldZ + oz);
        group.add(oculus);
      }
    }
  });

  // Grand 108-Step Staircase (百步梯) — lower flight (plaza -> dorm court) + upper open flight (through central arch -> 樱顶)
  const darkRiserGeos = [];
  const stepCount = 34;
  for (let i = 0; i < stepCount; i++) {
    const t = i / (stepCount - 1);
    const sy = 0.12 + t * 2.02;
    const sz = 8.15 - t * 3.85;
    const step = new THREE.BoxGeometry(2.60, 0.065, 0.17);
    xform(step, [0, sy, sz + 0.015]);
    graniteGeos.push(step);
    const riser = new THREE.BoxGeometry(2.58, 0.068, 0.055);
    xform(riser, [0, sy - 0.04, sz + 0.075]);
    darkRiserGeos.push(riser);
  }

  // Upper open flight continuing straight from Tier 1 north of the central arch up through Tier 2 canyon onto 樱顶
  const upperStepCount = 26;
  for (let i = 0; i < upperStepCount; i++) {
    const t = i / (upperStepCount - 1);
    // after a short landing outside the north portal it climbs from tread top 2.80 (z -2.55) to 4.595,
    // flush with the library forecourt slab whose edge it meets at z -5.62
    const sy = 2.7625 + t * 1.795;
    const sz = -2.55 - t * 3.07;
    const step = new THREE.BoxGeometry(2.02, 0.075, 0.20);
    xform(step, [0, sy, sz]);
    graniteGeos.push(step);
    // riser face 6 mm proud of the tread nose (they used to share a plane and z-fought)
    const riser = new THREE.BoxGeometry(2.00, 0.075, 0.06);
    xform(riser, [0, sy - 0.045, sz + 0.076]);
    darkRiserGeos.push(riser);
  }
  // Sloped stone cheek walls along both sides of the upper flight, their top 6 cm above the tread line,
  // so from the side courts the stepped support mass reads as one stair, not a second sawtooth stair
  {
    const cheekShape = new THREE.Shape();
    // profile in (u = -z, v = y)
    cheekShape.moveTo(2.25, 2.06);
    cheekShape.lineTo(2.25, 2.79);
    cheekShape.lineTo(2.55, 2.86);
    cheekShape.lineTo(5.62, 4.655);
    cheekShape.lineTo(5.62, 2.06);
    cheekShape.closePath();
    for (const cx of [-1.045, 1.045]) {
      const cheek = new THREE.ExtrudeGeometry(cheekShape, { depth: 0.07, bevelEnabled: false });
      cheek.rotateY(Math.PI / 2); // extrusion axis -> world x, shape u -> world -z
      cheek.translate(cx - 0.035, 0, 0);
      applyWorldPlanarUVs(cheek, 0.45, 0.45);
      warmStoneGeos.push(cheek);
    }
  }
  // Stepped solid mass under the upper flight, each block reaching down to the rear court (the old
  // single flat-topped bed, top 3.84, buried the lower half of the steps and left a 0.6 wall at the
  // passage exit)
  for (let i = 0; i < upperStepCount; i++) {
    const t = i / (upperStepCount - 1);
    const top = 2.7625 + t * 1.795 - 0.035;
    const bed = new THREE.BoxGeometry(2.14, top - 2.06, 0.14);
    xform(bed, [0, (top + 2.06) * 0.5, -2.55 - t * 3.07]);
    warmStoneGeos.push(bed);
  }
  // landing between the arch passage's north portal (last step top 2.73) and the flight
  const stairLanding = new THREE.BoxGeometry(2.14, 2.73 - 2.06, 0.30);
  xform(stairLanding, [0, (2.73 + 2.06) * 0.5, -2.40]);
  graniteGeos.push(stairLanding);

  // Turquoise glazed corridor bridge lintel spanning above the upper flight at Tier 2 crest (04d2763a.jpg)
  const stairBridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(2.56, 0.24, 0.72), palette.warmStoneMat);
  // raised 0.34 (soffit 5.48) for >= 1.5 headroom over the flight, and carried on two piers that stand
  // on the terrace coping either side of the stair canyon (it used to float)
  stairBridgeBeam.position.set(0, 5.60, -4.45);
  for (const px of [-1.22, 1.22]) {
    const pier = new THREE.BoxGeometry(0.26, 5.48 - 4.53, 0.30);
    xform(pier, [px, (5.48 + 4.53) * 0.5, -4.45]);
    warmStoneGeos.push(pier);
  }
  stairBridgeBeam.castShadow = true;
  group.add(stairBridgeBeam);
  const stairBridgeRoof = roofGroup(
    {
      halfW: 1.48,
      halfD: 0.56,
      H: 0.42,
      mode: 'xieshan',
      inset: 0.24,
      lift: 0.10,
      segU: 10,
      segV: 6,
      soffitInward: 0.26,
      rafters: false,
    },
    palette.roofMats
  );
  stairBridgeRoof.position.set(0, 5.72, -4.45);
  group.add(stairBridgeRoof);

  const risersMesh = new THREE.Mesh(mergeSafe(darkRiserGeos), palette.darkTimberMat);
  risersMesh.receiveShadow = true;
  group.add(risersMesh);

  const spandrelShape = new THREE.Shape();
  spandrelShape.moveTo(-1.95, -1.24);
  spandrelShape.lineTo(1.95, -1.24);
  spandrelShape.lineTo(-1.95, 0.88);
  spandrelShape.closePath();

  for (const sx of [-1.36, 1.36]) {
    const ramp = new THREE.BoxGeometry(0.22, 0.42, 4.24);
    xform(ramp, [sx, 1.24, 6.22], [0.48, 0, 0]);
    graniteGeos.push(ramp);

    const spandrelGeo = new THREE.ExtrudeGeometry(spandrelShape, { depth: 0.18, bevelEnabled: false });
    spandrelGeo.rotateY(-Math.PI / 2);
    xform(spandrelGeo, [sx + 0.09, 1.24, 6.22]);
    warmStoneGeos.push(spandrelGeo);

    const stairNewel = new THREE.BoxGeometry(0.32, 0.56, 0.32);
    xform(stairNewel, [Math.sign(sx) * 1.44, 2.26, 4.30]);
    graniteGeos.push(stairNewel);
    const newelCap = new THREE.BoxGeometry(0.38, 0.10, 0.38);
    xform(newelCap, [Math.sign(sx) * 1.44, 2.57, 4.30]);
    graniteGeos.push(newelCap);

    const footPlinth = new THREE.BoxGeometry(0.30, 0.36, 0.38);
    xform(footPlinth, [sx, 0.22, 8.20]);
    graniteGeos.push(footPlinth);
    const footCap = new THREE.BoxGeometry(0.34, 0.08, 0.42);
    xform(footCap, [sx, 0.42, 8.20]);
    graniteGeos.push(footCap);
  }

  // Central promenade & symmetrical Dormitory South forecourt apron + lateral arch walkways
  const terraceWalk = new THREE.Mesh(pavingGeo(2.58, 0.07, 3.65), palette.plazaMat);
  terraceWalk.position.set(0, 2.13, 2.52);
  terraceWalk.receiveShadow = true;
  group.add(terraceWalk);
  const terracePierBase = new THREE.BoxGeometry(2.38, 0.48, 3.55);
  xform(terracePierBase, [0, 1.88, 2.52]);
  warmStoneGeos.push(terracePierBase);

  const frontApron = new THREE.Mesh(pavingGeo(11.4, 0.06, 0.94), palette.plazaMat);
  frontApron.position.set(0, 2.065, 0.86);
  frontApron.receiveShadow = true;
  group.add(frontApron);
  const frontApronFoundation = new THREE.BoxGeometry(11.36, 0.38, 0.92);
  xform(frontApronFoundation, [0, 1.88, 0.86]);
  warmStoneGeos.push(frontApronFoundation);
  const apronCurbS = new THREE.BoxGeometry(11.4, 0.09, 0.12);
  xform(apronCurbS, [0, 2.075, 1.32]);
  graniteGeos.push(apronCurbS);

  const crossPromenade = new THREE.Mesh(pavingGeo(11.4, 0.06, 1.38), palette.plazaMat);
  crossPromenade.position.set(0, 2.065, 2.55);
  crossPromenade.receiveShadow = true;
  group.add(crossPromenade);
  const crossFoundation = new THREE.BoxGeometry(11.36, 0.38, 1.36);
  xform(crossFoundation, [0, 1.88, 2.55]);
  warmStoneGeos.push(crossFoundation);
  const crossCurbS = new THREE.BoxGeometry(11.4, 0.09, 0.14);
  xform(crossCurbS, [0, 2.07, 3.24]);
  graniteGeos.push(crossCurbS);
  const crossCurbN = new THREE.BoxGeometry(11.4, 0.09, 0.14);
  xform(crossCurbN, [0, 2.07, 1.86]);
  graniteGeos.push(crossCurbN);

  for (const gx of [-4.60, 4.60]) {
    const spurWalk = new THREE.Mesh(pavingGeo(1.42, 0.06, 2.15), palette.plazaMat);
    spurWalk.position.set(gx, 2.065, 1.48);
    spurWalk.receiveShadow = true;
    group.add(spurWalk);
    const spurFoundation = new THREE.BoxGeometry(1.40, 0.38, 2.12);
    xform(spurFoundation, [gx, 1.88, 1.48]);
    warmStoneGeos.push(spurFoundation);

    // Rear open patio exiting out the north mouth of left & right open Roman archways
    const rearCourtPad = new THREE.Mesh(pavingGeo(2.10, 0.07, 2.10), palette.plazaMat);
    rearCourtPad.position.set(gx, 2.078, -3.10);
    rearCourtPad.receiveShadow = true;
    group.add(rearCourtPad);

    for (const sx of [-0.75, 0.75]) {
      const curb = new THREE.BoxGeometry(0.12, 0.09, 2.15);
      xform(curb, [gx + sx, 2.07, 1.48]);
      graniteGeos.push(curb);
    }
  }

  // Lateral rear dressed garden path behind the Dormitory wings (split cleanly around the open center stairway)
  // (west segment runs a little past the building's west end to a paved end with a garden bench,
  // instead of stopping square in the lawn; the east segment ends at the terrace-edge railing)
  for (const [rx, rw] of [[-5.0, 7.3], [4.75, 6.8]]) {
    const rearWalk = new THREE.Mesh(pavingGeo(rw, 0.07, 1.32), palette.plazaMat);
    rearWalk.position.set(rx, 2.078, -3.22);
    rearWalk.receiveShadow = true;
    group.add(rearWalk);
    for (const sz of [-3.88, -2.56]) {
      const rCurb = new THREE.BoxGeometry(rw, 0.09, 0.12);
      xform(rCurb, [rx, 2.085, sz]);
      graniteGeos.push(rCurb);
    }
  }

  // West end of the rear garden path: a closing curb and a granite garden bench facing back along
  // the path (path surface top at y 2.113)
  {
    const endCurb = new THREE.BoxGeometry(0.12, 0.09, 1.44);
    xform(endCurb, [-8.59, 2.085, -3.22]);
    graniteGeos.push(endCurb);
    const seatY = 2.113 + 0.28;
    const seat = new THREE.BoxGeometry(0.30, 0.06, 0.95);
    xform(seat, [-8.36, seatY, -3.22]);
    applyWorldPlanarUVs(seat, 0.45, 0.45);
    graniteGeos.push(seat);
    for (const lz of [-0.38, 0.38]) {
      const leg = new THREE.BoxGeometry(0.24, 0.25, 0.08);
      xform(leg, [-8.36, 2.113 + 0.125, -3.22 + lz]);
      graniteGeos.push(leg);
    }
    const back = new THREE.BoxGeometry(0.06, 0.24, 0.95);
    xform(back, [-8.49, seatY + 0.15, -3.22]);
    applyWorldPlanarUVs(back, 0.45, 0.45);
    graniteGeos.push(back);
  }

  // Paving slabs share one world-space flag grid, so overlapping/adjacent slabs keep their joints aligned
  for (const o of group.children) {
    if (!o.isMesh || o.material !== palette.plazaMat) continue;
    const { x, y, z } = o.position;
    o.geometry.translate(x, y, z);
    applyWorldPlanarUVs(o.geometry, 0.045, 0.038);
    o.geometry.translate(-x, -y, -z);
  }
  // Stone-scale UVs on all granite and trim pieces (default box UVs streak like timber on long boxes)
  for (const g of graniteGeos) applyWorldPlanarUVs(g, 0.45, 0.45);
  for (const g of noShadowTrimGeos) applyWorldPlanarUVs(g, 0.45, 0.45);
  const dormGraniteMesh = new THREE.Mesh(mergeSafe(graniteGeos), palette.graniteMat);
  dormGraniteMesh.castShadow = true;
  dormGraniteMesh.receiveShadow = true;
  group.add(dormGraniteMesh);

  if (noShadowTrimGeos.length > 0) {
    const dormTrimMesh = new THREE.Mesh(mergeSafe(noShadowTrimGeos), palette.graniteMat);
    dormTrimMesh.castShadow = false;
    dormTrimMesh.receiveShadow = true;
    group.add(dormTrimMesh);
  }

  const dormWarmStoneMesh = new THREE.Mesh(mergeSafe(warmStoneGeos), palette.warmStoneMat);
  dormWarmStoneMesh.castShadow = true;
  dormWarmStoneMesh.receiveShadow = true;
  group.add(dormWarmStoneMesh);

  if (noShadowWarmGeos.length > 0) {
    const dormPilMesh = new THREE.Mesh(mergeSafe(noShadowWarmGeos), palette.warmStoneMat);
    dormPilMesh.castShadow = false;
    dormPilMesh.receiveShadow = true;
    group.add(dormPilMesh);
  }

  lockStatic(group);

  return {
    group,
    setMood(mood) {
      const isNight = mood === 'night' || mood === 'sunset' || mood === 'convergence';
      for (const m of warmPoolMats) {
        m.opacity = isNight ? 0.24 : 0.0;
      }
    },
  };
}
