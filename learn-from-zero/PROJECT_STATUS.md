# 后端从零学｜验收与交接

## 当前轮次：修目录重叠，补网络 / 数据结构 / 操作系统 10 课

基线 `1d103ff`。本轮只改 `learn-from-zero/`：新增 `systems.js`；`player.js`、`index.html`、三个 `check-*.cjs` 接入新课；`course.css` 修侧栏；README 与本文件更新。课程 ID、旧课输入与帧、存储键、下载地址、`lab.html` 全部不动，旧进度照常保留。已作为 `47d61f6` 提交并推到 `origin/gh-pages`，Pages 已部署。

- **目录重叠的根因**：`aside details{display:grid}` 以及窄屏的 `display:block` 会让浏览器不再自动隐藏 `<details>` 折叠后的内容，折叠时目录仍占位并压在「已看完」一行上；此外导航条在弹性布局里被压到 36px，让侧栏多出 31px 需要整页滚动。修法：`aside details:not([open]) .side-body{display:none}`，导航条 `flex:0 0 auto` 并固定 48px，`details` 用 grid 行 `auto minmax(0,1fr)`，`nav` 自己滚动。
- **10 节基础课（`systems.js`）**：网络 3 课（`handshake` 三次握手与丢 ACK 重传、`window` 滑动窗口与零窗口、`https` TLS 握手与证书失败），数据结构 3 课（`list` 反转链表、`stack` 括号匹配、`hash` 哈希表扩容），操作系统 4 课（`process` 进程切换、`lock` 竞态与丢失更新、`paging` 分页地址翻译与缺页、`deadlock` 死锁）。面试追问按后端/通软方向写（TIME_WAIT、HTTP/2 与 QUIC、TLS 1.3、LRU、HashMap 树化、GIL、InnoDB 死锁检测、jstack、页替换）。
- **验收脚本**：`check-models.cjs`、`check-paths.cjs` 加 10 课与业务结果断言；`check-browser.cjs` 在两种视口、目录折叠/展开/点击三种状态下断言目录底边不压住进度行，桌面另查导航条 48px、页面不滚动、侧栏不滚动。

**本地实测（2026-12-02）：** `check-models.cjs` 26 课 62 输入 460 步、`check-paths.cjs` 26 课 62 输入 460 帧通过。`check-browser.cjs` 浅色 1280 与 390、`--dark` 1280 与 390 全部通过：62 次真实剪贴板执行 460 帧、156 道理解检查、78 张面试卡。`check-lab.cjs` 两种视口各 18 场景 114 步通过。未测真实手机、Safari、Firefox。

**正式站实测（2026-12-02，`47d61f6`）：** Pages 构建完成后，在 https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/ 上以 `--pilots` 快速重跑：浅色与 `--dark` 各在 1280×900 和 390×844 通过（目录折叠/展开不压进度行、26 课目录链接、旧进度恢复、深浅色切换），`systems.js` 返回 200。线上未重跑 26 课全量与 `lab.html`，以本地实测为准。

## 上一轮：对标 LeetCode 的配色与布局

基线 `38cf34e`。本轮只改 `learn-from-zero/` 的样式与页面骨架：`course.css`、`index.html`、`lab.html`、新增 `theme.js`，`player.js` 只改了一处（窄屏默认收起目录）。课程 ID、输入、帧、存储键、下载地址、`lab.html` 与标签页内容全部不动。本轮改动连同上一轮的标签页内容已作为 `0bb3276` 提交并推到 `origin/gh-pages`，Pages 已部署。

- **布局**：照 LeetCode 题目页——顶部 48px 导航条（橙色标 + 课程名 + 快捷入口 + 深浅色按钮），下方 10px 间距的左右两栏：左侧 260px 课程目录，右侧题目区先放 36px 标签栏，再是课号、标题、标签、题面、核心概念卡和标签内容。窄于 800px 时目录叠到上方且默认收起，页面整体滚动。
- **配色**：浅色和深色两套令牌，深色值取自在已登录 Chrome 里实测的 LeetCode 深色模式（底色 `#1a1a1a` / 面板 `#262626` / 文字 `#f5f5f5`，难度色 绿 `#28c244`、橙 `#ffa116`、蓝 `#1a90ff`、青 `#00b8a3`、黄 `#ffc01e`、红 `#ff375f`）。默认跟随系统，点按钮切换后记在 `learn01-theme`，`<head>` 里的小脚本在首帧前套用，避免闪白。代码区用 LeetCode 的 Menlo/Consolas 与 VS Code 配色。
- **验收脚本**：`check-browser.cjs` 新增 `--dark`，并核对导航条按钮切换深浅色、刷新后保持、`localStorage` 取值。

