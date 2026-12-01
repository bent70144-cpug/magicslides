'use client';

// Pure-SVG chart, diagram and decoration renderers for slides.
// Everything is vector: it scales from thumbnails to fullscreen present mode,
// inherits the slide theme, and exports cleanly to PPTX shapes.

import { ChartSpec, DiagramSpec, SlideTheme } from '@/lib/types';
import { chartPalette, formatChartValue, hexToRgb, rgba } from '@/lib/palette';

type C = { bg: string; fg: string; accent: string; muted: string };

const colors = (t: SlideTheme): C => ({
  bg: `#${t.bg}`, fg: `#${t.fg}`, accent: `#${t.accent}`, muted: `#${t.muted}`,
});

const DEG = Math.PI / 180;

/** Pick the theme color that reads best on top of a fill color. */
function textColorOn(fillHex: string, t: SlideTheme): string {
  const [r, g, b] = hexToRgb(fillHex);
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luma > 140 ? (t.mode === 'dark' ? t.bg : t.fg) : (t.mode === 'dark' ? t.fg : t.bg);
}

/** Wrap text into at most 2 lines of ~maxChars. */
function wrap2(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length <= maxChars || !cur) {
      cur = next;
    } else {
      lines.push(cur);
      cur = w;
      if (lines.length >= 2) break;
    }
  }
  if (cur && lines.length < 2) lines.push(cur);
  return lines.slice(0, 2);
}

const trimLabel = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// ------------------------------------------------------------------
// Charts
// ------------------------------------------------------------------

export function ChartSvg({ spec, theme }: { spec: ChartSpec; theme: SlideTheme }) {
  const c = colors(theme);
  if (spec.data.length < 2) {
    return (
      <svg viewBox="0 0 560 300" className="h-full w-full" role="img" aria-label="Chart">
        <text x="280" y="150" textAnchor="middle" fill={c.muted} fontSize="14">
          Add at least two data points
        </text>
      </svg>
    );
  }
  switch (spec.kind) {
    case 'pie':
    case 'donut':
      return <PieDonutSvg spec={spec} theme={theme} c={c} />;
    case 'radar':
      return <RadarSvg spec={spec} theme={theme} c={c} />;
    case 'line':
    case 'area':
      return <LineAreaSvg spec={spec} theme={theme} c={c} />;
    default:
      return <BarSvg spec={spec} theme={theme} c={c} />;
  }
}

