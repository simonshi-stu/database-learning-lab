"use strict";
// Observation calls copy state for the player. Removing them leaves runnable JS.
function transaction(stock, pointsFail) {
  // 记下下单前的账本，库存取自本次输入。
  const initial = { orders: 0, stock: stock, points: 0 }; // @initialBalance
  record("initialBalance", "下单前还没有订单，也没有积分。", {账本: "已保存", 订单数: initial.orders, 库存: initial.stock, 积分: initial.points});
  let saved = initial;

  // 复制一份草稿。提交前，所有修改都写在这份副本上。
  const draft = structuredClone(saved); // @copyDraft
  record("copyDraft", "草稿起初和已保存的账本相同。", {账本: "草稿", 订单数: draft.orders, 库存: draft.stock, 积分: draft.points});
  draft.orders += 1; // @addDraftOrder
  record("addDraftOrder", "草稿里多了一笔订单。", {账本: "草稿", 订单数: draft.orders, 库存: draft.stock, 积分: draft.points}, {订单数: [saved.orders, draft.orders]});

  // 本单只买一件；缺货就丢掉草稿，返回原账本。
  record("checkStock", "看草稿库存是否少于一件。", {账本: "草稿", 订单数: draft.orders, 库存: draft.stock, 积分: draft.points});
  if (draft.stock < 1) { // @checkStock
    record("rollbackOnEmptyStock", "库存不足，草稿里的订单作废。已保存的账本没有改动。", {账本: "已保存", 订单数: saved.orders, 库存: saved.stock, 积分: saved.points});
    return saved; // @rollbackOnEmptyStock
  }
  draft.stock -= 1; // @deductStock
  record("deductStock", "从草稿库存暂扣一件。", {账本: "草稿", 订单数: draft.orders, 库存: draft.stock, 积分: draft.points}, {库存: [saved.stock, draft.stock]});

  // 模拟积分写入故障。失败时，刚暂写的订单和扣货都作废。
  record("checkPointsFailure", "检查积分写入是否会失败。", {账本: "草稿", 订单数: draft.orders, 库存: draft.stock, 积分: draft.points, 积分写入失败: pointsFail});
  if (pointsFail) { // @checkPointsFailure
    record("rollbackOnPointsFailure", "积分写入失败，丢掉整份草稿。返回原账本，无需再往库存加一件。", {账本: "已保存", 订单数: saved.orders, 库存: saved.stock, 积分: saved.points});
    return saved; // @rollbackOnPointsFailure
  }
  draft.points += 10; // @addDraftPoints
  record("addDraftPoints", "把十分加到草稿上，等待提交。", {账本: "草稿", 订单数: draft.orders, 库存: draft.stock, 积分: draft.points}, {积分: [saved.points, draft.points]});

  // 整份草稿一次提交，订单、库存和积分一起生效。
  saved = draft; // @commit
  record("commit", "提交后，三项暂写一起成为已保存的结果。这里比较提交前后的账本。", {账本: "已保存", 订单数: saved.orders, 库存: saved.stock, 积分: saved.points}, {订单数: [initial.orders, saved.orders], 库存: [initial.stock, saved.stock], 积分: [initial.points, saved.points]});
  record("returnCommitted", "返回刚提交的账本。", {账本: "已保存", 订单数: saved.orders, 库存: saved.stock, 积分: saved.points});
  return saved; // @returnCommitted
}

