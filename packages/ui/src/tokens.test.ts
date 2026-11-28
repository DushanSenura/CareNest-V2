import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');

function tokens(selector: string): Record<string, string> {
  const block = new RegExp(`^${selector.replace('.', '\\.')} \\{([^}]*)\\}`, 'm').exec(css)?.[1];
  if (!block) throw new Error(`Missing token block ${selector}`);
  return Object.fromEntries(
    [...block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]),
  );
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** The colour seen when `top` is painted over `bottom` at the given opacity. */
function blend(top: string, bottom: string, alpha: number): string {
  const channels = [1, 3, 5].map((i) => {
    const mixed =
      parseInt(top.slice(i, i + 2), 16) * alpha +
      parseInt(bottom.slice(i, i + 2), 16) * (1 - alpha);
    return Math.round(mixed).toString(16).padStart(2, '0');
  });
  return `#${channels.join('')}`;
}

const surfaces = ['background', 'surface', 'surface-elevated'];
const textColours = [
  'foreground',
  'muted-foreground',
  'primary',
  'secondary',
  'success',
  'warning',
  'danger',
];
const filled = [
  ['primary-foreground', 'primary'],
  ['secondary-foreground', 'secondary'],
  ['danger-foreground', 'danger'],
] as const;

describe.each([':root', '.dark'] as const)('%s brand colours', (selector) => {
  const theme = tokens(selector);
  // Hero, sidebar and button text sit on these fills.
  it.each(['brand-deep', 'brand-solid', 'sidebar', 'sidebar-end', 'sidebar-active'])(
    'white text on %s meets AA (4.5:1)',
    (fill) => {
      expect(contrast('#ffffff', theme[fill]!)).toBeGreaterThanOrEqual(4.5);
    },
  );

  // The sidebar is a gradient: both ends must hold.
  it.each(['sidebar', 'sidebar-end'])('keeps secondary text readable on %s', (fill) => {
    expect(contrast(theme['sidebar-muted']!, theme[fill]!)).toBeGreaterThanOrEqual(4.5);
  });
});

describe.each([':root', '.dark'] as const)('%s tokens', (selector) => {
  const theme = tokens(selector);
  const colour = (name: string) => {
    const value = theme[name];
    if (!value) throw new Error(`Missing --${name} in ${selector}`);
    return value;
  };

  it.each(textColours.flatMap((text) => surfaces.map((surface) => [text, surface] as const)))(
    '%s text on %s meets AA (4.5:1)',
    (text, surface) => {
      expect(contrast(colour(text), colour(surface))).toBeGreaterThanOrEqual(4.5);
    },
  );

  // Badges and selected controls paint text over a 10% tint of the same colour.
  it.each(
    ['success', 'warning', 'danger', 'primary'].flatMap((tone) =>
      ['surface', 'surface-elevated'].map((surface) => [tone, surface] as const),
    ),
  )('%s text on its own tint over %s meets AA (4.5:1)', (tone, surface) => {
    const tint = blend(colour(tone), colour(surface), 0.1);
    expect(contrast(colour(tone), tint)).toBeGreaterThanOrEqual(4.5);
  });

  // Graphics only: chart marks and icons need 3:1.
  it.each([
    'chart-1',
    'chart-2',
    'chart-3',
    'chart-4',
    'chart-5',
    'chart-other',
    'tone-teal',
    'tone-blue',
    'tone-purple',
  ])('%s graphics on surface meet 3:1', (graphic) => {
    expect(contrast(colour(graphic), colour('surface'))).toBeGreaterThanOrEqual(3);
  });

  it.each(filled)('%s on %s meets AA (4.5:1)', (text, fill) => {
    expect(contrast(colour(text), colour(fill))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['input', 'ring'].flatMap((n) => surfaces.map((s) => [n, s] as const)))(
    '%s boundary on %s meets 3:1',
    (boundary, surface) => {
      expect(contrast(colour(boundary), colour(surface))).toBeGreaterThanOrEqual(3);
    },
  );
});
