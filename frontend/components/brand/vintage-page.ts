/**
 * Draws old printed pages: real words set in lines on aged paper, with grain,
 * stains, browned edges and slightly torn sides. No picture files are needed.
 */

/** A part of a page, as shares (0 to 1) of its width and height */
export type Mark = { x: number; y: number; width: number; height: number };
export type PageImage = {
  src: string;
  /** Lines the marker can pass over */
  marks: Mark[];
};

export const PAGE_WIDTH = 450;
export const PAGE_HEIGHT = 620;

// From bleached to deeply browned.
const TONES = [
  [243, 236, 220],
  [226, 207, 170],
  [205, 178, 136],
  [236, 224, 196],
  [186, 155, 114],
  [217, 196, 158],
  [247, 243, 233],
  [198, 172, 137],
  [231, 214, 176],
  [172, 142, 106],
] as const;

const INK = "rgb(43 32 22 / 0.86)";
const ARABIC =
  '"DecoType Naskh", Amiri, "Noto Naskh Arabic", "Traditional Arabic", "Geeza Pro", serif';
const LATIN = '"Baskerville", "Libre Baskerville", "Times New Roman", serif';

const ARABIC_TITLES = [
  "أحكام الإسناد",
  "باب العقود",
  "إدارة المخاطر",
  "السجل التجاري",
  "حماية البيانات",
  "واجبات البنك",
];
const ARABIC_TEXT =
  "يلتزم البنك قبل إبرام العقد بإجراء تقييم شامل للمخاطر، ويحتفظ بنسخة موثقة من نتائجه في سجل خاص. ولا يعفي الإسناد إلى طرف ثالث إدارة البنك من مسؤوليتها عن سلامة العمل واستمراره. ويجب أن يبين العقد نطاق الخدمة ومدتها وحقوق الطرفين، وأن يتضمن حق المراجعة والتفتيش في أي وقت. وتحفظ بيانات العملاء في مكان آمن، ولا يطلع عليها إلا من أذن له كتابة. وإذا وقع خلل في الخدمة وجب إبلاغ المسؤول دون تأخير، وبيان أسبابه وما اتخذ من إجراء لمعالجته. وتراجع هذه الأحكام مرة في كل سنة على الأقل، ويدون كل تعديل مع تاريخه واسم من اعتمده.";
const LATIN_TITLES = ["OF CONTRACTS", "REGISTER", "ON THE DUTY OF CARE"];
const LATIN_TEXT =
  "Before any agreement is signed, the bank shall weigh the risks with care and keep a faithful record of its findings. No arrangement with another party shall relieve the officers of their duty. The agreement shall state the service, its term, and the rights of each side, and shall allow inspection at any hour. Records of customers shall be kept in a safe place and opened only by those who hold written leave. Where a fault occurs, notice shall be given without delay, with its cause and the remedy applied. These rules shall be read again each year and every change entered with its date.";