function placeOrder(request, initial) {
  let saved = initial;
  const item = request.items[0]; // @request
  record("request", "接口把这份购物单交给下单函数。本例只买一种商品。", {请求号:request.request_key, 商品号:item.product_id, 要买几件:item.quantity});
  const draft = structuredClone(saved); // @begin
  record("begin", "复制已保存的表。接下来的修改先记在草稿。", {账本:"草稿", 订单:draft.orders, 可售库存:draft.stock, 明细数量:draft.items, 销售流水:draft.sales});
  draft.orders.push(request.request_key); // @insert
  record("insert", "把请求号加进草稿的订单表，还没有提交。", {账本:"草稿", 订单:draft.orders, 可售库存:draft.stock, 明细数量:draft.items, 销售流水:draft.sales}, {订单:[saved.orders,draft.orders]});
  record("test", draft.stock < item.quantity ? "可售库存少于要买的件数，进入缺货分支。" : "可售库存足够，继续执行扣减。", {账本:"草稿", 需要:item.quantity, 可售库存:draft.stock});
  if (draft.stock < item.quantity) { // @test
    record("rollback", "丢掉草稿，返回原账本和 409。先买到货的那笔订单一直保存在原账本中。", {账本:"已保存", 订单:saved.orders, 可售库存:saved.stock, 明细数量:saved.items, 销售流水:saved.sales, 响应:409});
    return { status: 409, tables: saved }; // @rollback
  }
  draft.stock -= item.quantity; // @deduct
  record("deduct", "从草稿库存暂扣购买数量。原库用一条带数量条件的 UPDATE 完成判断和扣减。", {账本:"草稿", 订单:draft.orders, 可售库存:draft.stock, 明细数量:draft.items, 销售流水:draft.sales}, {可售库存:[saved.stock,draft.stock]});
  draft.items.push(item.quantity); // @item
  record("item", "在草稿里追加一行商品明细。面板只显示每行的件数。", {账本:"草稿", 订单:draft.orders, 可售库存:draft.stock, 明细数量:draft.items, 销售流水:draft.sales}, {明细数量:[saved.items,draft.items]});
  draft.sales.push(-item.quantity); // @movement
  record("movement", "在草稿的销售流水里用负数记下扣掉的件数。", {账本:"草稿", 订单:draft.orders, 可售库存:draft.stock, 明细数量:draft.items, 销售流水:draft.sales}, {销售流水:[saved.sales,draft.sales]});
  saved = draft; // @commit
  record("commit", "一次提交整份草稿。和原账本相比，订单、库存、明细和流水一起生效。", {账本:"已保存", 订单:saved.orders, 可售库存:saved.stock, 明细数量:saved.items, 销售流水:saved.sales}, {订单:[initial.orders,saved.orders], 可售库存:[initial.stock,saved.stock], 明细数量:[initial.items,saved.items], 销售流水:[initial.sales,saved.sales]});
  record("created", "订单已经创建，返回 201 和提交后的账本。", {账本:"已保存", 订单:saved.orders, 可售库存:saved.stock, 明细数量:saved.items, 销售流水:saved.sales, 响应:201});
  return { status: 201, tables: saved }; // @created
}

function stayNights(checkIn, checkOut) {
  const nights = []; // @start
  record("start", "日期用十二月的日号表示，先拿一张空清单。", {入住:checkIn, 退房:checkOut, 需占用的夜晚:nights});
  if (checkOut <= checkIn) {
    record("invalid", "不构成一次过夜入住。拒绝输入，不把退房日补成一晚。", {入住:checkIn, 退房:checkOut, 结果:"日期无效"});
    return "日期无效"; // @invalid
  }
  for (let day = checkIn; day < checkOut; day += 1) {
    nights.push(day); // @night
    record("night", "还没到退房日，把这一天的夜晚放进清单。", {正在看:day, 需占用的夜晚:nights}, {需占用的夜晚:[nights.slice(0,-1),nights]});
  }
  record("done", "到退房日，循环停止。下一位客人可以从这天入住。", {退房:checkOut, 需占用的夜晚:nights});
  return nights; // @done
}

function commonRoom(firstNight, secondNight) {
  const shared = []; // @start
  record("start", "各看一晚都有空房；现在要对上房号。", {首晚空房:firstNight, 次晚空房:secondNight, 两晚都空:shared});
  for (const room of firstNight) {
    if (secondNight.includes(room)) { // @lookup
      record("lookup", "这个房号也在次晚清单里。", {正在检查:room, 次晚空房:secondNight});
      shared.push(room); // @keep
      record("keep", "把这个房号加入可连住的清单。", {正在检查:room, 两晚都空:shared}, {两晚都空:[shared.slice(0,-1),shared]});
    } else {
      record("lookup", "次晚没有这个房号，不能用它连住。", {正在检查:room, 次晚空房:secondNight});
    }
  }
  record("done", "只认两张清单都出现的房号；清单为空就不能承诺同房连住。", {首晚空房:firstNight, 次晚空房:secondNight, 两晚都空:shared});
  return shared; // @done
}

