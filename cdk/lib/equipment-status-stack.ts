// ---------------------------------------------------------------
// 設備の状態を 1 分ごとに記録するテーブル（Ductus で Grafana に表示する題材）
// オンデマンド課金。cdk destroy でテーブルごと削除する
// ---------------------------------------------------------------
import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import type { Construct } from 'constructs';

export class EquipmentStatusStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);
    // equipmentId = press-01 など、ts = epoch ミリ秒
    // 属性: status（RUN / IDLE / SETUP / ALARM）、door（安全扉が開いているか）、meta（{ fw, plc }）
    new dynamodb.Table(this, 'EquipmentStatus', {
      tableName: 'grafana-state-timeline-ductus-dynamodb-equipment',
      partitionKey: { name: 'equipmentId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'ts', type: dynamodb.AttributeType.NUMBER },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });
  }
}
