import {
  type StaticScreenProps,
  useNavigation,
} from '@react-navigation/native';
import { useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { Lines } from '../components/Lines';
import { ListFooter } from '../components/ListFooter';
import { LoginRequired } from '../components/LoginRequired';
import { Chips, LinkText } from '../components/ui';
import { formatDate, won } from '../lib/format';
import { settlementStatuses } from '../lib/labels';
import type { Settlement, SettlementStatus } from '../lib/types';
import { usePages, useReturn } from '../lib/use-load';
import { colors } from '../theme';

// 정산 알림에서 오면 그 상태의 목록부터 보여준다.
type ScreenProps = StaticScreenProps<{ status: SettlementStatus } | undefined>;

export function SettlementsScreen({ route }: ScreenProps) {
  const [status, setStatus] = useState<SettlementStatus>(
    route.params?.status ?? 'SCHEDULED',
  );
  return (
    <LoginRequired>
      {/* 다른 상태를 고르면 목록을 처음부터 받는다. */}
      <Settlements key={status} status={status} onChange={setStatus} />
    </LoginRequired>
  );
}

type Props = {
  status: SettlementStatus;
  onChange: (status: SettlementStatus) => void;
};

// 거래가 완료된 상품의 정산 내역 (FR-MK-07)
function Settlements({ status, onChange }: Props) {
  const pages = usePages<
    Settlement,
    { counts: Record<SettlementStatus, number> }
  >(`/api/settlements?status=${status}`, 'settlements');
  useReturn(pages.reload);
  const counts = pages.data?.counts;
  return (
    <FlatList
      data={pages.items}
      keyExtractor={({ id }) => String(id)}
      contentContainerStyle={styles.content}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={styles.sub}>
            거래가 완료되면 다음 날 정산 계좌로 보냅니다. 판매 금액에서 수수료
            10%를 빼고 배송비를 더합니다. 배송비는 함께 보낸 상품 중 하나에만
            더합니다.
          </Text>
          <Chips
            label="정산 상태"
            role="radio"
            options={Object.entries(settlementStatuses).map(([value, name]) => [
              value,
              counts ? `${name} ${counts[value as SettlementStatus]}` : name,
            ])}
            selected={[status]}
            onPress={value => onChange(value as SettlementStatus)}
          />
        </View>
      }
      renderItem={({ item }) => <SettlementCard settlement={item} />}
      ListFooterComponent={
        <ListFooter
          pages={pages}
          empty={`${settlementStatuses[status]} 내역이 없습니다.`}
          more="내역 더 보기"
        />
      }
    />
  );
}

function SettlementCard({ settlement }: { settlement: Settlement }) {
  const navigation = useNavigation();
  const sale: [string, string] = ['판매 금액', won(settlement.saleAmount)];
  return (
    <View style={styles.card}>
      <Text style={styles.title}>{settlement.title}</Text>
      <Text style={styles.sub}>주문번호 {settlement.orderNo}</Text>
      {settlement.amount === null ? (
        <>
          <Lines rows={[sale]} />
          <Text style={styles.warning}>
            분쟁 중인 상품입니다. 분쟁 처리가 끝날 때까지 정산을 보류합니다.
          </Text>
        </>
      ) : (
        <>
          <Lines
            rows={[
              sale,
              ['수수료 (10%)', `-${won(settlement.fee)}`],
              ...(settlement.shippingFee > 0
                ? [
                    ['배송비', `+${won(settlement.shippingFee)}`] as [
                      string,
                      string,
                    ],
                  ]
                : []),
            ]}
            total={['정산 금액', won(settlement.amount)]}
          />
          <Text style={styles.sub}>
            {formatDate(settlement.confirmedAt)} 거래 완료 ·{' '}
            {settlement.settledAt
              ? `${formatDate(settlement.settledAt)} 입금`
              : `${settlement.scheduledDate.replaceAll('-', '. ')} 입금 예정`}
          </Text>
          {settlement.status === 'HOLD' && (
            <>
              <Text style={styles.warning}>
                계좌로 보내지 못해 다시 보낼 예정입니다.
              </Text>
              <LinkText
                onPress={() => navigation.navigate('SettlementAccount')}
              >
                정산 계좌 확인하기
              </LinkText>
            </>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20 },
  header: { gap: 16, marginBottom: 16 },
  card: {
    gap: 10,
    marginBottom: 16,
    padding: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.inputLine,
  },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  warning: { fontSize: 14, lineHeight: 20, color: colors.red },
});
