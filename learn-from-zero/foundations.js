function readOrder(exists) {
  // 订单表是请求到来前的状态：有一笔旧单，或是空表。
  const orders = new Map();
  if (exists) {
    orders.set(101, {id: 101, qty: 1});
  }
  const orderId = 101; // @okRequest
  record("okRequest", "浏览器要读 101 号订单的详情。", {请求: "GET /orders/" + orderId});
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
  record("createdDeduct", "从库存中扣除买走的一件。", {扣除件数: quantity, 库存: stock}, {库存: [stock + quantity, stock]});
  const order = {id: 101, qty: quantity};
  orders.push(order); // @createdSave
  record("createdSave", "把新订单放进订单表。", {订单号: order.id, 订单数: orders.length, 库存: stock}, {订单数: [orders.length - 1, orders.length]});
  record("createdResult", "订单已创建，返回 201 和新订单。", {状态码: 201, 订单号: order.id, 件数: order.qty, 库存: stock});
  return {status: 201, body: order, stock}; // @createdResult
}

function sameKey(quantity) {
  // 上次用 K1 买了一件，原单已保存，最后一件货也已扣掉。
  const stock = 0;
  const originalOrder = {id: 101, qty: 1};
  const ordersByKey = new Map();
  ordersByKey.set("K1", originalOrder); // @originalOrder
  record("originalOrder", "从上次下单后的状态开始：K1 对应 101 号订单。", {请求号: "K1", 订单号: originalOrder.id, 原件数: originalOrder.qty, 本次件数: quantity, 库存: stock});

  // 顾客没收到回复，带着同一个请求号再试一次。
  const request = {request_key: "K1", qty: quantity}; // @retryRequest
  record("retryRequest", "重试仍用 K1，件数取自这次输入。", {请求号: request.request_key, 订单号: originalOrder.id, 原件数: originalOrder.qty, 本次件数: request.qty, 库存: stock});
  const previous = ordersByKey.get(request.request_key); // @findOriginalOrder
  record("findOriginalOrder", "按请求号找到了原单，接下来核对件数。", {请求号: request.request_key, 订单号: previous.id, 原件数: previous.qty, 本次件数: request.qty, 库存: stock});

  // 商品固定不变，只要件数不同，就不是上次那笔请求。
  record("compareQuantity", "比较原件数和本次件数；这个判断不查库存。", {请求号: request.request_key, 订单号: previous.id, 原件数: previous.qty, 本次件数: request.qty, 库存: stock});
  if (previous.qty !== request.qty) { // @compareQuantity
    const errorBody = {error: "同一请求号的件数不同"};
    record("returnConflict", "同键改了件数，返回 409。原订单和库存都保持原样。", {请求号: request.request_key, 订单号: previous.id, 原件数: previous.qty, 本次件数: request.qty, 库存: stock, 状态码: 409});
    return {status: 409, body: errorBody}; // @returnConflict
  }

  // 件数相同，直接把查到的订单交还顾客，不再扣货。
  record("returnOriginalOrder", "本课用 200 表示取回原单，回复正文就是查到的 101 号订单。", {请求号: request.request_key, 订单号: previous.id, 原件数: previous.qty, 本次件数: request.qty, 库存: stock, 状态码: 200});
  return {status: 200, body: previous}; // @returnOriginalOrder
}

