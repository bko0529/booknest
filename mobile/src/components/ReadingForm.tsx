import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { putJson } from '../lib/api';
import { koreanToday } from '../lib/format';
import { toDate } from '../lib/identity';
import { readingStatuses } from '../lib/labels';
import type { ReadingStatus, ShelfItem } from '../lib/types';
import { colors } from '../theme';
import { Button, Chips, ErrorText, Field } from './ui';

type Props = { item: ShelfItem; onSaved: () => void };
type Errors = { startedOn?: string; finishedOn?: string; form?: string };

const options = Object.entries(readingStatuses);
const dateHint = '숫자 8자리. 예: 20261230';
const isDate = (value: string) => /^(\d{4}-\d{2}-\d{2})?$/.test(toDate(value));

// 읽은 상태와 읽은 날짜를 바꾼다.
export function ReadingForm({ item, onSaved }: Props) {
  const [values, setValues] = useState({
    status: item.status,
    startedOn: item.startedOn ?? '',
    finishedOn: item.finishedOn ?? '',
  });
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);

  function change(changes: Partial<typeof values>) {
    setValues(before => ({ ...before, ...changes }));
    setErrors({});
    setSaved(false);
  }

  // 다 읽음으로 바꾸면 다 읽은 날에 오늘을 넣어 둔다. 회원이 고칠 수 있다.
  const changeStatus = (status: ReadingStatus) =>
    change({
      status,
      finishedOn: status === 'DONE' ? values.finishedOn || koreanToday() : '',
    });

  async function submit() {
    const found: Errors = {};
    const message = '날짜를 숫자 8자리로 입력해 주세요.';
    if (!isDate(values.startedOn)) found.startedOn = message;
    if (!isDate(values.finishedOn)) found.finishedOn = message;
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setPending(true);
    const result = await putJson(`/api/bookshelf-items/${item.bookId}`, {
      status: values.status,
      startedOn: toDate(values.startedOn) || null,
      finishedOn: toDate(values.finishedOn) || null,
    });
    setPending(false);
    if (!result.ok) return setErrors({ form: result.error.message });
    setSaved(true);
    onSaved();
  }

  return (
    <>
      <Chips
        label="상태"
        role="radio"
        options={options}
        selected={[values.status]}
        onPress={value => changeStatus(value as ReadingStatus)}
      />
      <Field
        label="읽기 시작한 날 (선택)"
        hint={dateHint}
        value={values.startedOn}
        error={errors.startedOn}
        onChangeText={startedOn => change({ startedOn })}
        keyboardType="number-pad"
        maxLength={10}
      />
      {values.status === 'DONE' && (
        <Field
          label="다 읽은 날 (선택)"
          hint={dateHint}
          value={values.finishedOn}
          error={errors.finishedOn}
          onChangeText={finishedOn => change({ finishedOn })}
          keyboardType="number-pad"
          maxLength={10}
        />
      )}
      <ErrorText>{errors.form}</ErrorText>
      <Button
        title={pending ? '저장하는 중...' : '저장'}
        label="읽은 상태 저장"
        disabled={pending}
        onPress={submit}
      />
      {saved && (
        <Text accessibilityLiveRegion="polite" style={styles.saved}>
          저장했습니다.
        </Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  saved: { fontSize: 15, color: colors.green },
});
