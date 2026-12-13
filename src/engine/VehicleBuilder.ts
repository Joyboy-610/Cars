import * as THREE from 'three';
import { RimDesign, SpoilerOption, VehicleCustomization, VehicleSpec } from '../types/game';
import {
  createContactShadowTexture,
  createDecalTexture,
  createGlowSpriteTexture,
  createTireSidewallTexture,
} from './webglUtils';

export interface VehicleVisuals {
  root: THREE.Group;
  chassisGroup: THREE.Group;
  wheelPivots: THREE.Group[];
  wheelSpins: THREE.Group[];
  brakeLightMaterial: THREE.MeshStandardMaterial;
  headLightMaterial: THREE.MeshStandardMaterial;
  boostFlames: THREE.Mesh[];
  underglowMesh: THREE.Mesh | null;
  underglowLight: THREE.PointLight | null;
  headSpotLight: THREE.SpotLight | null;
  bodyMaterial: THREE.MeshPhysicalMaterial;
  rimMaterial: THREE.MeshStandardMaterial;
  dispose: () => void;
}

interface LoftStation {
  z: number; // longitudinal coordinate (-front .. +rear)
  halfW: number; // half width at beltline
  bottomY: number;
  shoulderY: number; // side crease height
  crownY: number; // center top height
  crownW: number; // half width of upper crown
  skirtTuck?: number; // lower sill tuck inward
}

/**
 * Generates a smooth, contoured automotive shell using longitudinal lofted stations
 * instead of flat rectangular boxes or straight-sided extrusions.
 */
