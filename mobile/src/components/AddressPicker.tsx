import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getJson } from '../lib/api';
import { fullAddress } from '../lib/format';
import type { Address } from '../lib/types';
import { colors } from '../theme';
import { AddressForm, MAX_ADDRESSES } from './AddressForm';
import { Button, ErrorText } from './ui';

type Props = {
  initialAddresses: Address[];
  selectedId?: number;
  onSelect: (address: Address) => void;
};

// 저장한 주소에서 고르거나 새로 등록한다. 구매와 매입 신청이 함께 쓴다.
export function AddressPicker({
  initialAddresses,
  selectedId,
  onSelect,
}: Props) {
  const [addresses, setAddresses] = useState(initialAddresses);
  const [open, setOpen] = useState<'list' | 'form'>();
  const [error, setError] = useState<string>();
  const selected = addresses.find(({ id }) => id === selectedId);

  function select(address: Address) {
    onSelect(address);
    setOpen(undefined);
  }

  // 새로 등록한 배송지를 바로 고른다.
  async function saved(newId?: number) {
    setOpen(undefined);
    setError(undefined);
    const result = await getJson<{ addresses: Address[] }>('/api/addresses');
    if (!result.ok) return setError(result.error.message);
    setAddresses(result.data.addresses);
    const added = result.data.addresses.find(({ id }) => id === newId);
    if (added) select(added);
  }

  return (
    <>
      <Text accessibilityLiveRegion="polite" style={styles.selected}>
        {selected
          ? fullAddress(selected)
          : addresses.length > 0
          ? '배송지를 선택해 주세요.'
          : '등록한 배송지가 없습니다. 배송지를 등록해 주세요.'}
      </Text>
      <View style={styles.buttons}>
        {addresses.length > 0 && (
          <Button
            title="배송지 선택"
            kind="line"
            onPress={() => setOpen(open === 'list' ? undefined : 'list')}
          />
        )}
        {addresses.length < MAX_ADDRESSES && (
          <Button
            title="배송지 등록"
            kind="line"
            onPress={() => setOpen(open === 'form' ? undefined : 'form')}
          />
        )}
      </View>
      {addresses.length >= MAX_ADDRESSES && (
        <Text style={styles.sub}>
          배송지는 {MAX_ADDRESSES}개까지 등록할 수 있습니다. 새로 등록하려면
          기존 배송지를 삭제해 주세요.
        </Text>
      )}
      <ErrorText>{error}</ErrorText>
      {open === 'list' &&
        addresses.map(address => (
          <Pressable
            key={address.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: address.id === selectedId }}
            onPress={() => select(address)}
            style={[
              styles.address,
              address.id === selectedId && styles.addressOn,
            ]}
          >
            <Text style={styles.name}>
              {address.recipient}
              {address.isDefault && ' (기본 배송지)'}
            </Text>
            <Text style={styles.text}>{fullAddress(address)}</Text>
          </Pressable>
        ))}
      {open === 'form' && (
        <AddressForm
          first={addresses.length === 0}
          onSaved={saved}
          onCancel={() => setOpen(undefined)}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  selected: {
    padding: 12,
    borderRadius: 6,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
    backgroundColor: colors.soft,
  },
  buttons: { flexDirection: 'row', gap: 8 },
  address: {
    gap: 4,
    padding: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.inputLine,
  },
  addressOn: { borderColor: colors.green, backgroundColor: colors.greenSoft },
  name: { fontSize: 15, fontWeight: '600', color: colors.text },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
});
