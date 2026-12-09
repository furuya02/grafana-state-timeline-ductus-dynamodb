// ---------------------------------------------------------------
// 3 台の設備の状態を、1 分ごとに書き込む（既定は直近 2 日分）
//   pnpm seed [--days 2]
// 状態は JST の時刻だけで決まる。何度実行しても同じ時刻の値は同じになる
// ---------------------------------------------------------------
import { parseArgs } from 'node:util';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { BatchWriteCommand, DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

const { values: args } = parseArgs({ options: { days: { type: 'string', default: '2' } } });
const TABLE = 'grafana-state-timeline-ductus-dynamodb-equipment';
const STEP = 60_000;
const JST = 9 * 3_600_000;
const doc = DynamoDBDocumentClient.from(new DynamoDBClient({ region: process.env.AWS_REGION ?? 'ap-northeast-1' }));

type Status = 'RUN' | 'IDLE' | 'SETUP' | 'ALARM';
// [開始, 終了) を JST の "HH:MM" で書いた予定。上にあるものほど優先する
type Plan = [from: string, to: string, status: Status][];
const min = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

const plans: Record<string, { plan: Plan; base: Status }> = {
  // プレス機: 日勤（8:00〜17:00）のみ。昼休みは停止
  'press-01': {
    base: 'IDLE',
    plan: [
      ['08:00', '08:30', 'SETUP'],
      ['10:20', '10:32', 'ALARM'],
      ['12:00', '13:00', 'IDLE'],
      ['13:00', '13:40', 'SETUP'],
      ['15:05', '15:15', 'ALARM'],
      ['08:30', '17:00', 'RUN'],
    ],
  },
  // 射出成形機: 24 時間稼働。朝に金型交換（段取り）、深夜に 1 回異常
  'molding-01': {
    base: 'RUN',
    plan: [
      ['02:30', '02:50', 'ALARM'],
      ['02:50', '03:10', 'IDLE'],
      ['09:00', '10:10', 'SETUP'],
      ['21:00', '21:30', 'IDLE'],
    ],
  },
  // マシニングセンタ: 8:00〜20:00。2 時間ごとに工具交換（段取り）
  'machining-01': {
    base: 'IDLE',
    plan: [
      ['10:00', '10:15', 'SETUP'],
      ['12:00', '12:15', 'SETUP'],
      ['14:00', '14:25', 'ALARM'],
      ['16:00', '16:15', 'SETUP'],
      ['18:00', '18:15', 'SETUP'],
      ['08:00', '20:00', 'RUN'],
    ],
  },
};

const statusAt = (id: string, t: number): Status => {
  const m = Math.floor(((t + JST) % 86_400_000) / STEP);
  const hit = plans[id].plan.find(([f, to]) => m >= min(f) && m < min(to));
  return hit ? hit[2] : plans[id].base;
};

const end = Math.floor(Date.now() / STEP) * STEP;
const start = end - Number(args.days) * 86_400_000;
// 射出成形機だけ、この時刻（最後の 9:00 JST の段取り中）に制御盤のファームウェアを更新した想定
const jstDay = Math.floor((end + JST) / 86_400_000) * 86_400_000 - JST;
const fwUpdate = jstDay + 9 * 3_600_000 + 20 * STEP <= end ? jstDay + 9 * 3_600_000 + 20 * STEP : jstDay - 86_400_000 + 9 * 3_600_000 + 20 * STEP;
const fw = (id: string, t: number) =>
  id === 'press-01' ? '2.1.0' : id === 'machining-01' ? '3.0.1' : t < fwUpdate ? '1.4.2' : '1.5.0';
const plc: Record<string, string> = { 'press-01': 'PLC-A', 'molding-01': 'PLC-B', 'machining-01': 'PLC-C' };

const items: Record<string, unknown>[] = [];
for (let t = start; t <= end; t += STEP) {
  for (const id of Object.keys(plans)) {
    const status = statusAt(id, t);
    // 安全扉は、段取り中と、異常で止まってから 3 分後以降（復旧作業）に開く
    const door = status === 'SETUP' || (status === 'ALARM' && statusAt(id, t - 3 * STEP) === 'ALARM');
    items.push({ equipmentId: id, ts: t, status, door, meta: { fw: fw(id, t), plc: plc[id] } });
  }
}

for (let i = 0; i < items.length; i += 25) {
  await doc.send(new BatchWriteCommand({ RequestItems: { [TABLE]: items.slice(i, i + 25).map((Item) => ({ PutRequest: { Item } })) } }));
  if (i % 2500 === 0) process.stdout.write(`\r${i} / ${items.length}`);
}
console.log(`\r${items.length} items -> ${TABLE} (${new Date(start).toISOString()} - ${new Date(end).toISOString()}), fw update: ${new Date(fwUpdate).toISOString()}`);
