import { StyleSheet, View } from 'react-native';
import { formatPhone } from '../lib/format';
import type { Address } from '../lib/types';
import { AddressPicker } from './AddressPicker';
import { Field, Heading } from './ui';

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
export const DeliverySection = ({
  initialAddresses,
  delivery,
  onChange,
}: Props) => (
  <View style={styles.section}>
    <Heading>배송지</Heading>
    <AddressPicker
      initialAddresses={initialAddresses}
      selectedId={delivery.addressId}
      onSelect={address => onChange(fillDelivery(address))}
    />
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

const styles = StyleSheet.create({ section: { gap: 12 } });
