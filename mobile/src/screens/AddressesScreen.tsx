import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { AddressForm, MAX_ADDRESSES } from '../components/AddressForm';
import { LoginRequired } from '../components/LoginRequired';
import {
  Button,
  ErrorText,
  FormScreen,
  LinkText,
  LoadError,
  Loading,
} from '../components/ui';
import { deleteJson } from '../lib/api';
import { formatPhone, fullAddress } from '../lib/format';
import type { Address } from '../lib/types';
import { useLoad } from '../lib/use-load';
import { colors } from '../theme';

export const AddressesScreen = () => (
  <LoginRequired>
    <Addresses />
  </LoginRequired>
);

// 배송지를 등록, 수정, 삭제한다 (FR-OR-05, FR-OR-06).
function Addresses() {
  const { data, error, reload } = useLoad<{ addresses: Address[] }>(
    '/api/addresses',
  );
  // 열어 둔 폼. 'new'이면 등록하고, 숫자이면 그 배송지를 수정한다.
  const [editing, setEditing] = useState<'new' | number>();
  const [removeError, setRemoveError] = useState<string>();
  const [pending, setPending] = useState(false);

  function edit(target?: 'new' | number) {
    setRemoveError(undefined);
    setEditing(target);
  }

  function saved() {
    setEditing(undefined);
    reload();
  }

  async function remove(id: number) {
    setRemoveError(undefined);
    setPending(true);
    const result = await deleteJson(`/api/addresses/${id}`);
    setPending(false);
    if (result.ok) reload();
    else setRemoveError(result.error.message);
  }

  const confirmRemove = (address: Address) =>
    Alert.alert(
      '배송지를 삭제할까요?',
      `${address.recipient}\n${fullAddress(address)}`,
      [
        { text: '아니요', style: 'cancel' },
        {
          text: '삭제',
          style: 'destructive',
          onPress: () => remove(address.id),
        },
      ],
    );

  if (!data) {
    return (
      <FormScreen>
        {error ? <LoadError message={error} onRetry={reload} /> : <Loading />}
      </FormScreen>
    );
  }
  const { addresses } = data;
  return (
    <FormScreen>
      {addresses.length === 0 && editing !== 'new' && (
        <Text style={styles.text}>등록한 배송지가 없습니다.</Text>
      )}
      {addresses.map(address =>
        editing === address.id ? (
          <AddressForm
            key={address.id}
            address={address}
            onSaved={saved}
            onCancel={() => edit()}
          />
        ) : (
          <View key={address.id} style={styles.address}>
            <Text style={styles.name}>
              {address.recipient}
              {address.isDefault && ' (기본 배송지)'}
            </Text>
            <Text style={styles.sub}>{formatPhone(address.phone)}</Text>
            <Text style={styles.text}>{fullAddress(address)}</Text>
            <View style={styles.links}>
              <LinkText
                label={`${address.recipient}님 배송지 수정`}
                onPress={() => edit(address.id)}
              >
                수정
              </LinkText>
              <LinkText
                label={`${address.recipient}님 배송지 삭제`}
                disabled={pending}
                onPress={() => confirmRemove(address)}
              >
                삭제
              </LinkText>
            </View>
          </View>
        ),
      )}
      <ErrorText>{removeError ?? error}</ErrorText>
      {editing === 'new' ? (
        <AddressForm
          first={addresses.length === 0}
          onSaved={saved}
          onCancel={() => edit()}
        />
      ) : addresses.length >= MAX_ADDRESSES ? (
        <Text style={styles.sub}>
          배송지는 {MAX_ADDRESSES}개까지 등록할 수 있습니다. 새로 등록하려면
          기존 배송지를 삭제해 주세요.
        </Text>
      ) : (
        <Button title="배송지 등록" onPress={() => edit('new')} />
      )}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  address: {
    gap: 4,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  name: { fontSize: 16, fontWeight: '600', color: colors.text },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  links: { flexDirection: 'row', gap: 20, marginTop: 8 },
});
