# grafana-state-timeline-ductus-dynamodb

[English](README.md) | 日本語

DynamoDB に 1 分ごとに記録した設備の状態（稼働・停止・段取り・異常）を、Grafana の State timeline と Table で表示するサンプルです。データの読み出しには OSS の [Ductus（dynamodb-timeseries-api）](https://github.com/furuya02/dynamodb-timeseries-api) を使います。Ductus のコードは変えず、設定ファイル（ductus/datasets.yaml）とダッシュボードだけを用意しています。

| 属性 | 型 | 内容 | 表示 |
|---|---|---|---|
| status | 文字列 | RUN（稼働）/ IDLE（停止・待機）/ SETUP（段取り）/ ALARM（異常） | State timeline |
| door | 真偽値 | 安全扉が開いているか | State timeline |
| meta.fw | 文字列（ネストした属性） | 制御盤のファームウェアのバージョン | Table |
| meta | Map | 制御盤の情報（JSON 文字列で返す） | Table |

設備（キー）は press-01（プレス機）、molding-01（射出成形機）、machining-01（マシニングセンタ）の 3 台です。

## 構成

```
.
├── cdk/                          設備テーブルを作る CDK
├── scripts/seed.ts               ダミーデータ（1 分ごと、既定 2 日分）の投入
├── ductus/datasets.yaml          Ductus の設定
└── grafana/
    ├── dashboards/               ダッシュボード（State timeline / Table / 状態ごとの時間の割合）
    ├── alerting/                 空（Ductus のサンプルのアラートを読み込まないため）
    └── docker-compose.override.yml Ductus の docker-compose.yml に重ねる設定
```

## 必要なもの

- Node.js 22 以上、pnpm 10 以上
- Docker（ローカルの Grafana）
- AWS CLI v2、CDK の bootstrap が済んだ AWS アカウント

## 構築手順

2 つのリポジトリを、同じディレクトリに並べて置きます（docker-compose.override.yml の相対パスがこの配置を前提にしています）。

### 1. テーブルの作成とデータの投入

```bash
git clone https://github.com/furuya02/grafana-state-timeline-ductus-dynamodb.git
cd grafana-state-timeline-ductus-dynamodb
pnpm install
export AWS_REGION=ap-northeast-1
pnpm cdk-deploy
pnpm seed
```

### 2. Ductus のデプロイ

Ductus を取得し、このリポジトリの ductus/datasets.yaml を指定してデプロイします。

```bash
cd ..
git clone --branch v0.1.0 https://github.com/furuya02/dynamodb-timeseries-api.git
cd dynamodb-timeseries-api
pnpm install
pnpm cdk-deploy -c config=$(pwd)/../grafana-state-timeline-ductus-dynamodb/ductus/datasets.yaml -c auth=apiKey
```

Ductus のスタック名は DynamodbTimeseriesApiStack です。同じアカウント・リージョンに、ほかの用途の Ductus がデプロイされていないことを確かめてから実行してください（上書きになります）。

### 3. Grafana の起動

デプロイの出力に表示される GetApiKeyCommand で API キーを取得し、このリポジトリの docker-compose.override.yml を重ねて起動します。

```bash
export TSAPI_API_KEY=$(aws apigateway get-api-key --api-key <API キー ID> --include-value --query value --output text)
pnpm grafana-config
docker compose -f grafana/docker-compose.yml -f ../grafana-state-timeline-ductus-dynamodb/grafana/docker-compose.override.yml up -d
```

デプロイの直後は、API キーが 403 Forbidden になることがあります。1〜2 分待ってから開いてください。

## 動作確認

1. http://localhost:3000/ を開き、「Dashboards」→「dynamodb-timeseries-api」→「Equipment status (Ductus)」を選びます
2. 「稼働状態（status）」と「安全扉（door）」の State timeline に、3 台の設備の状態が色分けで表示されることを確かめます
3. 「制御盤のファームウェア（最新値）」の Table に、meta_fw と meta_json が表示されることを確かめます。molding-01 だけ 1.5.0 です（9:20 に更新した想定）
4. 「状態ごとの時間の割合（表示期間）」に、設備ごとの RUN / IDLE / SETUP / ALARM の割合が表示されることを確かめます
5. 「稼働状態を 30 分ごとに集計した場合」で、短い段取りや異常が表示されなくなることを確かめます（文字列の列は、集計すると区切りの最後の値になるため）

## 片付け

```bash
# Ductus のディレクトリで
docker compose -f grafana/docker-compose.yml -f ../grafana-state-timeline-ductus-dynamodb/grafana/docker-compose.override.yml down
pnpm cdk-destroy -c config=$(pwd)/../grafana-state-timeline-ductus-dynamodb/ductus/datasets.yaml -c auth=apiKey
# このリポジトリのディレクトリで
cd ../grafana-state-timeline-ductus-dynamodb
pnpm cdk-destroy
```

## 費用

DynamoDB（オンデマンド）の書き込み（2 日分で約 8,600 件）と、API Gateway・Lambda・DynamoDB のリクエスト課金、CloudWatch Logs です。数時間の確認であれば、ap-northeast-1 で $0.05 未満の見込みです。

## ライセンス

MIT
