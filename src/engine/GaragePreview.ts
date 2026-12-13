import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { VehicleCustomization, VehicleSpec } from '../types/game';
import { buildVehicleModel, VehicleVisuals } from './VehicleBuilder';
import {
  createAsphaltTexture,
  createGlowSpriteTexture,
  createRenderer,
  detectSoftwareGl,
  scheduleAfterDraw,
} from './webglUtils';

export class GaragePreviewController {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private turntable: THREE.Group;
  private carVisuals: VehicleVisuals | null = null;
  private isSoftwareGl: boolean;
  private frameId = 0;
  private destroyed = false;
  private targetYaw = 0.68;
  private currentYaw = 0.68;
  private autoRotate = true;
  private isDragging = false;
  private lastPointerX = 0;
  private targetCameraPos = new THREE.Vector3(3.45, 1.38, 4.15);
  private targetLookAt = new THREE.Vector3(-0.62, 0.44, 0);
  private lookAtCurrent = new THREE.Vector3(-0.62, 0.44, 0);
  private clock = new THREE.Clock();
  private ringMat: THREE.MeshBasicMaterial;
  private poolMat: THREE.MeshBasicMaterial;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(container: HTMLElement, quality: 'high' | 'performance', mode: 'menu' | 'garage') {
    this.container = container;
    this.isSoftwareGl = detectSoftwareGl();
    this.renderer = createRenderer(container, this.isSoftwareGl, quality);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#060a14');
    this.scene.fog = new THREE.FogExp2('#060a14', 0.02);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 140);
    if (mode === 'menu') {
      this.targetCameraPos.set(3.45, 1.38, 4.15);
      this.targetLookAt.set(-0.62, 0.44, 0);
    } else {
      this.targetCameraPos.set(3.85, 1.48, 4.55);
      this.targetLookAt.set(0.22, 0.44, 0);
    }
    this.camera.position.copy(this.targetCameraPos);
    this.lookAtCurrent.copy(this.targetLookAt);
    this.camera.lookAt(this.lookAtCurrent);

