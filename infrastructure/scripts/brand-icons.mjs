/**
 * Draws the application's mark and icons from the supplied logo. Run again if the logo changes:
 *
 *   node infrastructure/scripts/brand-icons.mjs        (PLAYWRIGHT_CHANNEL=msedge to use Edge)
 *
 * Only the emblem is used. The lettering under it is left out, because the application writes its
 * own name in text. The supplied file is not changed.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const root = new URL('../../', import.meta.url);
const { chromium } = createRequire(new URL('package.json', root))('@playwright/test');
const web = new URL('apps/web/', root);
const source = readFileSync(new URL('src/assets/Nest Care Healthcare Logo.png', web));
/** Parts of the picture that begin below this share of its height are lettering. */
const LETTERING_FROM = 0.72;

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
const page = await browser.newPage();
const pictures = await page.evaluate(
  async ({ data, letteringFrom }) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const { width, height } = image;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, width, height);
    const alpha = (i) => pixels.data[i * 4 + 3];

    // Join touching solid pixels into shapes, and keep those that are not lettering.
    const kept = new Uint8Array(width * height);
    const seen = new Uint8Array(width * height);
    for (let start = 0; start < width * height; start += 1) {
      if (seen[start] || alpha(start) < 128) continue;
      const shape = [start];
      seen[start] = 1;
      let top = height;
      for (let at = 0; at < shape.length; at += 1) {
        const i = shape[at];
        const x = i % width;
        const y = (i - x) / width;
        top = Math.min(top, y);
        for (const next of [x > 0 && i - 1, x < width - 1 && i + 1, i - width, i + width]) {
          if (next === false || next < 0 || next >= width * height) continue;
          if (!seen[next] && alpha(next) >= 128) {
            seen[next] = 1;
            shape.push(next);
          }
        }
      }
      if (top < height * letteringFrom && shape.length > 50) for (const i of shape) kept[i] = 1;
    }

    // Soft edges stay when they touch a kept shape; faint specks left by background removal go.
    const REACH = 2;
    const box = { left: width, top: height, right: 0, bottom: 0 };
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = y * width + x;
        let near = false;
        if (alpha(i) >= 24) {
          for (let dy = -REACH; dy <= REACH && !near; dy += 1) {
            for (let dx = -REACH; dx <= REACH && !near; dx += 1) {
              near = kept[(y + dy) * width + x + dx] === 1;
            }
          }
        }
        if (!near) pixels.data[i * 4 + 3] = 0;
        else {
          box.left = Math.min(box.left, x);
          box.right = Math.max(box.right, x);
          box.top = Math.min(box.top, y);
          box.bottom = Math.max(box.bottom, y);
        }
      }
    }
    context.putImageData(pixels, 0, 0);

    /** The emblem centred in a square, filling the given share of it. */
    const square = (size, share, background) => {
      const out = document.createElement('canvas');
      out.width = out.height = size;
      const draw = out.getContext('2d');
      if (background) {
        draw.fillStyle = background;
        draw.fillRect(0, 0, size, size);
      }
      const w = box.right - box.left + 1;
      const h = box.bottom - box.top + 1;
      const scale = (size * share) / Math.max(w, h);
      draw.imageSmoothingQuality = 'high';
      draw.drawImage(
        canvas,
        box.left,
        box.top,
        w,
        h,
        (size - w * scale) / 2,
        (size - h * scale) / 2,
        w * scale,
        h * scale,
      );
      return out.toDataURL('image/png').split(',')[1];
    };
    return {
      'src/assets/logo-mark.png': square(512, 1),
      'public/icons/icon-192.png': square(192, 0.86, '#ffffff'),
      'public/icons/icon-512.png': square(512, 0.86, '#ffffff'),
      // Phones may crop these to a circle, so the emblem stays well inside.
      'public/icons/icon-maskable-512.png': square(512, 0.66, '#ffffff'),
      'public/icons/apple-touch-icon.png': square(180, 0.82, '#ffffff'),
    };
  },
  { data: source.toString('base64'), letteringFrom: LETTERING_FROM },
);
await browser.close();

mkdirSync(new URL('public/icons/', web), { recursive: true });
for (const [path, content] of Object.entries(pictures)) {
  writeFileSync(new URL(path, web), Buffer.from(content, 'base64'));
  process.stdout.write(`${path}\n`);
}
