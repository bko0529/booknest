const MAX_CARD_SENTENCE = 100;

// 문장 카드는 100자 이내의 문장으로만 만든다 (FR-RD-02).
export const canMakeCard = (sentence: string | null): sentence is string =>
  sentence !== null && sentence.length <= MAX_CARD_SENTENCE;
