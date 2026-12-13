import * as THREE from 'three';
import { DecalOption, TrackAtmosphere } from '../types/game';

export function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function createRenderer(
  container: HTMLElement,
  isSoftwareGl: boolean,
  quality: 'high' | 'performance'
): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl && quality === 'high',
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  const maxDpr = quality === 'high' ? 2 : 1.25;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.setSize(
    container.clientWidth || window.innerWidth,
    container.clientHeight || window.innerHeight
  );
  renderer.shadowMap.enabled = !isSoftwareGl && quality === 'high';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  return renderer;
}

export function scheduleAfterDraw(
  renderer: THREE.WebGLRenderer,
  cb: () => void,
  setTimerId: (id: number) => void
): void {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  if (!gl || typeof gl.fenceSync !== 'function') {
    setTimerId(window.setTimeout(cb, 80));
    return;
  }
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const poll = () => {
    const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
    if (state === gl.UNSIGNALED) {
      setTimerId(window.setTimeout(poll, 5));
    } else {
      if (sync) gl.deleteSync(sync);
      setTimerId(window.setTimeout(cb, 80));
    }
  };
  setTimerId(window.setTimeout(poll, 5));
}

export function createSkyDome(atmosphere: TrackAtmosphere): {
  mesh: THREE.Mesh;
  dispose: () => void;
} {
  let topHex = '#030612';
  let midHex = '#0a132e';
  let horizonHex = '#1b264f';
  let sunHex = '#3b82f6';
  let starStrength = 0.85;
  let sunDir = new THREE.Vector3(0.4, 0.15, -0.9).normalize();

  if (atmosphere === 'circuit-daylight') {
    topHex = '#0c234a';
    midHex = '#235390';
    horizonHex = '#88b4dc';
    sunHex = '#fff4d6';
    starStrength = 0.0;
    sunDir = new THREE.Vector3(0.55, 0.42, -0.72).normalize();
  } else if (atmosphere === 'coastal-sunset') {
    topHex = '#130c24';
    midHex = '#4f1d45';
    horizonHex = '#f97316';
    sunHex = '#fde047';
    starStrength = 0.25;
    sunDir = new THREE.Vector3(-0.35, 0.12, -0.92).normalize();
  } else if (atmosphere === 'mountain-dusk') {
    topHex = '#0d091c';
    midHex = '#2d1c47';
    horizonHex = '#9333ea';
    sunHex = '#fb923c';
    starStrength = 0.55;
    sunDir = new THREE.Vector3(0.25, 0.14, -0.95).normalize();
  } else if (atmosphere === 'industrial-night') {
    topHex = '#07060b';
    midHex = '#171122';
    horizonHex = '#3b242c';
    sunHex = '#f59e0b';
    starStrength = 0.5;
  }

  const geo = new THREE.SphereGeometry(780, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(topHex) },
      uMid: { value: new THREE.Color(midHex) },
      uHorizon: { value: new THREE.Color(horizonHex) },
      uSunColor: { value: new THREE.Color(sunHex) },
      uSunDir: { value: sunDir },
      uStars: { value: starStrength },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uStars;
      varying vec3 vWorldDir;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      void main() {
        float h = clamp(vWorldDir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, h));
        col = mix(col, uTop, smoothstep(0.24, 0.82, h));

        float sunDot = max(dot(normalize(vWorldDir), uSunDir), 0.0);
        col += uSunColor * pow(sunDot, 22.0) * 0.55;
        col += uSunColor * smoothstep(0.997, 0.9995, sunDot) * 1.4;

        if (uStars > 0.05 && h > 0.12) {
          float s = hash(floor(vWorldDir * 240.0));
          if (s > 0.9965) {
            col += vec3(0.85, 0.92, 1.0) * uStars * smoothstep(0.12, 0.45, h);
          }
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return {
    mesh,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

export function createAsphaltTexture(
  wetness: number,
  accentHex: string,
  maxAnisotropy: number
): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  ctx.fillStyle = '#15171e';
  ctx.fillRect(0, 0, size, size);

  // Fine asphalt grain
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const shade = 16 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${shade},${shade + 1},${shade + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Dark tire-worn racing tracks
  const wearGrad = ctx.createLinearGradient(0, 0, size, 0);
  wearGrad.addColorStop(0, 'rgba(0,0,0,0.32)');
  wearGrad.addColorStop(0.18, 'rgba(0,0,0,0.05)');
  wearGrad.addColorStop(0.32, 'rgba(0,0,0,0.28)');
  wearGrad.addColorStop(0.5, 'rgba(0,0,0,0.04)');
  wearGrad.addColorStop(0.68, 'rgba(0,0,0,0.28)');
  wearGrad.addColorStop(0.82, 'rgba(0,0,0,0.05)');
  wearGrad.addColorStop(1, 'rgba(0,0,0,0.32)');
  ctx.fillStyle = wearGrad;
  ctx.fillRect(0, 0, size, size);

  // Crisp edge lines
  ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
  ctx.fillRect(16, 0, 7, size);
  ctx.fillRect(size - 23, 0, 7, size);

  // Subtle shoulder accent line
  ctx.fillStyle = accentHex;
  ctx.globalAlpha = 0.55;
  ctx.fillRect(6, 0, 5, size);
  ctx.fillRect(size - 11, 0, 5, size);
  ctx.globalAlpha = 1;

  // Dashed center lane marks
  ctx.fillStyle = 'rgba(226, 232, 240, 0.58)';
  for (let y = 16; y < size; y += 64) {
    ctx.fillRect(size / 2 - 3, y, 6, 32);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  // Wetness puddle roughness map (dark = mirror wet puddle, bright = dry matte tarmac)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;
  const baseRough = Math.round(215 - wetness * 115);
  rctx.fillStyle = `rgb(${baseRough},${baseRough},${baseRough})`;
  rctx.fillRect(0, 0, size, size);

  if (wetness > 0.15) {
    for (let i = 0; i < 24; i++) {
      const px = Math.random() * size;
      const py = Math.random() * size;
      const rx = 24 + Math.random() * 58;
      const ry = 46 + Math.random() * 110;
      const g = rctx.createRadialGradient(px, py, 2, px, py, Math.max(rx, ry));
      g.addColorStop(0, 'rgba(18,18,18,0.92)');
      g.addColorStop(0.7, 'rgba(38,38,38,0.55)');
      g.addColorStop(1, 'rgba(38,38,38,0)');
      rctx.fillStyle = g;
      rctx.beginPath();
      rctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
      rctx.fill();
    }
  }

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  // Bump/grain map
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5000; i++) {
    const v = 96 + Math.floor(Math.random() * 64);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, roughnessMap, bumpMap };
}

export function createBuildingFacadeTexture(
  accentHex: string,
  industrial: boolean,
  maxAnisotropy: number
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const w = 256;
  const h = 512;
  const albedo = document.createElement('canvas');
  albedo.width = w;
  albedo.height = h;
  const ctx = albedo.getContext('2d')!;

  const emis = document.createElement('canvas');
  emis.width = w;
  emis.height = h;
  const ectx = emis.getContext('2d')!;

  ctx.fillStyle = industrial ? '#1c1917' : '#0f172a';
  ctx.fillRect(0, 0, w, h);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  const cols = industrial ? 6 : 8;
  const rows = industrial ? 14 : 24;
  const padX = 6;
  const padY = 5;
  const cellW = w / cols;
  const cellH = h / rows;

  for (let r = 0; r < rows; r++) {
    const floorLitProb = industrial ? 0.25 : 0.42 + Math.sin(r * 0.7) * 0.18;
    for (let c = 0; c < cols; c++) {
      const x = c * cellW + padX * 0.5;
      const y = r * cellH + padY * 0.5;
      const ww = cellW - padX;
      const wh = cellH - padY;

      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x, y, ww, wh);

      if (Math.random() < floorLitProb) {
        const warm = Math.random() < 0.45;
        const winCol = warm
          ? '#fde68a'
          : Math.random() < 0.75
          ? '#bae6fd'
          : accentHex;
        ctx.fillStyle = winCol;
        ctx.fillRect(x + 1, y + 1, ww - 2, wh - 2);
        ectx.fillStyle = winCol;
        ectx.fillRect(x + 1, y + 1, ww - 2, wh - 2);
      }
    }
    // Structural floor slab divider
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, r * cellH, w, 2);
  }

  // Vertical neon accent edge strip on skyscrapers
  if (!industrial) {
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, 5, h);
    ctx.fillRect(w - 5, 0, 5, h);
    ectx.fillStyle = accentHex;
    ectx.fillRect(0, 0, 5, h);
    ectx.fillRect(w - 5, 0, 5, h);
  }

  const map = new THREE.CanvasTexture(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const emissiveMap = new THREE.CanvasTexture(emis);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = maxAnisotropy;

  return { map, emissiveMap };
}

export function createGrandstandTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, 256, 128);

  const colors = ['#ef4444', '#f8fafc', '#3b82f6', '#f59e0b', '#94a3b8'];
  for (let row = 0; row < 12; row++) {
    const y = row * 10 + 4;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, y - 2, 256, 3);
    for (let x = 2; x < 254; x += 6) {
      if (Math.random() < 0.72) {
        ctx.fillStyle = colors[(x + row) % colors.length];
        ctx.fillRect(x, y, 4, 6);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createTireSidewallTexture(compoundColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#121318';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle tire rubber sidewall rings
  ctx.strokeStyle = '#1e2028';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(128, 128, 112, 0, Math.PI * 2);
  ctx.stroke();

  // Motorsport colored compound stripe
  ctx.strokeStyle = compoundColor;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(128, 128, 96, 0.25, Math.PI - 0.25);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(128, 128, 96, Math.PI + 0.25, Math.PI * 2 - 0.25);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStartFinishTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const sq = 32;
  for (let y = 0; y < 128; y += sq) {
    for (let x = 0; x < 512; x += sq) {
      const even = (x / sq + y / sq) % 2 === 0;
      ctx.fillStyle = even ? '#f8fafc' : '#090b10';
      ctx.fillRect(x, y, sq, sq);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createKerbTexture(primaryHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = (y / 32) % 2 === 0 ? primaryHex : '#f8fafc';
    ctx.fillRect(0, y, 64, 32);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createSponsorBillboardTexture(
  brand: string,
  tagline: string,
  accentColor: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#090c14';
  ctx.fillRect(0, 0, 512, 160);

  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, 14, 160);
  ctx.fillRect(498, 0, 14, 160);
  ctx.fillRect(0, 146, 512, 14);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 54px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(brand, 256, 68);

  ctx.fillStyle = accentColor;
  ctx.font = '600 22px sans-serif';
  ctx.fillText(tagline, 256, 118);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createDecalTexture(
  baseColor: string,
  decal: DecalOption,
  driverNumber: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 512, 512);

  if (decal === 'racing-stripes') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(216, 0, 26, 512);
    ctx.fillRect(270, 0, 26, 512);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(250, 0, 12, 512);
  } else if (decal === 'apex-chevron') {
    ctx.fillStyle = '#090c14';
    ctx.beginPath();
    ctx.moveTo(0, 180);
    ctx.lineTo(256, 40);
    ctx.lineTo(512, 180);
    ctx.lineTo(512, 260);
    ctx.lineTo(256, 120);
    ctx.lineTo(0, 260);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(0, 270);
    ctx.lineTo(256, 130);
    ctx.lineTo(512, 270);
    ctx.lineTo(512, 294);
    ctx.lineTo(256, 154);
    ctx.lineTo(0, 294);
    ctx.closePath();
    ctx.fill();
  } else if (decal === 'circuit-cyber') {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 7;
    for (let i = 40; i < 480; i += 72) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 220);
      ctx.lineTo(i + 32, 260);
      ctx.lineTo(i + 32, 512);
      ctx.stroke();
    }
  } else if (decal === 'gp-number') {
    ctx.fillStyle = '#090c14';
    ctx.fillRect(0, 380, 512, 132);
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(256, 200, 68, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#090c14';
    ctx.font = 'bold 72px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(driverNumber), 256, 204);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 16, 128, 128, 120);
  grad.addColorStop(0, 'rgba(0,0,0,0.84)');
  grad.addColorStop(0.6, 'rgba(0,0,0,0.4)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createGlowSpriteTexture(hexColor = '#ffffff'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.22, hexColor);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSmokeSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(240,245,255,0.85)');
  grad.addColorStop(0.5, 'rgba(200,210,225,0.45)');
  grad.addColorStop(1, 'rgba(200,210,225,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
