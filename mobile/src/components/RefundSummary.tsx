import type { ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';
import { won } from '../lib/format';
import type { Refund } from '../lib/types';
import { colors } from '../theme';
import { Lines } from './Lines';
import { Heading } from './ui';

type Props = { refund: Refund; children?: ReactNode };

// 취소하거나 반품하기 전에 돌려받을 금액을 보여준다. children에는 할인이나 배송비를 빼는 이유를 넣는다.
export const RefundSummary = ({ refund, children }: Props) => (
  <>
    <Heading>환불 금액</Heading>
    <Lines
      rows={[
        ['상품 금액', won(refund.itemsAmount)],
        ...only(refund.discountDeduction, '뺄 묶음 할인', '-'),
        ...only(refund.shippingRefund, '돌려받을 배송비', '+'),
        [
          '뺄 배송비',
          refund.shippingDeduction > 0
            ? `-${won(refund.shippingDeduction)}`
            : won(0),
        ],
        ['적립금으로 돌려받을 금액', won(refund.refundPoint)],
      ]}
      total={['결제 수단으로 환불', won(refund.refundAmount)]}
    />
    {children && <Text style={styles.sub}>{children}</Text>}
  </>
);

// 금액이 있을 때만 보여줄 줄
const only = (amount: number, name: string, sign: string): [string, string][] =>
  amount > 0 ? [[name, `${sign}${won(amount)}`]] : [];

const styles = StyleSheet.create({
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
});
