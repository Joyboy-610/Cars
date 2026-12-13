import * as THREE from 'three';
import { RaceMode, TrackSpec } from '../types/game';
import {
  createAsphaltTexture,
  createBuildingFacadeTexture,
  createGlowSpriteTexture,
  createGrandstandTexture,
  createKerbTexture,
  createSkyDome,
  createSponsorBillboardTexture,
  createStartFinishTexture,
} from './webglUtils';

export interface TrackSample {
  index: number;
  t: number;
  dist: number;
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  curvature: number;
}

export interface TrackProjection {
  sampleIdx: number;
  distAlongTrack: number;
  lateralOffset: number;
  roadY: number;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  curvature: number;
}

export interface BuiltTrack {
  group: THREE.Group;
  curve: THREE.CatmullRomCurve3;
  samples: TrackSample[];
  totalLength: number;
  roadWidth: number;
  countdownLights: THREE.MeshBasicMaterial[];
  checkpointGates: THREE.Group[];
  checkpointSampleIndices: number[];
  pitZoneRange: [number, number];
  minimapPoints: Array<{ x: number; z: number }>;
  projectPoint: (pos: THREE.Vector3, hintIdx?: number) => TrackProjection;
  getSpawnTransform: (gridIndex: number) => {
    pos: THREE.Vector3;
    heading: number;
    sampleIdx: number;
  };
  dispose: () => void;
}

const SAMPLE_COUNT = 640;

