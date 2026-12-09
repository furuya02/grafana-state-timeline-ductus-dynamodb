# grafana-state-timeline-ductus-dynamodb

English | [日本語](README.ja.md)

A sample that shows equipment status recorded in DynamoDB every minute (running, idle, setup, alarm) in Grafana's State timeline and Table panels. Data is read through the OSS [Ductus (dynamodb-timeseries-api)](https://github.com/furuya02/dynamodb-timeseries-api). The Ductus code is not modified; this repository only provides a configuration file (ductus/datasets.yaml) and a dashboard.

| Attribute | Type | Content | Panel |
|---|---|---|---|
| status | string | RUN / IDLE / SETUP / ALARM | State timeline |
| door | boolean | Whether the safety door is open | State timeline |
| meta.fw | string (nested attribute) | Firmware version of the control panel | Table |
| meta | Map | Control panel information (returned as a JSON string) | Table |

The equipment (keys) are press-01 (press), molding-01 (injection molding machine), and machining-01 (machining center).

## Structure

```
.
├── cdk/                          CDK that creates the equipment table
├── scripts/seed.ts               Loads dummy data (every minute, 2 days by default)
├── ductus/datasets.yaml          Ductus configuration
└── grafana/
    ├── dashboards/               Dashboard (State timeline / Table / share of time per status)
    ├── alerting/                 Empty (so that the Ductus sample alert is not loaded)
    └── docker-compose.override.yml Overlay for the Ductus docker-compose.yml
```

## Requirements

- Node.js 22 or later, pnpm 10 or later
- Docker (local Grafana)
- AWS CLI v2 and an AWS account where CDK bootstrap has been run

## Setup

Place the two repositories side by side in the same directory (the relative paths in docker-compose.override.yml assume this layout).

### 1. Create the table and load data

```bash
git clone https://github.com/furuya02/grafana-state-timeline-ductus-dynamodb.git
cd grafana-state-timeline-ductus-dynamodb
pnpm install
export AWS_REGION=ap-northeast-1
pnpm cdk-deploy
pnpm seed
```

### 2. Deploy Ductus

Clone Ductus and deploy it with ductus/datasets.yaml from this repository.

```bash
cd ..
git clone --branch v0.1.0 https://github.com/furuya02/dynamodb-timeseries-api.git
cd dynamodb-timeseries-api
pnpm install
pnpm cdk-deploy -c config=$(pwd)/../grafana-state-timeline-ductus-dynamodb/ductus/datasets.yaml -c auth=apiKey
```

The Ductus stack name is DynamodbTimeseriesApiStack. Make sure no other Ductus deployment exists in the same account and region before running this (it would be overwritten).

### 3. Start Grafana

Get the API key with the GetApiKeyCommand shown in the deploy output, and start Grafana with docker-compose.override.yml from this repository.

```bash
export TSAPI_API_KEY=$(aws apigateway get-api-key --api-key <API key ID> --include-value --query value --output text)
pnpm grafana-config
docker compose -f grafana/docker-compose.yml -f ../grafana-state-timeline-ductus-dynamodb/grafana/docker-compose.override.yml up -d
```

Right after the deployment, the API key may return 403 Forbidden. Wait 1-2 minutes before opening the dashboard.

## Verification

1. Open http://localhost:3000/ and select "Dashboards" → "dynamodb-timeseries-api" → "Equipment status (Ductus)"
2. Check that the State timeline panels "稼働状態（status）" and "安全扉（door）" show the status of the three machines in different colors
3. Check that the Table "制御盤のファームウェア（最新値）" shows meta_fw and meta_json. Only molding-01 is 1.5.0 (assumed to be updated at 9:20)
4. Check that "状態ごとの時間の割合（表示期間）" shows the share of RUN / IDLE / SETUP / ALARM per machine
5. Check that "稼働状態を 30 分ごとに集計した場合" no longer shows short setups and alarms (when string columns are aggregated, each interval returns its last value)

## Cleanup

```bash
# In the Ductus directory
docker compose -f grafana/docker-compose.yml -f ../grafana-state-timeline-ductus-dynamodb/grafana/docker-compose.override.yml down
pnpm cdk-destroy -c config=$(pwd)/../grafana-state-timeline-ductus-dynamodb/ductus/datasets.yaml -c auth=apiKey
# In this repository
cd ../grafana-state-timeline-ductus-dynamodb
pnpm cdk-destroy
```

## Cost

DynamoDB (on-demand) writes (about 8,600 items for 2 days), request charges for API Gateway, Lambda, and DynamoDB, and CloudWatch Logs. A few hours of testing is expected to cost less than $0.05 in ap-northeast-1.

## License

MIT
