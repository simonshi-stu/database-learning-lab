function readOrder(exists) {
  const orderId = 101; // @okRequest
  record("okRequest", "浏览器要读 101 号订单的详情。", {请求: "GET /orders/" + orderId});
  const orders = new Map();
  if (exists) {
    orders.set(orderId, {id: orderId, qty: 1});
  }
  const order = orders.get(orderId); // @okLookup
  record("okLookup", "按订单号查表，看看有没有这笔单。", {查询的订单号: orderId, 查到记录: Boolean(order)});
  if (!order) {
    record("okMissing", "没有查到这笔订单，返回 404 和原因。", {状态码: 404, 正文: "找不到订单"});
    return {status: 404, body: {error: "找不到订单"}}; // @okMissing
  }
  record("okFound", "查到了。200 表示读取成功，正文给出订单详情。", {状态码: 200, 订单号: order.id, 件数: order.qty});
  return {status: 200, body: order}; // @okFound
}

function createOrder(stock) {
  const orders = [];
  const quantity = 1; // @createdRequest
  record("createdRequest", "收到下单请求，要买一件。", {请求: "POST /orders", 件数: quantity, 库存: stock, 订单数: orders.length});
  record("createdCheck", "比较库存和购买件数，判断能不能下单。", {库存: stock, 需要: quantity});
  if (stock < quantity) { // @createdCheck
    record("createdSoldOut", "库存不足，订单没有创建。", {状态码: 409, 原因: "库存不足", 库存: stock, 订单数: orders.length});
    return {status: 409, body: {error: "库存不足"}, stock}; // @createdSoldOut
  }
  stock -= quantity; // @createdDeduct
  record("createdDeduct", "从库存中扣除买走的一件。", {扣除件数: quantity, 库存: stock});
  const order = {id: 101, qty: quantity};
  orders.push(order); // @createdSave
  record("createdSave", "把新订单放进订单表。", {订单号: order.id, 订单数: orders.length, 库存: stock});
  record("createdResult", "订单已创建，返回 201 和新订单。", {状态码: 201, 订单号: order.id, 件数: order.qty, 库存: stock});
  return {status: 201, body: order, stock}; // @createdResult
}

function sameKey(quantity) {
  const stock = 0;
  const orders = new Map();
  orders.set("order-101", {id: 101, qty: 1}); // @conflictSaved
  record("conflictSaved", "第一次下单已扣完库存。取单号下记着原订单。", {请求号: "order-101", 已购件数: 1, 订单号: 101, 库存: stock});
  const request = {request_key: "order-101", qty: quantity}; // @conflictRequest
  record("conflictRequest", "再次收到下单请求，读出请求号和这次的件数。", {请求号: request.request_key, 本次件数: request.qty});
  const previous = orders.get(request.request_key); // @conflictLookup
  record("conflictLookup", "用同一个请求号找到了原来的小票。", {请求号: request.request_key, 原件数: previous.qty, 本次件数: request.qty});
  if (previous.qty !== request.qty) {
    record("conflictMismatch", "同一请求号带来了不同件数，返回冲突，保留原单。", {状态码: 409, 原订单号: previous.id, 原件数: previous.qty, 本次件数: request.qty, 库存: stock});
    return {status: 409, body: {error: "同一请求号的件数不同"}}; // @conflictMismatch
  }
  record("conflictReplay", "件数相同，返回原订单的详情。这个 POST 路由的成功状态仍是 201。", {状态码: 201, 订单号: previous.id, 件数: previous.qty, 库存: stock});
  return {status: 201, body: previous}; // @conflictReplay
}

function outbox(loseFirstReply) {
  const received = new Set();
  let points = 0;
  const sale = {orderId: 101, eventId: "E101", sender: "待发"}; // @outboxSave
  record("outboxSave", "订单和待发任务一起保存。此时积分服务还没处理。", {订单号: sale.orderId, 事件号: sale.eventId, 发件状态: sale.sender, 接收记录: [...received], 积分: points});
  let attempt = 0;
  while (sale.sender === "待发") {
    attempt += 1; // @outboxSend
    record("outboxSend", "发送方把这条待发任务送到积分服务。", {第几次发送: attempt, 事件号: sale.eventId, 发件状态: sale.sender});
    const alreadyReceived = received.has(sale.eventId); // @outboxCheck
    record("outboxCheck", "积分服务先按事件号查接收记录；处理过就跳过加分。", {事件号: sale.eventId, 已处理过: alreadyReceived, 接收记录: [...received], 积分: points});
    if (!alreadyReceived) {
      received.add(sale.eventId);
      points += 10; // @outboxCredit
      record("outboxCredit", "第一次处理这条事件：记下编号，给客户加 10 分。", {发件状态: sale.sender, 接收记录: [...received], 积分: points});
    }
    if (loseFirstReply && attempt === 1) {
      record("outboxLost", "第一次确认丢了，发件状态仍是待发，下一轮用原编号重发。", {事件号: sale.eventId, 发件状态: sale.sender, 接收记录: [...received], 积分: points});
      continue; // @outboxLost
    }
    sale.sender = "已确认"; // @outboxAck
    record("outboxAck", "发送方收到确认，结束这条任务。", {发送次数: attempt, 发件状态: sale.sender, 接收记录: [...received], 积分: points});
  }
  return {sender: sale.sender, received: [...received], points};
}