function randomFrom(seed: number) {
  let s = (seed + 1) * 2654435761;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The outline, a little uneven, with a small tear here and there. */
function outline(random: () => number) {
  const w = PAGE_WIDTH;
  const h = PAGE_HEIGHT;
  const path = new Path2D();
  const rough = 1 + random() * 3;
  let drift = 0;
  const step = () => {
    drift = Math.max(0, Math.min(rough * 2, drift + (random() - 0.5) * rough));
    return 1 + drift + (random() < 0.012 ? random() * 9 : 0);
  };
  path.moveTo(step(), step());
  for (let x = 6; x < w - 4; x += 5) path.lineTo(x, step());
  for (let y = 6; y < h - 4; y += 5) path.lineTo(w - step(), y);
  for (let x = w - 6; x > 4; x -= 5) path.lineTo(x, h - step());
  for (let y = h - 6; y > 4; y -= 5) path.lineTo(step(), y);
  path.closePath();
  return path;
}

type Pen = {
  ctx: CanvasRenderingContext2D;
  words: string[];
  next: number;
  rtl: boolean;
  marks: Mark[];
};

/** Fills lines from edge to edge, as a printer would. Returns the last y. */
function setLines(
  pen: Pen,
  box: { left: number; right: number; top: number; bottom: number },
  size: number,
) {
  const { ctx, rtl, words } = pen;
  ctx.font = `${size}px ${rtl ? ARABIC : LATIN}`;
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.textAlign = rtl ? "right" : "left";
  const space = ctx.measureText(" ").width;
  const height = size * (rtl ? 1.55 : 1.34);
  const room = box.right - box.left;
  let y = box.top;
  let first = true;
  for (; y < box.bottom; y += height) {
    const indent = first ? size * 1.4 : 0;
    first = false;
    const line: { word: string; width: number }[] = [];
    let used = 0;
    for (;;) {
      const word = words[pen.next % words.length] ?? "";
      const width = ctx.measureText(word).width;
      if (line.length && used + width + space * line.length > room - indent)
        break;
      line.push({ word, width });
      used += width;
      pen.next++;
      if (line.length > 40) break;
    }
    const gap =
      line.length > 1 ? (room - indent - used) / (line.length - 1) : 0;
    let x = rtl ? box.right - indent : box.left + indent;
    for (const { word, width } of line) {
      ctx.fillText(word, x, y);
      x += (width + gap) * (rtl ? -1 : 1);
    }
    pen.marks.push({
      x: box.left / PAGE_WIDTH,
      y: (y - size * 0.95) / PAGE_HEIGHT,
      width: room / PAGE_WIDTH,
      height: (size * 1.35) / PAGE_HEIGHT,
    });
  }
  return y;
}

function print(pen: Pen, layout: number, title: string, random: () => number) {
  const { ctx, rtl } = pen;
  const side = 44 + random() * 14;
  const left = side;
  const right = PAGE_WIDTH - side;
  const middle = PAGE_WIDTH / 2;
  const family = rtl ? ARABIC : LATIN;
  const bottom = PAGE_HEIGHT - 62;
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;

  const centered = (text: string, y: number, size: number, weight = "") => {
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.direction = rtl ? "rtl" : "ltr";
    ctx.textAlign = "center";
    ctx.fillText(text, middle, y);
  };
  const rule = (y: number, inset = 0, width = 1) => {
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(left + inset, y);
    ctx.lineTo(right - inset, y);
    ctx.stroke();
  };

  if (layout === 0) {
    // A chapter opening, under an ornament band.
    for (let x = left; x < right - 8; x += 12) {
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, 62);
      ctx.lineTo(x + 6, 52);
      ctx.lineTo(x + 12, 62);
      ctx.lineTo(x + 6, 72);
      ctx.closePath();
      ctx.stroke();
      ctx.fillRect(x + 5, 61, 2, 2);
    }
    rule(46);
    rule(78);
    centered(title, 122, rtl ? 34 : 24, "bold");
    rule(140, 110);
    setLines(pen, { left, right, top: 172, bottom }, rtl ? 17 : 15);
  } else if (layout === 1) {
    // Two columns, like a law digest.
    centered(title, 58, rtl ? 20 : 14);
    rule(70);
    const half = (right - left - 18) / 2;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(middle, 82);
    ctx.lineTo(middle, bottom);
    ctx.stroke();
    const start = { left, right: left + half };
    const end = { left: right - half, right };
    for (const column of rtl ? [end, start] : [start, end]) {
      setLines(pen, { ...column, top: 96, bottom }, rtl ? 14 : 12);
    }
  } else if (layout === 2) {
    // A register: ruled rows with a number on each.
    centered(title, 64, rtl ? 26 : 18, "bold");
    rule(80, 0, 1.6);
    const height = 26;
    for (let y = 106; y < bottom; y += height) {
      const word = pen.words;
      const text = Array.from(
        { length: 3 + Math.floor(random() * 3) },
        () => word[pen.next++ % word.length],
      ).join(" ");
      ctx.font = `15px ${family}`;
      ctx.direction = rtl ? "rtl" : "ltr";
      ctx.textAlign = rtl ? "right" : "left";
      ctx.fillText(text, rtl ? right : left, y);
      ctx.textAlign = rtl ? "left" : "right";
      ctx.fillText(
        new Intl.NumberFormat(rtl ? "ar-SA-u-ca-gregory" : "en", {
          useGrouping: false,
        }).format(100 + Math.floor(random() * 880)),
        rtl ? left : right,
        y,
      );
      ctx.globalAlpha = 0.35;
      rule(y + 7, 0, 0.7);
      ctx.globalAlpha = 1;
      pen.marks.push({
        x: left / PAGE_WIDTH,
        y: (y - 16) / PAGE_HEIGHT,
        width: (right - left) / PAGE_WIDTH,
        height: 22 / PAGE_HEIGHT,
      });
    }
  } else {
    // A plain page from the middle of a book.
    centered(title, 54, rtl ? 16 : 11);
    const y = setLines(
      pen,
      { left, right, top: 88, bottom: 330 },
      rtl ? 18 : 15,
    );
    centered("* * *", y + 8, 15);
    setLines(pen, { left, right, top: y + 40, bottom }, rtl ? 18 : 15);
  }
  centered(
    `— ${new Intl.NumberFormat(rtl ? "ar-SA-u-ca-gregory" : "en").format(12 + Math.floor(random() * 300))} —`,
    PAGE_HEIGHT - 30,
    13,
  );
}

