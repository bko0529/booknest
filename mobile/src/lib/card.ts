const MAX_SENTENCE = 100;

// 문장 카드는 100자 이내의 문장으로만 만든다 (FR-RD-02).
export const canMakeCard = (sentence: string | null): sentence is string =>
  sentence !== null && sentence.length <= MAX_SENTENCE;

// 카드의 크기와 위치는 웹과 같은 1080×1080 칸을 기준으로 적는다.
export const CARD_SIZE = 1080;
export const SENTENCE = { top: 170, left: 120, width: 840, height: 610 };
export const LINE_HEIGHT = 1.6;

// 글자의 너비를 글자 크기에 대한 비율로 어림한다. 넘치지 않게 넉넉히 잡는다.
const widthOf = (text: string) =>
  [...text].reduce((sum, letter) => sum + (letter < '\u0080' ? 0.6 : 1), 0);

// 띄어쓰기에서 줄을 바꾸고, 한 줄보다 긴 낱말은 여러 줄로 센다.
function countLines(text: string, size: number): number {
  const max = SENTENCE.width / size;
  let lines = 0;
  for (const paragraph of text.split('\n')) {
    let used = 0;
    lines++;
    for (const word of paragraph.split(' ')) {
      const width = widthOf(word);
      const next = used ? used + widthOf(' ') + width : width;
      if (next <= max) {
        used = next;
        continue;
      }
      if (used) lines++;
      lines += Math.ceil(width / max) - 1;
      used = width % max || max;
    }
  }
  return lines;
}

// 칸에 들어가는 가장 큰 글자를 고른다. 줄을 너무 많이 바꾼 문장은 한 문단으로 잇는다.
export function fitSentence(sentence: string): { text: string; size: number } {
  const oneParagraph = sentence.replace(/\s+/g, ' ');
  for (const text of [sentence.replace(/\s*\n\s*/g, '\n'), oneParagraph]) {
    for (let size = 72; size >= 40; size -= 4) {
      if (countLines(text, size) * size * LINE_HEIGHT <= SENTENCE.height) {
        return { text, size };
      }
    }
  }
  return { text: oneParagraph, size: 40 };
}