function createLoftedShellGeometry(stations: LoftStation[]): THREE.BufferGeometry {
  // 9 profile points around the cross-section per station (from bottom-left -> top -> bottom-right)
  const ringPts = 9;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const minZ = stations[0].z;
  const maxZ = stations[stations.length - 1].z;
  const spanZ = Math.max(0.01, maxZ - minZ);

  for (let s = 0; s < stations.length; s++) {
    const st = stations[s];
    const tuck = st.skirtTuck ?? st.halfW * 0.88;
    const midSideY = st.bottomY + (st.shoulderY - st.bottomY) * 0.52;
    const v = (st.z - minZ) / spanZ;

    // Cross-section from left bottom -> left fender -> top crown -> right fender -> right bottom
    const pts: Array<[number, number]> = [
      [-tuck, st.bottomY],
      [-st.halfW * 1.02, midSideY],
      [-st.halfW, st.shoulderY],
      [-st.crownW, st.crownY - 0.02],
      [0, st.crownY],
      [st.crownW, st.crownY - 0.02],
      [st.halfW, st.shoulderY],
      [st.halfW * 1.02, midSideY],
      [tuck, st.bottomY],
    ];

    for (let r = 0; r < ringPts; r++) {
      positions.push(pts[r][0], pts[r][1], st.z);
      uvs.push(r / (ringPts - 1), v);
    }
  }

  for (let s = 0; s < stations.length - 1; s++) {
    for (let r = 0; r < ringPts - 1; r++) {
      const a = s * ringPts + r;
      const b = (s + 1) * ringPts + r;
      const c = (s + 1) * ringPts + (r + 1);
      const d = s * ringPts + (r + 1);
      indices.push(a, b, d, d, b, c);
    }
    // Close bottom belly
    const bl0 = s * ringPts;
    const bl1 = (s + 1) * ringPts;
    const br0 = s * ringPts + (ringPts - 1);
    const br1 = (s + 1) * ringPts + (ringPts - 1);
    indices.push(br0, bl1, bl0, br0, br1, bl1);
  }

  // Front & rear end caps
  const firstCenter = positions.length / 3;
  const st0 = stations[0];
  positions.push(0, (st0.bottomY + st0.crownY) * 0.5, st0.z);
  uvs.push(0.5, 0);
  for (let r = 0; r < ringPts - 1; r++) {
    indices.push(firstCenter, r + 1, r);
  }
  indices.push(firstCenter, 0, ringPts - 1);

  const lastCenter = positions.length / 3;
  const stN = stations[stations.length - 1];
  const baseN = (stations.length - 1) * ringPts;
  positions.push(0, (stN.bottomY + stN.crownY) * 0.5, stN.z);
  uvs.push(0.5, 1);
  for (let r = 0; r < ringPts - 1; r++) {
    indices.push(lastCenter, baseN + r, baseN + r + 1);
  }
  indices.push(lastCenter, baseN + ringPts - 1, baseN);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildRimAndTire(
  radius: number,
  width: number,
  rimDesign: RimDesign,
  tireTreadMat: THREE.Material,
  tireSidewallMat: THREE.Material,
  rimMat: THREE.Material,
  caliperMat: THREE.Material,
  discMat: THREE.Material,
  isLeft: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): { pivot: THREE.Group; spin: THREE.Group } {
  const pivot = new THREE.Group();
  const spin = new THREE.Group();

  // Contoured tire profile using LatheGeometry (rounded shoulders instead of sharp cylinder!)
  const hw = width * 0.5;
  const rimR = radius * 0.63;
  const lathePts = [
    new THREE.Vector2(rimR, -hw * 0.88),
    new THREE.Vector2(radius * 0.96, -hw * 0.98),
    new THREE.Vector2(radius, -hw * 0.78),
    new THREE.Vector2(radius, hw * 0.78),
    new THREE.Vector2(radius * 0.96, hw * 0.98),
    new THREE.Vector2(rimR, hw * 0.88),
  ];
  const tireGeo = trackGeo(new THREE.LatheGeometry(lathePts, 28));
  tireGeo.rotateZ(Math.PI / 2);
  const tireMesh = new THREE.Mesh(tireGeo, tireTreadMat);
  tireMesh.castShadow = true;
  spin.add(tireMesh);

  // Colored tire sidewall disc face
  const sideGeo = trackGeo(new THREE.RingGeometry(rimR * 0.98, radius * 0.95, 28));
  const sideMesh = new THREE.Mesh(sideGeo, tireSidewallMat);
  sideMesh.rotation.y = isLeft ? -Math.PI / 2 : Math.PI / 2;
  sideMesh.position.x = (isLeft ? -1 : 1) * (hw * 0.92);
  spin.add(sideMesh);

  // Inner metallic rim barrel + dish
  const barrel = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(rimR, rimR, width * 0.82, 24, 1, true)),
    rimMat
  );
  barrel.rotation.z = Math.PI / 2;
  spin.add(barrel);

  // Ventilated brake rotor + caliper (stationary on pivot!)
  const rotor = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(rimR * 0.78, rimR * 0.78, 0.035, 20)),
    discMat
  );
  rotor.rotation.z = Math.PI / 2;
  spin.add(rotor);

  const caliper = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.08, rimR * 0.42, rimR * 0.34)),
    caliperMat
  );
  caliper.position.set(isLeft ? -width * 0.08 : width * 0.08, rimR * 0.34, rimR * 0.32);
  pivot.add(caliper);

  // Rim face spokes
  const faceX = (isLeft ? -1 : 1) * (hw * 0.52);
  const hub = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(rimR * 0.22, rimR * 0.26, 0.08, 14)),
    rimMat
  );
  hub.rotation.z = Math.PI / 2;
  hub.position.x = faceX;
  spin.add(hub);

  if (rimDesign === 'aero-disc') {
    const cover = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(rimR * 0.96, rimR * 0.96, 0.04, 24)),
      rimMat
    );
    cover.rotation.z = Math.PI / 2;
    cover.position.x = faceX;
    spin.add(cover);
  } else {
    const spokePairs = rimDesign === 'mesh-gt' ? 7 : rimDesign === 'turbofan' ? 10 : 5;
    for (let i = 0; i < spokePairs; i++) {
      const a = (i / spokePairs) * Math.PI * 2;
      if (rimDesign === 'split-5') {
        for (const split of [-0.14, 0.14]) {
          const sp = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(0.035, rimR * 0.88, 0.028)),
            rimMat
          );
          sp.position.set(
            faceX,
            Math.cos(a + split * 0.5) * rimR * 0.48,
            Math.sin(a + split * 0.5) * rimR * 0.48
          );
          sp.rotation.x = -(a + split);
          spin.add(sp);
        }
      } else {
        const sp = new THREE.Mesh(
          trackGeo(
            new THREE.BoxGeometry(
              0.035,
              rimR * 0.9,
              rimDesign === 'turbofan' ? 0.055 : 0.032
            )
          ),
          rimMat
        );
        sp.position.set(faceX, Math.cos(a) * rimR * 0.48, Math.sin(a) * rimR * 0.48);
        sp.rotation.x = -a;
        spin.add(sp);
      }
    }
  }

  pivot.add(spin);
  return { pivot, spin };
}

