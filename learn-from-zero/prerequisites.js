function receiveUpdates(protocol) {
  const sent = ["A", "B", "C"]; // @sent
  record("sent", "发送方依次发出 A、B、C。每个字母恰好占一个字节。", {协议: protocol, 发送内容: sent.join("")});
  const arrivals = [0, 2]; // @arrivals
  record("arrivals", "只看到 A 和 C 到达。观察到这里就停，B 还没到。", {已到达的位置: arrivals.join("、"), 已到达的字节: arrivals.map(offset => sent[offset]).join("、")});
  if (protocol === "UDP") {
    const datagrams = [];
    for (const offset of arrivals) {
      datagrams.push(sent[offset]); // @datagram
      record("datagram", "把这份数据报追加到应用已收到的清单。中间少了 B，也能交付 C。", {本份数据报: sent[offset], 已交付的数据报: datagrams}, {已交付的数据报: [datagrams.slice(0, -1), datagrams]});
    }
    record("returnDatagrams", "返回应用收到的两份独立数据报。", {已交付的数据报: datagrams});
    return datagrams; // @returnDatagrams
  }

  const pending = new Map();
  let nextByte = 0;
  let stream = "";
  for (const offset of arrivals) {
    pending.set(offset, sent[offset]); // @buffer
    record("buffer", "把刚到的字节放进暂存区的对应位置。应用还没读到它。", {暂存位置: offset, 该位置的字节: pending.get(offset), 期待位置: nextByte}, {该位置的字节: [null, pending.get(offset)]});
    while (pending.has(nextByte)) {
      stream += pending.get(nextByte); // @deliver
      record("deliver", "期待的字节到了，把它接到应用能读的字节流末尾。", {交付的位置: nextByte, 应用可读: stream}, {应用可读: [stream.slice(0, -1), stream]});
      pending.delete(nextByte); // @removeBuffered
      record("removeBuffered", "字节已交付，清掉它在暂存区占的位置。应用仍能读到刚刚交付的内容。", {暂存位置: nextByte, 该位置的字节: null, 应用可读: stream}, {该位置的字节: [sent[nextByte], null]});
      nextByte += 1; // @advance
      record("advance", "把期待位置向后移一个字节。", {期待位置: nextByte, 应用可读: stream}, {期待位置: [nextByte - 1, nextByte]});
    }
  }
  record("gap", "位置 1 的 B 还没到。C 暂存在接收端，应用现在只能读到 A。", {期待位置: nextByte, 暂存的字节: [...pending.values()].join(""), 应用可读: stream});
  return stream; // @gap
}

function findOrder(useIndex) {
  const orders = [
    {id: 205, room: "301"}, {id: 108, room: "202"}, {id: 317, room: "406"}
  ];
  const target = 317; // @query
  record("query", "要从同一张订单表里查出 317 号订单的房号。", {目标订单号: target, 总行数: orders.length, 使用索引: useIndex});
  let rowsRead = 0;
  if (useIndex) {
    const rowById = {205: 0, 108: 1, 317: 2};
    const position = rowById[target]; // @lookup
    record("lookup", "查事先备好的目录：317 对应位置 2。目录只告诉我们去哪里读。", {查找的订单号: target, 表中位置: position, 已读订单行数: rowsRead});
    const order = orders[position]; // @fetch
    record("fetch", "按目录指的位置读一行，从订单里取出房号。", {表中位置: position, 订单号: order.id, 房号: order.room});
    rowsRead += 1; // @countFetch
    record("countFetch", "给这次读取计数。订单表和目录都没有改动。", {订单号: order.id, 房号: order.room, 已读订单行数: rowsRead}, {已读订单行数: [rowsRead - 1, rowsRead]});
    record("returnRoom", "返回找到的房号。通过目录只需读一行订单。", {订单号: order.id, 房号: order.room, 已读订单行数: rowsRead});
    return order.room; // @returnRoom
  }
  for (const order of orders) {
    rowsRead += 1; // @scan
    record("scan", "顺着表又读了一行，给这次读取计数。", {当前订单号: order.id, 目标订单号: target, 已读订单行数: rowsRead}, {已读订单行数: [rowsRead - 1, rowsRead]});
    record("compare", order.id === target ? "当前订单号与目标相同，可以返回房号。" : "当前订单号不同，继续查下一行。", {当前订单号: order.id, 目标订单号: target, 已读订单行数: rowsRead});
    if (order.id === target) { // @compare
      record("match", "订单号相同，取出这一行的房号，结束查询。", {订单号: order.id, 房号: order.room, 已读订单行数: rowsRead});
      return order.room; // @match
    }
  }
  return null;
}