function outbox(loseFirstReply) {
  const received = new Set();
  let points = 0;
  const sale = {orderId: 101, eventId: "E101", sender: "待发"}; // @outboxSave
  record("outboxSave", "一起记下订单和待发事件，积分还没发放。", {订单号: sale.orderId, 事件号: sale.eventId, 发件状态: sale.sender, 接收记录: [...received], 积分: points}, {订单号: [null, sale.orderId], 事件号: [null, sale.eventId], 发件状态: [null, sale.sender]});
  let attempt = 0;
  while (sale.sender === "待发") {
    attempt += 1; // @outboxSend
    record("outboxSend", "用原事件号发送一次，发送次数加一。", {发送次数: attempt, 事件号: sale.eventId, 发件状态: sale.sender}, {发送次数: [attempt - 1, attempt]});
    const alreadyReceived = received.has(sale.eventId); // @outboxCheck
    record("outboxCheck", "积分服务先按事件号查接收记录；处理过就跳过加分。", {事件号: sale.eventId, 已处理过: alreadyReceived, 接收记录: [...received], 积分: points});
    if (!alreadyReceived) {
      received.add(sale.eventId); // @outboxReceive
      record("outboxReceive", "积分服务第一次见到这个事件号，把它记入接收记录。", {事件号: sale.eventId, 接收记录: [...received], 积分: points}, {接收记录: [[], [...received]]});
      points += 10; // @outboxCredit
      record("outboxCredit", "给客户加 10 分。", {事件号: sale.eventId, 接收记录: [...received], 积分: points}, {积分: [points - 10, points]});
    }
    if (loseFirstReply && attempt === 1) {
      record("outboxLost", "第一次确认丢了，发件状态仍是待发，下一轮用原编号重发。", {事件号: sale.eventId, 发件状态: sale.sender, 接收记录: [...received], 积分: points});
      continue; // @outboxLost
    }
    sale.sender = "已确认"; // @outboxAck
    record("outboxAck", "发送方收到确认，把待发任务标记为已确认。", {发送次数: attempt, 发件状态: sale.sender, 接收记录: [...received], 积分: points}, {发件状态: ["待发", sale.sender]});
  }
  return {sender: sale.sender, received: [...received], points};
}

function tcpOrHttp(retryHttp) {
  const bytesPerRequest = 100;
  const segments = [100];
  if (retryHttp) {
    segments.push(200); // @tcpNew
    record("tcpNew", "同一连接上再发一个完整 HTTP 请求；它的字节从 200 开始。", {到达的起始序号: segments, 每次字节数: bytesPerRequest}, {到达的起始序号: [segments.slice(0, -1), segments]});
  } else {
    segments.push(100); // @tcpResend
    record("tcpResend", "同一段字节重传，第二次到达的起始序号仍是 100。", {到达的起始序号: segments, 每次字节数: bytesPerRequest}, {到达的起始序号: [segments.slice(0, -1), segments]});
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
    record("tcpAdvance", "按序接收了 100 个新字节，期待序号向后移动。", {本段起始序号: start, 期待序号: nextByte}, {期待序号: [nextByte - bytesPerRequest, nextByte]});
    httpRequests += 1; // @tcpDeliver
    record("tcpDeliver", "本例每段新字节恰好装着一个完整请求，应用读到一次。", {本段起始序号: start, 应用收到的请求数: httpRequests}, {应用收到的请求数: [httpRequests - 1, httpRequests]});
  }
  record("tcpResult", "返回应用收到的完整请求数。订单是否重复创建由下单逻辑决定。", {应用收到的请求数: httpRequests, 期待序号: nextByte});
  return httpRequests; // @tcpResult
}

