import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getJson } from '../lib/api';
import { formatPhone } from '../lib/format';
import type { Address } from '../lib/types';
import { colors } from '../theme';
import { AddressForm } from './AddressForm';
import { Button, ErrorText, Field, Heading } from './ui';

const MAX_ADDRESSES = 5;

export type Delivery = {
  addressId?: number;
  recipient: string;
  phone: string;
  deliveryMessage: string;
};

// 고른 배송지의 수령인과 연락처를 채운다.
export const fillDelivery = (address?: Address) => ({
  addressId: address?.id,
  recipient: address?.recipient ?? '',
  phone: address ? formatPhone(address.phone) : '',
});

type Props = {
  initialAddresses: Address[];
  delivery: Delivery;
  onChange: (changes: Partial<Delivery>) => void;
};

// 배송지를 고르고 수령인과 요청사항을 적는다 (FR-OR-04).
export function DeliverySection({
  initialAddresses,
  delivery,
  onChange,
}: Props) {
  const [addresses, setAddresses] = useState(initialAddresses);
  const [open, setOpen] = useState<'list' | 'form'>();
  const [error, setError] = useState<string>();
  const selected = addresses.find(({ id }) => id === delivery.addressId);

  function select(address: Address) {
    onChange(fillDelivery(address));
    setOpen(undefined);
  }

  // 새로 등록한 배송지를 바로 고른다.
  async function saved(newId: number) {
    setOpen(undefined);
    setError(undefined);
    const result = await getJson<{ addresses: Address[] }>('/api/addresses');
    if (!result.ok) return setError(result.error.message);
    setAddresses(result.data.addresses);
    const added = result.data.addresses.find(({ id }) => id === newId);
    if (added) select(added);
  }

  return (
    <View style={styles.section}>
      <Heading>배송지</Heading>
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
            accessibilityState={{ checked: address.id === delivery.addressId }}
            onPress={() => select(address)}
            style={[
              styles.address,
              address.id === delivery.addressId && styles.addressOn,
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
      {delivery.addressId !== undefined && (
        <>
          <Field
            label="수령인 이름"
            value={delivery.recipient}
            onChangeText={recipient => onChange({ recipient })}
            maxLength={50}
          />
          <Field
            label="연락처"
            value={delivery.phone}
            onChangeText={phone => onChange({ phone })}
            keyboardType="phone-pad"
            maxLength={20}
          />
          <Field
            label="배송 요청사항 (선택, 50자까지)"
            value={delivery.deliveryMessage}
            onChangeText={deliveryMessage => onChange({ deliveryMessage })}
            maxLength={50}
          />
        </>
      )}
    </View>
  );
}

const fullAddress = ({ zipcode, address, addressDetail }: Address) =>
  `(${zipcode}) ${address} ${addressDetail}`;

const styles = StyleSheet.create({
  section: { gap: 12 },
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
