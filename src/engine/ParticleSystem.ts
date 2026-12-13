import * as THREE from 'three';
import { createSmokeSpriteTexture } from './webglUtils';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  r: number;
  g: number;
  b: number;
}

export class ParticleSystem {
  private maxCount: number;
  private particles: Particle[] = [];
  private positions: Float32Array;
  private colors: Float32Array;
  private geometry: THREE.BufferGeometry;
  private material: THREE.PointsMaterial;
  private points: THREE.Points;
  private texture: THREE.Texture;
  private cursor = 0;

  constructor(scene: THREE.Scene, maxCount = 240) {
    this.maxCount = maxCount;
    this.positions = new Float32Array(maxCount * 3);
    this.colors = new Float32Array(maxCount * 3);

    for (let i = 0; i < maxCount; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -500,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 1,
        r: 1,
        g: 1,
        b: 1,
      });
      this.positions[i * 3 + 1] = -500;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    this.texture = createSmokeSpriteTexture();
    this.material = new THREE.PointsMaterial({
      size: 1.15,
      map: this.texture,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  public emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxLife: number,
    r: number,
    g: number,
    b: number
  ) {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % this.maxCount;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = 0;
    p.maxLife = maxLife;
    p.r = r;
    p.g = g;
    p.b = b;
  }

  public emitTireSmoke(x: number, y: number, z: number) {
    this.emit(
      x + (Math.random() - 0.5) * 0.4,
      y + 0.15,
      z + (Math.random() - 0.5) * 0.4,
      (Math.random() - 0.5) * 1.4,
      0.8 + Math.random() * 1.1,
      (Math.random() - 0.5) * 1.4,
      0.55 + Math.random() * 0.35,
      0.75,
      0.8,
      0.9
    );
  }

  public emitSparks(x: number, y: number, z: number, count = 8) {
    for (let i = 0; i < count; i++) {
      this.emit(
        x,
        y + 0.3,
        z,
        (Math.random() - 0.5) * 11,
        2 + Math.random() * 6,
        (Math.random() - 0.5) * 11,
        0.25 + Math.random() * 0.2,
        1.0,
        0.55 + Math.random() * 0.35,
        0.15
      );
    }
  }

  public emitBoostTrail(x: number, y: number, z: number) {
    this.emit(
      x + (Math.random() - 0.5) * 0.2,
      y + 0.25,
      z + (Math.random() - 0.5) * 0.2,
      (Math.random() - 0.5) * 0.8,
      0.4,
      (Math.random() - 0.5) * 0.8,
      0.22,
      0.22,
      0.65,
      1.0
    );
  }

  public update(dt: number) {
    for (let i = 0; i < this.maxCount; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.positions[i * 3 + 1] = -500;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const fade = 1 - p.life / p.maxLife;
      this.positions[i * 3] = p.x;
      this.positions[i * 3 + 1] = p.y;
      this.positions[i * 3 + 2] = p.z;
      this.colors[i * 3] = p.r * fade;
      this.colors[i * 3 + 1] = p.g * fade;
      this.colors[i * 3 + 2] = p.b * fade;
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
  }

  public dispose() {
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}
