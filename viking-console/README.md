# Viking Call Center+ 控制台

React 前端 + Node.js 中间层 + Python 打分，全部连接 SQLite。

## 数据库路径

程序按下面顺序找库：

1. 环境变量 `VIKING_DB_PATH`
2. `/Users/a1234/Documents/Viking/sample.db`
3. `/Users/a1234/Downloads/sample.db`
4. `viking-console/data/sample.db`

当前云端环境读不到 Mac 路径 `/Users/a1234/Documents/Viking/sample.db`，因此先连仓库里的样例库。把真实库放到上述任一可读路径后，重新跑 Python 打分即可。截图中的真实表名包括 `kaptiotravel__itinerary__c` 和 `sample_data`。

约束：

- 原始 14 张表只读，不会 `ALTER`
- ML 结果写入 `<老表>_ML`
- 新结果表可以新增

## 运行

```bash
cd viking-console
python3 python/prepare_db.py
python3 python/score_ml.py
npm install
npm run server
# 另一个终端
npm run client
```

- API: http://127.0.0.1:8787
- 前端: http://127.0.0.1:5173

Swagger 按后续安排再补。