function BarSvg({ spec, c }: { spec: ChartSpec; theme: SlideTheme; c: C }) {
  const data = spec.data;
  const n = data.length;
  const W = 560, H = 300;
  const m = { top: 30, right: 14, bottom: 48, left: 56 };
  const plotW = W - m.left - m.right;
  const plotH = H - m.top - m.bottom;
  const vals = data.map(d => d.value);
  const min = Math.min(0, ...vals);
  let max = Math.max(...vals);
  if (max === min) max = min + 1;
  const range = max - min;
  const y = (v: number) => m.top + plotH - ((v - min) / range) * plotH;
  const band = plotW / n;
  const bw = Math.min(band * 0.6, 64);
  const palette = chartPalette(spec.kind === 'bar' ? c.accent.slice(1) : c.accent.slice(1), n);
  const ticks = 3;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" role="img"
      aria-label={`${spec.kind} chart: ${spec.caption ?? data.map(d => `${d.label} ${d.value}`).join(', ')}`}>
      {/* grid + value axis */}
      {Array.from({ length: ticks + 1 }, (_, i) => {
        const v = min + (range * i) / ticks;
        const gy = y(v);
        return (
          <g key={i}>
            <line x1={m.left} x2={W - m.right} y1={gy} y2={gy}
              stroke={rgba('888888', 0.25)} strokeDasharray={i === 0 ? '' : '3 5'} strokeWidth="1" />
            <text x={m.left - 8} y={gy + 3.5} textAnchor="end" fill={c.muted} fontSize="10.5">
              {formatChartValue(Math.round(v * 10) / 10, spec.unit)}
            </text>
          </g>
        );
      })}
      {/* bars + labels */}
      {data.map((d, i) => {
        const x0 = m.left + band * i + (band - bw) / 2;
        const yTop = y(Math.max(d.value, 0));
        const yBase = y(Math.min(0, d.value));
        const h = Math.max(2, Math.abs(yBase - yTop));
        const top = d.value >= 0 ? yTop : yBase; // rect y
        const fill = palette[i % palette.length];
        const labelY = d.value >= 0 ? top - 6 : top + h + 13;
        return (
          <g key={i}>
            <rect x={x0} y={top} width={bw} height={h} rx="4" fill={`#${fill}`} opacity="0.92" />
            <text x={x0 + bw / 2} y={labelY} textAnchor="middle" fill={c.fg} fontSize="11.5" fontWeight="600">
              {formatChartValue(d.value, spec.unit)}
            </text>
            {wrap2(d.label, Math.max(6, Math.floor(bw / 6.4) + 2)).map((line, li) => (
              <text key={li} x={x0 + bw / 2} y={H - m.bottom + 18 + li * 13}
                textAnchor="middle" fill={li === 0 ? c.fg : c.muted} fontSize="11">
                {line}
              </text>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

function LineAreaSvg({ spec, c }: { spec: ChartSpec; theme: SlideTheme; c: C }) {
  const data = spec.data;
  const n = data.length;
  const W = 560, H = 300;
  const m = { top: 30, right: 16, bottom: 48, left: 56 };
  const plotW = W - m.left - m.right;
  const plotH = H - m.top - m.bottom;
  const vals = data.map(d => d.value);
  const min = Math.min(0, ...vals);
  let max = Math.max(...vals);
  if (max === min) max = min + 1;
  const range = max - min;
  const y = (v: number) => m.top + plotH - ((v - min) / range) * plotH;
  const px = (i: number) => m.left + (plotW / Math.max(1, n - 1)) * i;
  const points = data.map((d, i) => [px(i), y(d.value)] as const);
  const showValues = n <= 7;
  const accent = c.accent;
  const areaPath = `M ${points[0][0]} ${y(0)} ${points.map(p => `L ${p[0]} ${p[1]}`).join(' ')} L ${points[n - 1][0]} ${y(0)} Z`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" role="img"
      aria-label={`${spec.kind} chart: ${spec.caption ?? data.map(d => `${d.label} ${d.value}`).join(', ')}`}>
      {[0, 1, 2, 3].map(i => {
        const v = min + (range * i) / 3;
        const gy = y(v);
        return (
          <g key={i}>
            <line x1={m.left} x2={W - m.right} y1={gy} y2={gy} stroke={rgba('888888', 0.25)}
              strokeDasharray={i === 0 ? '' : '3 5'} strokeWidth="1" />
            <text x={m.left - 8} y={gy + 3.5} textAnchor="end" fill={c.muted} fontSize="10.5">
              {formatChartValue(Math.round(v * 10) / 10, spec.unit)}
            </text>
          </g>
        );
      })}
      {spec.kind === 'area' && <path d={areaPath} fill={accent} opacity="0.16" />}
      <polyline points={points.map(p => p.join(',')).join(' ')} fill="none" stroke={accent} strokeWidth="3"
        strokeLinejoin="round" strokeLinecap="round" />
      {points.map((p, i) => (
        <circle key={i} cx={p[0]} cy={p[1]} r="4.5" fill={accent} stroke={c.bg} strokeWidth="2" />
      ))}
      {showValues && data.map((d, i) => (
        <text key={i} x={px(i)} y={points[i][1] - 10} textAnchor="middle" fill={c.fg} fontSize="11" fontWeight="600">
          {formatChartValue(d.value, spec.unit)}
        </text>
      ))}
      {data.map((d, i) => wrap2(d.label, 12).map((line, li) => (
        <text key={`${i}-${li}`} x={px(i)} y={H - m.bottom + 18 + li * 13} textAnchor="middle"
          fill={li === 0 ? c.fg : c.muted} fontSize="11">
          {line}
        </text>
      )))}
    </svg>
  );
}

function PieDonutSvg({ spec, c, theme }: { spec: ChartSpec; theme: SlideTheme; c: C }) {
  const data = spec.data;
  const n = data.length;
  const total = data.reduce((s, d) => s + Math.max(0, d.value), 0) || 1;
  const W = 560, H = 320;
  const cx = 168, cy = 160, R = 118;
  const innerR = spec.kind === 'donut' ? R * 0.58 : 0;
  const palette = chartPalette(c.accent.slice(1), n);

  // precompute slice angles (in degrees) before rendering
  const startAngles: number[] = [];
  let acc = -90;
  for (const d of data) {
    startAngles.push(acc);
    acc += (Math.max(0, d.value) / total) * 360;
  }

  const arc = (a0: number, a1: number, r: number) => {
    const x0 = cx + r * Math.cos(a0 * DEG), y0 = cy + r * Math.sin(a0 * DEG);
    const x1 = cx + r * Math.cos(a1 * DEG), y1 = cy + r * Math.sin(a1 * DEG);
    const large = a1 - a0 > 180 ? 1 : 0;
    return { x0, y0, x1, y1, large };
  };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" role="img"
      aria-label={`${spec.kind} chart: ${spec.caption ?? data.map(d => `${d.label} ${d.value}`).join(', ')}`}>
      {data.map((d, i) => {
        const share = Math.max(0, d.value) / total;
        const a0 = startAngles[i];
        const a1 = a0 + share * 360 - (n > 1 ? 1.2 : 0);
        const outer = arc(a0, a1, R);
        const inner = arc(a1, a0, innerR || R * 0.999);
        const fill = `#${palette[i % palette.length]}`;
        const dPath = spec.kind === 'donut'
          ? `M ${outer.x0} ${outer.y0} A ${R} ${R} 0 ${outer.large} 1 ${outer.x1} ${outer.y1} L ${inner.x1} ${inner.y1} A ${innerR} ${innerR} 0 ${inner.large} 0 ${inner.x0} ${inner.y0} Z`
          : `M ${cx} ${cy} L ${outer.x0} ${outer.y0} A ${R} ${R} 0 ${outer.large} 1 ${outer.x1} ${outer.y1} Z`;
        const midA = ((a0 + a1) / 2) * DEG;
        const labelR = spec.kind === 'donut' ? (R + innerR) / 2 : R * 0.62;
        const lx = cx + labelR * Math.cos(midA);
        const ly = cy + labelR * Math.sin(midA);
        const pct = Math.round(share * 1000) / 10;
        return (
          <g key={i}>
            <path d={dPath} fill={fill} stroke={c.bg} strokeWidth="2" />
            {share >= 0.05 && (
              <text x={lx} y={ly + 4} textAnchor="middle" fill={textColorOn(palette[i], theme)} fontSize="11.5" fontWeight="700">
                {pct >= 10 ? Math.round(pct) : pct}%
              </text>
            )}
          </g>
        );
      })}
      {spec.kind === 'donut' && (
        <>
          <text x={cx} y={cy - 6} textAnchor="middle" fill={c.fg} fontSize="17" fontWeight="700">
            {formatChartValue(Math.round(total), spec.unit)}
          </text>
          <text x={cx} y={cy + 14} textAnchor="middle" fill={c.muted} fontSize="10">total</text>
        </>
      )}
      {/* legend */}
      {data.map((d, i) => {
        const rowH = Math.min(34, 250 / n);
        const ly = 36 + i * rowH + rowH / 2;
        return (
          <g key={`lg-${i}`}>
            <rect x={330} y={ly - 5} width="11" height="11" rx="3" fill={`#${palette[i % palette.length]}`} />
            <text x={348} y={ly + 4} fill={c.fg} fontSize="12">{trimLabel(d.label, 22)}</text>
            <text x={W - 14} y={ly + 4} textAnchor="end" fill={c.muted} fontSize="12">
              {formatChartValue(d.value, spec.unit)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function RadarSvg({ spec, c }: { spec: ChartSpec; theme: SlideTheme; c: C }) {
  const data = spec.data;
  const n = data.length;
  const W = 560, H = 320;
  const cx = 280, cy = 168, R = 104;
  const vals = data.map(d => d.value);
  const max = Math.max(...vals, 1);
  const angle = (i: number) => -90 + (360 / n) * i;
  const pt = (i: number, r: number) => [cx + r * Math.cos(angle(i) * DEG), cy + r * Math.sin(angle(i) * DEG)] as const;
  const dataPts = data.map((d, i) => pt(i, Math.max(0.06, d.value / max) * R));
  const polygon = dataPts.map(p => p.join(',')).join(' ');

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" role="img"
      aria-label={`radar chart: ${spec.caption ?? data.map(d => `${d.label} ${d.value}`).join(', ')}`}>
      {[0.34, 0.67, 1].map((f, ri) => {
        const ring = data.map((_, i) => pt(i, R * f).join(',')).join(' ');
        return <polygon key={ri} points={ring} fill="none" stroke={rgba('888888', 0.3)} strokeWidth="1"
          strokeDasharray={f === 1 ? '' : '3 4'} />;
      })}
      {data.map((_, i) => {
        const [x, y] = pt(i, R);
        return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke={rgba('888888', 0.25)} strokeWidth="1" />;
      })}
      <polygon points={polygon} fill={c.accent} opacity="0.22" stroke={c.accent} strokeWidth="2.5"
        strokeLinejoin="round" />
      {dataPts.map((p, i) => (
        <circle key={i} cx={p[0]} cy={p[1]} r="3.5" fill={c.accent} stroke={c.bg} strokeWidth="1.5" />
      ))}
      {data.map((d, i) => {
        const [x, y] = pt(i, R + 22);
        const cos = Math.cos(angle(i) * DEG);
        const anchor = cos > 0.35 ? 'start' : cos < -0.35 ? 'end' : 'middle';
        return (
          <text key={`lb-${i}`} x={x} y={y + 4} textAnchor={anchor} fill={c.fg} fontSize="11.5">
            {trimLabel(d.label, 14)}
          </text>
        );
      })}
    </svg>
  );
}

// ------------------------------------------------------------------
// Diagrams
// ------------------------------------------------------------------

export function DiagramSvg({ spec, theme }: { spec: DiagramSpec; theme: SlideTheme }) {
  const c = colors(theme);
  const nodes = spec.nodes.filter(Boolean);
  if (nodes.length < 2) {
    return (
      <svg viewBox="0 0 720 200" className="h-full w-full" role="img" aria-label="Diagram">
        <text x="360" y="100" textAnchor="middle" fill={c.muted} fontSize="14">
          Add at least two nodes
        </text>
      </svg>
    );
  }
  switch (spec.kind) {
    case 'steps': return <StepsSvg nodes={nodes} c={c} />;
    case 'timeline': return <TimelineSvg nodes={nodes} c={c} />;
    case 'pyramid': return <PyramidSvg nodes={nodes} theme={theme} c={c} />;
    case 'funnel': return <FunnelSvg nodes={nodes} theme={theme} c={c} />;
    case 'cycle': return <CycleSvg nodes={nodes} theme={theme} c={c} />;
    default: return <FlowSvg nodes={nodes} theme={theme} c={c} />;
  }
}

function FlowSvg({ nodes, c }: { nodes: string[]; theme?: SlideTheme; c: C }) {
  const n = nodes.length;
  const W = 720, H = 190;
  const pad = 8, arrow = 30, nodeH = 86, y0 = (H - nodeH) / 2;
  const nodeW = (W - 2 * pad - (n - 1) * arrow) / n;
  const palette = chartPalette(c.accent.slice(1), n);
  const midY = H / 2;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" role="img" aria-label={`flow diagram: ${nodes.join(' → ')}`}>
      {nodes.map((label, i) => {
        const x = pad + i * (nodeW + arrow);
        const fill = `#${palette[i % palette.length]}`;
        return (
          <g key={i}>
            <rect x={x} y={y0} width={nodeW} height={nodeH} rx="10"
              fill={fill} opacity="0.18" stroke={fill} strokeWidth="1.6" />
            {wrap2(label, Math.max(8, Math.floor(nodeW / 6.6))).map((line, li, arr) => (
              <text key={li} x={x + nodeW / 2} y={midY - (arr.length - 1) * 7.5 + li * 15}
                textAnchor="middle" dominantBaseline="middle" fill={c.fg} fontSize="12.5" fontWeight="600">
                {line}
              </text>
            ))}
            {i < n - 1 && (
              <g>
                <line x1={x + nodeW + 5} x2={x + nodeW + arrow - 8} y1={midY} y2={midY}
                  stroke={c.accent} strokeWidth="2" />
                <polygon points={`${x + nodeW + arrow - 8},${midY - 5.5} ${x + nodeW + arrow - 1},${midY} ${x + nodeW + arrow - 8},${midY + 5.5}`}
                  fill={c.accent} />
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function StepsSvg({ nodes, c }: { nodes: string[]; theme?: SlideTheme; c: C }) {
  const n = nodes.length;
  const W = 720, H = 212;
  const pad = 34;
  const step = (W - 2 * pad) / n;
  const cy = 64;
  const r = 24;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" role="img" aria-label={`steps: ${nodes.join(', ')}`}>
      <line x1={pad + r} y1={cy} x2={W - pad - r} y2={cy} stroke={rgba('888888', 0.4)} strokeWidth="2" />
      {nodes.map((label, i) => {
        const cx = pad + step * i + step / 2;
        return (
          <g key={i}>
            <circle cx={cx} cy={cy} r={r} fill={c.accent} stroke={c.bg} strokeWidth="3" />
            <text x={cx} y={cy + 1} textAnchor="middle" dominantBaseline="middle"
              fill={c.fg} fontSize="14" fontWeight="700">{i + 1}</text>
            {wrap2(label, Math.max(8, Math.floor(step / 6.6))).map((line, li, arr) => (
              <text key={li} x={cx} y={cy + r + 26 - (arr.length - 1) * 7 + li * 14}
                textAnchor="middle" fill={li === 0 ? c.fg : c.muted} fontSize="11.5">
                {line}
              </text>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

function TimelineSvg({ nodes, c }: { nodes: string[]; theme?: SlideTheme; c: C }) {
  const n = nodes.length;
  const rowH = 66;
  const W = 720, H = n * rowH + 24;
  const cx = W / 2;
  const cardW = 268, cardH = 52;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" role="img" aria-label={`timeline: ${nodes.join(', ')}`}>
      <line x1={cx} y1={12} x2={cx} y2={H - 12} stroke={c.accent} strokeWidth="3" opacity="0.55" />
      {nodes.map((label, i) => {
        const cy = 32 + i * rowH + 10;
        const left = i % 2 === 0;
        const cardX = left ? cx - 24 - cardW : cx + 24;
        const textX = cardX + 16;
        return (
          <g key={i}>
            <circle cx={cx} cy={cy} r="9" fill={c.accent} stroke={c.bg} strokeWidth="3" />
            <line x1={left ? cx - 9 : cx + 9} x2={left ? cx - 24 : cx + 24} y1={cy} y2={cy}
              stroke={rgba('888888', 0.5)} strokeWidth="1.5" />
            <rect x={cardX} y={cy - cardH / 2} width={cardW} height={cardH} rx="9"
              fill={rgba('888888', 0.08)} stroke={rgba('888888', 0.22)} />
            {wrap2(label, 30).map((line, li, arr) => (
              <text key={li} x={textX} y={cy - (arr.length - 1) * 7.5 + li * 15 + 4}
                fill={li === 0 ? c.fg : c.muted} fontSize="12" fontWeight={li === 0 ? '600' : '400'}>
                {line}
              </text>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

function PyramidSvg({ nodes, theme, c }: { nodes: string[]; theme: SlideTheme; c: C }) {
  const n = nodes.length;
  const W = 560, H = 320;
  const top = 26, bottom = H - 24;
  const sh = (bottom - top) / n;
  const cx = W / 2;
  const maxHalf = 250;
  const halfAt = (y: number) => ((y - top) / (bottom - top)) * maxHalf;
  const palette = chartPalette(c.accent.slice(1), n);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" role="img" aria-label={`pyramid: ${nodes.join(', ')}`}>
      {nodes.map((label, i) => {
        const yT = top + i * sh;
        const yB = yT + sh;
        const hT = halfAt(yT), hB = halfAt(yB);
        const fill = `#${palette[i % palette.length]}`;
        const pointsStr = `${cx - hT},${yT} ${cx + hT},${yT} ${cx + hB},${yB} ${cx - hB},${yB}`;
        return (
          <g key={i}>
            <polygon points={pointsStr} fill={fill} opacity="0.85" stroke={c.bg} strokeWidth="2" />
            {wrap2(label, Math.max(8, Math.floor(hB / 6.4))).map((line, li, arr) => (
              <text key={li} x={cx} y={(yT + yB) / 2 - (arr.length - 1) * 7 + li * 14 + 4}
                textAnchor="middle" fill={textColorOn(palette[i % palette.length], theme)} fontSize="12" fontWeight="600">
                {line}
              </text>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

function FunnelSvg({ nodes, theme, c }: { nodes: string[]; theme: SlideTheme; c: C }) {
  const n = nodes.length;
  const W = 560, H = 320;
  const top = 24, bottom = H - 20;
  const sh = (bottom - top) / n;
  const cx = W / 2;
  const palette = chartPalette(c.accent.slice(1), n);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" role="img" aria-label={`funnel: ${nodes.join(', ')}`}>
      {nodes.map((label, i) => {
        const y = top + i * sh;
        const frac = 1 - (i / Math.max(1, n - 0.6)) * 0.62;
        const w = 420 * frac;
        const fill = `#${palette[i % palette.length]}`;
        return (
          <g key={i}>
            <rect x={cx - w / 2} y={y} width={w} height={sh - 6} rx="10" fill={fill} opacity="0.85" stroke={c.bg} strokeWidth="2" />
            {wrap2(label, Math.max(8, Math.floor(w / 6.4))).map((line, li, arr) => (
              <text key={li} x={cx} y={y + (sh - 6) / 2 - (arr.length - 1) * 7 + li * 14 + 4}
                textAnchor="middle" fill={textColorOn(palette[i % palette.length], theme)} fontSize="12" fontWeight="600">
                {line}
              </text>
            ))}
            {i < n - 1 && (
              <polygon points={`${cx - 6},${y + sh - 5} ${cx + 6},${y + sh - 5} ${cx},${y + sh + 1}`}
                fill={c.accent} opacity="0.8" />
            )}
          </g>
        );
      })}
    </svg>
  );
}

function CycleSvg({ nodes, theme, c }: { nodes: string[]; theme: SlideTheme; c: C }) {
  const n = nodes.length;
  const W = 560, H = 340;
  const cx = W / 2, cy = H / 2;
  const R = 118;
  const nodeW = 132, nodeH = 46;
  const palette = chartPalette(c.accent.slice(1), n);
  const angle = (i: number) => -90 + (360 / n) * i;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" role="img" aria-label={`cycle: ${nodes.join(', ')}`}>
      <circle cx={cx} cy={cy} r={R} fill="none" stroke={rgba('888888', 0.3)} strokeWidth="2" strokeDasharray="2 7" />
      {nodes.map((label, i) => {
        const a = angle(i) * DEG;
        const nx = cx + R * Math.cos(a);
        const ny = cy + R * Math.sin(a);
        const fill = `#${palette[i % palette.length]}`;
        // arrow at the midpoint of the arc between node i and node i+1
        const midA = (angle(i) + 360 / n / 2) * DEG;
        const ax = cx + R * Math.cos(midA);
        const ay = cy + R * Math.sin(midA);
        const tangent = midA + 90 * DEG; // travel direction (clockwise)
        const tipX = ax + 8 * Math.cos(tangent), tipY = ay + 8 * Math.sin(tangent);
        const bX = ax - 6 * Math.cos(tangent) + 6 * Math.sin(tangent);
        const bY = ay - 6 * Math.sin(tangent) - 6 * Math.cos(tangent);
        const b2X = ax - 6 * Math.cos(tangent) - 6 * Math.sin(tangent);
        const b2Y = ay - 6 * Math.sin(tangent) + 6 * Math.cos(tangent);
        return (
          <g key={i}>
            <polygon points={`${tipX},${tipY} ${bX},${bY} ${b2X},${b2Y}`} fill={c.accent} />
            <rect x={nx - nodeW / 2} y={ny - nodeH / 2} width={nodeW} height={nodeH} rx="10"
              fill={fill} opacity="0.18" stroke={fill} strokeWidth="1.6" />
            {wrap2(label, 17).map((line, li, arr) => (
              <text key={li} x={nx} y={ny - (arr.length - 1) * 7 + li * 14 + 4}
                textAnchor="middle" fill={c.fg} fontSize="11.5" fontWeight="600">
                {line}
              </text>
            ))}
          </g>
        );
      })}
      <circle cx={cx} cy={cy} r="7" fill={c.accent} opacity="0.85" />
    </svg>
  );
}

// ------------------------------------------------------------------
// Decorative background art for headline slides
// ------------------------------------------------------------------

export function SlideDecor({ variant, theme }: { variant: 'title' | 'section' | 'closing'; theme: SlideTheme }) {
  const a = theme.accent;
  return (
    <svg viewBox="0 0 960 540" preserveAspectRatio="xMidYMid slice" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
      {variant === 'title' && (
        <>
          <circle cx="880" cy="64" r="150" fill="none" stroke={rgba(a, 0.16)} strokeWidth="1.5" />
          <circle cx="880" cy="64" r="104" fill="none" stroke={rgba(a, 0.26)} strokeWidth="1.5" />
          <circle cx="880" cy="64" r="60" fill={rgba(a, 0.07)} />
          <circle cx="880" cy="64" r="30" fill={rgba(a, 0.22)} />
          {Array.from({ length: 24 }, (_, i) => {
            const col = i % 8, row = Math.floor(i / 8);
            return <circle key={i} cx={56 + col * 22} cy={398 + row * 22} r="2.2" fill={rgba(a, 0.45)} />;
          })}
          <circle cx="960" cy="540" r="240" fill={rgba(a, 0.06)} />
        </>
      )}
      {variant === 'section' && (
        <>
          <line x1="0" y1="500" x2="330" y2="40" stroke={rgba(a, 0.2)} strokeWidth="1.5" />
          <circle cx="940" cy="480" r="120" fill="none" stroke={rgba(a, 0.2)} strokeWidth="1.5" />
          <circle cx="940" cy="480" r="70" fill={rgba(a, 0.07)} />
          {Array.from({ length: 9 }, (_, i) => (
            <circle key={i} cx={640 + (i % 3) * 22} cy={80 + Math.floor(i / 3) * 22} r="2.2" fill={rgba(a, 0.4)} />
          ))}
        </>
      )}
      {variant === 'closing' && (
        <>
          <circle cx="480" cy="270" r="300" fill={rgba(a, 0.05)} />
          <circle cx="480" cy="270" r="216" fill="none" stroke={rgba(a, 0.18)} strokeWidth="1.5" />
          {Array.from({ length: 15 }, (_, i) => (
            <circle key={i} cx={330 + (i % 5) * 72} cy={440 + Math.floor(i / 5) * 20} r="2" fill={rgba(a, 0.4)} />
          ))}
        </>
      )}
    </svg>
  );
}

// ------------------------------------------------------------------
// Shared image block with graceful placeholder
// ------------------------------------------------------------------

export function SlideImageBox({ src, alt, theme, rounded = 'rounded-xl' }: {
  src?: string;
  alt: string;
  theme: SlideTheme;
  rounded?: string;
}) {
  if (src) {
    return (
      <img src={src} alt={alt} role="img" aria-label={alt}
        className={`h-full w-full ${rounded} object-cover`}
        style={{ border: `1px solid ${rgba(theme.fg, 0.14)}` }} />
    );
  }
  return (
    <div className={`flex h-full w-full ${rounded} flex-col items-center justify-center gap-2 border-2 border-dashed`}
      style={{ borderColor: rgba(theme.accent, 0.45), background: rgba(theme.accent, 0.05) }}
      role="img" aria-label={`Image placeholder: ${alt}`}>
      <svg viewBox="0 0 24 24" className="size-8" fill="none" stroke={rgba(theme.accent, 0.9)} strokeWidth="1.5" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="2.5" />
        <circle cx="8.5" cy="9.5" r="1.6" />
        <path d="M3.5 16.5l4.8-4.6a1.6 1.6 0 0 1 2.2 0l3.3 3.1 2.2-2.1a1.6 1.6 0 0 1 2.2 0l4.6 4.3" />
      </svg>
      <span className="px-3 text-center text-[11px] font-medium tracking-wide" style={{ color: rgba(theme.accent, 0.9) }}>
        AI image will appear here
      </span>
    </div>
  );
}
