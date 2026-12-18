import { money } from '../lib/format.js';

// Gráfica de barras en SVG. points: [{ label, value }]
export function BarChart({ points, height = 240, fmt = money }) {
  if (!points.length) return <div className="empty">Sin datos en este periodo.</div>;
  const W = 800, H = height, pad = { l: 64, r: 8, t: 12, b: 28 };
  const max = Math.max(...points.map((p) => p.value), 1);
  const bw = (W - pad.l - pad.r) / points.length;
  const ticks = 4;
  const step = Math.max(1, Math.ceil(points.length / 14));
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Gráfica">
      {Array.from({ length: ticks + 1 }, (_, i) => {
        const y = pad.t + (H - pad.t - pad.b) * (1 - i / ticks);
        return (
          <g key={'t' + i}>
            <line x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke="#E6E3DA" strokeWidth="1" />
            <text x={pad.l - 6} y={y + 3} textAnchor="end">{fmt(max * i / ticks).replace(/\.00$/, '')}</text>
          </g>
        );
      })}
      {points.map((p, i) => {
        const h = (H - pad.t - pad.b) * (p.value / max);
        const w = Math.min(bw * 0.7, 56);
        const cx = pad.l + i * bw + bw / 2;
        return (
          <g key={'b' + i}>
            <rect x={cx - w / 2} y={H - pad.b - h} width={w} height={h} rx="2" style={{ fill: 'var(--accent)' }}><title>{`${p.label}: ${fmt(p.value)}`}</title></rect>
            {i % step === 0 && <text x={cx} y={H - 10} textAnchor="middle">{p.label}</text>}
          </g>
        );
      })}
    </svg>
  );
}
