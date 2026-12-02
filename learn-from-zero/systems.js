// 基础课：网络、数据结构、操作系统。面向通用软件开发（后端）面试。
function tcpHandshake(lostFinalAck) {
  const wire = [];
  let clientState = "CLOSED", serverState = "LISTEN", synAckSends = 0;
  record("hsSyn", "客户端还没连接，服务端在监听。连接由客户端主动发起：客户端发出 SYN，带上自己的起始序号 100，进入 SYN_SENT。", {客户端: clientState, 服务端: serverState, 线上报文: wire});
  clientState = "SYN_SENT"; wire.push("SYN seq=100"); // @hsSyn
  record("hsSynRcvd", "服务端收到 SYN，确认「我要的下一个字节是 101」，自己也挑一个起始序号 500。", {客户端: clientState, 服务端: serverState, 线上报文: wire});
  serverState = "SYN_RCVD"; // @hsSynRcvd
  record("hsSynAck", "服务端把确认和自己的 SYN 合在一封信里发出：SYN+ACK。", {客户端: clientState, 服务端: serverState, 线上报文: wire});
  synAckSends += 1; wire.push("SYN+ACK seq=500 ack=101"); // @hsSynAck
  record("hsClientOpen", "客户端收到 SYN+ACK：服务端的序号确认了。客户端进入 ESTABLISHED，并发出最后一个 ACK。", {客户端: clientState, 服务端: serverState, 线上报文: wire});
  clientState = "ESTABLISHED"; wire.push("ACK seq=101 ack=501"); // @hsClientOpen
  if (lostFinalAck) {
    record("hsAckLost", "最后一个 ACK 在路上丢了。服务端还停在 SYN_RCVD，它不知道客户端已经打开了连接。", {客户端: clientState, 服务端: serverState, 线上报文: wire});
    wire.pop(); // @hsAckLost
    record("hsResend", "超时之后，服务端重传 SYN+ACK。", {客户端: clientState, 服务端: serverState, 线上报文: wire});
    synAckSends += 1; wire.push("SYN+ACK seq=500 ack=101"); // @hsResend
    record("hsReack", "客户端发现这是重复的 SYN+ACK，再回一次 ACK。", {客户端: clientState, 服务端: serverState, 线上报文: wire});
    wire.push("ACK seq=101 ack=501"); // @hsReack
  }
  record("hsServerOpen", "服务端终于收到 ACK，进入 ESTABLISHED。两边都确认了对方的起始序号。", {客户端: clientState, 服务端: serverState, 线上报文: wire});
  serverState = "ESTABLISHED"; // @hsServerOpen
  record("hsDone", "连接建立完成，可以开始传数据。", {客户端: clientState, 服务端: serverState, 线上报文: wire});
  return {客户端: clientState, 服务端: serverState, SYNACK发送次数: synAckSends}; // @hsDone
}

function sendWindow(appReads) {
  const total = 6, capacity = 4;
  let next = 1, acked = 0, buffer = 0, window = capacity, blockedRounds = 0, round = 0;
  while (acked < total) {
    record("swWindow", next === 1 ? "发送方有 6 个段要发。接收缓存能放 4 个，所以窗口是 4。已发出未确认的段数不能超过窗口。" : "新一轮开始：还能发几个，由上一轮通告的窗口决定。", {下一个要发的段: next, 已确认: acked, 接收缓存: buffer, 窗口: window});
    round += 1; // @swWindow
    for (; next <= total && next - 1 - acked < window;) {
      record("swSend", "窗口里还有空位，发出下一个段。", {正在发的段: next, 已确认: acked, 窗口: window});
      next += 1; // @swSend
    }
    record("swArrive", "这一轮发出的段全部到达，先放进接收缓存。", {已确认: acked, 接收缓存: buffer, 应用读走: 0});
    buffer += next - 1 - acked; // @swArrive
    record("swAck", "接收方回一个累积确认：前面这些段都收到了。", {已确认: acked, 接收缓存: buffer});
    acked = next - 1; // @swAck
    record("swRead", "应用从缓存里取走数据。读得越慢，缓存越满。", {接收缓存: buffer, 应用这次读走: Math.min(buffer, appReads)});
    buffer -= Math.min(buffer, appReads); // @swRead
    record("swAdvertise", "新的窗口 = 缓存容量 − 当前缓存占用，随 ACK 一起通告给发送方。", {接收缓存: buffer, 窗口: window});
    window = capacity - buffer; // @swAdvertise
    if (window === 0) {
      record("swZero", "窗口变成 0：接收方缓存满了。发送方不能再发新数据，只能定时发探测报文问「窗口开了吗」。", {已确认: acked, 接收缓存: buffer, 窗口: window});
      blockedRounds += 1; // @swZero
      break;
    }
  }
  record("swEnd", acked === total ? "6 个段全部确认，传输结束。" : "发送方停在零窗口，还有段没发。应用不读，发送方就只能等。", {已确认: acked, 接收缓存: buffer, 窗口: window, 零窗口次数: blockedRounds});
  return {已确认: acked, 接收缓存: buffer, 窗口: window, 零窗口次数: blockedRounds}; // @swEnd
}

function fetchOrder(useTls, badCert) {
  const wire = [];
  let sessionKey = null;
  record("tlsTcp", "不管 HTTP 还是 HTTPS，都先建一条 TCP 连接。", {线路: useTls ? "HTTPS" : "HTTP", 会话密钥: sessionKey, 线上内容: wire});
  wire.push("TCP 三次握手"); // @tlsTcp
  if (useTls) {
    record("tlsHello", "客户端先打招呼：列出自己支持的加密套件和一个随机数。", {线路: "HTTPS", 会话密钥: sessionKey, 线上内容: wire});
    wire.push("ClientHello 套件列表、随机数"); // @tlsHello
    record("tlsCert", "服务端回应，并出示证书。证书里有域名、公钥和 CA 的签名。", {线路: "HTTPS", 会话密钥: sessionKey, 线上内容: wire});
    wire.push("ServerHello + 证书"); // @tlsCert
    record("tlsVerify", "客户端用内置的 CA 公钥验证证书签名，再核对域名和有效期。", {线路: "HTTPS", 证书可信: !badCert, 会话密钥: sessionKey, 线上内容: wire});
    const trusted = !badCert; // @tlsVerify
    if (!trusted) {
      record("tlsAbort", "证书验证失败：可能是冒充的网站。浏览器中止握手，不会发送任何数据。", {线路: "HTTPS", 证书可信: trusted, 会话密钥: sessionKey, 线上内容: wire});
      return {ok: false, 原因: "证书不可信", 会话密钥: sessionKey, 线上内容: wire}; // @tlsAbort
    }
    record("tlsKey", "验证通过后做密钥交换：两边各自算出同一个会话密钥，密钥本身从不在网上传输。", {线路: "HTTPS", 证书可信: trusted, 会话密钥: sessionKey, 线上内容: wire});
    sessionKey = "9f3a…（只有两端知道）"; wire.push("密钥交换"); // @tlsKey
  }
  record("tlsRequest", useTls ? "请求用会话密钥加密后再发。路由器、Wi-Fi 上的人只能看到密文。" : "请求直接明文发出：路径上的任何人都能看到 URL 和 Cookie。", {线路: useTls ? "HTTPS" : "HTTP", 会话密钥: sessionKey, 线上内容: wire});
  wire.push(useTls ? "密文 j8Kq2…" : "GET /orders/101 Cookie: session=abc"); // @tlsRequest
  record("tlsDone", useTls ? "服务端用同一个密钥解密、处理，再用密文回复。" : "服务端正常回复。没有加密，也没有身份验证。", {线路: useTls ? "HTTPS" : "HTTP", 会话密钥: sessionKey, 线上内容: wire});
  return {ok: true, 明文在线上可见: !useTls, 会话密钥: sessionKey, 线上内容: wire}; // @tlsDone
}

