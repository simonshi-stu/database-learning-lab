# 后端从零学｜验收与交接

2026-12-02 · 发布目标为原仓库 `gh-pages` 分支的 `learn-from-zero/`。接手时 `git ls-remote` 和 Pages 最近一次成功构建均指向 `288281167ec8dd306751db9c549217da76b6754e`。基线只有单文件页面、README 和两个 Python 下载。保留原入口、11 个旧片段地址与 `learn01-v1` 完成记录；新增逐课场景/步号存储，不迁移或清空旧数据。

## 已执行：真实源码与教学模型

| 检查 | 实际观察 |
|---|---|
| 销售：正常、重放、冲突 | 首次 POST 201，库存 3 → 1；同键同内容第二次 201，订单号和四张表不变；同键改数量 409 `IDEMPOTENCY_CONFLICT`，四表不变。 |
| 销售：最后一件、部分写入 | 两个不同键在应用入口会合后争最后一件，一方 201、一方 409，最终库存 0；两个商品的订单第二项缺货时，第一项的扣减也被撤销。 |
| 酒店：正常与退房边界 | 原项目 Q401 从 12-07 住到 12-09，只有 07、08 两晚的历史明细和当前占用。 |
| 酒店：提前拒绝 | Q401 次晚已占：保存 `REJECTED` 决定和事件，零新增房晚。另一次 F302、F301 各空一晚，没有同一房号覆盖全程，仍拒绝。 |
| 酒店：写到一半故障 | 首晚 `reserve_after_night` → 故障 → `ROLLBACK`；本次决定、房晚、事件均不留，此前客人的占用及辅助用品计数不变。 |
| 旧教学实验 | 订单与积分全成或全撤、直接写重复房晚时触发真实 SQLite 约束、回复丢失后补发仍只有 10 分。均为教学扩展。 |
| 网页函数 | 16 课、36 组输入、186 步；每步标签能定位函数内的行，每份去掉观察语句的函数与带观察的版本返回相同值。另查空数组、无解等边界。 |
| 编程 starter | 未实现时本地 unittest 运行 5 个测试方法，因 `NotImplementedError` 非零退出（预期）；界面不把回放当作解题通过。 |

销售验证使用 FastAPI TestClient（进程内请求），另开只读连接核对 SQLite；酒店直接调用 DemoWorkspace 请求解析和真实 SQLite 写入逻辑，两者均不是生产 HTTP 测试。销售测试依赖输出 Starlette 关于 `httpx` 的弃用提示，不影响上述断言。

**本地页面验收：** Chromium 1280×900 和 390×844 各跑完 16 课、36 个场景、186 步。逐步核对标亮行号、语句、中文说明、表变化和代码框内可见性。两个视口均通过单步前进/后退、改输入清空、刷新、浏览器回退、旧进度续读、不重复计数、多选错答/正答和 4 个脚本下载内容比对。修复了 390px 展开源码说明时长提交号撑宽页面的问题。

**线上复验：** 课程提交 [`2e493c024521625ed10e1cc67612f1b703013898`](https://github.com/simonshi-stu/database-learning-lab/commit/2e493c024521625ed10e1cc67612f1b703013898) 的 [Pages 构建与部署](https://github.com/simonshi-stu/database-learning-lab/actions/runs/46710268376) 成功。在[原课程入口](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/)重新运行浏览器验收，两种视口均通过全部 36 个场景、186 步及恢复/下载检查。另取站点根入口、课程 HTML、播放器、CSS 及两份说明文档，均为 HTTP 200 且响应字节与此次 Git 提交一致。本段是部署验证后的文档补记。

## 复跑

从课程仓库根目录，设置本机 Playwright 模块/浏览器路径和临时目录；完整安装、固定提交和环境变量见 [README 的复跑说明](README.md#本机复跑)。已测 Python 3.10.4、Node 24.18、Playwright 1.63。

```powershell
node learn-from-zero/check-models.cjs
& E:\Projects\commerce-ledger\.venv\Scripts\python.exe -B learn-from-zero/sales_source_lab.py E:\Projects\learn-source-commerce-0659
py -3 -B learn-from-zero/hotel_source_lab.py E:\Projects\learn-source-hotel-7151
py -3 -B learn-from-zero/真实项目实验.py
# Separate terminal, repo root:
py -3 -B -m http.server 18763 --bind 127.0.0.1
# With Playwright available, in another terminal:
node learn-from-zero/check-browser.cjs http://127.0.0.1:18763/learn-from-zero/
node learn-from-zero/check-browser.cjs https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/
```

## 未测与下一阶段

没有测试 iOS Safari、Firefox、真实设备触摸、禁用存储后的持久化、跨设备同步、生产网络与多机数据库。390px 是 Chromium 的窄视口，不是真机。没有部署业务 API，也没有在线判题服务。

后续可在已会读写单和订房之后，加一课真实 SQLite 条件 `UPDATE`、一课房晚复合唯一键，再引入可本地运行的 SQL starter；不要复用提前拒绝来讲写入失败。