**本轮验收中修掉的问题：** 390px 下题目区继承了 `main` 的内外边距导致横向溢出 28px；当前行箭头 ➜ 在等宽字体里没有字形，改为单独指定符号字体；窄屏下目录在弹性布局里塌成 0 高度。

**本地实测（2026-12-02）：** `check-browser.cjs` 在 1280×900 和 390×844 各以浅色与 `--dark` 跑完 16 课（四组全部通过）：36 次真实剪贴板执行 218 帧，逐课核对四个标签页、深浅色切换与保持、旧进度/书签/刷新/前进后退恢复、4 个下载逐字节比对。`check-lab.cjs` 两种视口各 18 场景 114 步通过。1280 与 390、浅色与深色的截图逐张看过，均无浏览器报错、无横向溢出。[三张验收截图](evidence/transaction-rollback.png)已按新样式重拍。未测真实手机、Safari、Firefox。

**正式站实测（2026-12-02，`0bb3276`）：** Pages 构建完成后，在 https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/ 上重跑：`check-browser.cjs` 浅色与 `--dark` 各在 1280×900 和 390×844 通过 16 课，`check-lab.cjs` 两种视口各 18 场景 114 步通过，`theme.js` 返回 200。

## 上一轮：标签页课程页、理解检查与面试追问

基线 `38cf34e`（`origin/gh-pages`，Pages 已部署）。本轮只改 `learn-from-zero/`：16 个课程 ID、36 个输入、218 帧、`learn01-v1` / `learn01-reader-v2` 存储键、四个下载地址和 [lab.html](lab.html) 全部保留。

- **页面结构**：每课四个标签页——「单步运行」「理解检查」「面试追问」「原项目对照」（基础课为「延伸阅读」）。原来折叠的「查看纯文本 · 函数和调用」与「原项目对照、在线回放与本机实验」分别拆进运行页底部和第四个标签页，不再要求学生去读原项目源码。
- **理解检查**：每课 3 题，每题 3 个选项。点「核对选择」后逐项给出解释，正确项、错选项、漏选项分别标色；改动任一选择即清空结论。
- **面试追问**：每课 3 题，参考回答默认收起（「先自己想 · 展开参考回答」），多数带一条追问。
- **原项目对照**：对照表（看哪里 / 教学模型 / 真实系统）、一段来自固定提交的真实 Python 片段、常见误区、「继续动手」实验卡片与「下载到本机运行」，源码定位收在页尾。基础课用「延伸阅读」替代对照表，没有伪造的项目代码。
- **样式**：`course.css` 全部重写（字体层级、卡片、徽标、表格、移动端断点），`lab.html` 共用同一份样式。`reader.js` 的语法高亮新增 Python 模式。
- **验收脚本**：`check-browser.cjs` 改为按标签页检查，内容数据直接作为对照标准；每张实验卡片都会在 `lab.html` 真正打开并核对场景与返回链接。

**本轮验收中修掉的问题：** 对照页实验链接漏了 `?from=`，返回课程时会退回默认课；运行页的「在浏览器里看真实结果」曾改成固定指向第一个实验，已恢复为按当前场景跳转；参考回答按钮初始缺少 `aria-expanded` / `aria-controls`；事务课有真实片段却没有「源码定位」；390px 下对照表撑宽页面。

**本地实测（2026-12-02）：** `check-models.cjs` 16 课 36 输入 218 步、`check-paths.cjs` 通过。`check-browser.cjs` 在 1280×900 和 390×844 各跑完 16 课：每课核对四个标签页、3 道理解检查（错选得「还有 N 处不对」、正选得「全部正确 ✓」、改选后清空）、3 张面试卡（问题、答案、追问、展开/收起）、对照表逐格等于内容、代码窗口文本等于片段且链接指向同仓库同一完整提交的文件、误区与延伸条数、每张实验卡片在 `lab.html` 打开到对应场景且能返回本课、4 个下载逐字节比对；36 次真实剪贴板执行 218 帧，旧进度、旧书签、刷新和前进/后退恢复通过。`check-lab.cjs` 两种视口各 18 场景 114 步通过。[三张验收截图](evidence/transaction-rollback.png)已用新样式重拍。未测真实手机、Safari、Firefox。

## 更早：原项目回放与在线实验

基线 `cc16b75233e64dbe4a4ad170879f5767d4aaa284`。新增 [在线实验台](lab.html)、[回滚动图](evidence/online-sql-rollback.gif)，保留阅读器和 Python 下载。网页不部署业务 API。

