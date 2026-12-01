# 后端从零学｜销售与酒店实战

[原学习入口](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/) · [销售下单](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/#sale) · [酒店预订](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/#dates) · [验收与接手记录](PROJECT_STATUS.md)

**先点「运行代码」，不用写第一行代码。** 点「下一步」时，完整函数里只有当前行标黄；说明里的行号与它相同。数字 `1 → 0` 表示该项从上次观察的 1 变成 0。改输入后重新运行，可以看到代码在哪一行走向不同结局。「看完」只表示看到了最后一步，不是做题通过。

沿用原 11 课的地址和完成记录，新增销售扣减、住宿日期、UDP、索引、数组，共 16 课。同浏览器、同站点刷新或回退可恢复该课的场景与步骤；清除站点数据会清除进度。离线使用请保留整个 `learn-from-zero/` 文件夹，再打开 `index.html`。

## 看源码前，先跑两笔业务

| 路线 | 在页面怎么改 | 在真实库里怎么区分结果 |
|---|---|---|
| [新单](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/#sale) | 最后一件仍在 / 已被人买走 | 新单 201；输家 409，无自己的订单、明细或销售流水。 |
| [同键](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/#conflict) | 请求号不换，数量不变 / 改数量 | 相同内容仍是 201，原订单号不变；改数量 409，账本不变。 |
| [住哪几晚](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/#dates) | 改退房日 | 2 日住到 4 日只占 2、3 日两晚。同日入住退房不构成一晚。 |
| [同房连住](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/#rooms) | 改次晚空房清单 | 两晚各有空房，房号不重合时，仍找不到一间能住全程的房。 |
| [进入写库](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/#nights) | 两晚可住 / 第二晚已被占 / 首晚暂写后出错 | 成功留一条 `BOOKED` 和两晚；提前拒绝留 `REJECTED` 和事件、零新增房晚；中途故障连本次预订和事件也不留。 |

**执行边界。** 页面真的执行展示的 JavaScript，但内存对象模拟业务表和回复，不连原项目、不执行 SQL。控制台示例包含本次输入和完整可运行函数。浏览器的抢最后一件场景只回放赢家已提交后的局面；本机销售实验才同时发起两个请求。`真实项目实验.py` 保留了原下载地址；它真实执行 SQLite，但积分、Outbox、直接撞房晚唯一约束都是**独立教学扩展**。

### 固定版本的原项目

- **销售** `0659bd591d3b23b05f21e07609acd3dbe8f18c8b`：[OrderCreate](https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/schemas.py#L43-L56) 接收 `request_key`、`items[].product_id`、`items[].quantity` → [order_create](https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/main.py#L132-L134) → [place_order](https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L76-L103)。先对齐商品顺序、比较请求键和摘要；新单先插订单头，再条件扣库存、写明细和流水、汇总金额。[Database.transaction](https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/db.py#L74-L83) 在正常退出时提交、异常时回滚。请求键重复且同内容时重新读取旧单详情，不再扣库存；POST 的成功状态由路由指定为 201。
- **酒店** `7151ff8ca479b2887706ce3f2186611a06454c1b`：[DemoWorkspace.reserve](https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_demo/server.py#L113-L131) 解析请求 → [nights_between](https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/allocation.py#L23-L29) 排除退房日 → [Allocator.allocate](https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/allocation.py#L208-L265) 对每个候选房检查整段日期 → [SQLiteHotel.reserve](https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/sqlite_store.py#L223-L254) 保存决定，仅在接受时写房晚。[TracedHotel._checkpoint](https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_demo/server.py#L55-L62) 在首晚写完后注入故障，[SQLiteHotel.transaction](https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/sqlite_store.py#L89-L105) 整笔回滚。`ROLLED_BACK` 是返回给调用者的结果，不是一行已保存的预订。

## 本机复跑

以下在课程仓库根目录运行。源码实验需要 Git 和 Python 3.10+，使用只读的原项目检出，另建临时 SQLite，结束后清理。不要在正在开发的业务仓库上切分支。可用以下命令准备两份**新的**检出（路径示例为 PowerShell）。

```powershell
$work = 'E:\Projects'
$sales = "$work\learn-source-commerce-0659"
$hotel = "$work\learn-source-hotel-7151"
# Only for a new checkout:
git clone https://github.com/simonshi-stu/commerce-ledger.git $sales
git -C $sales checkout --detach 0659bd591d3b23b05f21e07609acd3dbe8f18c8b
git clone https://github.com/simonshi-stu/hotel-reservation-lab.git $hotel
git -C $hotel checkout --detach 7151ff8ca479b2887706ce3f2186611a06454c1b
```

```powershell
$env:TEMP=$env:TMP=$env:TMPDIR='E:\Projects\.appdata\temp-opencode'
$env:PYTHONDONTWRITEBYTECODE='1'
$env:PYTHONIOENCODING='utf-8'
# Use a venv with the pinned commerce requirements; on a fresh machine:
# py -3 -m venv E:\Projects\.venv-course-sales
# E:\Projects\.venv-course-sales\Scripts\python -m pip install -r "$sales\requirements.txt"
$python = 'E:\Projects\commerce-ledger\.venv\Scripts\python.exe'  # tested interpreter; use your venv here
& $python -B learn-from-zero/sales_source_lab.py $sales
py -3 -B learn-from-zero/hotel_source_lab.py $hotel
py -3 -B learn-from-zero/真实项目实验.py
node learn-from-zero/check-models.cjs
```

**基础课与写码顺序：** HTTP 回复 → TCP 重传 → UDP 数据报；先查索引目录 → B+ 树叶子；数组下标 → 哈希查补数 → 有序数组二分。读完再下载 [Python starter](编程练习.py)。每题有公开输入与预期输出，还有重复值、未命中、空表、非法件数等本地测试。只写一题时，可在文件目录运行 `py -3 -B -m unittest 编程练习.Cases.test_rooms`；全量运行 `py -3 -B 编程练习.py`。原始 starter 会报 `NotImplementedError`；没有线上判题。

**浏览器验收。** Node 18+、Playwright 和其配套 Chromium。以下为已有工具包的命令；其他环境可在单独的工具目录安装 `playwright` 和对应 Chromium，再设置 `NODE_PATH`。先在一个终端从仓库根启动静态站，再在另一个终端跑脚本：

```powershell
py -3 -B -m http.server 18763 --bind 127.0.0.1
```

```powershell
$env:TEMP=$env:TMP=$env:TMPDIR='E:\Projects\.appdata\temp-opencode'
$env:NODE_PATH='E:\Projects\playwright-kit\node_modules'
$env:PLAYWRIGHT_BROWSERS_PATH='E:\Projects\.appdata\ms-playwright'
node learn-from-zero/check-browser.cjs http://127.0.0.1:18763/learn-from-zero/
node learn-from-zero/check-browser.cjs https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/
```

**实测摘要：** 销售 5 个真实路径、酒店 4 个真实路径、旧 SQLite 教学实验均通过；16 课的 36 组输入产生 186 个回放步骤，去除教学观察代码后返回值一致。1280px 和 390px 本地均逐步验收通过，包括刷新、回退、进度恢复、4 个下载。详情见 [PROJECT_STATUS.md](PROJECT_STATUS.md)。未测真实手机、跨设备同步、生产服务和生产流量。下一阶段：给入门条件扣减与房晚唯一约束配专门的 SQL 阅读练习，继续沿用真实数据库验收。

**线上复验（2026-12-02）：** 课程版本 `2e493c024521625ed10e1cc67612f1b703013898` 已从原 `gh-pages` 部署。[销售课](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/#sale)、[酒店拒绝与回滚课](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/#nights) 和其余课程已在原 Pages 入口通过相同的双视口回归。