function tcpOrHttp(retryHttp) {
  const bytesPerRequest = 100;
  const segments = [100];
  if (retryHttp) {
    segments.push(200); // @tcpNew
    record("tcpNew", "同一连接上再发一个完整 HTTP 请求；它的字节从 200 开始。", {两次到达的起始序号: [...segments], 每次字节数: bytesPerRequest});
  } else {
    segments.push(100); // @tcpResend
    record("tcpResend", "同一段字节重传，第二次到达的起始序号仍是 100。", {两次到达的起始序号: [...segments], 每次字节数: bytesPerRequest});
  }
  let nextByte = 100;
  let httpRequests = 0;
  for (const start of segments) {
    record("tcpCheck", "比较本段起始序号和接收方接下来要读的序号。", {本段起始序号: start, 期待序号: nextByte, 应用收到的请求数: httpRequests});
    if (start < nextByte) { // @tcpCheck
      record("tcpDuplicate", "这 100 个字节已交付，重传的副本不再交给应用。", {本段起始序号: start, 期待序号: nextByte, 应用收到的请求数: httpRequests});
      continue; // @tcpDuplicate
    }
    nextByte += bytesPerRequest; // @tcpAdvance
    record("tcpAdvance", "按序接收了 100 个新字节，期待序号向后移动。", {本段起始序号: start, 下个期待序号: nextByte});
    httpRequests += 1; // @tcpDeliver
    record("tcpDeliver", "本例每段新字节恰好装着一个完整请求，应用读到一次。", {本段起始序号: start, 应用收到的请求数: httpRequests});
  }
  record("tcpResult", "统计应用收到的完整请求。订单是否重复创建由下单逻辑决定。", {应用收到的请求数: httpRequests, 下个期待序号: nextByte});
  return httpRequests; // @tcpResult
}

function bplus(low, high) {
  const capacity = 3;
  const left = {keys: [10, 20, 30], next: null}; // @treeLeaf
  record("treeLeaf", "这片叶子最多放三个订单号，现在刚好装满。", {叶子里的订单号: [...left.keys], 容量: capacity});
  left.keys.push(40); // @treeInsert
  record("treeInsert", "插入较大的 40 后仍有序，但一片叶子装不下了。", {叶子里的订单号: [...left.keys], 容量: capacity});
  let root = left;
  if (left.keys.length > capacity) {
    const right = {keys: left.keys.splice(2), next: left.next}; // @treeSplit
    record("treeSplit", "把后两个订单号移到新的右叶。", {左叶: [...left.keys], 右叶: [...right.keys]});
    left.next = right; // @treeLink
    record("treeLink", "左叶记住右叶的位置，这样可以挨着向后读。", {当前叶: [...left.keys], 下一片叶: [...left.next.keys]});
    root = {separator: right.keys[0], left, right}; // @treeRoot
    record("treeRoot", "用右叶最小的订单号做路标。数据仍只有下面四个订单号。", {顶部路标: root.separator, 左叶: [...root.left.keys], 右叶: [...root.right.keys]});
  }

  let leaf = root;
  if (root.separator !== undefined) {
    if (low < root.separator) {
      leaf = root.left; // @treeLeft
      record("treeLeft", "查询起点小于路标，先去左叶。", {查询起点: low, 路标: root.separator, 当前叶: [...leaf.keys]});
    } else {
      leaf = root.right; // @treeRight
      record("treeRight", "起点等于或大于路标，先去右叶；等于 30 也走这里。", {查询起点: low, 路标: root.separator, 当前叶: [...leaf.keys]});
    }
  }
  const found = [];
  while (leaf !== null) {
    for (const key of leaf.keys) {
      record("treeCheck", "按顺序读一个叶子里的订单号，与查询范围比较。", {当前订单号: key, 起点: low, 终点: high, 已找到: [...found]});
      if (key > high) { // @treeCheck
        record("treePast", "已超过终点，后面的号只会更大，可以结束。", {当前订单号: key, 终点: high, 找到的订单号: [...found]});
        return found; // @treePast
      }
      if (key >= low) {
        found.push(key); // @treeMatch
        record("treeMatch", "这个订单号在范围内，加入结果。", {当前订单号: key, 已找到: [...found]});
        if (key === high) {
          record("treeEnd", "已经读到查询终点，结果齐了。", {终点: high, 找到的订单号: [...found]});
          return found; // @treeEnd
        }
      }
    }
    leaf = leaf.next; // @treeNext
    record("treeNext", "这片叶子读完了，沿连接去看下一片叶子。", {下一片叶: leaf ? [...leaf.keys] : [], 已找到: [...found]});
  }
  return found;
}

