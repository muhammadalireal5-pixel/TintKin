import { METRIC_LABELS } from "@/lib/constants/metrics";

// A small SVG radar chart. The previous Recharts version shipped ~320 KB of
// script for one four-point polygon; this renders on the server and needs no JS.

const SIZE = 300;
const CENTER = SIZE / 2;
const RADIUS = 92;
const RINGS = [0.25, 0.5, 0.75, 1];

const tagFor = (value) => (value >= 80 ? "Glowing" : value >= 60 ? "Balanced" : "Needs love");

function point(index, count, fraction) {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
  return [CENTER + Math.cos(angle) * RADIUS * fraction, CENTER + Math.sin(angle) * RADIUS * fraction];
}

const path = (points) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ") + " Z";

export default function RadarChartClient({ scores }) {
  if (!scores) return null;
  const rows = Object.entries(scores)
    .filter(([, v]) => typeof v === "number")
    .map(([key, value]) => ({ label: METRIC_LABELS[key] || key, value: Math.max(0, Math.min(100, value)) }));
  const n = rows.length;
  if (n < 3) return null;

  const shape = rows.map((r, i) => point(i, n, r.value / 100));
  const summary = rows.map((r) => `${r.label} ${Math.round(r.value)}, ${tagFor(r.value)}`).join("; ");

  return (
    <div className="h-full w-full absolute inset-0">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-full w-full" role="img" aria-label={`Skin scores: ${summary}`}>
        {RINGS.map((f) => (
          <path key={f} d={path(rows.map((_, i) => point(i, n, f)))} fill="none" stroke="var(--tk-border-solid)" strokeWidth="1" />
        ))}
        {rows.map((_, i) => {
          const [x, y] = point(i, n, 1);
          return <line key={i} x1={CENTER} y1={CENTER} x2={x} y2={y} stroke="var(--tk-border-solid)" strokeWidth="1" />;
        })}
        <path d={path(shape)} fill="var(--tk-accent)" fillOpacity="0.22" stroke="var(--tk-accent)" strokeWidth="2.5" strokeLinejoin="round" />
        {shape.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="3.5" fill="var(--tk-accent)">
            <title>{`${rows[i].label}: ${Math.round(rows[i].value)} (${tagFor(rows[i].value)})`}</title>
          </circle>
        ))}
        {rows.map((r, i) => {
          const [x, y] = point(i, n, 1.2);
          const anchor = Math.abs(x - CENTER) < 6 ? "middle" : x > CENTER ? "start" : "end";
          return (
            <text key={r.label} x={x} y={y} textAnchor={anchor} dominantBaseline="middle" fontSize="12" fontWeight="500" fill="var(--tk-text-muted)" style={{ fontFamily: "var(--font-outfit, inherit)" }}>
              {r.label} <tspan fill="var(--tk-text-primary)" fontWeight="600">{Math.round(r.value)}</tspan>
            </text>
          );
        })}
      </svg>
    </div>
  );
}
