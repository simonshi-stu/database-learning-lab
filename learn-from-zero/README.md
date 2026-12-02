# 后端从零学｜销售与酒店实战

[原学习入口](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/) · [销售下单](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/#sale) · [酒店预订](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/#dates) · [验收与接手记录](PROJECT_STATUS.md)

**先点「运行代码」，不用写第一行代码。** [事务与回滚](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/#transaction)从一份草稿开始；[HTTP 409](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/#conflict)从一张已经买过一件的取单号开始。点「下一步」看箭头和行号，再看右边的数据。选另一个输入会清掉旧回放，重新点运行即可。手机先看当前语句，需要上下文时再展开完整函数。「复制完整示例」会把函数和眼前的调用一起复制，不需要其他文件。

**每课四个标签页。** 「单步运行」是代码；「理解检查」是 3 道多选题，点「核对选择」后每个选项都有一句解释；「面试追问」是 3 个面试官会问的问题，参考回答先收起，先自己想再展开；「原项目对照」用一张表说明教学模型和真实系统差在哪、贴一段固定提交的真实 Python、列出常见误区和可以直接在浏览器里跑的实验。基础课的第四个标签页是「延伸阅读」。时间不够时，读完运行页直接看「理解检查」和「面试追问」即可，不必去翻原项目源码。

**版式。** 页面按 LeetCode 题目页的布局来：顶部 48px 导航条，左侧 260px 课程目录，右侧题目区先放标签栏，再是标题、标签、题面和内容。配色和它一样跟随系统深浅色，导航条右侧的按钮可手动切换，选择记在浏览器里。

**怎样读变化。** 「这一步改变了：库存 1 → 0」说的是该行的写入。「没有改数据」表示这一步只读、计算或返回，没有改正在解释的数据。积分失败时 `return saved;` 只返回原账本，面板会标出 `0（草稿） → 1（已保存）`：这不是又执行了一次补库存。「看完」只表示读到了最后一步，不是做题通过。

沿用原 11 课的地址和完成记录，新增销售扣减、住宿日期、UDP、索引、数组，再加面向后端面试的三组基础课：计算机网络（三次握手、滑动窗口与零窗口、HTTPS）、数据结构（反转链表、括号匹配、哈希表扩容）、操作系统（进程切换、锁与竞态、分页地址翻译、死锁），共 26 课。同浏览器、同站点刷新或回退可恢复该课的场景与步骤；清除站点数据会清除进度。离线使用请保留整个 `learn-from-zero/` 文件夹，再打开 `index.html`。

## 看源码前，先跑两笔业务

| 路线 | 在页面怎么改 | 在真实库里怎么区分结果 |
|---|---|---|
| [新单](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/#sale) | 最后一件仍在 / 已被人买走 | 新单 201；输家 409，无自己的订单、明细或销售流水。 |
| [同键](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/#conflict) | K1 原单 1 件，再买 1 件 → **课程 200**；再买 2 件 → 409 | 原项目的 POST 对成功回放仍回 **201**，原订单号不变；改数量 409。两个版本都不重复扣库存。 |
| [住哪几晚](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/#dates) | 改退房日 | 2 日住到 4 日只占 2、3 日两晚。同日入住退房不构成一晚。 |
| [同房连住](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/#rooms) | 改次晚空房清单 | 两晚各有空房，房号不重合时，仍找不到一间能住全程的房。 |
| [进入写库](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/#nights) | 两晚可住 / 第二晚已被占 / 首晚暂写后出错 | 成功留一条 `BOOKED` 和两晚；提前拒绝留 `REJECTED` 和事件、零新增房晚；中途故障连本次预订和事件也不留。 |

**在线实验台（无需安装）。** [运行积分回滚](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/lab.html#sql-fault)会在浏览器中新建内存数据库，实际执行 SQL。每步显示这次运行的读数；重新运行从初始数据开始。积分、Outbox 和故意跳过选房检查来触发房晚冲突，都是独立教学实验。SQLite 引擎与网页同站提供，不需访问第三方服务。离线使用实验台时须通过本地 HTTP 服务器打开，不能只双击 HTML。

[回放两个顾客抢最后一件](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/lab.html#sale-race)或[回放订房中途故障](https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/lab.html#hotel-fault)，可以逐步看请求、处理和最终查到的账本，也可以自动播放和暂停。回放数据来自固定版本的 Python 原项目及临时测试库。GitHub Pages 提供静态文件，不运行 Python 服务；查看回放不会下单，也不会覆盖原数据库。课程首页的代码阅读器仍执行可复制的 JavaScript 教学函数，不连接 SQL 或业务服务。

[不点按钮，只看回滚动图](evidence/online-sql-rollback.gif)：5 张画面截自浏览器实际运行。订单 101 暂写、库存从 1 变为 0；回滚后再查询，订单消失，库存为 1，没有积分。

### 固定版本的原项目

- **销售** `0659bd591d3b23b05f21e07609acd3dbe8f18c8b`：[OrderCreate](https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/schemas.py#L43-L56) 接收 `request_key`、`items[].product_id`、`items[].quantity` → [order_create](https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/main.py#L132-L134) → [place_order](https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L76-L103)。先对齐商品顺序、比较请求键和摘要；新单先插订单头，再条件扣库存、写明细和流水、汇总金额。[Database.transaction](https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/db.py#L74-L83) 在正常退出时提交、异常时回滚。请求键重复且同内容时重新读取旧单详情，不再扣库存；POST 的成功状态由路由指定为 201。
- **酒店** `7151ff8ca479b2887706ce3f2186611a06454c1b`：[DemoWorkspace.reserve](https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_demo/server.py#L113-L131) 解析请求 → [nights_between](https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/allocation.py#L23-L29) 排除退房日 → [Allocator.allocate](https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/allocation.py#L208-L265) 对每个候选房检查整段日期 → [SQLiteHotel.reserve](https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/sqlite_store.py#L223-L254) 保存决定，仅在接受时写房晚。[TracedHotel._checkpoint](https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_demo/server.py#L55-L62) 在首晚写完后注入故障，[SQLiteHotel.transaction](https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/sqlite_store.py#L89-L105) 整笔回滚。`ROLLED_BACK` 是返回给调用者的结果，不是一行已保存的预订。

## 本机复跑

**代码行怎样和步骤对齐。** 课程函数在真实分支里发出观察记录：语句标签、白话说明、当时的值、该语句写入的旧值/新值。`reader.js` 过滤观察语句并去掉 `// @标签`，用同一份纯文本生成展示、复制和行号映射。运行、前后单步、直接到结果和恢复位置都读取同一个执行序列；没有用预制动画冒充执行。`check-paths.cjs` 去掉观察调用后，让 V8 在带标签的可执行语句上打断点，逐场景核对真正命中的顺序（含循环次数），并检查函数前增加注释后标签与语句仍吻合。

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
node learn-from-zero/check-paths.cjs --pilots
node learn-from-zero/check-paths.cjs
```

**基础课与写码顺序：** HTTP 回复 → TCP 重传 → UDP 数据报；先查索引目录 → B+ 树叶子；数组下标 → 哈希查补数 → 有序数组二分 → 反转链表 → 括号匹配 → 哈希表扩容。网络与操作系统按「握手 → 窗口 → HTTPS」「进程切换 → 竞态 → 分页 → 死锁」读，每课的「面试追问」按后端开发（含华为通软）常问的方向写。读完再下载 [Python starter](编程练习.py)。每题有公开输入与预期输出，还有重复值、未命中、空表、非法件数等本地测试。只写一题时，可在文件目录运行 `py -3 -B -m unittest 编程练习.Cases.test_rooms`；全量运行 `py -3 -B 编程练习.py`。原始 starter 会报 `NotImplementedError`；没有线上判题。

**浏览器验收。** Node 18+、Playwright 和其配套 Chromium。以下为已有工具包的命令；其他环境可在单独的工具目录安装 `playwright` 和对应 Chromium，再设置 `NODE_PATH`。先在一个终端从仓库根启动静态站，再在另一个终端跑脚本：

```powershell
py -3 -B -m http.server 18763 --bind 127.0.0.1
```

```powershell
$env:TEMP=$env:TMP=$env:TMPDIR='E:\Projects\.appdata\temp-opencode'
$env:NODE_PATH='E:\Projects\playwright-kit\node_modules'
$env:PLAYWRIGHT_BROWSERS_PATH='E:\Projects\.appdata\ms-playwright'
node learn-from-zero/check-browser.cjs http://127.0.0.1:18763/learn-from-zero/ --pilots
node learn-from-zero/check-browser.cjs http://127.0.0.1:18763/learn-from-zero/
node learn-from-zero/check-browser.cjs --dark http://127.0.0.1:18763/learn-from-zero/
node learn-from-zero/check-browser.cjs https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/
```

**历史实测（源码路线版）：** 销售 5 个真实路径、酒店 4 个真实路径、旧 SQLite 教学实验均通过。新版标签页的逐课验收及未测项见 [PROJECT_STATUS.md](PROJECT_STATUS.md)。本轮没有修改或部署业务项目。

**实测截图：** [事务回滚](evidence/transaction-rollback.png) · [同键改数量返回 409](evidence/http-409.png) · [390px 单步](evidence/mobile-step.png)。

**本轮实测：** 26 课、62 个输入、460 帧；1280px 和 390px 各在浅色和深色（`--dark`）下用真实剪贴板执行全部调用，核对导航条按钮切换深浅色并在刷新后保持，并逐课核对四个标签页：理解检查的错选/正选/改选重置，面试卡的答案与展开，对照表、真实代码片段与固定提交链接，每张实验卡片在 `lab.html` 的场景与返回链接，4 个下载逐字节一致。未测真实手机、Safari、Firefox、其他系统字体或剪贴板拒绝授权的交互。
