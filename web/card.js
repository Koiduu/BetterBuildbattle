// The 1200×630 profile card, drawn on any 2D canvas context. Shared by the site's Share card button
// (browser canvas) and the server's link-preview image (@napi-rs/canvas), so both look the same.
// No DOM, no imports: everything it needs is passed in.

export const CARD_W = 1200;
export const CARD_H = 630;

/**
 * data: { name, title: { name, hex }, level|null, stats: [[label, value] × 6], url }
 * face: an image to draw as the player's head, or null for a letter placeholder
 * fonts: { display, body } CSS font families
 * theme: colours from style-options.js CARD_THEMES (classic when left out)
 * data.supporter: "architect" | "master" adds the supporter mark
 */
const CLASSIC = { page: "#2a2a30", panel: "#1f1f24", tile: "#141416", bevel: "#3a3a42", accent: "#ffaa00", brand: "#ff8fc0" };

export function drawCard(g, data, face, fonts, theme = CLASSIC) {
  const W = CARD_W, H = CARD_H;
  const t = { ...CLASSIC, ...theme };
  const display = (size, weight = 700) => `${weight} ${size}px ${fonts.display}`;
  const body = (size) => `${size}px ${fonts.body}`;

  // Panel, like the site's cards: dark fill, black outline, light bevel
  g.fillStyle = t.page;
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#000";
  g.fillRect(40, 40, W - 80, H - 80);
  g.fillStyle = t.panel;
  g.fillRect(46, 46, W - 92, H - 92);
  g.fillStyle = t.bevel;
  g.fillRect(46, 46, W - 92, 4);

  // Face in a black frame; a plain slot with the first letter if there's no image
  g.fillStyle = "#000";
  g.fillRect(86, 86, 168, 168);
  g.fillStyle = t.bevel;
  g.fillRect(90, 90, 160, 160);
  if (face) {
    g.imageSmoothingEnabled = false;
    g.drawImage(face, 90, 90, 160, 160);
  } else {
    g.fillStyle = "#9d9da6";
    g.font = display(96);
    const initial = data.name[0].toUpperCase();
    g.fillText(initial, 170 - g.measureText(initial).width / 2, 205);
  }

  g.fillStyle = "#f0f0f0";
  g.font = display(72);
  g.fillText(data.name, 290, 160);
  g.font = display(36, 600);
  g.fillStyle = data.title.hex ?? "#c6c6c6";
  g.fillText(data.title.name, 290, 212);
  if (data.level != null) {
    g.fillStyle = "#80ff20";
    g.fillText(`Level ${data.level}`, 290 + g.measureText(data.title.name).width + 36, 212);
  }
  if (data.supporter) {
    // Supporter mark, top right: a small plate with the plan's name
    const label = data.supporter === "master" ? "MASTER BUILDER" : "ARCHITECT";
    g.font = display(22);
    const w = g.measureText(label).width + 28;
    g.fillStyle = "#000";
    g.fillRect(W - 86 - w, 86, w, 40);
    g.fillStyle = data.supporter === "master" ? "#ffaa00" : "#ff66aa";
    g.fillRect(W - 86 - w + 3, 89, w - 6, 34);
    g.fillStyle = "#000";
    g.fillText(label, W - 86 - w + 14, 114);
  }

  const colW = (W - 172) / 3;
  data.stats.slice(0, 6).forEach(([label, value], i) => {
    const x = 86 + (i % 3) * colW, y = 284 + Math.floor(i / 3) * 112;
    g.fillStyle = t.tile;
    g.fillRect(x, y, colW - 20, 96);
    g.fillStyle = "#9d9da6";
    g.font = body(22);
    g.fillText(label, x + 20, y + 34);
    g.fillStyle = i === 0 ? t.accent : "#f0f0f0";
    g.font = display(44);
    g.fillText(String(value), x + 20, y + 80);
  });

  g.fillStyle = t.brand;
  g.font = display(28);
  g.fillText("Better Battle", 86, H - 72);
  g.fillStyle = "#9d9da6";
  g.font = body(20);
  g.fillText(data.url, W - 86 - g.measureText(data.url).width, H - 72);
}

/** Lines of text no wider than max, broken at spaces; the last kept line ends in "…" if text is cut. */
function wrap(g, text, max, lines) {
  const out = [];
  let line = "";
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const next = line ? line + " " + word : word;
    if (g.measureText(next).width <= max || !line) { line = next; continue; }
    out.push(line);
    line = word;
    if (out.length === lines) break;
  }
  if (out.length < lines && line) out.push(line);
  else if (line && out.length === lines) {
    let last = out[lines - 1];
    while (last && g.measureText(last + "…").width > max) last = last.slice(0, -1);
    out[lines - 1] = last.trimEnd() + "…";
  }
  return out;
}

/**
 * The 1200×630 link-preview card for a page that isn't a profile (updates, a crew, a Speed Builders build…).
 * Same frame as drawCard: a dark panel in a black outline, a coloured strip down the left like a book spine.
 * data: { kicker, title, text?, stats?: [[label, value] × up to 3], accent?, url }
 */
export function drawPageCard(g, data, fonts) {
  const W = CARD_W, H = CARD_H;
  const t = { ...CLASSIC, accent: data.accent ?? CLASSIC.accent };
  const display = (size, weight = 700) => `${weight} ${size}px ${fonts.display}`;
  const body = (size) => `${size}px ${fonts.body}`;

  g.fillStyle = t.page;
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#000";
  g.fillRect(40, 40, W - 80, H - 80);
  g.fillStyle = t.panel;
  g.fillRect(46, 46, W - 92, H - 92);
  g.fillStyle = t.bevel;
  g.fillRect(46, 46, W - 92, 4);
  g.fillStyle = t.accent;
  g.fillRect(46, 46, 14, H - 92);
  g.fillStyle = "#000";
  g.fillRect(60, 46, 4, H - 92);

  const x = 100, max = W - x - 96;
  g.fillStyle = t.accent;
  g.font = display(28);
  g.fillText(String(data.kicker).toUpperCase(), x, 118);

  g.font = display(66);
  const heading = wrap(g, data.title, max, 2);
  heading.forEach((line, i) => {
    g.fillStyle = "#000";
    g.fillText(line, x + 4, 196 + i * 74 + 4);
    g.fillStyle = "#f0f0f0";
    g.fillText(line, x, 196 + i * 74);
  });
  let y = 196 + (heading.length - 1) * 74 + 62;

  const stats = (data.stats ?? []).slice(0, 3);
  if (data.text) {
    g.font = body(28);
    g.fillStyle = "#c6c6c6";
    for (const line of wrap(g, data.text, max, stats.length ? 2 : 4)) {
      g.fillText(line, x, y);
      y += 40;
    }
  }

  if (stats.length) {
    const colW = (W - x - 86) / 3;
    stats.forEach(([label, value], i) => {
      const sx = x + i * colW, sy = H - 86 - 96 - 64;
      g.fillStyle = t.tile;
      g.fillRect(sx, sy, colW - 20, 96);
      g.fillStyle = "#9d9da6";
      g.font = body(22);
      g.fillText(label, sx + 20, sy + 34);
      g.fillStyle = i === 0 ? t.accent : "#f0f0f0";
      g.font = display(44);
      g.fillText(String(value), sx + 20, sy + 80);
    });
  }

  g.fillStyle = t.brand;
  g.font = display(28);
  g.fillText("Better Battle", x, H - 72);
  g.fillStyle = "#9d9da6";
  g.font = body(20);
  g.fillText(data.url, W - 86 - g.measureText(data.url).width, H - 72);
}