function reverseList(values) {
  let head = null, tail = null;
  for (const v of values) {
    const n = {v, next: null};
    if (!head) head = n; else tail.next = n;
    tail = n;
  }
  const show = node => { const out = []; for (let p = node; p; p = p.next) out.push(p.v); return out; };
  record("listStart", "用三个指针：上一个（初始为空）、当前（头节点）、下一个（先留空）。", {链表: show(head), 上一个: null, 当前: head?.v ?? null, 下一个: null});
  let prev = null, cur = head, nxt = null; // @listStart
  while (cur) {
    record("listSaveNext", "先把「下一个」记下来，否则等会儿改指针就找不回后面的节点了。", {链表: show(head), 上一个: prev?.v ?? null, 当前: cur.v, 下一个: nxt?.v ?? null});
    nxt = cur.next; // @listSaveNext
    record("listReverse", "把当前节点的 next 指向上一个节点——这一步才是真正的反向。", {链表: show(head), 上一个: prev?.v ?? null, 当前: cur.v, 下一个: nxt?.v ?? null});
    cur.next = prev; // @listReverse
    record("listAdvance", "上一个和当前各往前挪一格，进入下一轮。", {链表: show(head), 上一个: prev?.v ?? null, 当前: cur.v, 下一个: nxt?.v ?? null});
    prev = cur; cur = nxt; // @listAdvance
  }
  record("listDone", "当前走到空，链表遍历完。上一个停在原尾节点，它就是新的头。", {新链表: show(prev), 当前: cur});
  return show(prev); // @listDone
}

function matchBrackets(text) {
  const pairs = {")": "(", "]": "[", "}": "{"};
  const stack = [];
  for (let i = 0; i < text.length; i++) {
    record("brRead", i === 0 ? "用一个栈：遇到左括号压进去，遇到右括号弹出栈顶看能否配对。先读第一个字符。" : "依次读每一个字符。", {字符: text[i], 位置: i, 栈: stack});
    const ch = text[i]; // @brRead
    if ("([{".includes(ch)) {
      record("brPush", "左括号：先压进栈，等后面出现与它配对的右括号。", {字符: ch, 位置: i, 栈: stack});
      stack.push([ch, i]); // @brPush
    } else {
      record("brPop", "右括号：弹出栈顶，看它是不是配对的左括号。", {字符: ch, 位置: i, 栈: stack});
      const top = stack.pop(); // @brPop
      if (!top || top[0] !== pairs[ch]) {
        record("brMismatch", stack.length === 0 && !top ? "栈是空的：这个右括号前面没有任何左括号。" : "栈顶的左括号和当前右括号不是一对。", {字符: ch, 位置: i, 栈: stack});
        return {ok: false, 位置: i, 原因: "括号不匹配"}; // @brMismatch
      }
    }
  }
  record("brEnd", stack.length ? "读完了，栈里还有左括号没等到配对。" : "读完了，栈是空的：全部配对。", {栈: stack});
  const result = stack.length ? {ok: false, 位置: stack[0][1], 原因: "左括号多了"} : {ok: true, 位置: text.length, 原因: "全部配对"}; // @brEnd
  record("brReturn", result.ok ? "返回：合法。" : "返回：不合法，并指出第一个没配上的位置。", {合法: result.ok, 出错位置: result.ok ? null : result.位置, 原因: result.原因});
  return result; // @brReturn
}

function hashInsert(keys, rehash) {
  let capacity = 4, size = 0, resizes = 0;
  let buckets = Array.from({length: capacity}, () => []);
  const show = b => b.map(x => x.length ? x.join(",") : "-");
  for (const key of keys) {
    record("hIndex", size === 0 ? "哈希表是一组桶。把键对桶数取余，决定它进哪个桶。" : "用「键 % 桶数」算出这个键该去哪个桶。", {键: key, 容量: capacity, 桶下标: null, 各桶: show(buckets), 元素数: size});
    const bucket = key % capacity; // @hIndex
    record("hInsert", buckets[bucket].length ? "这个桶里已经有元素了：哈希冲突。新键挂到同一条链的末尾。" : "桶是空的，直接放进去。", {键: key, 容量: capacity, 桶下标: bucket, 各桶: show(buckets), 元素数: size});
    buckets[bucket].push(key); size += 1; // @hInsert
    if (size / capacity > 0.75) {
      if (!rehash) {
        record("hNoResize", "装载因子超过 0.75，但这次不扩容：链会越来越长，查找退化成遍历链表。", {键: key, 容量: capacity, 桶下标: bucket, 各桶: show(buckets), 元素数: size});
        continue; // @hNoResize
      }
      record("hResize", "装载因子超过 0.75，桶数翻倍。", {键: key, 容量: capacity, 桶下标: bucket, 各桶: show(buckets), 元素数: size});
      capacity *= 2; // @hResize
      const moved = buckets.flat();
      buckets = Array.from({length: capacity}, () => []);
      for (const k of moved) {
        record("hMove", "桶数变了，每个键都要重新取余，搬到新的桶里。", {搬动的键: k, 容量: capacity, 新桶下标: k % capacity, 各桶: show(buckets), 元素数: size});
        buckets[k % capacity].push(k); // @hMove
      }
      record("hResized", "扩容完成，元素分散到更多桶里。", {键: key, 容量: capacity, 各桶: show(buckets), 元素数: size});
      resizes += 1; // @hResized
    }
  }
  record("hEnd", "插入完成。看最长的一条链有多长，它决定最坏情况的查找代价。", {容量: capacity, 各桶: show(buckets), 元素数: size, 最长链: Math.max(...buckets.map(b => b.length))});
  return {容量: capacity, 元素数: size, 各桶长度: buckets.map(b => b.length), 扩容次数: resizes}; // @hEnd
}

function schedule(blockA) {
  const queue = ["A", "B"];
  const left = {A: 3, B: 2};
  const show = () => Object.entries(left).map(([k, v]) => k + ":" + v);
  let running = null, prev = null, switches = 0, blocked = null, finished = 0;
  while (queue.length || blocked) {
    record("schedDispatch", prev === null ? "就绪队列里排着 A（还要 3 个时间片）和 B（还要 2 个）。调度器取出队首任务，把它的上下文装进 CPU。" : "调度器取出队首任务运行。", {就绪队列: queue, 正在运行: running, 剩余: show(), 切换次数: switches, 阻塞中: blocked});
    running = queue.shift(); // @schedDispatch
    switches += prev !== null && prev !== running ? 1 : 0; // @schedSwitch
    record("schedSwitch", switches ? "换了任务：要保存旧任务的上下文、恢复新任务的上下文，这就是一次上下文切换。" : "第一次调度，没有旧任务要保存。", {就绪队列: queue, 正在运行: running, 剩余: show(), 切换次数: switches, 阻塞中: blocked});
    let slice = 2;
    while (slice > 0 && left[running] > 0) {
      record("schedTick", "任务在 CPU 上跑一个时间片。", {正在运行: running, 剩余: show(), 本片剩余: slice, 切换次数: switches, 阻塞中: blocked});
      left[running] -= 1; slice -= 1; // @schedTick
      if (blockA && running === "A" && left.A === 2) {
        record("schedBlock", "A 发起读盘，进入阻塞态并让出 CPU。阻塞的任务不在就绪队列里，CPU 不会空等。", {正在运行: running, 剩余: show(), 本片剩余: slice, 切换次数: switches, 阻塞中: blocked});
        blocked = running; slice = 0; // @schedBlock
      }
    }
    if (blocked === running) {
      record("schedIoDone", "磁盘读完了，A 从阻塞态回到就绪队列末尾；排在它前面的 B 先运行。", {就绪队列: queue, 正在运行: running, 剩余: show(), 切换次数: switches, 阻塞中: blocked});
      queue.push(running); blocked = null; // @schedIoDone
    } else if (left[running] > 0) {
      record("schedPreempt", "时间片用完，任务没跑完，被打断回到队尾。", {就绪队列: queue, 正在运行: running, 剩余: show(), 切换次数: switches, 阻塞中: blocked});
      queue.push(running); // @schedPreempt
    } else {
      record("schedFinish", "任务跑完了，退出，释放资源。", {就绪队列: queue, 正在运行: running, 剩余: show(), 切换次数: switches, 阻塞中: blocked});
      finished += 1; // @schedFinish
    }
    prev = running;
  }
  record("schedEnd", "所有任务完成。", {就绪队列: queue, 剩余: show(), 切换次数: switches});
  return {切换次数: switches, 剩余: show()}; // @schedEnd
}