- 7 个教学场景用同站提供的 `sql.js` 现场执行 SQLite：事务、消息重投、房晚唯一约束。每次新建内存库，读数取自 SQL 查询；[依赖文件](vendor/sqljs/)含许可证和版本来源。
- 7 个销售、4 个酒店原项目场景从固定版本实跑导出。用原有命令运行 `sales_source_lab.py` 或 `hotel_source_lab.py`，在结尾加上 `--export learn-from-zero/replays/sales.js` 或 `--export learn-from-zero/replays/hotel.js` 可更新数据。并发赢家可能随运行变化。
- 本地 Chromium 1280px 和 390px 各验证 18 个场景、114 步。`node learn-from-zero/check-lab.cjs <课程目录网址>` 可检查流程、重跑、自动播放、返回课文及引擎加载失败的处理。390px 为模拟视口；未测真实手机、Safari 和 Firefox。

## 更早：读一行，走一步

从干净工作树核对并抓取远端 `gh-pages`，在 `3d282aba4a6db24436b071014ce2d344e0c7f306` 上新建 `course/step-reader-v3`。`2882811` 是更早的交接基线。本轮只改 `learn-from-zero/`；保留 16 个已有 ID、所有场景、理解检查、下载地址和 `learn01-v1`。

先在 1280px、390px 跑两关的 5 个输入，真实复制函数与调用执行。事务成功结果为 `(订单 1，库存 0，积分 10)`；缺货 `(0,0,0)`；积分失败先看到扣货，再指向回滚的 `return saved`，结果 `(0,1,0)`，未走提交行。K1 原件数 1，再买 1 件取回订单 101（本课 200），改买 2 件为 409；库存在两个分支一直为 0。原项目的 201 约定没有改变。两关通过后，其他已有课程共用同一播放器。

**映射与恢复：** 每条观察记录携带语句标签，不存手写行号。页面先从同一函数提取纯代码，再给实际命中的标签找行；高亮和复制的字符来自同一份文本。每帧保存独立的值快照及明确的写入前后值。无写入不会因为切换查看的对象而被说成写入。刷新用场景、标签及本次循环的出现次数定位；兼容旧版两关的步号。测试包含插入函数前置注释、按实际断点顺序检查未执行分支、键盘单步和仅滚动代码框。

**本地实测：** 1280×900、390×844 各逐步检查全部 16 课、36 个输入、218 帧；每个输入都从真实剪贴板复制到没有课程脚本的新页面执行，结果与播放器一致。两关共 5 个输入、31 帧，核对账本与返回分支。场景切换、前后单步、最终结果、刷新、浏览器前进/回退、旧进度与旧书签恢复通过；4 个下载逐文件比对，多选正误均已点测。V8 断点命中序列与全部帧一一对应。

**编码与显示：** 项目文本严格 UTF-8 解码成功，无替换字符。高亮器用文本节点添加语法颜色，不拼 HTML。浏览器读取到原样的 `<`、`!==`、`"K1"` 和中文注释；实际执行了复制结果。Windows Chromium 报告代码关键字用 Consolas，中文注释回退到 Microsoft YaHei；正文 15px、行高 24.75px，长行在代码框内横向滚动。

验收截图：[事务回滚](evidence/transaction-rollback.png) · [HTTP 409](evidence/http-409.png) · [390px](evidence/mobile-step.png)。可用 `node learn-from-zero/check-browser.cjs http://127.0.0.1:18763/learn-from-zero/ --pilots --screenshots <输出目录>` 重拍。

## 历史轮次：源码路线

首次接手时 `git ls-remote` 和 Pages 最近一次成功构建均指向 `288281167ec8dd306751db9c549217da76b6754e`。基线只有单文件页面、README 和两个 Python 下载。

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
node learn-from-zero/check-paths.cjs --pilots
node learn-from-zero/check-paths.cjs
& E:\Projects\commerce-ledger\.venv\Scripts\python.exe -B learn-from-zero/sales_source_lab.py E:\Projects\learn-source-commerce-0659
py -3 -B learn-from-zero/hotel_source_lab.py E:\Projects\learn-source-hotel-7151
py -3 -B learn-from-zero/真实项目实验.py
# Separate terminal, repo root:
py -3 -B -m http.server 18763 --bind 127.0.0.1
# With Playwright available, in another terminal:
node learn-from-zero/check-browser.cjs http://127.0.0.1:18763/learn-from-zero/
node learn-from-zero/check-browser.cjs --dark http://127.0.0.1:18763/learn-from-zero/
node learn-from-zero/check-browser.cjs https://simonshi-stu.github.io/database-learning-lab/learn-from-zero/
```

## 未测与下一阶段

没有测试 iOS Safari、Firefox、真实设备触摸、禁用存储后的持久化、跨设备同步、生产网络与多机数据库。390px 是 Chromium 的窄视口，不是真机。没有部署业务 API，也没有在线判题服务。

后续可在已会读写单和订房之后，加一课真实 SQLite 条件 `UPDATE`、一课房晚复合唯一键，再引入可本地运行的 SQL starter；不要复用提前拒绝来讲写入失败。
