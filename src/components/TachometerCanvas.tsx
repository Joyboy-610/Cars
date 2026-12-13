import { useEffect, useRef } from 'react';

interface TachometerCanvasProps {
  speedKmh: number;
  rpm: number;
  maxRpm: number;
  gear: number;
  boost: number;
  isBoosting: boolean;
}

export function TachometerCanvas({
  speedKmh,
  rpm,
  maxRpm,
  gear,
  boost,
  isBoosting,
}: TachometerCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.54;
    const r = Math.min(w, h) * 0.42;

    const startAngle = Math.PI * 0.78;
    const endAngle = Math.PI * 2.22;
    const span = endAngle - startAngle;
    const rpmFrac = Math.max(0, Math.min(1, rpm / Math.max(1, maxRpm)));

    // Dark dial backing
    ctx.beginPath();
    ctx.arc(cx, cy, r + 10, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(7, 10, 18, 0.88)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.stroke();

    // Base RPM track arc
    ctx.beginPath();
    ctx.arc(cx, cy, r, startAngle, endAngle);
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.55)';
    ctx.stroke();

    // Redline zone tick arc
    ctx.beginPath();
    ctx.arc(cx, cy, r, startAngle + span * 0.82, endAngle);
    ctx.lineWidth = 11;
    ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.35)';
    ctx.stroke();

    // Active RPM arc
    const activeEnd = startAngle + span * rpmFrac;
    const grad = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
    grad.addColorStop(0, '#3b82f6');
    grad.addColorStop(0.7, '#06b6d4');
    grad.addColorStop(1, '#ef4444');
    ctx.beginPath();
    ctx.arc(cx, cy, r, startAngle, activeEnd);
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.strokeStyle = grad;
    ctx.stroke();

    // Boost inner arc
    const boostFrac = Math.max(0, Math.min(1, boost / 100));
    ctx.beginPath();
    ctx.arc(cx, cy, r - 16, Math.PI * 0.82, Math.PI * 0.82 + Math.PI * 0.38 * boostFrac);
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = isBoosting ? '#a855f7' : '#38bdf8';
    ctx.stroke();

    // Speed readout
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 40px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(speedKmh), cx, cy - 8);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('KM/H', cx, cy + 19);

    // Gear badge
    const gearText = gear === -1 ? 'R' : String(gear);
    ctx.fillStyle = rpmFrac > 0.88 ? '#ef4444' : '#3b82f6';
    ctx.font = '700 20px "Chakra Petch", sans-serif';
    ctx.fillText(`G${gearText}`, cx, cy + 44);
  }, [speedKmh, rpm, maxRpm, gear, boost, isBoosting]);

  return (
    <canvas
      ref={canvasRef}
      width={200}
      height={200}
      className="w-36 h-36 sm:w-44 sm:h-44 pointer-events-none"
    />
  );
}