function buildSculptedSpoiler(
  spoiler: SpoilerOption,
  width: number,
  length: number,
  height: number,
  carbonMat: THREE.Material,
  bodyMat: THREE.Material,
  isFormula: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): THREE.Group | null {
  if (spoiler === 'stock' && !isFormula) return null;
  const g = new THREE.Group();
  const rearZ = length * 0.46;
  const baseY = isFormula ? height * 0.72 : height * 0.64;

  if (spoiler === 'ducktail') {
    const lipGeo = trackGeo(
      createLoftedShellGeometry([
        { z: rearZ - 0.18, halfW: width * 0.42, bottomY: baseY - 0.02, shoulderY: baseY + 0.04, crownY: baseY + 0.06, crownW: width * 0.36 },
        { z: rearZ + 0.12, halfW: width * 0.38, bottomY: baseY + 0.06, shoulderY: baseY + 0.15, crownY: baseY + 0.18, crownW: width * 0.32 },
      ])
    );
    g.add(new THREE.Mesh(lipGeo, bodyMat));
    return g;
  }

  const wingY = isFormula ? baseY + 0.28 : spoiler === 'aero-swan' ? baseY + 0.34 : baseY + 0.26;
  const wingW = isFormula ? width * 0.56 : width * 0.88;

  // Dual-element sculpted airfoil wing blade
  const mainBlade = new THREE.Mesh(
    trackGeo(
      createLoftedShellGeometry([
        { z: rearZ - 0.14, halfW: wingW * 0.5, bottomY: wingY, shoulderY: wingY + 0.03, crownY: wingY + 0.045, crownW: wingW * 0.48 },
        { z: rearZ + 0.16, halfW: wingW * 0.48, bottomY: wingY + 0.04, shoulderY: wingY + 0.08, crownY: wingY + 0.09, crownW: wingW * 0.46 },
      ])
    ),
    carbonMat
  );
  mainBlade.castShadow = true;
  g.add(mainBlade);

  if (isFormula) {
    // Upper DRS flap
    const drsFlap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(wingW * 0.96, 0.03, 0.12)),
      bodyMat
    );
    drsFlap.position.set(0, wingY + 0.14, rearZ + 0.14);
    drsFlap.rotation.x = -0.32;
    g.add(drsFlap);
  }

  // Sculpted endplates & swan-neck struts
  for (const side of [-1, 1]) {
    const endShape = new THREE.Shape();
    endShape.moveTo(-0.22, -0.18);
    endShape.lineTo(0.24, -0.1);
    endShape.lineTo(0.22, 0.22);
    endShape.lineTo(-0.18, 0.16);
    endShape.closePath();
    const plateGeo = trackGeo(
      new THREE.ExtrudeGeometry(endShape, { depth: 0.03, bevelEnabled: false })
    );
    plateGeo.rotateY(Math.PI / 2);
    const plate = new THREE.Mesh(plateGeo, bodyMat);
    plate.position.set(side * (wingW * 0.5), wingY, rearZ + 0.02);
    g.add(plate);

    const strut = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.045, wingY - baseY + 0.12, 0.18)),
      carbonMat
    );
    strut.position.set(side * (wingW * 0.22), (wingY + baseY) * 0.5, rearZ - 0.02);
    strut.rotation.x = -0.25;
    g.add(strut);
  }

  return g;
}

