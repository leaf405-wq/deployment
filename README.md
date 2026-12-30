# Viking Call Center+ 控制台

本分支只包含本地 Call Center+ 控制台：React 前端、Node.js API、Python 装库与评分。源数据是 AWS 中国区 S3 桶 `viking-dbx-s3` 的 CSV。本地 SQLite、S3 下载和 CRM 缓存留在本机，不入库。

## 安装

在仓库根目录执行：

```bash
python3 -m pip install -r python/requirements.txt
npm install
```

运行前设置凭证，不要把密钥写进仓库：

```bash
export AWS_ACCESS_KEY_ID=...
export AWS_SECRET_ACCESS_KEY=...
export AWS_DEFAULT_REGION=cn-northwest-1
```

首次使用或需要刷新本地库时：

```bash
python3 python/run_pipeline.py
```

已有本机 `data/viking.db` 时可跳过装库。把该文件放到仓库根目录的 `data/` 下即可。

## 本地运行

API 监听 8787，预览监听 4173：

```bash
npm run server
```

另一个终端：

```bash
npm run build
npm run preview
```

- 控制台: http://127.0.0.1:4173
- API: http://127.0.0.1:8787

开发热更新可用 `npm run client`，地址是 http://127.0.0.1:5173。