    // Bright Studio Automotive Lighting (Key + Front-3/4 Fill + Rim + Overhead Softbox)
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.25);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.65);
    keyLight.position.set(6, 9, 5);
    if (!this.isSoftwareGl && quality === 'high') {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
      const d = 5;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
    }
    this.scene.add(keyLight);

    const frontFill = new THREE.DirectionalLight(0xe0f2fe, 1.45);
    frontFill.position.set(-4.5, 3.2, 6.5);
    this.scene.add(frontFill);

    const blueRim = new THREE.DirectionalLight(0x60a5fa, 1.9);
    blueRim.position.set(-7, 4, -5);
    this.scene.add(blueRim);

    const redRim = new THREE.PointLight(0xef4444, 14, 18, 2);
    redRim.position.set(5, 2.4, -4);
    this.scene.add(redRim);

    if (!this.isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const overheadBox = new THREE.RectAreaLight(0xf0f9ff, 5.2, 7.2, 2.8);
      overheadBox.position.set(0, 4.3, 0.4);
      overheadBox.lookAt(0, 0, 0);
      this.scene.add(overheadBox);
    }

    // Wet Reflective Showroom Paddock Floor
    this.turntable = new THREE.Group();
    this.scene.add(this.turntable);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const { map: floorMap, roughnessMap: floorRough } = createAsphaltTexture(
      0.85,
      '#3b82f6',
      maxAniso
    );
    floorMap.repeat.set(4, 4);
    floorRough.repeat.set(4, 4);
    this.disposables.push(floorMap, floorRough);

    const floorGeo = new THREE.CircleGeometry(32, 64);
    const floorMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b0f19,
      map: floorMap,
      roughnessMap: floorRough,
      roughness: 0.42,
      metalness: 0.55,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.4,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.disposables.push(floorGeo, floorMat);

    // Illuminated Paddock Turntable Dais
    const daisGeo = new THREE.CylinderGeometry(3.15, 3.32, 0.08, 48);
    const daisMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.25,
      metalness: 0.85,
    });
    const dais = new THREE.Mesh(daisGeo, daisMat);
    dais.position.y = -0.03;
    dais.receiveShadow = true;
    this.scene.add(dais);
    this.disposables.push(daisGeo, daisMat);

    const ringGeo = new THREE.RingGeometry(3.12, 3.24, 64);
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, this.ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.015;
    this.scene.add(ring);
    this.disposables.push(ringGeo, this.ringMat);

    // Subtle Radial Floor Spotlight Pool under the car for crisp silhouette contrast
    const poolTex = createGlowSpriteTexture('#3b82f6');
    const poolGeo = new THREE.PlaneGeometry(5.6, 5.6);
    this.poolMat = new THREE.MeshBasicMaterial({
      map: poolTex,
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pool = new THREE.Mesh(poolGeo, this.poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.018;
    this.scene.add(pool);
    this.disposables.push(poolTex, poolGeo, this.poolMat);

    // Architectural Light Arches & Garage Neon Pillars
    const archGeo = new THREE.TorusGeometry(6.8, 0.07, 8, 36, Math.PI);
    const archMat = new THREE.MeshBasicMaterial({ color: 0x1e3a8a });
    this.disposables.push(archGeo, archMat);
    for (let i = -1; i <= 1; i++) {
      const arch = new THREE.Mesh(archGeo, i === 0 ? this.ringMat : archMat);
      arch.position.set(0, 0, i * 3.8);
      this.scene.add(arch);
    }

    // Bloom Post-Processing on real GPUs
    if (!this.isSoftwareGl && quality === 'high') {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.52,
        0.45,
        0.82
      );
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    this.bindEvents();
    this.tick();
  }

  private onResize = () => {
    if (this.destroyed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    this.bloomPass?.resolution.set(w, h);
  };

  private onPointerDown = (e: PointerEvent) => {
    this.isDragging = true;
    this.autoRotate = false;
    this.lastPointerX = e.clientX;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointerX;
    this.lastPointerX = e.clientX;
    this.targetYaw += dx * 0.009;
  };

  private onPointerUp = () => {
    this.isDragging = false;
  };

  private bindEvents() {
    window.addEventListener('resize', this.onResize);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
  }

  public setMode(mode: 'menu' | 'garage') {
    if (mode === 'menu') {
      this.targetCameraPos.set(3.45, 1.38, 4.15);
      this.targetLookAt.set(-0.62, 0.44, 0);
      this.autoRotate = true;
    } else {
      this.targetCameraPos.set(3.85, 1.48, 4.55);
      this.targetLookAt.set(0.22, 0.44, 0);
    }
  }

  public setVehicle(spec: VehicleSpec, customization: VehicleCustomization, driverNumber: number) {
    if (this.carVisuals) {
      this.turntable.remove(this.carVisuals.root);
      this.carVisuals.dispose();
      this.carVisuals = null;
    }
    this.carVisuals = buildVehicleModel(spec, customization, {
      enableLights: false,
      driverNumber,
      isSoftwareGl: this.isSoftwareGl,
    });
    this.turntable.add(this.carVisuals.root);
    const accent = customization.underglowColor || customization.bodyColor;
    this.ringMat.color.set(accent);
    this.poolMat.color.set(accent);
  }

  private tick = () => {
    if (this.destroyed) return;
    const dt = Math.min(this.clock.getDelta(), 0.05);

    if (this.autoRotate && !this.isDragging) {
      this.targetYaw += dt * 0.28;
    }
    this.currentYaw = THREE.MathUtils.damp(this.currentYaw, this.targetYaw, 6, dt);
    this.turntable.rotation.y = this.currentYaw;

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.targetCameraPos.x, 5, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.targetCameraPos.y, 5, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.targetCameraPos.z, 5, dt);

    this.lookAtCurrent.x = THREE.MathUtils.damp(this.lookAtCurrent.x, this.targetLookAt.x, 5, dt);
    this.lookAtCurrent.y = THREE.MathUtils.damp(this.lookAtCurrent.y, this.targetLookAt.y, 5, dt);
    this.lookAtCurrent.z = THREE.MathUtils.damp(this.lookAtCurrent.z, this.targetLookAt.z, 5, dt);
    this.camera.lookAt(this.lookAtCurrent);

    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      scheduleAfterDraw(this.renderer, this.tick, (id) => {
        this.frameId = id;
      });
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResize);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);

    if (this.carVisuals) {
      this.carVisuals.dispose();
    }
    this.disposables.forEach((d) => d.dispose());
    this.composer?.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
