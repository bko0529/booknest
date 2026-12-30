import { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Linking,
  Modal,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Camera, type CameraApi } from 'react-native-camera-kit';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { askCamera } from '../lib/camera';
import { cleanIsbn, isbnMessage, isIsbn } from '../lib/isbn';
import { colors } from '../theme';
import { Button, Field, FormScreen, Heading, Loading } from './ui';

type Props = { onScan: (isbn: string) => void };

// 누르면 카메라가 열리고, 책의 바코드를 찍으면 ISBN을 넘긴다 (FR-SC-10).
export function BarcodeButton({ onScan }: Props) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Button
        title="바코드로 찾기"
        kind="line"
        onPress={() => {
          Keyboard.dismiss();
          setOpen(true);
        }}
      />
      <Modal
        visible={open}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={close}
      >
        <Scanner
          onClose={close}
          onScan={isbn => {
            close();
            onScan(isbn);
          }}
        />
      </Modal>
    </>
  );
}

function Scanner({ onScan, onClose }: Props & { onClose: () => void }) {
  const { top, bottom: paddingBottom } = useSafeAreaInsets();
  // 아이폰에서는 창이 화면 맨 위까지 올라오지 않는다.
  const paddingTop = Platform.OS === 'ios' ? 0 : top;
  // 답을 받기 전이면 undefined
  const [allowed, setAllowed] = useState<boolean>();
  const [other, setOther] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string>();
  // 카메라는 같은 바코드를 여러 번 알려 준다. 처음 것만 쓴다.
  const done = useRef(false);

  useEffect(() => {
    let ignore = false;
    askCamera().then(answer => {
      if (!ignore) setAllowed(answer);
    });
    return () => {
      ignore = true;
    };
  }, []);

  function read(code: string) {
    if (done.current) return;
    if (!isIsbn(code)) return setOther(true);
    done.current = true;
    onScan(code);
  }

  function submit() {
    const isbn = cleanIsbn(typed);
    if (isIsbn(isbn)) onScan(isbn);
    else setError(`ISBN을 확인해 주세요. ${isbnMessage}`);
  }

  return (
    <View style={[styles.sheet, { paddingTop, paddingBottom }]}>
      <FormScreen>
        <Heading>바코드로 찾기</Heading>
        {allowed === undefined && <Loading />}
        {allowed === true && (
          <>
            <BarcodeCamera onRead={read} />
            <Text
              accessibilityLiveRegion="polite"
              style={[styles.text, other && styles.warning]}
            >
              {other
                ? `책의 ISBN 바코드가 아닙니다. ${isbnMessage}`
                : '책 뒤표지의 바코드를 화면 가운데에 맞춰 주세요.'}
            </Text>
          </>
        )}
        {allowed === false && (
          <>
            <Text style={styles.text}>
              카메라를 쓸 수 없습니다. 휴대폰 설정에서 북네스트의 카메라 권한을
              켜거나, 아래에 ISBN을 입력해 주세요.
            </Text>
            <Button
              title="휴대폰 설정 열기"
              kind="line"
              onPress={() => Linking.openSettings()}
            />
          </>
        )}
        <Field
          label="ISBN 직접 입력"
          hint="바코드 아래에 적힌 숫자 13자리입니다."
          value={typed}
          error={error}
          onChangeText={value => {
            setTyped(value);
            setError(undefined);
          }}
          onSubmitEditing={submit}
          keyboardType="number-pad"
          maxLength={20}
        />
        <Button title="이 ISBN으로 찾기" onPress={submit} />
        <Button title="닫기" kind="line" onPress={onClose} />
      </FormScreen>
    </View>
  );
}

// 바코드를 읽는 라이브러리는 여기에서만 쓴다. 다른 것으로 바꿀 때 이 부분만 고치면 된다.
function BarcodeCamera({ onRead }: { onRead: (code: string) => void }) {
  // ref를 넘기지 않으면 라이브러리가 고칠 수 없는 props를 고치려다 멈춘다.
  const camera = useRef<CameraApi>(null);
  return (
    <View accessible accessibilityLabel="카메라 화면" style={styles.camera}>
      <Camera
        ref={camera}
        style={StyleSheet.absoluteFill}
        scanBarcode
        showFrame
        frameColor="white"
        laserColor="transparent"
        scanThrottleDelay={1000}
        onReadCode={({ nativeEvent }) => onRead(nativeEvent.codeStringValue)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.background },
  camera: {
    height: 260,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: colors.text,
  },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  warning: { color: colors.red },
});