function roomAt(position) {
  const rooms = ["301", "205", "408"]; // @rooms
  record("rooms", "把房号按给定顺序放进数组，给每个位置从 0 开始编号。", {房号顺序: rooms.join("、"), 元素个数: rooms.length, 想读的位置: position});
  const last = rooms.length - 1; // @last
  record("last", "有三个房号，第一个位置是 0，最后一个是长度减一。", {首个下标: 0, 最后下标: last, 想读的位置: position});
  if (!Number.isInteger(position) || position < 0 || position > last) {
    record("outside", "下标不在有效范围内，这个函数返回 null，表示没有对应的房号。", {想读的位置: position, 最后下标: last, 结果: "无房号"});
    return null; // @outside
  }
  const room = rooms[position]; // @read
  record("read", "方括号里填下标，取出该位置存放的房号。", {下标: position, 从一开始数的序次: position + 1, 房号: room});
  return room;
}

const prerequisites = {
  udp: {fn: receiveUpdates, inputs: [
    {label: "UDP 数据报", args: ["UDP"]}, {label: "TCP 字节流", args: ["TCP"]}
  ]},
  index: {fn: findOrder, inputs: [
    {label: "逐行查", args: [false]}, {label: "用已有索引查", args: [true]}
  ]},
  array: {fn: roomAt, inputs: [
    {label: "下标 0", args: [0]}, {label: "下标 2", args: [2]}, {label: "下标 3", args: [3]}
  ]}
};

const prerequisiteLessons = [
  {id: "udp", group: "网络", title: "UDP 数据报与 TCP 字节流", question: "先发 A、B、C，接收端只到了 A 和 C，应用此刻能读到 C 吗？",
    concept: "UDP 每次交付一份独立的数据报，不保证到达或顺序。TCP 把数据作为按序字节流交付，前面缺一个字节，后面的字节就要等。",
    input: "只切换协议。两次都在 B 缺失、C 已到的同一时刻停下来。",
    boundary: "浏览器模拟 · A、B、C 在 UDP 中各装一份数据报，在 TCP 中占连续三个字节。只观察一次到达过程，不模拟重传或连接失败。",
    quiz: "在这次观察结束时，哪些说法成立？", options: [
      ["UDP 应用已收到 A 和 C 两份数据报", true, "本例 A 和 C 都到了，UDP 不等 B 补齐。"],
      ["TCP 应用已经可以读到 AC", false, "字节流在 B 的位置有缺口，C 还不能交付。"],
      ["此刻无法断定 B 以后一定能到", true, "观察只涵盖当前时刻；连接也可能失败。"]],
    ask: "应用用 UDP 收更新，又想发现中间少了一条，可以怎么做？", answer: "发送方可在每份更新里写上连续编号。收到第 1、3 条时，应用就知道第 2 条尚未收到；它可能只是迟到。"},
  {id: "index", group: "索引", title: "先查目录，再读订单", question: "同样查 317 号订单的房号，为什么一次读了三行，另一次只读了一行？",
    concept: "索引像目录，保存查找用的值和找到记录的线索。没有目录时可以逐行比对；有合适的目录时可以先定位，再取订单内容。",
    input: "只切换是否使用已有索引。订单、排列顺序和目标都不变，比较结果和已读订单行数。",
    boundary: "浏览器模拟 · 用 JS 对象表示预先建好的目录。只数查询读取的订单行，不计目录查找或建索引的成本。SQLite 的普通索引用 B 树组织，本例不模拟它的磁盘页。",
    quiz: "从两次查询可以看出什么？", options: [
      ["两次都查到房号 406", true, "查的是同一份订单数据。"],
      ["有索引时完全不用读取订单", false, "本例目录里只有位置，仍需读取订单中的房号。"],
      ["逐行查读了三行，与目标排在第三行有关", true, "如果目标就在第一行，逐行查可以更早停下。"]],
    ask: "如果重新排列这三行，能直接沿用旧目录吗？", answer: "要先核对目录里的位置。317 如果搬到了别处，仍按旧位置取就会读错行；这也是维护索引有成本的原因。"},
  {id: "array", group: "算法", title: "数组里的位置从 0 开始", question: "三个房号排在一起，读最后一个时，方括号里该填 2 还是 3？",
    concept: "数组按位置保存元素，位置编号叫下标。长度是元素个数；对这个排满的数组，有效下标是从 0 到长度减一的整数。",
    input: "房号和顺序不变，只改下标。依次试第一个位置、最后一个位置和刚好越过末尾的位置。",
    boundary: "浏览器执行 JS · 这个函数先检查边界，越界时主动返回 null。直接读本例数组不存在的下标会得到 undefined。",
    quiz: "房号依次是 301、205、408，哪些说法正确？", options: [
      ["下标 0 存的是 301", true, "第一个元素的下标是 0。"],
      ["下标 2 存的是 408", true, "下标 2 对应第三个元素。"],
      ["下标 3 也能读，因为长度是 3", false, "三个位置的下标只有 0、1、2。"]],
    ask: "要告诉别人 205 在数组里的哪个位置，应该回答什么？", answer: "下标 1。205 是那里存的房号，1 是这个房号的位置。后面查找两项金额时，也可以用下标说明找到了哪两项。"}
];