export function buildVehicleModel(
  spec: VehicleSpec,
  customization: VehicleCustomization,
  options: { enableLights?: boolean; driverNumber?: number; isSoftwareGl?: boolean } = {}
): VehicleVisuals {
  const root = new THREE.Group();
  const chassisGroup = new THREE.Group();
  root.add(chassisGroup);

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableTexs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposableTexs.push(t);
    return t;
  };

  const decalTex = trackTex(
    createDecalTexture(customization.bodyColor, customization.decal, options.driverNumber ?? 7)
  );

  const bodyMaterial = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#ffffff'),
      map: decalTex,
      metalness: 0.68,
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.8,
    })
  );

  const carbonMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x222938,
      roughness: 0.36,
      metalness: 0.52,
      envMapIntensity: 1.35,
    })
  );

  const grilleMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x090d14,
      roughness: 0.8,
      metalness: 0.25,
    })
  );

  const glassMaterial = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0e192e,
      metalness: 0.2,
      roughness: 0.06,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.86,
      envMapIntensity: 1.9,
    })
  );

  const tireTreadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b1f27,
      roughness: 0.82,
      metalness: 0.1,
    })
  );

  const compoundColor =
    spec.category === 'formula'
      ? '#ef4444'
      : spec.category === 'electric-hypercar'
      ? '#06b6d4'
      : '#94a3b8';
  const tireSidewallTex = trackTex(createTireSidewallTexture(compoundColor));
  const tireSidewallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tireSidewallTex,
      roughness: 0.78,
      metalness: 0.08,
    })
  );

  const rimMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(customization.wheelColor),
      roughness: 0.2,
      metalness: 0.92,
      envMapIntensity: 1.4,
    })
  );

  const caliperMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.3,
      metalness: 0.6,
    })
  );

  const discMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.32,
      metalness: 0.88,
    })
  );

  const headLightMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xdbeafe,
      emissiveIntensity: 3.8,
      roughness: 0.1,
    })
  );

  const brakeLightMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff1e2d,
      emissive: 0xef4444,
      emissiveIntensity: 2.6,
      roughness: 0.15,
    })
  );

  const { length, width, height, wheelRadius, wheelWidth } = spec.dimensions;
  const isFormula = spec.category === 'formula';
  const halfL = length * 0.5;
  const halfW = width * 0.5;

  // Ground contact shadow
  const shadowTex = trackTex(createContactShadowTexture());
  const shadowPlane = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(width * 1.48, length * 1.24)),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      })
    )
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.025;
  root.add(shadowPlane);

  if (isFormula) {
    // Sculpted Formula 1 Monocoque Fuselage (needle nose -> cockpit tub -> sculpted engine cover)
    const monoStations: LoftStation[] = [
      { z: -halfL * 1.02, halfW: 0.11, bottomY: 0.18, shoulderY: 0.23, crownY: 0.25, crownW: 0.08, skirtTuck: 0.08 },
      { z: -halfL * 0.72, halfW: 0.19, bottomY: 0.22, shoulderY: 0.36, crownY: 0.42, crownW: 0.14, skirtTuck: 0.14 },
      { z: -halfL * 0.38, halfW: 0.28, bottomY: 0.14, shoulderY: 0.46, crownY: 0.54, crownW: 0.21, skirtTuck: 0.22 },
      { z: -halfL * 0.08, halfW: 0.33, bottomY: 0.12, shoulderY: 0.52, crownY: 0.58, crownW: 0.24, skirtTuck: 0.26 },
      { z: halfL * 0.16, halfW: 0.31, bottomY: 0.12, shoulderY: 0.56, crownY: 0.88, crownW: 0.14, skirtTuck: 0.24 },
      { z: halfL * 0.52, halfW: 0.24, bottomY: 0.14, shoulderY: 0.48, crownY: 0.74, crownW: 0.08, skirtTuck: 0.18 },
      { z: halfL * 0.88, halfW: 0.13, bottomY: 0.18, shoulderY: 0.34, crownY: 0.42, crownW: 0.05, skirtTuck: 0.1 },
    ];
    const monoMesh = new THREE.Mesh(
      trackGeo(createLoftedShellGeometry(monoStations)),
      bodyMaterial
    );
    monoMesh.castShadow = true;
    chassisGroup.add(monoMesh);

    // Sculpted Left & Right Undercut Sidepods
    for (const side of [-1, 1]) {
      const podStations: LoftStation[] = [
        { z: -halfL * 0.18, halfW: 0.22, bottomY: 0.14, shoulderY: 0.46, crownY: 0.5, crownW: 0.16, skirtTuck: 0.12 },
        { z: halfL * 0.06, halfW: 0.27, bottomY: 0.12, shoulderY: 0.48, crownY: 0.52, crownW: 0.2, skirtTuck: 0.16 },
        { z: halfL * 0.38, halfW: 0.23, bottomY: 0.12, shoulderY: 0.41, crownY: 0.45, crownW: 0.16, skirtTuck: 0.14 },
        { z: halfL * 0.68, halfW: 0.11, bottomY: 0.15, shoulderY: 0.28, crownY: 0.31, crownW: 0.07, skirtTuck: 0.08 },
      ];
      const podMesh = new THREE.Mesh(
        trackGeo(createLoftedShellGeometry(podStations)),
        bodyMaterial
      );
      podMesh.position.x = side * 0.41;
      podMesh.castShadow = true;
      chassisGroup.add(podMesh);

      // Dark radiator intake opening on front of sidepod
      const intake = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.32, 0.24, 0.08)),
        grilleMaterial
      );
      intake.position.set(side * 0.41, 0.34, -halfL * 0.18);
      chassisGroup.add(intake);
    }

    // Ground-effect carbon floor plank & bargeboards
    const floorStations: LoftStation[] = [
      { z: -halfL * 0.35, halfW: 0.58, bottomY: 0.07, shoulderY: 0.1, crownY: 0.11, crownW: 0.54 },
      { z: halfL * 0.25, halfW: 0.72, bottomY: 0.07, shoulderY: 0.1, crownY: 0.11, crownW: 0.68 },
      { z: halfL * 0.76, halfW: 0.56, bottomY: 0.07, shoulderY: 0.12, crownY: 0.14, crownW: 0.5 },
    ];
    chassisGroup.add(
      new THREE.Mesh(trackGeo(createLoftedShellGeometry(floorStations)), carbonMaterial)
    );

    // Multi-element Swept Front Wing
    const fwMain = new THREE.Mesh(
      trackGeo(
        createLoftedShellGeometry([
          { z: -halfL * 1.08, halfW: width * 0.48, bottomY: 0.11, shoulderY: 0.14, crownY: 0.15, crownW: width * 0.42 },
          { z: -halfL * 0.9, halfW: width * 0.49, bottomY: 0.13, shoulderY: 0.2, crownY: 0.19, crownW: width * 0.45 },
        ])
      ),
      carbonMaterial
    );
    fwMain.castShadow = true;
    chassisGroup.add(fwMain);

    for (const side of [-1, 1]) {
      const fPlate = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.035, 0.22, 0.46)),
        bodyMaterial
      );
      fPlate.position.set(side * (width * 0.49), 0.22, -halfL * 0.98);
      chassisGroup.add(fPlate);

      const upperFlap = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(width * 0.38, 0.025, 0.16)),
        bodyMaterial
      );
      upperFlap.position.set(side * (width * 0.27), 0.21, -halfL * 0.94);
      upperFlap.rotation.x = -0.22;
      upperFlap.rotation.y = side * 0.14;
      chassisGroup.add(upperFlap);

      // Angled double-wishbone suspension arms (front & rear)
      for (const zAxle of [-halfL * 0.62, halfL * 0.64]) {
        for (const angleY of [-0.28, 0.28]) {
          const wishbone = new THREE.Mesh(
            trackGeo(new THREE.CylinderGeometry(0.02, 0.02, width * 0.44, 6)),
            carbonMaterial
          );
          wishbone.rotation.z = Math.PI / 2;
          wishbone.rotation.y = angleY;
          wishbone.position.set(side * (width * 0.28), wheelRadius * 0.92, zAxle + angleY * 0.2);
          chassisGroup.add(wishbone);
        }
      }
    }

    // Driver Helmet, Cockpit Rim & Sculpted Titanium Halo
    const helmet = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.18, 20, 16)),
      trackMat(
        new THREE.MeshPhysicalMaterial({
          color: 0xf8fafc,
          metalness: 0.35,
          roughness: 0.14,
          clearcoat: 1,
        })
      )
    );
    helmet.position.set(0, 0.63, -0.02);
    chassisGroup.add(helmet);

    const visor = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.185, 0.185, 0.08, 16, 1, true, -0.9, 1.8)),
      trackMat(
        new THREE.MeshPhysicalMaterial({
          color: 0x06b6d4,
          metalness: 0.85,
          roughness: 0.08,
          side: THREE.DoubleSide,
        })
      )
    );
    visor.position.set(0, 0.64, -0.02);
    visor.rotation.y = Math.PI;
    chassisGroup.add(visor);

    const haloCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.24, 0.56, 0.06),
      new THREE.Vector3(-0.22, 0.69, -0.14),
      new THREE.Vector3(0, 0.72, -0.34),
      new THREE.Vector3(0.22, 0.69, -0.14),
      new THREE.Vector3(0.24, 0.56, 0.06),
    ]);
    const haloMesh = new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(haloCurve, 24, 0.026, 8, false)),
      carbonMaterial
    );
    chassisGroup.add(haloMesh);

    const haloPylon = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.022, 0.028, 0.24, 8)),
      carbonMaterial
    );
    haloPylon.position.set(0, 0.62, -0.32);
    haloPylon.rotation.x = 0.5;
    chassisGroup.add(haloPylon);

    // Overhead Airbox Scoop & Dorsal Shark-Fin
    const airbox = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 0.24, 12)),
      grilleMaterial
    );
    airbox.rotation.x = Math.PI / 2;
    airbox.position.set(0, 0.8, 0.22);
    chassisGroup.add(airbox);

    // Rear FIA rain light + glow halo
    const rainLight = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.12, 0.11, 0.06)),
      brakeLightMaterial
    );
    rainLight.position.set(0, 0.26, halfL * 0.91);
    chassisGroup.add(rainLight);
  } else {
    // Street Coupe / Supercar / RWD Sports / Electric Hypercar — Sculpted Multi-Station Body
    const isMidEngine = spec.category === 'supercar' || spec.category === 'electric-hypercar';
    const noseH = isMidEngine ? 0.44 : 0.52;
    const beltH = height * 0.63;

    const bodyStations: LoftStation[] = [
      { z: -halfL * 1.0, halfW: halfW * 0.82, bottomY: 0.18, shoulderY: noseH * 0.86, crownY: noseH * 0.9, crownW: halfW * 0.55, skirtTuck: halfW * 0.72 },
      { z: -halfL * 0.78, halfW: halfW * 0.96, bottomY: 0.16, shoulderY: noseH * 1.05, crownY: noseH * 1.08, crownW: halfW * 0.72, skirtTuck: halfW * 0.84 },
      { z: -halfL * 0.42, halfW: halfW * 0.98, bottomY: 0.14, shoulderY: beltH * 0.94, crownY: beltH * 0.96, crownW: halfW * 0.78, skirtTuck: halfW * 0.86 },
      { z: 0, halfW: halfW * 0.94, bottomY: 0.14, shoulderY: beltH, crownY: beltH + 0.02, crownW: halfW * 0.8, skirtTuck: halfW * 0.84 },
      { z: halfL * 0.52, halfW: halfW * 1.02, bottomY: 0.15, shoulderY: beltH + 0.04, crownY: beltH + 0.06, crownW: halfW * 0.82, skirtTuck: halfW * 0.88 },
      { z: halfL * 0.88, halfW: halfW * 0.96, bottomY: 0.2, shoulderY: beltH - 0.02, crownY: beltH, crownW: halfW * 0.74, skirtTuck: halfW * 0.82 },
      { z: halfL * 1.0, halfW: halfW * 0.86, bottomY: 0.24, shoulderY: beltH - 0.08, crownY: beltH - 0.06, crownW: halfW * 0.65, skirtTuck: halfW * 0.74 },
    ];
    const bodyMesh = new THREE.Mesh(
      trackGeo(createLoftedShellGeometry(bodyStations)),
      bodyMaterial
    );
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    chassisGroup.add(bodyMesh);

    // Sculpted Curved Glass Greenhouse / Fastback Canopy
    const cabinStations: LoftStation[] = [
      { z: isMidEngine ? -halfL * 0.44 : -halfL * 0.34, halfW: halfW * 0.74, bottomY: beltH - 0.04, shoulderY: beltH + 0.04, crownY: beltH + 0.06, crownW: halfW * 0.56 },
      { z: isMidEngine ? -halfL * 0.06 : halfL * 0.04, halfW: halfW * 0.68, bottomY: beltH - 0.02, shoulderY: height - 0.05, crownY: height, crownW: halfW * 0.48 },
      { z: isMidEngine ? halfL * 0.38 : halfL * 0.46, halfW: halfW * 0.64, bottomY: beltH - 0.02, shoulderY: height - 0.09, crownY: height - 0.04, crownW: halfW * 0.44 },
      { z: halfL * 0.78, halfW: halfW * 0.56, bottomY: beltH - 0.04, shoulderY: beltH + 0.02, crownY: beltH + 0.03, crownW: halfW * 0.4 },
    ];
    const cabinMesh = new THREE.Mesh(
      trackGeo(createLoftedShellGeometry(cabinStations)),
      glassMaterial
    );
    cabinMesh.castShadow = true;
    chassisGroup.add(cabinMesh);

    // Aggressive Front Grille Intake + Carbon Splitter
    const grille = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(width * 0.64, 0.18, 0.08)),
      grilleMaterial
    );
    grille.position.set(0, 0.28, -halfL * 0.99);
    chassisGroup.add(grille);

    const splitter = new THREE.Mesh(
      trackGeo(
        createLoftedShellGeometry([
          { z: -halfL * 1.04, halfW: halfW * 0.86, bottomY: 0.13, shoulderY: 0.16, crownY: 0.16, crownW: halfW * 0.76 },
          { z: -halfL * 0.85, halfW: halfW * 0.96, bottomY: 0.13, shoulderY: 0.17, crownY: 0.17, crownW: halfW * 0.85 },
        ])
      ),
      carbonMaterial
    );
    chassisGroup.add(splitter);

    // Sculpted Rear Diffuser Fins + Quad Exhaust Tips
    const diffuser = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(width * 0.78, 0.16, 0.24)),
      carbonMaterial
    );
    diffuser.position.set(0, 0.2, halfL * 0.93);
    chassisGroup.add(diffuser);

    for (const side of [-1, 1]) {
      // Side air intake / skirt
      const skirt = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.11, 0.08, length * 0.48)),
        carbonMaterial
      );
      skirt.position.set(side * (halfW * 0.96), 0.16, 0);
      chassisGroup.add(skirt);

      // Sculpted aerodynamic side mirror on stalk
      const mirror = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.08, 10, 8)),
        bodyMaterial
      );
      mirror.scale.set(1.4, 0.7, 1.1);
      mirror.position.set(side * (halfW * 0.94), beltH + 0.08, -halfL * 0.2);
      chassisGroup.add(mirror);

      // Dual exhaust tips
      for (const offset of [0.28, 0.4]) {
        const pipe = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.14, 12)),
          discMaterial
        );
        pipe.rotation.x = Math.PI / 2;
        pipe.position.set(side * offset, 0.24, halfL * 0.99);
        chassisGroup.add(pipe);
      }

      // Sharp Angular LED Headlight Blade
      const hl = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.36, 0.06, 0.1)),
        headLightMaterial
      );
      hl.position.set(side * (halfW * 0.64), noseH * 0.88, -halfL * 0.97);
      hl.rotation.y = side * -0.22;
      chassisGroup.add(hl);
    }

    // Full-width Sculpted OLED Taillight Blade
    const tailBlade = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(width * 0.84, 0.07, 0.08)),
      brakeLightMaterial
    );
    tailBlade.position.set(0, beltH * 0.84, halfL * 0.98);
    chassisGroup.add(tailBlade);
  }

  // Sculpted Spoiler
  const spoilerGroup = buildSculptedSpoiler(
    customization.spoiler,
    width,
    length,
    height,
    carbonMaterial,
    bodyMaterial,
    isFormula,
    trackGeo
  );
  if (spoilerGroup) {
    chassisGroup.add(spoilerGroup);
  }

  // Headlight Volumetric Beam Cones (visible in night/street/tunnel environments)
  if (options.enableLights && !isFormula) {
    const beamMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xdbeafe,
        transparent: true,
        opacity: 0.08,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const beamGeo = trackGeo(new THREE.ConeGeometry(1.7, 13, 14, 1, true));
    beamGeo.rotateX(Math.PI / 2);
    beamGeo.translate(0, 0, -6.5);
    for (const side of [-1, 1]) {
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(side * (halfW * 0.62), 0.45, -halfL * 0.96);
      chassisGroup.add(beam);
    }
  }

  // Boost Exhaust Flames
  const boostFlames: THREE.Mesh[] = [];
  const flameMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: spec.category === 'electric-hypercar' ? 0x38bdf8 : 0x60a5fa,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const flameGeo = trackGeo(new THREE.ConeGeometry(0.11, 0.85, 10));
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.42);
  const flameOffsets = isFormula ? [0] : [-0.32, 0.32];
  for (const side of flameOffsets) {
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(side, 0.24, halfL * 1.0);
    flame.visible = false;
    chassisGroup.add(flame);
    boostFlames.push(flame);
  }

  // Taillight Glow Sprite
  const tailGlowTex = trackTex(createGlowSpriteTexture('#ef4444'));
  const tailSpriteMat = trackMat(
    new THREE.SpriteMaterial({
      map: tailGlowTex,
      color: 0xef4444,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  if (isFormula) {
    const sp = new THREE.Sprite(tailSpriteMat);
    sp.position.set(0, 0.26, halfL * 0.95);
    sp.scale.set(0.85, 0.85, 1);
    chassisGroup.add(sp);
  } else {
    for (const side of [-1, 1]) {
      const sp = new THREE.Sprite(tailSpriteMat);
      sp.position.set(side * (halfW * 0.68), height * 0.54, halfL * 1.02);
      sp.scale.set(0.95, 0.65, 1);
      chassisGroup.add(sp);
    }
  }

  // Neon Underglow
  let underglowMesh: THREE.Mesh | null = null;
  let underglowLight: THREE.PointLight | null = null;
  if (customization.underglowColor) {
    const ugColor = new THREE.Color(customization.underglowColor);
    underglowMesh = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(width * 0.94, length * 0.88)),
      trackMat(
        new THREE.MeshBasicMaterial({
          color: ugColor,
          transparent: true,
          opacity: 0.48,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      )
    );
    underglowMesh.rotation.x = -Math.PI / 2;
    underglowMesh.position.y = 0.032;
    root.add(underglowMesh);

    if (options.enableLights && !options.isSoftwareGl) {
      underglowLight = new THREE.PointLight(ugColor, 2.4, 7.5, 2);
      underglowLight.position.set(0, 0.22, 0);
      root.add(underglowLight);
    }
  }

  let headSpotLight: THREE.SpotLight | null = null;
  if (options.enableLights) {
    headSpotLight = new THREE.SpotLight(0xe0f2fe, 18, 72, Math.PI / 4.8, 0.48, 1.35);
    headSpotLight.position.set(0, 0.65, -halfL * 0.9);
    headSpotLight.target.position.set(0, 0.1, -halfL - 25);
    root.add(headSpotLight);
    root.add(headSpotLight.target);
  }

  // 4 Articulated Wheels & Tires
  const wheelZFront = -halfL * 0.62;
  const wheelZRear = halfL * 0.64;
  const wheelX = isFormula ? halfW * 0.88 : halfW * 0.88;

  const wheelPositions: Array<{ x: number; z: number; isLeft: boolean }> = [
    { x: -wheelX, z: wheelZFront, isLeft: true },
    { x: wheelX, z: wheelZFront, isLeft: false },
    { x: -wheelX, z: wheelZRear, isLeft: true },
    { x: wheelX, z: wheelZRear, isLeft: false },
  ];

  const wheelPivots: THREE.Group[] = [];
  const wheelSpins: THREE.Group[] = [];

  for (const wp of wheelPositions) {
    const { pivot, spin } = buildRimAndTire(
      wheelRadius,
      wheelWidth,
      customization.rimDesign,
      tireTreadMat,
      tireSidewallMat,
      rimMaterial,
      caliperMaterial,
      discMaterial,
      wp.isLeft,
      trackGeo
    );
    pivot.position.set(wp.x, wheelRadius, wp.z);
    root.add(pivot);
    wheelPivots.push(pivot);
    wheelSpins.push(spin);
  }

  const dispose = () => {
    disposableGeos.forEach((g) => g.dispose());
    disposableMats.forEach((m) => m.dispose());
    disposableTexs.forEach((t) => t.dispose());
  };

  return {
    root,
    chassisGroup,
    wheelPivots,
    wheelSpins,
    brakeLightMaterial,
    headLightMaterial,
    boostFlames,
    underglowMesh,
    underglowLight,
    headSpotLight,
    bodyMaterial,
    rimMaterial,
    dispose,
  };
}