function deposit(useLock) {
  let balance = 100, held = false, waiting = false, read1 = null, read2 = null;
  if (useLock) {
    record("lkLock1", "账户有 100 元，两个线程各存 50，正确结果应该是 200。线程 1 进入临界区前先拿锁，锁从空闲变成被它占用。", {余额: balance, 锁: held ? "被占" : "空闲", 等待中: waiting});
    held = true; // @lkLock1
    record("lkRead1", "线程 1 读出余额 100，准备加 50。", {余额: balance, 线程1读到: read1, 线程2读到: read2, 锁: held ? "被占" : "空闲", 等待中: waiting});
    read1 = balance; // @lkRead1
    record("lkWait", "线程 2 也想读余额，但锁被占着，只能进等待队列。", {余额: balance, 线程1读到: read1, 线程2读到: read2, 锁: held ? "被占" : "空闲", 等待中: waiting});
    waiting = true; // @lkWait
    record("lkWrite1", "线程 1 把 100 + 50 写回余额。", {余额: balance, 线程1读到: read1, 线程2读到: read2, 锁: held ? "被占" : "空闲", 等待中: waiting});
    balance = read1 + 50; // @lkWrite1
    record("lkUnlock", "线程 1 离开临界区并释放锁，线程 2 被唤醒。", {余额: balance, 线程1读到: read1, 线程2读到: read2, 锁: held ? "被占" : "空闲", 等待中: waiting});
    held = false; waiting = false; // @lkUnlock
    record("lkLock2", "线程 2 拿到锁。", {余额: balance, 线程1读到: read1, 线程2读到: read2, 锁: held ? "被占" : "空闲", 等待中: waiting});
    held = true; // @lkLock2
    record("lkRead2", "线程 2 现在才读余额，读到的是 150。", {余额: balance, 线程1读到: read1, 线程2读到: read2, 锁: held ? "被占" : "空闲", 等待中: waiting});
    read2 = balance; // @lkRead2
    record("lkWrite2", "线程 2 把 150 + 50 写回余额。", {余额: balance, 线程1读到: read1, 线程2读到: read2, 锁: held ? "被占" : "空闲", 等待中: waiting});
    balance = read2 + 50; // @lkWrite2
    record("lkUnlock2", "线程 2 释放锁。", {余额: balance, 线程1读到: read1, 线程2读到: read2, 锁: held ? "被占" : "空闲", 等待中: waiting});
    held = false; // @lkUnlock2
  } else {
    record("lkRead1Free", "账户有 100 元，两个线程各存 50，正确结果应该是 200。没有锁，线程 1 读出余额 100，准备加 50。", {余额: balance, 线程1读到: read1, 线程2读到: read2, 锁: "没有", 等待中: waiting});
    read1 = balance; // @lkRead1Free
    record("lkRead2Free", "线程 1 还没写回，线程 2 就插进来读——它读到的也是 100。", {余额: balance, 线程1读到: read1, 线程2读到: read2, 锁: "没有", 等待中: waiting});
    read2 = balance; // @lkRead2Free
    record("lkWrite1Free", "线程 1 写回 150。", {余额: balance, 线程1读到: read1, 线程2读到: read2, 锁: "没有", 等待中: waiting});
    balance = read1 + 50; // @lkWrite1Free
    record("lkWrite2Free", "线程 2 用自己读到的 100 + 50 写回，把线程 1 的结果覆盖了：一次存款凭空消失。", {余额: balance, 线程1读到: read1, 线程2读到: read2, 锁: "没有", 等待中: waiting});
    balance = read2 + 50; // @lkWrite2Free
  }
  record("lkEnd", balance === 200 ? "两次存款都在。" : "结果少了 50：这就是竞态条件导致的「丢失更新」。", {余额: balance, 应得: 200});
  return {余额: balance, 丢失: 200 - balance}; // @lkEnd
}

function translate(virtual, resident) {
  const pageSize = 4096;
  const frames = [7, 2, 0, 5];
  const inMemory = [true, true, true, resident];
  let faults = 0;
  record("pgPage", "进程拿到的是虚拟地址。先按页大小拆成页号：虚拟地址 ÷ 页大小，商是页号。", {虚拟地址: virtual, 页大小: pageSize, 页号: null, 页内偏移: null, 缺页次数: faults});
  const page = Math.floor(virtual / pageSize); // @pgPage
  record("pgOffset", "余数是页内偏移。", {虚拟地址: virtual, 页大小: pageSize, 页号: page, 页内偏移: null, 缺页次数: faults});
  const offset = virtual % pageSize; // @pgOffset
  record("pgLookup", "用页号查页表，看有效位：这一页在不在内存。", {页号: page, 页内偏移: offset, 有效位: inMemory[page] ? 1 : 0, 页框: frames[page], 缺页次数: faults});
  let frame = frames[page]; // @pgLookup
  if (!inMemory[page]) {
    record("pgFault", "有效位是 0：这一页不在内存。CPU 触发缺页中断，陷入内核处理。", {页号: page, 有效位: 0, 页框: null, 缺页次数: faults});
    faults += 1; // @pgFault
    record("pgLoad", "内核从磁盘读入这一页，放进空闲页框 9，再把页表项指向它并置有效位。", {页号: page, 有效位: 0, 页框: 9, 缺页次数: faults});
    frames[page] = 9; inMemory[page] = true; // @pgLoad
    record("pgResume", "中断处理完，CPU 重新执行刚才那条访存指令。这次页表命中。", {页号: page, 有效位: 1, 页框: 9, 缺页次数: faults});
    frame = frames[page]; // @pgResume
  }
  record("pgPhysical", "物理地址 = 页框号 × 页大小 + 页内偏移。", {页框: frame, 页内偏移: offset, 物理地址: null, 缺页次数: faults});
  const physical = frame * pageSize + offset; // @pgPhysical
  record("pgReturn", "地址翻译完成，CPU 用物理地址访问内存。", {页框: frame, 页内偏移: offset, 物理地址: physical, 缺页次数: faults});
  return {物理地址: physical, 缺页次数: faults}; // @pgReturn
}