function twoSum(values, target) {
  const seen = new Map(); // @sumStart
  record("sumStart", "从空表开始，表里只记前面看过的金额和位置。", {金额列表: [...values], 目标金额: target, 已记录个数: seen.size});
  for (let index = 0; index < values.length; index++) {
    const value = values[index];
    const needed = target - value; // @sumNeed
    record("sumNeed", "用目标减去当前金额，算出还差多少。", {当前位置: index, 当前金额: value, 还差: needed});
    const matches = seen.has(needed); // @sumLookup
    record("sumLookup", "在已经看过的金额里查补数。", {要找的金额: needed, 已记金额: [...seen.keys()], 查到: matches});
    if (matches) {
      const answer = [seen.get(needed), index]; // @sumFound
      record("sumFound", "取出补数的位置，和当前位置组成答案。两个位置从 0 开始计。", {两个位置: [...answer], 两项金额: [needed, value], 目标金额: target});
      return answer;
    }
    seen.set(value, index); // @sumRemember
    record("sumRemember", "没查到，把当前金额及其位置记下来，供后面查询。", {新记金额: value, 对应位置: index, 已记金额: [...seen.keys()]});
  }
  record("sumMissing", "所有金额都查过了，没有两个位置能凑出目标。", {目标金额: target, 两个位置: []});
  return []; // @sumMissing
}

function binarySearch(keys, target) {
  let left = 0;
  let right = keys.length - 1; // @binaryStart
  record("binaryStart", "从排好序的整张表开始。左右边界都是下标，边界也要查。", {订单号列表: [...keys], 目标: target, 左边界: left, 右边界: right});
  while (left <= right) {
    const middle = Math.floor((left + right) / 2); // @binaryMiddle
    record("binaryMiddle", "取左右边界的中点，查看那里的订单号。", {左边界: left, 右边界: right, 中点下标: middle, 中点订单号: keys[middle], 目标: target});
    if (keys[middle] === target) {
      record("binaryFound", "中点订单号正好等于目标，返回它的下标。", {订单号: target, 找到的下标: middle});
      return middle; // @binaryFound
    }
    if (keys[middle] < target) {
      left = middle + 1; // @binaryLeft
      record("binaryLeft", "中点太小，排除中点和左半边，左边界移到中点右侧。", {中点下标: middle, 左边界: left, 右边界: right});
    } else {
      right = middle - 1; // @binaryRight
      record("binaryRight", "中点太大，排除中点和右半边，右边界移到中点左侧。", {中点下标: middle, 左边界: left, 右边界: right});
    }
  }
  record("binaryMissing", "左边界越过右边界，没有候选位置了，返回 -1。", {左边界: left, 右边界: right, 目标: target, 返回下标: -1});
  return -1; // @binaryMissing
}

const foundations = {
  ok: {fn: readOrder, inputs: [
    {label: "有这笔单", args: [true]},
    {label: "找不到", args: [false]}
  ]},
  created: {fn: createOrder, inputs: [
    {label: "有货", args: [1]},
    {label: "售罄", args: [0]}
  ]},
  conflict: {fn: sameKey, inputs: [
    {label: "数量不变", args: [1]},
    {label: "数量改了", args: [2]}
  ]},
  outbox: {fn: outbox, inputs: [
    {label: "回复丢失", args: [true]},
    {label: "正常确认", args: [false]}
  ]},
  tcp: {fn: tcpOrHttp, inputs: [
    {label: "TCP 重传", args: [false]},
    {label: "HTTP 重试", args: [true]}
  ]},
  tree: {fn: bplus, inputs: [
    {label: "找 30", args: [30, 30]},
    {label: "查 15 到 35", args: [15, 35]}
  ]},
  twosum: {fn: twoSum, inputs: [
    {label: "一般输入", args: [[2, 7, 11, 15], 9]},
    {label: "重复值", args: [[3, 3], 6]}
  ]},
  binary: {fn: binarySearch, inputs: [
    {label: "找 40", args: [[10, 20, 30, 40, 50], 40]},
    {label: "找 25", args: [[10, 20, 30, 40, 50], 25]}
  ]}
};
