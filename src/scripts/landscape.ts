function landscape(canvas: HTMLCanvasElement, night: boolean) {
  const a = canvas.getContext("2d");
  if (!a || !canvas.clientHeight) return;
  // A fixed vertical resolution keeps the sunset and stars on square pixels.
  const h = 350;
  const w = Math.round((h * canvas.clientWidth) / canvas.clientHeight);
  canvas.width = w;
  canvas.height = h;
  let seed = 32495;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const rect = (
    x: number,
    y: number,
    width: number,
    height: number,
    color: string
  ) => {
    a.fillStyle = color;
    a.fillRect(
      Math.round(x),
      Math.round(y),
      Math.round(width),
      Math.round(height)
    );
  };
  const pal = night
    ? [
        "#0c1818",
        "#1f4038",
        "#446953",
        "#99af73",
        "#72946c",
        "#395d49",
        "#254639",
        "#152e26",
        "#102019",
      ]
    : [
        "#5d7966",
        "#b6bda0",
        "#efd4a9",
        "#ffac69",
        "#c49762",
        "#89916a",
        "#536d54",
        "#334e3e",
        "#182e25",
      ];
  const mix = (s: string, t: string, f: number) =>
    "rgb(" +
    [1, 3, 5]
      .map(i =>
        Math.round(
          parseInt(s.slice(i, i + 2), 16) * (1 - f) +
            parseInt(t.slice(i, i + 2), 16) * f
        )
      )
      .join(",") +
    ")";
  for (let y = 0; y < 350; y += 4) {
    const k = Math.min(2, Math.floor(y / 74));
    rect(0, y, w, 4, mix(pal[k], pal[k + 1], Math.min(1, y / 74 - k)));
  }
  for (let i = 0; i < 190; i++) {
    const x = rnd() * w,
      y = rnd() * 136;
    rect(x, y, 1, 1, "#fff6cd");
    if (i % 15 === 0) {
      rect(x - 2, y, 5, 1, "#ffefe1");
      rect(x, y - 2, 1, 5, "#ffefe1");
    }
  }
  const sun = w * (w > 300 ? 0.88 : 0.8);
  for (let y = -32; y <= 32; y++) {
    const dx = Math.sqrt(1024 - y * y);
    rect(
      sun - dx,
      131 + y,
      2 * dx,
      1,
      night ? "#fff6d3" : mix("#ff6926", "#ffb340", (32 + y) / 64)
    );
  }
  if (night)
    for (let y = -29; y <= 29; y++) {
      const dx = Math.sqrt(841 - y * y);
      rect(sun - dx - 9, 124 + y, 2 * dx, 1, pal[2]);
    }
  for (let j = 0; j < 16; j++) {
    const x = rnd() * w,
      y = 34 + rnd() * 133;
    if (Math.abs(sun - x) < 36 && y > 104 && y < 149) continue;
    for (let i = 0; i < 24; i++) {
      const offset = rnd() * 80 - 40,
        dh = 2 + Math.max(0, 1 - Math.abs(offset) / 39) * rnd() * 19;
      rect(
        x + offset,
        y - dh,
        10 + rnd() * 11,
        dh,
        night ? "#467160" : "#f8e8c1"
      );
      rect(x + offset, y, 14 + rnd() * 18, 2, night ? "#75937a" : "#fff3d6");
    }
  }
  for (let j = 0; j < 3; j++) {
    let f = 0;
    for (let x = 0; x < w; x++) {
      f = f * 0.94 + (rnd() - 0.5) * 3;
      const y =
        184 +
        j * 21 +
        Math.sin(x * 0.036 + j * 8) * 14 +
        Math.sin(x * 0.083 + j) * 6 +
        f +
        Math.sin(x * 0.013) * 10;
      rect(x, y, 1, 350 - y, pal[4 + j]);
      if (j === 0 && rnd() > 0.25) rect(x, y, 1, 2 + rnd() * 6, pal[3]);
    }
  }
  for (let y = 238; y < 350; y++)
    rect(0, y, w, 1, mix(pal[4], pal[7], (y - 238) / 110));
  for (let j = 0; j < 920; j++) {
    const x = rnd() * w,
      y = 238 + rnd() * 112;
    rect(
      x,
      y,
      2 + 18 * rnd(),
      1,
      Math.abs(x - sun) < rnd() * 35 ? pal[3] : pal[rnd() > 0.5 ? 5 : 6]
    );
  }
  function tree(x: number, y: number, s: number, col: string) {
    rect(x - 1, y - s, 2, s, col);
    for (let j = 0; j < s * 0.86; j++) {
      const width =
        (j * 0.16 + 1) *
          (1 - (j % Math.max(3, Math.round(s / 8)) === 0 ? 0.18 : 0)) +
        rnd() * 1.6;
      rect(x - width, y - s + j, width * 2, 1, col);
    }
  }
  for (let k = 0; k < 2; k++) {
    for (let x = 0; x < w; x++) {
      const u = x / w,
        depth = Math.abs(u - 0.62);
      const y = 276 + k * 55 - depth * 103 + 9 * Math.sin(x * 0.038 + k * 4);
      rect(x, y, 1, 350 - y, pal[k + 7]);
      if (rnd() < 0.34)
        tree(x, y + 4, (8 + rnd() * 42) * Math.min(1, depth * 3), pal[k + 7]);
    }
  }
  for (let x = 0; x < w; x++)
    rect(x, 342 + Math.sin(x * 0.03) * 7, 1, 23, pal[8]);
  tree(10, 305, 139, pal[8]);
  tree(w - 9, 309, 124, pal[8]);
  tree(w - 35, 311, 88, pal[8]);
  for (let i = 0; i < 140; i++)
    rect(rnd() * w, 316 + rnd() * 34, 2, 2, rnd() > 0.5 ? pal[4] : pal[7]);
}

// Redraw only when the palette or the pixel grid changes.
document.addEventListener("astro:page-load", () => {
  const canvas = document.querySelector<HTMLCanvasElement>(".land");
  if (!canvas) return;

  const paint = () =>
    landscape(canvas, document.documentElement.dataset.theme === "dark");
  const observer = new MutationObserver(paint);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  const size = new ResizeObserver(paint);
  size.observe(canvas);
  document.addEventListener(
    "astro:before-swap",
    () => {
      observer.disconnect();
      size.disconnect();
    },
    { once: true }
  );
});