function bplus(low, high) {
  const capacity = 3;
  const left = {keys: [10, 20, 30], next: null}; // @treeLeaf
  record("treeLeaf", "从一片装满的叶子开始：三个订单号已经排好序。", {左叶: left.keys, 容量: capacity});
  left.keys.push(40); // @treeInsert
  record("treeInsert", "插入较大的 40 后仍有序，但一片叶子装不下了。", {左叶: left.keys, 容量: capacity}, {左叶: [left.keys.slice(0, -1), left.keys]});
  let root = left;
  if (left.keys.length > capacity) {
    // splice(2) 从下标 2 起取走订单号，左叶保留前两个。
    const moved = left.keys.splice(2); // @treeSplit
    record("treeSplit", "从左叶取走后两个订单号，准备放进右叶。", {左叶: left.keys, 取出的订单号: moved}, {左叶: [[...left.keys, ...moved], left.keys]});
    const right = {keys: moved, next: left.next}; // @treeNewLeaf
    record("treeNewLeaf", "用取出的订单号建一片右叶。", {左叶: left.keys, 右叶: right.keys}, {右叶: [null, right.keys]});
    left.next = right; // @treeLink
    record("treeLink", "让左叶指向右叶，以后可以沿这条连接向后读。", {左叶: left.keys, 左叶的下一片叶: left.next.keys}, {左叶的下一片叶: [null, left.next.keys]});
    root = {separator: right.keys[0], left, right}; // @treeRoot
    record("treeRoot", "在两片叶子上方建新根，用右叶最小的订单号做路标。", {根节点: "路标 " + root.separator, 左叶: left.keys, 右叶: right.keys}, {根节点: ["左叶", "路标 " + root.separator]});
  }

  let leaf = root;
  if (root.separator !== undefined) {
    if (low < root.separator) {
      leaf = root.left; // @treeLeft
      record("treeLeft", "查询起点小于路标，从根节点移到左叶。", {查询起点: low, 路标: root.separator, 当前节点: leaf.keys}, {当前节点: ["路标 " + root.separator, leaf.keys]});
    } else {
      leaf = root.right; // @treeRight
      record("treeRight", "起点等于或大于路标，从根节点移到右叶。", {查询起点: low, 路标: root.separator, 当前节点: leaf.keys}, {当前节点: ["路标 " + root.separator, leaf.keys]});
    }
  }
  const found = [];
  while (leaf !== null) {
    for (const key of leaf.keys) {
      record("treeCheck", "检查当前订单号是否已经超过查询终点。", {当前订单号: key, 起点: low, 终点: high, 已找到: found});
      if (key > high) { // @treeCheck
        record("treePast", "已超过终点，后面的号只会更大，可以结束。", {当前订单号: key, 终点: high, 已找到: found});
        return found; // @treePast
      }
      if (key >= low) {
        found.push(key); // @treeMatch
        record("treeMatch", "这个订单号在范围内，加入结果。", {当前订单号: key, 已找到: found}, {已找到: [found.slice(0, -1), found]});
        if (key === high) {
          record("treeEnd", "已经读到查询终点，结果齐了。", {终点: high, 已找到: found});
          return found; // @treeEnd
        }
      }
    }
    record("treeNext", leaf.next ? "这片叶子读完了，沿连接移到下一片。" : "这片叶子读完了，没有下一片可读。", {当前节点: leaf.next?.keys ?? null, 已找到: found}, {当前节点: [leaf.keys, leaf.next?.keys ?? null]});
    leaf = leaf.next; // @treeNext
  }
  record("treeResult", "所有可能的叶子都读完了，返回查到的订单号。", {已找到: found});
  return found; // @treeResult
}

function twoSum(values, target) {
  const seen = new Map(); // @sumStart
  record("sumStart", "从空表开始，表里只记前面看过的金额和位置。", {金额列表: [...values], 目标金额: target, 已记录个数: seen.size});
  for (let index = 0; index < values.length; index++) {
    const value = values[index];
    const needed = target - value; // @sumNeed
    record("sumNeed", "用目标减去当前金额，算出还差多少。", {当前位置: index, 当前金额: value, 还差: needed});
    const previousIndex = seen.get(needed); // @sumLookup
    record("sumLookup", "查找所差金额的位置；如果没记过，就查不到。", {要找的金额: needed, 已记金额: [...seen.keys()], 查到的位置: previousIndex ?? null});
    // 位置从 0 开始；只有 undefined 才表示没查到。
    if (previousIndex !== undefined) {
      record("sumFound", "返回查到的位置和当前位置。", {两个位置: [previousIndex, index], 两项金额: [needed, value], 目标金额: target});
      return [previousIndex, index]; // @sumFound
    }
    record("sumRemember", "还没有配对，把当前金额对应的位置记下来。", {当前金额: value, 对应位置: index}, {对应位置: [seen.get(value) ?? null, index]});
    seen.set(value, index); // @sumRemember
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
    record("binaryMiddle", "取左右边界的中点；下标必须是整数，所以向下取整。", {左边界: left, 右边界: right, 中点下标: middle});
    const key = keys[middle]; // @binaryRead
    record("binaryRead", "按中点下标读出订单号，接下来和目标比较。", {中点下标: middle, 中点订单号: key, 目标: target});
    if (key === target) {
      record("binaryFound", "中点订单号正好等于目标，返回它的下标。", {订单号: target, 找到的下标: middle});
      return middle; // @binaryFound
    }
    if (key < target) {
      record("binaryLeft", "中点太小，排除中点和左半边，左边界移到中点右侧。", {中点下标: middle, 左边界: middle + 1, 右边界: right}, {左边界: [left, middle + 1]});
      left = middle + 1; // @binaryLeft
    } else {
      record("binaryRight", "中点太大，排除中点和右半边，右边界移到中点左侧。", {中点下标: middle, 左边界: left, 右边界: middle - 1}, {右边界: [right, middle - 1]});
      right = middle - 1; // @binaryRight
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