export function buildTrack(
  spec: TrackSpec,
  mode: RaceMode,
  quality: 'high' | 'performance',
  maxAnisotropy: number,
  showRacingLine: boolean
): BuiltTrack {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const extraDisposables: Array<() => void> = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    texs.push(t);
    return t;
  };

  // Atmospheric Sky Dome
  const skyDome = createSkyDome(spec.atmosphere);
  group.add(skyDome.mesh);
  extraDisposables.push(skyDome.dispose);

  const controlVecs = spec.controlPoints.map((p) => new THREE.Vector3(p.x, p.y, p.z));
  const curve = new THREE.CatmullRomCurve3(controlVecs, true, 'catmullrom', 0.5);

  const samples: TrackSample[] = [];
  let accumDist = 0;
  let prevPos = curve.getPointAt(0);
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const t = i / SAMPLE_COUNT;
    const pos = curve.getPointAt(t);
    if (i > 0) accumDist += pos.distanceTo(prevPos);
    prevPos = pos;

    const tangent = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    samples.push({
      index: i,
      t,
      dist: accumDist,
      pos,
      tangent,
      right,
      curvature: 0,
    });
  }
  const totalLength = accumDist + samples[0].pos.distanceTo(samples[SAMPLE_COUNT - 1].pos);

  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const prev = samples[(i - 2 + SAMPLE_COUNT) % SAMPLE_COUNT];
    const next = samples[(i + 2) % SAMPLE_COUNT];
    samples[i].curvature = prev.tangent.x * next.tangent.z - prev.tangent.z * next.tangent.x;
  }

  const halfW = spec.roadWidth * 0.5;

  // Road Ribbon Geometry
  const roadVerts: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];

  for (let i = 0; i <= SAMPLE_COUNT; i++) {
    const s = samples[i % SAMPLE_COUNT];
    const dist = i === SAMPLE_COUNT ? totalLength : s.dist;
    const vCoord = dist / 13;

    const leftP = s.pos.clone().addScaledVector(s.right, -halfW);
    const rightP = s.pos.clone().addScaledVector(s.right, halfW);
    roadVerts.push(leftP.x, leftP.y + 0.02, leftP.z, rightP.x, rightP.y + 0.02, rightP.z);
    roadUvs.push(0, vCoord, 1, vCoord);

    if (i < SAMPLE_COUNT) {
      const base = i * 2;
      roadIndices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }

  const roadGeo = trackGeo(new THREE.BufferGeometry());
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadVerts, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIndices);
  roadGeo.computeVertexNormals();

  const { map: asphaltMap, roughnessMap: asphaltRough, bumpMap: asphaltBump } =
    createAsphaltTexture(spec.wetness, spec.accentColor, maxAnisotropy);
  trackTex(asphaltMap);
  trackTex(asphaltRough);
  trackTex(asphaltBump);

  const roadMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: asphaltMap,
      roughnessMap: asphaltRough,
      bumpMap: asphaltBump,
      bumpScale: 0.035,
      roughness: 0.85,
      metalness: spec.wetness > 0.35 ? 0.32 : 0.1,
      clearcoat: spec.wetness * 0.9,
      clearcoatRoughness: 0.14,
      clearcoatRoughnessMap: asphaltRough,
      envMapIntensity: 1.35,
    })
  );
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Raised Road Side Shoulder / Verge Apron (prevents floating edges on hills)
  const shoulderVerts: number[] = [];
  const shoulderIndices: number[] = [];
  for (let i = 0; i <= SAMPLE_COUNT; i++) {
    const s = samples[i % SAMPLE_COUNT];
    const outerL = s.pos.clone().addScaledVector(s.right, -(halfW + 3.2));
    const innerL = s.pos.clone().addScaledVector(s.right, -halfW);
    const innerR = s.pos.clone().addScaledVector(s.right, halfW);
    const outerR = s.pos.clone().addScaledVector(s.right, halfW + 3.2);
    shoulderVerts.push(
      outerL.x, outerL.y - 1.5, outerL.z,
      innerL.x, innerL.y, innerL.z,
      innerR.x, innerR.y, innerR.z,
      outerR.x, outerR.y - 1.5, outerR.z
    );
    if (i < SAMPLE_COUNT) {
      const b = i * 4;
      shoulderIndices.push(b, b + 4, b + 1, b + 1, b + 4, b + 5);
      shoulderIndices.push(b + 2, b + 6, b + 3, b + 3, b + 6, b + 7);
    }
  }
  const shoulderGeo = trackGeo(new THREE.BufferGeometry());
  shoulderGeo.setAttribute('position', new THREE.Float32BufferAttribute(shoulderVerts, 3));
  shoulderGeo.setIndex(shoulderIndices);
  shoulderGeo.computeVertexNormals();
  const shoulderMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x171b24, roughness: 0.88, metalness: 0.1 })
  );
  group.add(new THREE.Mesh(shoulderGeo, shoulderMat));

  // Armco / Concrete Trackside Barriers
  const buildBarrierStrip = (sideSign: number, offsetFromEdge: number, height: number) => {
    const verts: number[] = [];
    const uvs: number[] = [];
    const idxs: number[] = [];
    for (let i = 0; i <= SAMPLE_COUNT; i++) {
      const s = samples[i % SAMPLE_COUNT];
      const basePos = s.pos.clone().addScaledVector(s.right, sideSign * (halfW + offsetFromEdge));
      verts.push(basePos.x, basePos.y, basePos.z, basePos.x, basePos.y + height, basePos.z);
      const u = (i / SAMPLE_COUNT) * 64;
      uvs.push(u, 0, u, 1);
      if (i < SAMPLE_COUNT) {
        const b = i * 2;
        if (sideSign > 0) idxs.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        else idxs.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }
    const geo = trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idxs);
    geo.computeVertexNormals();
    return geo;
  };

  const barrierMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: spec.atmosphere === 'circuit-daylight' ? 0xcbd5e1 : 0x1e2536,
      roughness: 0.42,
      metalness: 0.72,
      side: THREE.DoubleSide,
    })
  );
  group.add(new THREE.Mesh(buildBarrierStrip(-1, 0.78, 0.92), barrierMat));
  group.add(new THREE.Mesh(buildBarrierStrip(1, 0.78, 0.92), barrierMat));

  // Emissive Neon Barrier Trim
  const trimMat = trackMat(
    new THREE.MeshBasicMaterial({ color: new THREE.Color(spec.accentColor) })
  );
  for (const side of [-1, 1]) {
    const trimPts = samples.map((s) =>
      s.pos.clone().addScaledVector(s.right, side * (halfW + 0.75)).add(new THREE.Vector3(0, 0.94, 0))
    );
    const trimCurve = new THREE.CatmullRomCurve3(trimPts, true);
    group.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(trimCurve, 260, 0.055, 5, true)), trimMat));
  }

  // FIA Apex Kerbs on corners
  const kerbTex = trackTex(createKerbTexture(spec.accentColor, maxAnisotropy));
  const kerbMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: kerbTex,
      roughness: 0.55,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const kerbVerts: number[] = [];
  const kerbUvs: number[] = [];
  const kerbIdxs: number[] = [];
  for (let i = 0; i <= SAMPLE_COUNT; i++) {
    const s = samples[i % SAMPLE_COUNT];
    const side = s.curvature >= 0 ? 1 : -1;
    const w = Math.abs(s.curvature) > 0.024 ? 1.05 : 0.01;
    const inner = s.pos.clone().addScaledVector(s.right, side * (halfW - w));
    const outer = s.pos.clone().addScaledVector(s.right, side * (halfW + 0.16));
    kerbVerts.push(inner.x, inner.y + 0.04, inner.z, outer.x, outer.y + 0.04, outer.z);
    kerbUvs.push(0, i * 0.25, 1, i * 0.25);
    if (i < SAMPLE_COUNT) {
      const b = i * 2;
      kerbIdxs.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }
  const kerbGeo = trackGeo(new THREE.BufferGeometry());
  kerbGeo.setAttribute('position', new THREE.Float32BufferAttribute(kerbVerts, 3));
  kerbGeo.setAttribute('uv', new THREE.Float32BufferAttribute(kerbUvs, 2));
  kerbGeo.setIndex(kerbIdxs);
  kerbGeo.computeVertexNormals();
  group.add(new THREE.Mesh(kerbGeo, kerbMat));

  // Optional Dynamic Racing Line
  if (showRacingLine) {
    const rlPts: THREE.Vector3[] = [];
    const rlColors: number[] = [];
    for (let i = 0; i <= SAMPLE_COUNT; i++) {
      const s = samples[i % SAMPLE_COUNT];
      const upcomingCurv = Math.abs(samples[(i + 12) % SAMPLE_COUNT].curvature);
      const offset = THREE.MathUtils.clamp(-s.curvature * 18, -halfW * 0.55, halfW * 0.55);
      rlPts.push(s.pos.clone().addScaledVector(s.right, offset).add(new THREE.Vector3(0, 0.045, 0)));
      if (upcomingCurv > 0.065) rlColors.push(0.95, 0.2, 0.2);
      else if (upcomingCurv > 0.032) rlColors.push(0.96, 0.68, 0.1);
      else rlColors.push(0.15, 0.85, 0.55);
    }
    const rlGeo = trackGeo(new THREE.BufferGeometry().setFromPoints(rlPts));
    rlGeo.setAttribute('color', new THREE.Float32BufferAttribute(rlColors, 3));
    group.add(
      new THREE.Line(
        rlGeo,
        trackMat(new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.72 }))
      )
    );
  }

  // Start / Finish Checkered Strip & F1 Starting Gantry
  const startS = samples[0];
  const sfTex = trackTex(createStartFinishTexture(maxAnisotropy));
  const sfMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(spec.roadWidth, 3.2)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: sfTex,
        roughness: 0.45,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    )
  );
  sfMesh.rotation.x = -Math.PI / 2;
  sfMesh.position.copy(startS.pos).add(new THREE.Vector3(0, 0.045, 0));
  const startYaw = Math.atan2(-startS.tangent.x, -startS.tangent.z);
  sfMesh.rotation.z = startYaw;
  group.add(sfMesh);

  const gantry = new THREE.Group();
  gantry.position.copy(startS.pos);
  gantry.rotation.y = startYaw;
  const gantryMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.78, roughness: 0.3 })
  );
  for (const side of [-1, 1]) {
    const tower = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.6, 7.2, 8)), gantryMat);
    tower.position.set(side * (halfW + 1.3), 3.6, 0);
    gantry.add(tower);
  }
  const spanSignTex = trackTex(
    createSponsorBillboardTexture('APEX VELOCITY', spec.name.toUpperCase(), spec.accentColor, maxAnisotropy)
  );
  const bridge = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(spec.roadWidth + 3.6, 1.5, 1.2)),
    [
      gantryMat,
      gantryMat,
      gantryMat,
      gantryMat,
      trackMat(new THREE.MeshBasicMaterial({ map: spanSignTex })),
      trackMat(new THREE.MeshBasicMaterial({ map: spanSignTex })),
    ]
  );
  bridge.position.set(0, 6.7, 0);
  gantry.add(bridge);

  const countdownLights: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < 5; i++) {
    const pod = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.75, 0.9, 0.45)), gantryMat);
    pod.position.set((i - 2) * 1.15, 5.45, 0.3);
    gantry.add(pod);

    const lMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x2a0808 }));
    const bulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 14, 14)), lMat);
    bulb.position.set((i - 2) * 1.15, 5.45, 0.56);
    gantry.add(bulb);
    countdownLights.push(lMat);
  }
  group.add(gantry);

  // Formula Pit Lane Complex
  const pitZoneRange: [number, number] = [0.89, 0.97];
  if (mode === 'grand-prix') {
    const pitMid = samples[Math.floor(SAMPLE_COUNT * 0.93)];
    const pitYaw = Math.atan2(-pitMid.tangent.x, -pitMid.tangent.z);
    const pitTex = createBuildingFacadeTexture('#ef4444', false, maxAnisotropy);
    trackTex(pitTex.map);
    trackTex(pitTex.emissiveMap);
    const pitBuilding = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(8, 6.8, 40)),
      trackMat(
        new THREE.MeshStandardMaterial({
          map: pitTex.map,
          emissiveMap: pitTex.emissiveMap,
          emissive: 0xffffff,
          emissiveIntensity: 0.75,
          roughness: 0.4,
          metalness: 0.5,
        })
      )
    );
    pitBuilding.position
      .copy(pitMid.pos)
      .addScaledVector(pitMid.right, halfW + 6.5)
      .add(new THREE.Vector3(0, 3.4, 0));
    pitBuilding.rotation.y = pitYaw;
    group.add(pitBuilding);

    const pitPad = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(4.2, 28)),
      trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x06b6d4,
          transparent: true,
          opacity: 0.38,
          side: THREE.DoubleSide,
        })
      )
    );
    pitPad.rotation.x = -Math.PI / 2;
    pitPad.rotation.z = pitYaw;
    pitPad.position
      .copy(pitMid.pos)
      .addScaledVector(pitMid.right, halfW - 2.3)
      .add(new THREE.Vector3(0, 0.05, 0));
    group.add(pitPad);
  }

  // Checkpoint Gates
  const checkpointGates: THREE.Group[] = [];
  const checkpointSampleIndices: number[] = [];
  if (mode === 'checkpoint' || mode === 'street-circuit' || mode === 'street-sprint') {
    const count = 8;
    const gateMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(spec.accentColor),
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
      })
    );
    for (let c = 1; c <= count; c++) {
      const idx = Math.floor((c / (count + 1)) * SAMPLE_COUNT);
      checkpointSampleIndices.push(idx);
      const s = samples[idx];
      const gate = new THREE.Group();
      gate.position.copy(s.pos);
      gate.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z);
      const arch = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(halfW * 0.96, 0.14, 8, 28, Math.PI)),
        gateMat
      );
      arch.position.y = 0.2;
      gate.add(arch);
      group.add(gate);
      checkpointGates.push(gate);
    }
  }

  // Tunnels with curved arched cladding & LED strips
  if (spec.hasTunnels) {
    const tunnelShellMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x111827,
        roughness: 0.5,
        metalness: 0.45,
        side: THREE.DoubleSide,
      })
    );
    const tunnelGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(spec.accentColor) }));
    for (const [startT, endT] of spec.tunnelRanges) {
      const i0 = Math.floor(startT * SAMPLE_COUNT);
      const i1 = Math.floor(endT * SAMPLE_COUNT);
      for (let i = i0; i < i1; i += 3) {
        const s = samples[i % SAMPLE_COUNT];
        const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
        const rib = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(halfW + 1.15, 0.65, 6, 18, Math.PI)),
          tunnelShellMat
        );
        rib.position.copy(s.pos);
        rib.rotation.y = yaw;
        group.add(rib);

        if (i % 6 === 0) {
          const strip = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(3.8, 0.18, 0.6)),
            tunnelGlowMat
          );
          strip.position.copy(s.pos).add(new THREE.Vector3(0, halfW + 0.35, 0));
          strip.rotation.y = yaw;
          group.add(strip);
        }
      }
    }
  }

  // Surrounding Ground / Reflective Ocean / Undulating Terrain
  const groundColor =
    spec.atmosphere === 'coastal-sunset'
      ? 0x07213d
      : spec.atmosphere === 'mountain-dusk'
      ? 0x121814
      : spec.atmosphere === 'circuit-daylight'
      ? 0x13261a
      : 0x070910;
  const groundMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: groundColor,
      roughness: spec.atmosphere === 'coastal-sunset' ? 0.12 : 0.88,
      metalness: spec.atmosphere === 'coastal-sunset' ? 0.72 : 0.08,
      clearcoat: spec.atmosphere === 'coastal-sunset' ? 0.9 : 0.0,
    })
  );
  const ground = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2400, 2400)), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(130, -1.65, 0);
  ground.receiveShadow = true;
  group.add(ground);

  // Sponsor Overpasses & Trackside Billboards
  const sponsors: Array<[string, string, string]> = [
    ['APEX FUEL', 'OCTANE 108 PRO', '#ef4444'],
    ['KINETIX', 'P-ZERO RACING SLICKS', '#3b82f6'],
    ['VOLT DRIVE', 'HYBRID ERS SYSTEMS', '#06b6d4'],
    ['HYPERION', 'ACTIVE AERO WORKS', '#a855f7'],
    ['KUROGANE', 'STREET PERFORMANCE', '#f59e0b'],
  ];
  const sponsorMats = sponsors.map(([b, t, c]) => {
    const tex = trackTex(createSponsorBillboardTexture(b, t, c, maxAnisotropy));
    return trackMat(new THREE.MeshBasicMaterial({ map: tex }));
  });
  const boardGeo = trackGeo(new THREE.BoxGeometry(10.5, 3.2, 0.35));
  for (let i = 20; i < SAMPLE_COUNT; i += 44) {
    const s = samples[i];
    const side = i % 88 === 20 ? 1 : -1;
    const mat = sponsorMats[(i / 44) % sponsorMats.length | 0];
    const board = new THREE.Mesh(boardGeo, mat);
    board.position
      .copy(s.pos)
      .addScaledVector(s.right, side * (halfW + 5.2))
      .add(new THREE.Vector3(0, 3.3, 0));
    board.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z) + (side > 0 ? -0.42 : 0.42);
    group.add(board);
  }

  // Curved Gooseneck Street Lamps + Glowing Light Halos + Wet Asphalt Glow Pools
  const lampCount = quality === 'high' ? 76 : 44;
  const armCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 5.6, 0),
    new THREE.Vector3(0.45, 6.8, 0),
    new THREE.Vector3(1.5, 7.0, 0),
  ]);
  const armGeo = trackGeo(new THREE.TubeGeometry(armCurve, 12, 0.11, 6, false));
  const armMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.78, roughness: 0.32 }));
  const lampInst = new THREE.InstancedMesh(armGeo, armMat, lampCount);

  const glowColor = spec.atmosphere === 'industrial-night' ? '#f59e0b' : '#bae6fd';
  const haloTex = trackTex(createGlowSpriteTexture(glowColor));
  const haloMat = trackMat(
    new THREE.SpriteMaterial({
      map: haloTex,
      color: new THREE.Color(glowColor),
      transparent: true,
      opacity: spec.atmosphere === 'circuit-daylight' ? 0.25 : 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  const dummy = new THREE.Object3D();
  for (let i = 0; i < lampCount; i++) {
    const idx = Math.floor((i / lampCount) * SAMPLE_COUNT);
    const s = samples[idx];
    const side = i % 2 === 0 ? 1 : -1;
    const base = s.pos.clone().addScaledVector(s.right, side * (halfW + 1.8));
    const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);

    dummy.position.set(base.x, base.y, base.z);
    dummy.rotation.set(0, yaw + (side > 0 ? Math.PI : 0), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lampInst.setMatrixAt(i, dummy.matrix);

    if (spec.atmosphere !== 'circuit-daylight') {
      const halo = new THREE.Sprite(haloMat);
      halo.position.set(
        base.x - s.right.x * side * 1.45,
        base.y + 6.9,
        base.z - s.right.z * side * 1.45
      );
      halo.scale.set(3.4, 3.4, 1);
      group.add(halo);
    }
  }
  lampInst.computeBoundingSphere();
  group.add(lampInst);

  // Environment-Specific Detailed Scenery
  if (spec.atmosphere === 'night-neon' || spec.atmosphere === 'industrial-night') {
    const isInd = spec.atmosphere === 'industrial-night';
    const bCount = quality === 'high' ? 84 : 48;
    const facade1 = createBuildingFacadeTexture(spec.accentColor, isInd, maxAnisotropy);
    const facade2 = createBuildingFacadeTexture('#a855f7', isInd, maxAnisotropy);
    trackTex(facade1.map);
    trackTex(facade1.emissiveMap);
    trackTex(facade2.map);
    trackTex(facade2.emissiveMap);

    const bMat1 = trackMat(
      new THREE.MeshStandardMaterial({
        map: facade1.map,
        emissiveMap: facade1.emissiveMap,
        emissive: 0xffffff,
        emissiveIntensity: 1.15,
        roughness: 0.35,
        metalness: 0.55,
      })
    );
    const bMat2 = trackMat(
      new THREE.MeshStandardMaterial({
        map: facade2.map,
        emissiveMap: facade2.emissiveMap,
        emissive: 0xffffff,
        emissiveIntensity: 1.1,
        roughness: 0.35,
        metalness: 0.55,
      })
    );

    const towerGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const inst1 = new THREE.InstancedMesh(towerGeo, bMat1, Math.ceil(bCount / 2));
    const inst2 = new THREE.InstancedMesh(towerGeo, bMat2, Math.floor(bCount / 2));
    const crownGeo = trackGeo(new THREE.BoxGeometry(0.84, 0.25, 0.84));
    const crownInst = new THREE.InstancedMesh(crownGeo, bMat1, bCount);

    let c1 = 0;
    let c2 = 0;
    for (let i = 0; i < bCount; i++) {
      const s = samples[Math.floor((i / bCount) * SAMPLE_COUNT)];
      const side = i % 2 === 0 ? 1 : -1;
      const distOut = halfW + 17 + (i % 5) * 10;
      const h = isInd ? 14 + ((i * 13) % 24) : 28 + ((i * 23) % 66);
      const w = 11 + ((i * 7) % 13);
      const p = s.pos.clone().addScaledVector(s.right, side * distOut);

      dummy.position.set(p.x, p.y + h * 0.5 - 1.65, p.z);
      dummy.rotation.set(0, Math.atan2(-s.tangent.x, -s.tangent.z), 0);
      dummy.scale.set(w, h, w);
      dummy.updateMatrix();

      if (i % 2 === 0) inst1.setMatrixAt(c1++, dummy.matrix);
      else inst2.setMatrixAt(c2++, dummy.matrix);

      // Architectural setback penthouse crown
      dummy.position.set(p.x, p.y + h + h * 0.08 - 1.65, p.z);
      dummy.scale.set(w * 0.72, h * 0.22, w * 0.72);
      dummy.updateMatrix();
      crownInst.setMatrixAt(i, dummy.matrix);
    }
    inst1.computeBoundingSphere();
    inst2.computeBoundingSphere();
    crownInst.computeBoundingSphere();
    group.add(inst1, inst2, crownInst);
  } else if (spec.atmosphere === 'mountain-dusk' || spec.atmosphere === 'coastal-sunset') {
    const isMountain = spec.atmosphere === 'mountain-dusk';
    const treeCount = quality === 'high' ? 110 : 60;
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.25, 0.35, 2.8, 6));
    const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3f2e21, roughness: 0.9 }));
    const foliageGeo = trackGeo(new THREE.ConeGeometry(2.4, 5.2, 7));
    const foliageMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isMountain ? 0x163022 : 0x1b4332,
        roughness: 0.85,
      })
    );

    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const crownLowInst = new THREE.InstancedMesh(foliageGeo, foliageMat, treeCount);
    const crownHighInst = new THREE.InstancedMesh(foliageGeo, foliageMat, treeCount);

    for (let i = 0; i < treeCount; i++) {
      const s = samples[Math.floor((i / treeCount) * SAMPLE_COUNT)];
      const side = i % 2 === 0 ? 1 : -1;
      const distOut = halfW + 10 + (i % 6) * 8;
      const p = s.pos.clone().addScaledVector(s.right, side * distOut);
      const sc = 0.85 + ((i * 7) % 10) * 0.09;

      dummy.position.set(p.x, p.y + 1.1 * sc, p.z);
      dummy.rotation.set(0, i * 0.4, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, p.y + 3.6 * sc, p.z);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      crownLowInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, p.y + 5.8 * sc, p.z);
      dummy.scale.set(sc * 0.72, sc * 0.82, sc * 0.72);
      dummy.updateMatrix();
      crownHighInst.setMatrixAt(i, dummy.matrix);
    }
    trunkInst.computeBoundingSphere();
    crownLowInst.computeBoundingSphere();
    crownHighInst.computeBoundingSphere();
    group.add(trunkInst, crownLowInst, crownHighInst);

    // Displaced rock cliffs in background
    const cliffGeo = trackGeo(new THREE.IcosahedronGeometry(1, 1));
    const posAttr = cliffGeo.attributes.position;
    for (let v = 0; v < posAttr.count; v++) {
      const vx = posAttr.getX(v);
      const vy = posAttr.getY(v);
      const vz = posAttr.getZ(v);
      const n = 0.75 + 0.35 * Math.sin(vx * 5 + vz * 3);
      posAttr.setXYZ(v, vx * n, vy * (vy > 0 ? 1.2 : 0.6), vz * n);
    }
    cliffGeo.computeVertexNormals();
    const cliffMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isMountain ? 0x2d2638 : 0x45352e,
        roughness: 0.92,
        flatShading: true,
      })
    );
    const cliffCount = 42;
    const cliffInst = new THREE.InstancedMesh(cliffGeo, cliffMat, cliffCount);
    for (let i = 0; i < cliffCount; i++) {
      const s = samples[Math.floor((i / cliffCount) * SAMPLE_COUNT)];
      const side = i % 2 === 0 ? 1 : -1;
      const distOut = halfW + 46 + (i % 4) * 18;
      const p = s.pos.clone().addScaledVector(s.right, side * distOut);
      const h = isMountain ? 26 + ((i * 11) % 34) : 12 + ((i * 9) % 16);
      const r = 16 + ((i * 7) % 16);
      dummy.position.set(p.x, p.y + h * 0.3 - 2, p.z);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(r, h, r);
      dummy.updateMatrix();
      cliffInst.setMatrixAt(i, dummy.matrix);
    }
    cliffInst.computeBoundingSphere();
    group.add(cliffInst);
  } else if (spec.atmosphere === 'circuit-daylight') {
    const crowdTex = trackTex(createGrandstandTexture(maxAnisotropy));
    const standMat = trackMat(
      new THREE.MeshStandardMaterial({ map: crowdTex, roughness: 0.65, metalness: 0.2 })
    );
    const roofMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.55 })
    );
    const standIdxs = [28, 72, 220, 410, 555];
    for (const idx of standIdxs) {
      const s = samples[idx];
      const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
      const base = s.pos.clone().addScaledVector(s.right, -(halfW + 14.5));

      const stand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10, 7.5, 38)), standMat);
      stand.position.set(base.x, base.y + 3.75, base.z);
      stand.rotation.y = yaw;
      stand.rotation.z = -0.25;
      group.add(stand);

      const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(13, 0.5, 40)), roofMat);
      roof.position.set(base.x, base.y + 9.2, base.z);
      roof.rotation.y = yaw;
      group.add(roof);
    }
  }

  // Minimap normalized points
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < SAMPLE_COUNT; i += 4) {
    const p = samples[i].pos;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  const span = Math.max(maxX - minX, maxZ - minZ) || 1;
  const minimapPoints: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < SAMPLE_COUNT; i += 4) {
    const p = samples[i].pos;
    minimapPoints.push({
      x: (p.x - (minX + maxX) * 0.5) / span,
      z: (p.z - (minZ + maxZ) * 0.5) / span,
    });
  }

  const _delta = new THREE.Vector3();

  const projectPoint = (pos: THREE.Vector3, hintIdx = -1): TrackProjection => {
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintIdx >= 0 && hintIdx < SAMPLE_COUNT) {
      for (let offset = -40; offset <= 40; offset++) {
        const idx = (hintIdx + offset + SAMPLE_COUNT) % SAMPLE_COUNT;
        const sp = samples[idx].pos;
        const dx = pos.x - sp.x;
        const dz = pos.z - sp.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
      if (bestDistSq > 1600) {
        for (let idx = 0; idx < SAMPLE_COUNT; idx++) {
          const sp = samples[idx].pos;
          const dx = pos.x - sp.x;
          const dz = pos.z - sp.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestIdx = idx;
          }
        }
      }
    } else {
      for (let idx = 0; idx < SAMPLE_COUNT; idx++) {
        const sp = samples[idx].pos;
        const dx = pos.x - sp.x;
        const dz = pos.z - sp.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }

    const s = samples[bestIdx];
    _delta.subVectors(pos, s.pos);
    const along = _delta.dot(s.tangent);
    const lateral = _delta.dot(s.right);

    const nextS = samples[(bestIdx + 1) % SAMPLE_COUNT];
    const segLen = Math.max(0.1, s.pos.distanceTo(nextS.pos));
    const frac = THREE.MathUtils.clamp(along / segLen, -1, 1);
    const roadY = s.pos.y + (nextS.pos.y - s.pos.y) * Math.max(0, frac);

    return {
      sampleIdx: bestIdx,
      distAlongTrack: (s.dist + along + totalLength) % totalLength,
      lateralOffset: lateral,
      roadY,
      tangent: s.tangent,
      right: s.right,
      curvature: s.curvature,
    };
  };

  const getSpawnTransform = (gridIndex: number) => {
    const row = Math.floor(gridIndex / 2);
    const col = gridIndex % 2 === 0 ? -1 : 1;
    const backSteps = 4 + row * 4;
    const sampleIdx = (SAMPLE_COUNT - backSteps) % SAMPLE_COUNT;
    const s = samples[sampleIdx];
    const pos = s.pos.clone().addScaledVector(s.right, col * (halfW * 0.36));
    const heading = Math.atan2(-s.tangent.x, -s.tangent.z);
    return { pos, heading, sampleIdx };
  };

  const dispose = () => {
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    texs.forEach((t) => t.dispose());
    extraDisposables.forEach((fn) => fn());
  };

  return {
    group,
    curve,
    samples,
    totalLength,
    roadWidth: spec.roadWidth,
    countdownLights,
    checkpointGates,
    checkpointSampleIndices,
    pitZoneRange,
    minimapPoints,
    projectPoint,
    getSpawnTransform,
    dispose,
  };
}
