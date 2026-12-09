#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { EquipmentStatusStack } from '../lib/equipment-status-stack';

const app = new cdk.App();
new EquipmentStatusStack(app, 'GrafanaStateTimelineDuctusDynamodbStack', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION ?? 'ap-northeast-1' },
});
