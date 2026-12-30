export const CARD_SIZE = 1080;
const MARGIN = 120;
const WIDTH = CARD_SIZE - MARGIN * 2;
const SENTENCE_TOP = 170;
const SENTENCE_HEIGHT = 610;
const BOOK_TOP = 890;
const FONT = '"Nanum Myeongjo", AppleMyungjo, Batang, serif';

type Context = CanvasRenderingContext2D;
type Background = { name: string; color: string; ink: string; decorate: (ctx: Context) => void };

function fillGradient(ctx: Context, from: string, to: string) {
  const gradient = ctx.createLinearGradient(0, 0, 0, CARD_SIZE);
  gradient.addColorStop(0, from);
  gradient.addColorStop(1, to);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, CARD_SIZE, CARD_SIZE);
}

// 배경 5가지. color는 고르는 버튼에 보여줄 색, ink는 글자색이다.
export const backgrounds = {
  paper: {
    name: "원고지",
    color: "#f6efdf",
    ink: "#2f2a22",
    decorate(ctx) {
      ctx.strokeStyle = "#e3cfae";
      ctx.lineWidth = 2;
      for (let at = 60; at <= CARD_SIZE - 60; at += 60) {
        ctx.strokeRect(60, at, CARD_SIZE - 120, 0);
        ctx.strokeRect(at, 60, 0, CARD_SIZE - 120);
      }
      // 글자가 칸에 묻히지 않게 가운데를 덮는다.
      ctx.fillStyle = "#f6efdf";
      ctx.fillRect(91, 91, CARD_SIZE - 182, CARD_SIZE - 182);
    },
  },
  night: {
    name: "달밤",
    color: "#1a2747",
    ink: "#f4ecd2",
    decorate(ctx) {
      fillGradient(ctx, "#101a33", "#2b3d68");
      ctx.fillStyle = "#f4e3a8";
      ctx.beginPath();
      ctx.arc(930, 110, 46, 0, Math.PI * 2);
      ctx.fill();
      for (const [x, y, r] of [[110, 90, 4], [260, 60, 3], [430, 110, 3], [640, 70, 4], [780, 130, 3], [70, 420, 3], [1020, 520, 4], [60, 820, 3], [1010, 860, 3]] as const) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    },
  },
  forest: {
    name: "숲",
    color: "#1f4d3a",
    ink: "#f3f5e6",
    decorate(ctx) {
      ctx.fillStyle = "#2a614a";
      for (const [x, height] of [[80, 190], [220, 130], [380, 170], [560, 110], [720, 180], [870, 130], [1000, 200]] as const) {
        ctx.beginPath();
        ctx.moveTo(x - 90, CARD_SIZE);
        ctx.lineTo(x, CARD_SIZE - height);
        ctx.lineTo(x + 90, CARD_SIZE);
        ctx.fill();
      }
    },
  },
  sunset: {
    name: "노을",
    color: "#a5434a",
    ink: "#fff6ea",
    decorate: (ctx) => fillGradient(ctx, "#5d2a52", "#c2543f"),
  },
  cover: {
    name: "책 표지",
    color: "#ffffff",
    ink: "#1d1d1b",
    decorate(ctx) {
      ctx.fillStyle = "#15803d";
      ctx.fillRect(0, 0, 44, CARD_SIZE);
      ctx.strokeStyle = "#15803d";
      ctx.lineWidth = 3;
      ctx.strokeRect(84, 60, CARD_SIZE - 144, CARD_SIZE - 120);
    },
  },
} satisfies Record<string, Background>;
export type BackgroundKey = keyof typeof backgrounds;

// 띄어쓰기에서 줄을 바꾸고, 한 줄보다 긴 낱말은 글자에서 자른다.
function wrap(ctx: Context, text: string): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width <= WIDTH) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      for (const letter of word) {
        if (line && ctx.measureText(line + letter).width > WIDTH) {
          lines.push(line);
          line = "";
        }
        line += letter;
      }
    }
    lines.push(line);
  }
  return lines;
}

// 칸에 들어가는 가장 큰 글자로 문장을 쓴다. 줄을 너무 많이 바꾼 문장은 한 문단으로 잇는다.
function drawSentence(ctx: Context, sentence: string) {
  for (const text of [sentence.replace(/\s*\n\s*/g, "\n"), sentence.replace(/\s+/g, " ")]) {
    for (let size = 72; size >= 40; size -= 4) {
      ctx.font = `${size}px ${FONT}`;
      const lines = wrap(ctx, text);
      const lineHeight = size * 1.6;
      if (lines.length * lineHeight > SENTENCE_HEIGHT) continue;
      const top = SENTENCE_TOP + (SENTENCE_HEIGHT - lines.length * lineHeight) / 2;
      lines.forEach((line, i) => ctx.fillText(line, CARD_SIZE / 2, top + lineHeight * (i + 0.5)));
      return;
    }
  }
}

// 한 줄에 쓴다. 길면 글자를 줄이고, 그래도 길면 끝을 줄인다.
function drawLine(ctx: Context, text: string, y: number, maxSize: number, weight = "") {
  let size = maxSize;
  const fits = (value: string) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(value).width <= WIDTH;
  };
  while (size > 26 && !fits(text)) size -= 2;
  const letters = [...text];
  let shown = text;
  while (!fits(shown)) {
    letters.pop();
    shown = `${letters.join("")}…`;
  }
  ctx.fillText(shown, CARD_SIZE / 2, y);
}

type Card = { sentence: string; title: string; author: string };

// 문장, 책 제목, 저자를 항상 함께 그린다 (FR-RD-02).
export function drawCard(ctx: Context, key: BackgroundKey, { sentence, title, author }: Card) {
  const background: Background = backgrounds[key];
  ctx.fillStyle = background.color;
  ctx.fillRect(0, 0, CARD_SIZE, CARD_SIZE);
  background.decorate(ctx);
  ctx.fillStyle = background.ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  drawSentence(ctx, sentence);
  ctx.fillRect(CARD_SIZE / 2 - 30, BOOK_TOP - 60, 60, 3);
  drawLine(ctx, title, BOOK_TOP, 40, "bold");
  drawLine(ctx, author, BOOK_TOP + 58, 32);
}
