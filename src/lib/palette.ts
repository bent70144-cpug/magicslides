// Color helpers shared by the SVG slide visuals and the PPTX exporter.
// All inputs are 6-digit hex WITHOUT a leading '#', matching SlideTheme fields.

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const to = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
  return `${to(r)}${to(g)}${to(b)}`;
}

/** CSS rgba() string with a hex + alpha. */
export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.round(alpha * 100) / 100})`;
}

export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const [r0, g0, b0] = hexToRgb(hex);
  const r = r0 / 255, g = g0 / 255, b = b0 / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      default: h = (r - g) / d + 4;
    }
    h /= 6;
  }
  return { h: h * 360, s, l };
}

export function hslToHex(h: number, s: number, l: number): string {
  const hue = (((h % 360) + 360) % 360) / 360;
  const f = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  let r: number, g: number, b: number;
  if (s === 0) {
    r = g = b = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = f(p, q, hue + 1 / 3);
    g = f(p, q, hue);
    b = f(p, q, hue - 1 / 3);
  }
  return rgbToHex(r * 255, g * 255, b * 255);
}

/** Linear blend of two hex colors; t=0 → a, t=1 → b. */
export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

/**
 * A light→dark ramp anchored on the accent color, used for bar / pie / funnel
 * segments so every series looks related to the deck theme.
 */
export function chartPalette(accent: string, n: number): string[] {
  const { h, s, l } = hexToHsl(accent);
  if (n <= 1) return [accent];
  const hi = Math.min(l + 0.24, 0.88);
  const lo = Math.max(l - 0.26, 0.2);
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    const li = hi - t * (hi - lo);
    const si = Math.min(1, s * (1.05 - t * 0.2));
    return hslToHex(h, si, li);
  });
}

/** Shift lightness (and optionally saturation) of a hex color. */
export function shade(hex: string, lDelta: number, sDelta = 0): string {
  const { h, s, l } = hexToHsl(hex);
  return hslToHex(h, Math.min(1, Math.max(0, s + sDelta)), Math.min(1, Math.max(0, l + lDelta)));
}

/** Format a chart value with its unit ("$" prefix, "%" suffix) for labels. */
export function formatChartValue(v: number, unit?: string): string {
  const abs = Math.abs(v);
  let num: string;
  if (abs >= 1000) num = Math.round(v).toLocaleString('en-US');
  else if (Number.isInteger(v)) num = String(v);
  else num = String(Math.round(v * 10) / 10);
  if (!unit) return num;
  return unit === '$' || unit === '¥' || unit === '€' ? `${unit}${num}` : unit === '%' ? `${num}%` : `${num} ${unit}`;
}

/** Pick the text color (dark or light, no leading '#') that reads best on a fill hex. */
export function textColorOnFill(fillHex: string, mode: 'dark' | 'light'): string {
  const [r, g, b] = hexToRgb(fillHex);
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luma > 140 ? (mode === 'dark' ? '18181b' : '1a1a1a') : 'ffffff';
}