function takeLocks(orderly) {
  let lockA = null, lockB = null, t1Waiting = null, t2Waiting = null;
  const show = l => l ?? "空闲";
  record("dlT1A", "两个线程转账时都要同时拿到锁 A 和锁 B。线程 1 先动手，拿到锁 A。", {锁A: show(lockA), 锁B: show(lockB), 线程1在等: t1Waiting, 线程2在等: t2Waiting});
  lockA = "线程1"; // @dlT1A
  if (orderly) {
    record("dlT2WaitsA", "线程 2 也先要 A。A 被占着，线程 2 阻塞——但它手里没有任何锁。", {锁A: show(lockA), 锁B: show(lockB), 线程1在等: t1Waiting, 线程2在等: t2Waiting});
    t2Waiting = "A"; // @dlT2WaitsA
    record("dlT1B", "线程 1 接着拿 B，两把锁都到手。", {锁A: show(lockA), 锁B: show(lockB), 线程1在等: t1Waiting, 线程2在等: t2Waiting});
    lockB = "线程1"; // @dlT1B
    record("dlT1Release", "线程 1 做完转账，释放两把锁。线程 2 被唤醒。", {锁A: show(lockA), 锁B: show(lockB), 线程1在等: t1Waiting, 线程2在等: t2Waiting});
    lockA = null; lockB = null; t2Waiting = null; // @dlT1Release
    record("dlT2Gets", "线程 2 拿到 A，再拿到 B，顺利完成。", {锁A: show(lockA), 锁B: show(lockB), 线程1在等: t1Waiting, 线程2在等: t2Waiting});
    lockA = "线程2"; lockB = "线程2"; // @dlT2Gets
    record("dlFinish", "没有环路：等待的线程不占着别人要的锁，所以不会死锁。", {锁A: show(lockA), 锁B: show(lockB), 线程1在等: t1Waiting, 线程2在等: t2Waiting});
    return {死锁: false}; // @dlFinish
  }
  record("dlT2B", "线程 2 先拿锁 B。", {锁A: show(lockA), 锁B: show(lockB), 线程1在等: t1Waiting, 线程2在等: t2Waiting});
  lockB = "线程2"; // @dlT2B
  record("dlT1WaitB", "线程 1 再要 B。B 在线程 2 手里，线程 1 阻塞，但它还拿着 A。", {锁A: show(lockA), 锁B: show(lockB), 线程1在等: t1Waiting, 线程2在等: t2Waiting});
  t1Waiting = "B"; // @dlT1WaitB
  record("dlT2WaitA", "线程 2 再要 A。A 在线程 1 手里，线程 2 也阻塞。", {锁A: show(lockA), 锁B: show(lockB), 线程1在等: t1Waiting, 线程2在等: t2Waiting});
  t2Waiting = "A"; // @dlT2WaitA
  record("dlCycle","两个线程各拿一把锁，又都在等对方手里的那把：形成环路，谁也动不了。", {锁A: show(lockA), 锁B: show(lockB), 线程1在等: t1Waiting, 线程2在等: t2Waiting});
  return {死锁: true}; // @dlCycle
}

const systems = {
  handshake: {fn: tcpHandshake, inputs: [
    {label: "第三个 ACK 丢失", args: [true]}, {label: "顺利建立", args: [false]}]},
  window: {fn: sendWindow, inputs: [
    {label: "应用读得慢", args: [0]}, {label: "应用每次读 1 个", args: [1]}, {label: "应用每次读 2 个", args: [2]}]},
  https: {fn: fetchOrder, inputs: [
    {label: "HTTP 明文", args: [false, false]}, {label: "HTTPS", args: [true, false]}, {label: "HTTPS，证书是假的", args: [true, true]}]},
  list: {fn: reverseList, inputs: [
    {label: "三个节点", args: [[1, 2, 3]]}, {label: "一个节点", args: [[7]]}, {label: "空链表", args: [[]]}]},
  stack: {fn: matchBrackets, inputs: [
    {label: "([{}])", args: ["([{}])"]}, {label: "([)]", args: ["([)]"]}, {label: "(()", args: ["(()"]}]},
  hash: {fn: hashInsert, inputs: [
    {label: "全部冲突，不扩容", args: [[1, 5, 9, 13], false]}, {label: "全部冲突，允许扩容", args: [[1, 5, 9, 13], true]}, {label: "分散的键", args: [[1, 2, 3, 4], true]}]},
  process: {fn: schedule, inputs: [
    {label: "时间片轮转", args: [false]}, {label: "A 中途读盘阻塞", args: [true]}]},
  lock: {fn: deposit, inputs: [
    {label: "不加锁", args: [false]}, {label: "加互斥锁", args: [true]}]},
  paging: {fn: translate, inputs: [
    {label: "页在内存", args: [12500, true]}, {label: "缺页", args: [12500, false]}, {label: "第 2 页开头", args: [4096, true]}]},
  deadlock: {fn: takeLocks, inputs: [
    {label: "各先拿不同的锁", args: [false]}, {label: "按相同顺序拿锁", args: [true]}]}
};