function age(
  ctx: CanvasRenderingContext2D,
  random: () => number,
  strength: number,
) {
  const w = PAGE_WIDTH;
  const h = PAGE_HEIGHT;
  const blot = (x: number, y: number, r: number, alpha: number) => {
    const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
    g.addColorStop(0, `rgb(112 72 30 / ${alpha})`);
    g.addColorStop(1, "rgb(112 72 30 / 0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  ctx.globalCompositeOperation = "multiply";
  // Uneven browning, stronger at the corners.
  for (let i = 0; i < 7; i++) {
    blot(
      random() * w,
      random() * h,
      90 + random() * 170,
      0.05 + 0.07 * strength,
    );
  }
  for (const [x, y] of [
    [0, 0],
    [w, 0],
    [0, h],
    [w, h],
  ] as const) {
    blot(x, y, 110 + random() * 120, 0.1 + 0.2 * strength * random());
  }
  // Browned edges.
  for (const [x0, y0, x1, y1] of [
    [0, 0, 34, 0],
    [w, 0, w - 34, 0],
    [0, 0, 0, 34],
    [0, h, 0, h - 34],
  ] as const) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, `rgb(104 66 28 / ${0.2 + 0.22 * strength})`);
    g.addColorStop(1, "rgb(104 66 28 / 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  // Small brown spots.
  for (let i = 0; i < 10 + strength * 40; i++) {
    blot(
      random() * w,
      random() * h,
      1.5 + random() ** 3 * 9,
      0.12 + random() * 0.2,
    );
  }
  // An old fold: a dark line with light beside it.
  if (random() < 0.4) {
    const y = h * (0.45 + random() * 0.1);
    ctx.fillStyle = "rgb(90 60 30 / 0.16)";
    ctx.fillRect(0, y, w, 1.5);
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = "rgb(255 245 220 / 0.16)";
    ctx.fillRect(0, y + 1.5, w, 3);
  }
  // Light falls from one side; a sheet is never quite flat.
  ctx.globalCompositeOperation = "soft-light";
  const light = ctx.createLinearGradient(0, 0, w, h * 0.6);
  light.addColorStop(0, "rgb(255 255 255 / 0.35)");
  light.addColorStop(0.45, "rgb(255 255 255 / 0)");
  light.addColorStop(1, "rgb(60 35 10 / 0.3)");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "source-over";
}

function grain(ctx: CanvasRenderingContext2D, random: () => number) {
  const image = ctx.getImageData(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  const { data } = image;
  let fibre = 0;
  for (let i = 0; i < data.length; i += 4) {
    // Neighbours share a little of the noise, which reads as paper fibre.
    fibre = fibre * 0.72 + (random() - 0.5) * 11;
    const n = fibre + (random() - 0.5) * 9;
    data[i] = (data[i] ?? 0) + n;
    data[i + 1] = (data[i + 1] ?? 0) + n;
    data[i + 2] = (data[i + 2] ?? 0) + n * 0.85;
  }
  ctx.putImageData(image, 0, 0);
}

export async function drawPage(seed: number): Promise<PageImage | null> {
  const canvas = document.createElement("canvas");
  canvas.width = PAGE_WIDTH;
  canvas.height = PAGE_HEIGHT;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  const random = randomFrom(seed);
  const tone = TONES[seed % TONES.length] ?? TONES[0];
  const strength = 1 - (tone[2] - 100) / 140;

  ctx.fillStyle = `rgb(${tone.join(" ")})`;
  ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  // Every third page is in English.
  const rtl = seed % 3 !== 2;
  const words = (rtl ? ARABIC_TEXT : LATIN_TEXT).split(" ");
  const titles = rtl ? ARABIC_TITLES : LATIN_TITLES;
  const pen: Pen = {
    ctx,
    words,
    next: Math.floor(random() * words.length),
    rtl,
    marks: [],
  };
  print(pen, seed % 4, titles[seed % titles.length] ?? "", random);
  age(ctx, random, strength);
  grain(ctx, random);
  // Cut to shape last, so the grain never fills the torn parts.
  ctx.globalCompositeOperation = "destination-in";
  ctx.fillStyle = "#000";
  ctx.fill(outline(random));

  const blob = await new Promise<Blob | null>((done) =>
    canvas.toBlob(done, "image/webp", 0.9),
  );
  if (!blob) return null;
  // Two lines well apart: one always marked, one marked on touch.
  const at = (share: number) =>
    pen.marks[Math.floor(pen.marks.length * share)] as Mark;
  return {
    src: URL.createObjectURL(blob),
    marks: [at(0.2 + random() * 0.2), at(0.55 + random() * 0.25)],
  };
}
