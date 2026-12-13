import { useEffect, useRef } from 'react';

interface MinimapCanvasProps {
  points: Array<{ x: number; z: number }>;
  racers: Array<{ x: number; z: number; isPlayer: boolean; color: string }>;
}

export function MinimapCanvas({ points, racers }: MinimapCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (points.length < 2) return;

    const pad = 18;
    const scale = Math.min(w, h) - pad * 2;
    const mapX = (nx: number) => w * 0.5 + nx * scale;
    const mapY = (nz: number) => h * 0.5 + nz * scale;

    // Backing plate
    ctx.fillStyle = 'rgba(7, 10, 18, 0.82)';
    ctx.beginPath();
    ctx.roundRect(2, 2, w - 4, h - 4, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Track spline path
    ctx.beginPath();
    points.forEach((p, idx) => {
      const px = mapX(p.x);
      const py = mapY(p.z);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.strokeStyle = 'rgba(248, 250, 252, 0.9)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Opponent dots
    for (const r of racers) {
      if (r.isPlayer) continue;
      ctx.beginPath();
      ctx.arc(mapX(r.x), mapY(r.z), 3.6, 0, Math.PI * 2);
      ctx.fillStyle = r.color;
      ctx.fill();
    }

    // Player dot on top
    const player = racers.find((r) => r.isPlayer);
    if (player) {
      ctx.beginPath();
      ctx.arc(mapX(player.x), mapY(player.z), 5.2, 0, Math.PI * 2);
      ctx.fillStyle = '#3b82f6';
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }
  }, [points, racers]);

  return (
    <canvas
      ref={canvasRef}
      width={150}
      height={150}
      className="w-28 h-28 sm:w-36 sm:h-36 pointer-events-none"
    />
  );
}