const systemLessons = [
  {
    id: "handshake", group: "网络", title: "TCP 三次握手", tags: ["TCP", "序号", "状态机"], level: "入门",
    question: "最后一个 ACK 丢了，客户端认为连接已经建好，服务端会怎么办？",
    concept: "三次握手让双方都确认两件事：对方收到了自己的消息，以及对方的起始序号。丢了任何一个报文，发送方超时后重传，不会半开。",
    input: "只切换最后一个 ACK 是否丢失。报文内容、起始序号和状态变化都能在面板里看到。",
    boundary: "浏览器模拟 · 用数组表示线上的报文。只走一次握手和一次重传，不模拟 SYN 洪水、RST 和真实定时器。",
    quizzes: [
      {prompt: "握手结束时，哪些说法成立？", options: [
        ["客户端和服务端都是 ESTABLISHED", true, "两边都确认了对方的序号。"],
        ["服务端先进入 ESTABLISHED", false, "服务端要等到第三个 ACK 才能建立。"],
        ["连接由服务端主动发起", false, "服务端被动监听，由客户端发 SYN。"]]},
      {prompt: "服务端为什么要重传 SYN+ACK？", options: [
        ["它没收到第三个 ACK，还停在 SYN_RCVD", true, "超时没确认，就重传。"],
        ["客户端要求它重传", false, "客户端并没有发请求。"],
        ["SYN+ACK 只能发一次，这里只是演示", false, "TCP 对未确认的报文会重传。"]]},
      {prompt: "为什么是三次，不是两次？", options: [
        ["两次时服务端无法确认客户端收到了自己的序号", true, "第三次 ACK 就是确认服务端的起始序号。"],
        ["因为 TCP 规定必须三次，没有原因", false, "这是由「双方都要确认对方」推导出来的。"],
        ["两次会让数据丢失", false, "和丢不丢数据无关，是确认不完整。"]]}
    ],
    interviews: [
      {ask: "为什么握手是三次，两次不行吗？",
        answer: "两次只能让服务端确认客户端的序号，服务端自己发出的序号得不到确认；而且一个迟到的旧 SYN 到达服务端时，两次会让服务端单方面建立连接，白白占资源。第三次 ACK 同时解决这两点。",
        followUp: {ask: "第三次 ACK 能带数据吗？", answer: "可以，TCP 允许在第三个 ACK 里捎带数据，所以不算第四次。"}},
      {ask: "四次挥手为什么需要 TIME_WAIT？",
        answer: "主动关闭方发完最后一个 ACK 后等 2MSL：一是保证最后一个 ACK 对方真收到了（丢了对方会重传 FIN）；二是让这条连接的旧报文在网络里自然消散，不影响同四元组的新连接。"},
      {ask: "服务端出现大量 SYN_RCVD，说明什么？",
        answer: "半连接队列被占满，多半是 SYN 洪水攻击或客户端不复置。常见对策：SYN Cookie、调大半连接队列、缩短重试间隔。"}
    ],
    deep: {
      label: "延伸阅读",
      lead: "课程函数用数组模拟报文；真实协议栈由内核实现，抓包能直接看到这些标志位。",
      extras: [
        ["抓包看握手", "`tcpdump -i any 'tcp[tcpflags] & tcp-syn != 0'` 能看到 SYN 和 SYN+ACK；Wireshark 过滤 `tcp.flags.syn==1`。"],
        ["序号不是从 0 开始", "真实 TCP 的起始序号是随机的，防止旧连接报文被误收，也增加伪造难度。"],
        ["_accept 队列", "握手完成进入全连接队列，应用调用 accept 从队列取连接；队列满了新连接会被丢弃。"]]
    }
  }, {
    id: "window", group: "网络", title: "滑动窗口与流量控制", tags: ["TCP", "接收窗口", "零窗口"], level: "进阶",
    question: "接收方应用读得慢，缓存满了，发送方还能不能继续发？",
    concept: "接收方用窗口通告告诉发送方「我还能收多少」。发送方已发出未确认的数据不能超过这个窗口；窗口为 0 时发送方停发，只发探测报文。",
    input: "只改应用每轮读走几个段。6 个段、缓存容量 4 都不变，比较发送进度和零窗口。",
    boundary: "浏览器模拟 · 每轮把发出的段当作全部到达并一次性累积确认，不考虑丢包和乱序。真实 TCP 的窗口按字节计，本课按段计。",
    quizzes: [
      {prompt: "窗口大小由谁决定？", options: [
        ["接收方按缓存剩余空间通告", true, "这就是流量控制。"],
        ["发送方自己决定", false, "发送方受接收方通告的窗口限制。"],
        ["路由器决定", false, "路由器影响的是拥塞控制，不是这里。"]]},
      {prompt: "应用完全不读时，哪些说法成立？", options: [
        ["前 4 个段能发出并被确认", true, "缓存能放 4 个。"],
        ["窗口降到 0，发送方不能再发第 5 个", true, "缓存满了。"],
        ["发送方会把缓存挤爆", false, "窗口就是防止这件事。"]]},
      {prompt: "窗口为 0 后发送方该做什么？", options: [
        ["定时发探测报文，等窗口重新打开", true, "否则双方互相等，永远卡住。"],
        ["继续发", false, "接收方没地方放。"],
        ["关闭连接", false, "零窗口不是错误。"]]}
    ],
    interviews: [
      {ask: "流量控制和拥塞控制有什么区别？",
        answer: "流量控制保护接收方，由接收窗口 rwnd 决定；拥塞控制保护网络，由拥塞窗口 cwnd 决定。发送窗口取两者较小值。",
        followUp: {ask: "cwnd 是怎么变的？", answer: "慢启动阶段每收到一个 ACK 翻倍，到阈值后进入拥塞避免线性增长；超时就回到慢启动，三个重复 ACK 则快速重传并快速恢复。"}},
      {ask: "什么是累积确认？",
        answer: "ACK 号表示「这个号之前的字节我都收到了」。一个 ACK 可以确认多个报文段，丢了某个 ACK 也没关系，后面的 ACK 会补上。"},
      {ask: "后端服务「上传大文件时卡住」，和网络窗口有关吗？",
        answer: "可能有：如果应用读 socket 太慢，接收缓存满，通告零窗口，对端就停发。排查时看 TCP 栈的接收队列和零窗口探测。"}
    ],
    deep: {
      label: "延伸阅读",
      lead: "课程函数用「段」做单位；真实 TCP 的窗口按字节计，且和拥塞控制叠加。",
      extras: [
        ["查看连接窗口", "Linux 上 `ss -tin` 能看到每条连接的 cwnd、rwnd、RTT 和重传统计。"],
        ["Nagle 算法", "小包先攒一攒再发，减少报文数；但会增加延迟，交互式服务常关闭它。"],
        ["零窗口探测", "发送方发一个探测报文，接收方回复当前窗口；窗口仍为 0 就隔更久再探测。"]]
    }
  }, {
    id: "https", group: "网络", title: "HTTPS 握手与证书", tags: ["TLS", "证书", "对称加密"], level: "进阶",
    question: "输入网址后，浏览器怎么确定对面是真的网站，而不是冒充的？",
    concept: "HTTPS 在 TCP 和 HTTP 之间加一层 TLS：服务端出示由 CA 签名的证书，浏览器验证签名和域名；验证通过后两端协商出会话密钥，之后的数据用对称加密传输。",
    input: "切换 HTTP 明文、正常 HTTPS、证书不可信三种情况。看线路上的内容和会话密钥。",
    boundary: "浏览器模拟 · 把握手压缩成「打招呼、出示证书、验证、交换密钥」四步，真实 TLS 1.3 是 1-RTT，TLS 1.2 是 2-RTT。不模拟具体算法和会话恢复。",
    quizzes: [
      {prompt: "证书不可信时浏览器会怎样？", options: [
        ["中止握手，不发送请求", true, "握手失败，页面打不开。"],
        ["照样发请求，只是不加密", false, "浏览器不会降级到明文。"],
        ["发请求但不带 Cookie", false, "根本不会建立连接。"]]},
      {prompt: "会话密钥是怎样在两端之间一致的？", options: [
        ["通过密钥交换各自算出来，密钥本身不在线路上传输", true, "如 ECDHE。"],
        ["服务端把密钥明文发给客户端", false, "明文传密钥等于没加密。"],
        ["客户端把密钥用服务端公钥加密后发过去", false, "这是 TLS 1.2 的 RSA 方式，而且不是「各自算出」。"]]},
      {prompt: "HTTPS 相比 HTTP 多了什么？", options: [
        ["加密、完整性校验和身份认证", true, "三者缺一不可。"],
        ["只是把端口换成 443", false, "端口是表面差别。"],
        ["让网站更快", false, "TLS 握手反而增加一次往返。"]]}
    ],
    interviews: [
      {ask: "浏览器怎么验证一张证书？",
        answer: "用内置的 CA 根证书逐级验证签名链，再检查证书里的域名是否匹配、是否在有效期内、有没有被吊销。任何一步失败就告警或拒绝。",
        followUp: {ask: "为什么 CA 的私钥泄露影响很大？", answer: "攻击者可以给任何域名签发「合法」证书，所以要尽快把该 CA 加入吊销名单。"}},
      {ask: "TLS 1.3 比 1.2 快在哪？",
        answer: "握手从 2-RTT 降到 1-RTT，把密钥交换提前到 ClientHello；去掉了 RSA 密钥交换等不安全的套件，强制前向保密。"},
      {ask: "后端接口做了 HTTPS 就安全了吗？",
        answer: "不。它只保护传输过程；还要防中间人降级（HSTS）、证书配置错误、以及应用层本身的注入和越权。"}
    ],
    deep: {
      label: "延伸阅读",
      lead: "课程函数只演示信任链的结论；生产环境证书由 Let's Encrypt 或云厂商签发，用 Certbot 自动续期。",
      extras: [
        ["HSTS", "响应头 `Strict-Transport-Security` 让浏览器以后只走 HTTPS，防止降级到明文。"],
        ["前向保密", "用 ECDHE 做密钥交换时，即使服务端私钥将来泄露，历史流量也解不开。"],
        ["查证书", "浏览器地址栏点锁图标能看到证书链、有效期和签发者；`openssl s_client -connect host:443` 在命令行查看。"]]
    }
  }, {
    id: "list", group: "数据结构", title: "反转单链表", tags: ["链表", "指针", "边界"], level: "入门",
    question: "只有一个节点的链表，反转后头节点变了吗？空链表呢？",
    concept: "链表靠每个节点的 next 指针串起来。反转就是依次把每个节点的 next 指向前一个节点，需要三个指针同时记住上一个、当前和下一个。",
    input: "只改链表内容。依次试三个节点、一个节点和空链表，看三个指针怎么走。",
    boundary: "浏览器执行 JS · 节点用对象表示，next 是对象引用。课程函数返回数组便于比较；原链表在反转过程中被原地修改。",
    quizzes: [
      {prompt: "反转过程中为什么要先保存 next？", options: [
        ["否则改了 cur.next 之后就找不到后面的节点", true, "这是最容易丢链的地方。"],
        ["不保存也能反转", false, "链会在这里断掉。"],
        ["为了减少内存", false, "和内存无关。"]]},
      {prompt: "空链表时，哪些说法成立？", options: [
        ["循环一次也不执行", true, "cur 一开始就是 null。"],
        ["返回 null，结果仍是空链表", true, "prev 一直是 null。"],
        ["会报错", false, "边界被 while 条件自然处理了。"]]},
      {prompt: "反转的时间复杂度和空间复杂度是？", options: [
        ["O(n) 时间，O(1) 空间", true, "只用了三个指针。"],
        ["O(n) 时间，O(n) 空间", false, "不需要额外数组。"],
        ["O(n²) 时间", false, "每个节点只访问一次。"]]},
    ],
    interviews: [
      {ask: "递归反转链表怎么写，有什么代价？",
        answer: "先递归到尾节点，让后一节点的 next 指回当前节点、当前节点的 next 置空，层层返回。代码短，但递归深度是链表长度，太长会栈溢出，空间 O(n)。",
        followUp: {ask: "那生产代码选哪个？", answer: "通常用迭代版，O(1) 空间且不受栈深度限制。"}},
      {ask: "怎么用快慢指针找链表中点？",
        answer: "快指针每次走两步，慢指针走一步；快到尾时慢在中点。同理也能判环：有环时两者一定会相遇。"},
      {ask: "链表和数组怎么选？",
        answer: "数组随机访问 O(1)、尾部追加均摊 O(1)，中间插删要搬元素；链表插删 O(1) 但查找 O(n)、缓存不友好。后端业务里数组用得更多，链表常见于 LRU 和队列的底层实现。"}
    ],
    deep: {
      label: "延伸阅读",
      lead: "课程函数返回数组便于比较；真实代码返回新的头节点。链表题面试常考，机试里也常以「反转链表的第 m 到第 n 个」变形出现。",
      extras: [
        ["LRU 缓存", "哈希表 + 双向链表：哈希表定位节点，链表按访问顺序移动，整体 O(1)。"],
        ["数组和链表的缓存差异", "数组连续存放，CPU 一次读入一整块缓存行；链表节点分散，容易缓存未命中。"],
        ["边界测试", "空链表、单节点、两个节点、有环链表，写链表题时先用这几个用例跑一遍。"]]
    }
  }, {
    id: "stack", group: "数据结构", title: "栈与括号匹配", tags: ["栈", "LIFO", "匹配"], level: "入门",
    question: "([)] 的括号数量左右相等，为什么还是不合法？",
    concept: "栈只能从一端进出（后进先出）。遇到左括号压栈，遇到右括号弹出栈顶看是否配对；最后栈必须为空。顺序错了，数量相等也没用。",
    input: "只改输入串。依次试合法嵌套、顺序错、左括号多三种情况。",
    boundary: "浏览器执行 JS · 只处理 ( [ { 三种括号，其他字符不处理。返回出错位置或全部配对。",
    quizzes: [
      {prompt: "读到 ([)] 的 ) 时，哪些说法成立？", options: [
        ["栈顶是 [", true, "刚压进去的是 [。"],
        ["[ 和 ) 不是一对，立刻判定失败", true, "返回出错位置 2（下标从 0 数）。"],
        ["栈空了，所以失败", false, "栈里还有 [。"]]},
      {prompt: "读完全部字符，栈里还剩一个 (，说明什么？", options: [
        ["左括号多，字符串不合法", true, "有 ( 没等到 )。"],
        ["合法，只是没配完", false, "没配完就是不合法。"],
        ["右括号多", false, "右括号多会在读到它时就发现栈空。"]]},
      {prompt: "栈的后进先出特性，下面哪个不是它的应用？", options: [
        ["按到达顺序公平排队", false, "那是队列。"],
        ["函数调用保存局部变量", true, "调用栈就是栈。"],
        ["浏览器的撤销操作", true, "最近操作先撤销。"]]}
    ],
    interviews: [
      {ask: "用两个栈实现一个队列，怎么做？",
        answer: "一个栈只进，一个只出。出队时如果出栈为空，把进栈全部倒进出栈再弹。均摊每个元素 O(1)。",
        followUp: {ask: "为什么均摊 O(1)？", answer: "每个元素最多被倒一次、弹一次，总操作次数 2n。"}},
      {ask: "数组和链表都能实现栈，怎么选？",
        answer: "数组实现尾插尾删均摊 O(1)、缓存友好，是最常见的选择；链表实现没有扩容抖动，但每个节点多一个指针的内存。"},
      {ask: "递归和栈有什么关系？",
        answer: "函数调用本身就靠调用栈，递归深度过大会栈溢出。任何递归都能改成显式栈的迭代，深递归或者遍历深树时应该这么做。"}
    ],
    deep: {
      label: "延伸阅读",
      lead: "课程函数用数组当栈；Python 用 list，Java 用 ArrayDeque（比 Stack 类快）。",
      extras: [
        ["单调栈", "保持栈内元素单调，能在 O(n) 内求「下一个更大元素」，是机试常考套路。"],
        ["括号类变形", "最长合法括号子串、括号分数、带星号的通配匹配，都是在压栈时额外记录位置。"],
        ["函数调用栈", "每次调用压入一个栈帧保存参数、返回地址和局部变量；Python 默认递归深度 1000。"]]
    }
  }, {
    id: "hash", group: "数据结构", title: "哈希冲突与扩容", tags: ["哈希表", "链地址法", "装载因子"], level: "进阶",
    question: "4 个键全部落进同一个桶，哈希表还是 O(1) 吗？",
    concept: "哈希表用「键的哈希值 % 桶数」定位桶。不同键落进同一个桶叫冲突，链地址法把它们串成链。元素数 / 桶数超过阈值就扩容，让链变短。",
    input: "只改键的分布和是否允许扩容。看桶下标怎么算、链有多长、扩容后键怎样重新分布。",
    boundary: "浏览器模拟 · 哈希函数直接用键本身取余，真实实现会把键先做哈希再取模，并把哈希值缓存在节点里。",
    quizzes: [
      {prompt: "键 1、5、9、13 对 4 取余都是 1，这是因为？", options: [
        ["它们相差 4", true, "都是 1 + 4k。"],
        ["哈希函数算错了", false, "取模本身就是这个结果。"],
        ["桶数选小了", false, "换成 8 也会两两冲突。"]]},
      {prompt: "装载因子超过阈值时扩容，目的是？", options: [
        ["让桶变多，链变短，查找回到接近 O(1)", true, "这是扩容的全部意义。"],
        ["给每个键分配更多内存", false, "和单个键无关。"],
        ["让哈希函数更随机", false, "哈希函数没变。"]]},
      {prompt: "扩容后为什么要重新取余？", options: [
        ["桶数变了，键 % 桶数 的结果也会变", true, "1 % 4 = 1，1 % 8 还是 1；但 5 % 8 = 5。"],
        ["因为旧桶要删除", false, "删桶是结果不是原因。"],
        ["不需要重新取余", false, "不重新取余就查不到键。"]]}
    ],
    interviews: [
      {ask: "链地址法和开放寻址有什么区别？",
        answer: "链地址法每个桶挂一条链，冲突多了再变成树；开放寻址冲突时按探测序列找下一个空位，所有元素都在数组里，缓存更友好，但装载因子不能太高。Java HashMap 用前者，Python dict 用后者。",
        followUp: {ask: "Java HashMap 的链什么时候变红黑树？", answer: "链长 ≥ 8 且桶数 ≥ 64 时树化，把最坏查找从 O(n) 降到 O(log n)。"}},
      {ask: "为什么重写 equals 就要重写 hashCode？",
        answer: "哈希表先用 hashCode 定位桶，再用 equals 比较。两个 equals 相等的对象哈希值不同，就永远查不到。"},
      {ask: "哈希表怎么被攻击？",
        answer: "攻击者构造大量哈希值相同的键，让所有键落进一个桶，查找退化成 O(n)，把 CPU 耗尽。对策是用随机种子的哈希函数、限制单键数量。"}
    ],
    deep: {
      label: "延伸阅读",
      lead: "课程函数直接用键取余；真实语言会用搅拌函数把高位信息混进低位，再和容量减一做位与。",
      extras: [
        ["容量取 2 的幂", "Java HashMap 的容量是 2 的幂，所以 hash % capacity 可以用位运算 hash & (capacity - 1) 代替。"],
        ["ConcurrentHashMap", "Java 并发安全的哈希表，JDK 8 用 CAS + 桶级锁，不再锁整张表。"],
        ["Redis 字典", "用链地址法 + 渐进式扩容，扩容时新旧两张表并存，把搬迁分摊到每次访问。"]]
    }
  }, {
    id: "process", group: "操作系统", title: "进程调度与上下文切换", tags: ["调度", "时间片", "上下文"], level: "入门",
    question: "任务 A 在读盘，CPU 会停下来等它吗？",
    concept: "操作系统按时间片轮转：每个任务跑一小段就被换下，寄存器和程序计数器保存下来，下次再恢复。任务等待 I/O 时进入阻塞态，不占 CPU，也不会在就绪队列里排队。",
    input: "只切换 A 是否中途读盘。时间片固定为 2，看就绪队列、剩余时间和切换次数。",
    boundary: "浏览器模拟 · A 和 B 各自需要 3 和 2 个时间片，时间片为 2，读盘立刻完成。真实的调度器有优先级、多核和更多状态。",
    quizzes: [
      {prompt: "时间片用完时，调度器会做什么？", options: [
        ["保存当前任务的上下文，换下一个任务上 CPU", true, "这是一次上下文切换。"],
        ["让当前任务继续跑完", false, "时间片轮转就是抢占。"],
        ["关掉当前任务", false, "只是换下，不是结束。"]]},
      {prompt: "A 读盘阻塞时，哪些说法成立？", options: [
        ["A 不在就绪队列里，CPU 换成 B 继续跑", true, "阻塞态不占 CPU。"],
        ["CPU 空转等 A", false, "I/O 等待不占 CPU。"],
        ["A 的进程被销毁", false, "阻塞不是终止。"]]},
      {prompt: "上下文切换的代价主要来自？", options: [
        ["保存和恢复寄存器、页表切换、缓存失效", true, "切换太多会明显拖慢系统。"],
        ["程序需要重新编译", false, "切换由内核在运行时完成，和编译无关。"],
        ["没有代价", false, "通常微秒级，但频繁切换很可观。"]]}
    ],
    interviews: [
      {ask: "进程和线程有什么区别？",
        answer: "进程是资源分配单位，有独立地址空间；线程是调度单位，同一进程的线程共享地址空间和文件描述符，各自有栈和寄存器。线程切换比进程切换便宜，但要自己处理共享数据的同步。",
        followUp: {ask: "那协程呢？", answer: "协程在用户态切换，由程序自己让出，切换成本比线程低得多，适合 I/O 密集的服务；Go 的 goroutine、Python 的 async/await 都是这类。"}},
      {ask: "进程间通信有哪些方式？",
        answer: "管道、命名管道、消息队列、共享内存（最快，要配信号量）、信号量、socket。后端服务之间最常用 socket 和消息队列。"},
      {ask: "什么是用户态和内核态？",
        answer: "CPU 的两种特权级。系统调用、中断和异常时陷入内核态，由内核代为执行特权操作，再返回用户态。读文件、收发网络数据、申请内存都要经过系统调用。"}
    ],
    deep: {
      label: "延伸阅读",
      lead: "课程函数把调度简化到两个任务；真实 Linux 用 CFS 按权重分配时间，多核上每个核各自调度。",
      extras: [
        ["看调度", "`top` 里的 `ni` 是优先级，`ps -eo pid,stat,ni,comm` 能看到每个进程的状态和 nice 值。"],
        ["CFS", "完全公平调度器用红黑树按「已运行时间」挑下一个任务，没有固定时间片。"],
        ["上下文切换观测", "`vmstat 1` 的 cs 列是每秒切换次数；`perf sched` 能看到每次切换的耗时。"]]
    }
  }, {
    id: "lock", group: "操作系统", title: "竞态条件与互斥锁", tags: ["并发", "竞态", "互斥锁"], level: "进阶",
    question: "两个线程各存 50，最后余额为什么只有 150？",
    concept: "「读—改—写」不是一步完成的。两个线程同时读到同一个旧值，各自加 50 再写回，后写的覆盖先写的，一次更新就丢了。互斥锁保证同一时刻只有一个线程在临界区里。",
    input: "只切换是否加锁。线程执行顺序固定，比较读到的值和最终余额。",
    boundary: "浏览器模拟 · 用单线程顺序演示两种交错，真实线程由操作系统调度，交错方式可能不同。Python 的 GIL 也不能让「余额 += 50」变成原子操作。",
    quizzes: [
      {prompt: "不加锁时，线程 2 读到 100 的原因是？", options: [
        ["线程 1 还没写回，线程 2 就读了", true, "读和写之间被插队了。"],
        ["线程 2 读的是另一个账户", false, "同一个变量。"],
        ["线程 2 读错了", false, "读操作本身没问题，是时序问题。"]]},
      {prompt: "加锁后线程 2 读到 150，说明？", options: [
        ["线程 2 在线程 1 写回并释放锁之后才读", true, "临界区被串行化了。"],
        ["线程 2 先执行了", false, "它被挡在锁外。"],
        ["余额被多加了", false, "最终正好 200。"]]},
      {prompt: "什么是临界区？", options: [
        ["访问共享资源、不能被多个线程同时执行的那段代码", true, "锁就是保护它。"],
        ["程序运行最快的部分", false, "和速度无关。"],
        ["操作系统内核代码", false, "用户程序里也有。"]]}
    ],
    interviews: [
      {ask: "互斥锁和信号量有什么区别？",
        answer: "互斥锁只有 0 和 1 两个状态，谁加锁谁解锁，用于保护临界区；信号量是一个计数器，可以允许 n 个线程同时进入，常用于控制资源数量或线程间通知。",
        followUp: {ask: "那自旋锁呢？", answer: "自旋锁拿不到锁时忙等不睡眠，适合临界区极短的场合；用户态的互斥锁会睡眠让出 CPU。"}},
      {ask: "Python 有 GIL，为什么还会有竞态？",
        answer: "GIL 保证同一时刻只有一个线程执行字节码，但 `balance += 50` 是加载、相加、写回多条字节码，中间可能被切换。多行操作仍然需要加锁。"},
      {ask: "数据库里怎么防止这种丢失更新？",
        answer: "用事务和行锁：`UPDATE ... SET stock = stock - 1 WHERE stock >= 1` 让读改写在一个语句里原子完成，或者用 SELECT ... FOR UPDATE 锁住那一行。本站销售课就是这个思路。"}
    ],
    deep: {
      label: "延伸阅读",
      lead: "课程函数用布尔值表示锁；真实的锁由内核的等待队列实现，拿不到锁的线程会睡眠。",
      extras: [
        ["死锁的四个条件", "互斥、占有并等待、不可剥夺、环路等待——四条同时满足才会死锁，下一课逐条看。"],
        ["可重入锁", "同一个线程可以重复拿同一把锁，计数器记录拿了几次；避免自己锁死自己。"],
        ["乐观锁", "不加锁，更新时带条件 `version = 读到的版本`，失败就重试。数据库和分布式系统里常用。"]]
    }
  }, {
    id: "paging", group: "操作系统", title: "虚拟内存与页表", tags: ["分页", "页表", "缺页"], level: "进阶",
    question: "程序里的地址是 12500，内存条上真有第 12500 号字节吗？",
    concept: "每个进程看到的是虚拟地址。CPU 把它拆成页号和页内偏移，查页表得到页框，再拼成物理地址。页不在内存时触发缺页中断，内核从磁盘换入后重新执行。",
    input: "只改虚拟地址和这一页是否在内存。页大小固定 4KB，看页号、偏移、页框和物理地址。",
    boundary: "浏览器模拟 · 页表只有 4 项且只有一层，真实系统是 4 级页表，并通过 TLB 缓存翻译结果。缺页成本按「一次中断」计，不区分磁盘和换页文件。",
    quizzes: [
      {prompt: "虚拟地址 12500 对 4096 的页大小，哪些说法成立？", options: [
        ["页号是 3", true, "12500 ÷ 4096 = 3 余 212。"],
        ["页内偏移是 212", true, "12500 − 3 × 4096。"],
        ["页内偏移是 12500", false, "偏移一定小于页大小。"]]},
      {prompt: "有效位为 0 时会发生什么？", options: [
        ["CPU 触发缺页中断，内核把这一页读进内存", true, "然后重新执行同一条指令。"],
        ["CPU 直接访问磁盘", false, "CPU 不会直接读磁盘。"],
        ["进程立刻被杀死", false, "只是慢，不是错误。"]]},
      {prompt: "为什么要有虚拟内存？", options: [
        ["每个进程有独立、连续的地址空间，互不干扰", true, "内核负责映射。"],
        ["物理内存可以按页分配，不必连续", true, "物理页框可以分散。"],
        ["让程序运行更快", false, "多一层翻译反而更慢，靠 TLB 弥补。"]]}
    ],
    interviews: [
      {ask: "每次访存都要查页表，太慢怎么办？",
        answer: "用 TLB（页表缓存）缓存最近的翻译结果，命中时不需要访问内存里的页表；多级页表把 4 次访存压到 1 次。",
        followUp: {ask: "进程切换时 TLB 怎么办？", answer: "现代 CPU 的 TLB 项带有地址空间标识（ASID），切换进程时不用整表清空。"}},
      {ask: "什么是页表的多级结构，为什么要分级？",
        answer: "x86-64 用 4 级页表：页目录指向页表，页表再指向页。每级 9 位。分级后，没用的地址范围不需要分配页表页，节省内存。"},
      {ask: "缺页中断和普通中断有什么不同？",
        answer: "缺页是同步的、由指令内部触发的异常，处理完后要重新执行那条指令；普通中断由外设异步触发，返回后执行下一条指令。"}
    ],
    deep: {
      label: "延伸阅读",
      lead: "课程函数只模拟一层的 4 项页表；真实页表由内核维护，用户程序不直接接触。",
      extras: [
        ["查看进程的内存", "`cat /proc/<pid>/maps` 能看到每段虚拟地址范围和对应文件；`pmap` 是同一信息的易读版。"],
        ["大页", "把页从 4KB 调到 2MB 甚至 1GB，减少 TLB 未命中，数据库和 JVM 常开。"],
        ["Copy-on-Write", "fork 后父子共享物理页，谁写谁再复制一页，所以 fork 很快。"]]
    }
  }, {
    id: "deadlock", group: "操作系统", title: "死锁：环路等待", tags: ["死锁", "锁顺序", "环路"], level: "进阶",
    question: "两个线程各拿一把锁，再等对方的，结果是什么？",
    concept: "死锁要同时满足四个条件：互斥、占有并等待、不可剥夺、环路等待。让所有线程按相同顺序拿锁，环路就形成不了，这是最常见的预防方法。",
    input: "只切换两个线程拿锁的顺序。看每把锁在谁手里、谁在等什么。",
    boundary: "浏览器模拟 · 只有两个线程两把锁，用单线程顺序演示。真实死锁可能在运行很久后才偶发，很难复现。",
    quizzes: [
      {prompt: "死锁发生时，哪些说法成立？", options: [
        ["线程 1 拿着 A 等 B，线程 2 拿着 B 等 A", true, "形成环路。"],
        ["两个线程都被阻塞，谁也不能继续", true, "没有外力就会一直等。"],
        ["操作系统会自动选一个线程继续", false, "普通互斥锁不会自动解除。"]]},
      {prompt: "按相同顺序拿锁为什么能预防？", options: [
        ["线程 2 等 A 时手里没有任何锁，不占着线程 1 需要的资源", true, "「占有并等待」不成立。"],
        ["锁变少了", false, "锁还是两把。"],
        ["线程 2 永远拿不到锁", false, "线程 1 释放后它就能拿到。"]]},
      {prompt: "下面哪个不是死锁的必要条件？", options: [
        ["优先级反转", false, "那是另一个问题。"],
        ["占有并等待", true, "拿着资源又去等别的。"],
        ["环路等待", true, "形成首尾相接的等待环。"]]}
    ],
    interviews: [
      {ask: "怎么预防死锁？",
        answer: "破坏四个条件之一：所有线程按同一顺序拿锁（破坏环路等待）；用 tryLock 拿不到就释放已有锁（破坏占有并等待）；给锁加超时（破坏不可剥夺）。",
        followUp: {ask: "数据库里怎么处理死锁？", answer: "InnoDB 会检测等待环路，自动回滚代价小的事务，报 Deadlock 错误，应用需要重试。"}},
      {ask: "死锁和活锁、饥饿的区别？",
        answer: "死锁是互相等待都不动；活锁是都在动但一直让步，谁也拿不到；饥饿是某个线程一直拿不到资源。"},
      {ask: "Java 里怎么排查死锁？",
        answer: "`jstack <pid>` 会在输出末尾直接报告找到的死锁和涉及的线程、锁；也可以用 JMX 的 ThreadMXBean 在运行时检测。"}
    ],
    deep: {
      label: "延伸阅读",
      lead: "课程函数把死锁压缩到两线程两把锁；真实代码里锁经常藏在调用链深处，环路人眼看不出来。",
      extras: [
        ["锁排序", "给每把锁一个全局编号，永远按编号从小到大拿；Python 里常用 contextlib.ExitStack 一次按序获取多把锁。"],
        ["Go 的死锁检测", "Go 运行时能发现所有 goroutine 都阻塞的情形并 panic，但只能覆盖部分场景。"],
        ["资源分配图", "操作系统教材用有向图描述资源和线程：图中有环且每类资源只有一个实例，才是死锁。"]]
    }
  }
];