function reserveRoom(occupied, failAfterNight) {
  const initial = { booking: null, nights: [] };
  let saved = initial;
  const nights = [2, 3]; // @dates
  record("dates", "2 日入住、4 日退房。只看唯一候选房 101 的这两晚。", {要住的夜晚:nights, 别人的占用:occupied});
  for (const night of nights) {
    if (occupied.includes(night)) { // @check
      record("check", "选房时就查到别人已经订了这一晚。没有开始写本次房晚。", {检查几号:night, 别人的占用:occupied});
      saved = { booking: "REJECTED", nights: [] }; // @reject
      record("reject", "保存被拒的决定（REJECTED）。没有为本客人新增房晚。", {账本:"已保存", 本次预订:saved.booking, 本次房晚:saved.nights, 别人的占用:occupied}, {本次预订:["无记录",saved.booking]});
      record("returnRejected", "返回已经保存的拒订结果。别人的占用仍在。", {账本:"已保存", 本次预订:saved.booking, 本次房晚:saved.nights, 别人的占用:occupied});
      return saved; // @returnRejected
    }
    record("check", "101 在这一晚空着；还要检查剩余夜晚。", {检查几号:night, 别人的占用:occupied});
  }
  const draft = { booking: "BOOKED", nights: [] }; // @record
  record("record", "两晚都能住 101，在草稿中暂写一条预订（BOOKED）。", {账本:"草稿", 本次预订:draft.booking, 本次房晚:draft.nights, 别人的占用:occupied}, {本次预订:["无记录",draft.booking]});
  for (const night of nights) {
    draft.nights.push(night); // @write
    record("write", "在草稿里记下 101 的这一晚。原库在这里写房晚明细和当前占用。", {账本:"草稿", 本次预订:draft.booking, 本次房晚:draft.nights, 别人的占用:occupied}, {本次房晚:[draft.nights.slice(0,-1),draft.nights]});
    if (failAfterNight) {
      record("rollback", "首晚暂写后触发 reserve_after_night 故障。丢掉草稿，返回原账本。预订和首晚都没提交。", {账本:"已保存", 本次预订:"无记录", 本次房晚:saved.nights, 别人的占用:occupied});
      return saved; // @rollback
    }
  }
  saved = draft; // @commit
  record("commit", "提交草稿，预订和两晚房一起写进已保存的账本。", {账本:"已保存", 本次预订:saved.booking, 本次房晚:saved.nights, 别人的占用:occupied}, {本次预订:["无记录",saved.booking], 本次房晚:[initial.nights,saved.nights]});
  record("returnBooked", "返回已保存的预订和两条房晚。", {账本:"已保存", 本次预订:saved.booking, 本次房晚:saved.nights, 别人的占用:occupied});
  return saved; // @returnBooked
}

const singleItem = {request_key:"order-002", items:[{product_id:1, quantity:1}]};
const routes = {
  transaction:{fn:transaction, inputs:[
    {label:"有货",args:[1,false]}, {label:"缺货",args:[0,false]}, {label:"积分写入失败",args:[1,true]}]},
  sale:{fn:placeOrder, inputs:[
    {label:"购买最后一件",args:[singleItem,{orders:[],stock:1,items:[],sales:[]}]},
    {label:"最后一件已被另一单抢走",args:[singleItem,{orders:["order-001"],stock:0,items:[1],sales:[-1]}]}]},
  dates:{fn:stayNights, inputs:[
    {label:"2 日住到 4 日",args:[2,4]}, {label:"2 日住到 3 日",args:[2,3]}, {label:"当天退房",args:[2,2]}]},
  rooms:{fn:commonRoom, inputs:[
    {label:"两晚有同一间",args:[["101","102"],["102","103"]]}, {label:"两晚没有同一间",args:[["101","102"],["103"]]}]},
  nights:{fn:reserveRoom, inputs:[
    {label:"两晚都可写",args:[[],false]}, {label:"第二晚已被占",args:[[3],false]},
    {label:"首晚暂写后出错",args:[[],true]}]}
};
