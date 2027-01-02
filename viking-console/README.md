# Viking Call Center+ 控制台

React 前端 + Node.js 中间层 + Python 处理。源数据是 AWS 中国区 S3 桶 `viking-dbx-s3` 里的 14 张 CSV，不再使用 `sample.db`。

## 数据约定

- 源对象位于桶根目录，程序只下载、不改写。
- Python 把 14 张表装入本地 SQLite `data/viking.db`，供 Node.js 查询。
- 规格中的新增字段写入 `<表名>_ML`。
- 结果上传到 `s3://viking-dbx-s3/Demo/<表名>_ML.csv`。
- 控制台通过 `GET /api/console/demo` 直接读取 Demo 目录，汇总新增字段并刷新图形。`?refresh=1` 会重新分析。
- 用户画像模型从 `s3://viking-dbx-s3/Demo/Dim_Lead_ML.csv` 和 `Demo/dim_passenger_ML.csv` 读取画像字段，再按 99% 置信度当场聚类。本地缓存只保存这些 Demo 对象的查询副本。
- 行程、付款、客诉三张表在 S3 上的文件名带双下划线，例如 `kaptiotravel__itinerary__c.csv`。结果文件沿用同一表名。

## 凭证

不要把访问密钥写进仓库。运行前设置：

```bash
export AWS_ACCESS_KEY_ID=...
export AWS_SECRET_ACCESS_KEY=...
export AWS_DEFAULT_REGION=cn-northwest-1
```

## 运行

```bash
cd viking-console
python3 -m pip install duckdb boto3
python3 python/run_pipeline.py
npm install
npm run server
# 另一个终端
npm run client
```

- API: http://127.0.0.1:8787
- 前端: http://127.0.0.1:5173
- Swagger UI: http://127.0.0.1:8787/api-docs
- OpenAPI JSON: http://127.0.0.1:8787/api-docs.json

Swagger 列出控制台真实接口。摘要标明哪些调用会写入本地 SQLite。试调页不改变现有接口行为。
