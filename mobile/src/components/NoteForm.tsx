import { useState } from 'react';
import { postJson, putJson } from '../lib/api';
import type { ReadingNote } from '../lib/types';
import { Button, ErrorText, Field, TextArea } from './ui';

const MAX_SENTENCE = 200;
const MAX_THOUGHT = 500;
const empty = { sentence: '', page: '', thought: '' };
type Values = typeof empty;
type Errors = { page?: string; form?: string };

// 서버도 같은 규칙으로 다시 검사한다.
function validateNote({ sentence, page, thought }: Values): Errors {
  if (page && !/^[1-9]\d{0,4}$/.test(page)) {
    return { page: '쪽수를 1부터 99,999까지 숫자로 입력해 주세요.' };
  }
  if (page && !sentence) {
    return { page: '쪽수는 문장과 함께 입력해 주세요.' };
  }
  return sentence || thought ? {} : { form: '문장이나 감상을 입력해 주세요.' };
}

type Props = {
  bookId: number;
  note?: ReadingNote;
  onSaved: () => void;
  onClose?: () => void;
};

// note가 있으면 그 기록을 고치고, 없으면 새로 쓴다.
export function NoteForm({ bookId, note, onSaved, onClose }: Props) {
  const [values, setValues] = useState<Values>(
    note
      ? {
          sentence: note.sentence ?? '',
          page: note.page?.toString() ?? '',
          thought: note.thought ?? '',
        }
      : empty,
  );
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);

  function change(changes: Partial<Values>) {
    setValues(before => ({ ...before, ...changes }));
    setErrors({});
  }

  async function submit() {
    const trimmed = {
      sentence: values.sentence.trim(),
      page: values.page.trim(),
      thought: values.thought.trim(),
    };
    const found = validateNote(trimmed);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const body = {
      sentence: trimmed.sentence || null,
      page: trimmed.page ? Number(trimmed.page) : null,
      thought: trimmed.thought || null,
    };
    setPending(true);
    const result = note
      ? await putJson(`/api/reading-notes/${note.id}`, body)
      : await postJson(`/api/bookshelf-items/${bookId}/notes`, body);
    setPending(false);
    if (!result.ok) return setErrors({ form: result.error.message });
    if (!note) setValues(empty);
    onSaved();
  }

  return (
    <>
      <TextArea
        label="마음에 든 문장"
        hint={`${values.sentence.length} / ${MAX_SENTENCE}자. 100자까지는 문장 카드로 만들 수 있습니다.`}
        value={values.sentence}
        onChangeText={sentence => change({ sentence })}
        maxLength={MAX_SENTENCE}
      />
      <Field
        label="쪽수 (선택)"
        value={values.page}
        error={errors.page}
        onChangeText={page => change({ page })}
        keyboardType="number-pad"
        maxLength={5}
      />
      <TextArea
        label="감상"
        hint={`${values.thought.length} / ${MAX_THOUGHT}자`}
        value={values.thought}
        onChangeText={thought => change({ thought })}
        maxLength={MAX_THOUGHT}
      />
      <ErrorText>{errors.form}</ErrorText>
      <Button
        title={pending ? '저장하는 중...' : note ? '고치기' : '기록하기'}
        disabled={pending}
        onPress={submit}
      />
      {onClose && (
        <Button
          title="수정 그만두기"
          kind="line"
          disabled={pending}
          onPress={onClose}
        />
      )}
    </>
  );
}
