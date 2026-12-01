"use strict";
// Observation calls copy state for the player. Removing them leaves runnable JS.
function transaction(stock, pointsFail) {
  const saved = { orders: 0, stock: stock, points: 0 }; // @start
  record("start", "先看已经保存的三项数字。", {订单数:saved.orders, 库存:stock, 积分:0});
  const draft = structuredClone(saved);
  draft.orders += 1; // @order
  record("order", "草稿里多了一单；还没有提交。", {订单数:draft.orders, 库存:draft.stock, 积分:draft.points});
  if (draft.stock < 1) {
    record("empty", "没有一件可扣。丢掉草稿，回到原来保存的数字。", {订单数:saved.orders, 库存:saved.stock, 积分:saved.points});
    return saved; // @empty
  }
  draft.stock -= 1; // @stock
  record("stock", "草稿少了一件库存。此时仍能整笔撤销。", {订单数:draft.orders, 库存:draft.stock, 积分:draft.points});
  if (pointsFail) {
    record("fail", "积分写入出错。返回原记录，刚才的订单和扣减都不保留。", {订单数:saved.orders, 库存:saved.stock, 积分:saved.points});
    return saved; // @fail
  }
  draft.points += 10; // @points
  record("points", "草稿加了十分；三个数已备齐。", {订单数:draft.orders, 库存:draft.stock, 积分:draft.points});
  record("commit", "把整份草稿当作新的已保存记录。这一步代表提交。", {订单数:draft.orders, 库存:draft.stock, 积分:draft.points});
  return draft; // @commit
}

function placeOrder(request, saved) {
  const item = request.items[0]; // @request
  record("request", "接口把这份购物单交给下单函数。本例只买一种商品。", {请求号:request.request_key, 商品号:item.product_id, 要买几件:item.quantity});
  const draft = structuredClone(saved); // @begin
  record("begin", "开始事务：复制已保存的表，接下来的修改先记在草稿。", {订单:draft.orders, 可售库存:draft.stock, 明细数量:draft.items, 销售流水:draft.sales});
  draft.orders.push(request.request_key); // @insert
  record("insert", "先暂写订单头。能看到这一行，不代表顾客已经买到货。", {订单:draft.orders, 可售库存:draft.stock, 明细数量:draft.items, 销售流水:draft.sales});
  if (draft.stock < item.quantity) { // @test
    record("test", "这次条件扣减改不到任何一行：剩余数量不够。", {需要:item.quantity, 可售库存:draft.stock});
    record("rollback", "409 表示这次下单与现有库存冲突。撤销本次草稿，赢家的记录仍在。", {订单:saved.orders, 可售库存:saved.stock, 明细数量:saved.items, 销售流水:saved.sales, 响应:409});
    return { status: 409, tables: saved }; // @rollback
  }
  draft.stock -= item.quantity; // @deduct
  record("deduct", "库存足够，暂扣购买数量。原库用一条带数量条件的 UPDATE 完成判断和扣减。", {订单:draft.orders, 可售库存:draft.stock, 明细数量:draft.items, 销售流水:draft.sales});
  draft.items.push(item.quantity); // @item
  record("item", "给这笔订单补上商品明细。面板只显示每行的件数。", {订单:draft.orders, 可售库存:draft.stock, 明细数量:draft.items, 销售流水:draft.sales});
  draft.sales.push(-item.quantity); // @movement
  record("movement", "销售流水用负数记下这次扣掉的件数。", {订单:draft.orders, 可售库存:draft.stock, 明细数量:draft.items, 销售流水:draft.sales});
  record("commit", "提交后四项一起生效。201 是接口告诉顾客：订单已创建。", {订单:draft.orders, 可售库存:draft.stock, 明细数量:draft.items, 销售流水:draft.sales, 响应:201});
  return { status: 201, tables: draft }; // @commit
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
    record("night", "还没到退房日，把这一天的夜晚放进清单。", {正在看:day, 需占用的夜晚:nights});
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
      record("keep", "把这个房号加入可连住的清单。", {正在检查:room, 两晚都空:shared});
    } else {
      record("lookup", "次晚没有这个房号，不能用它连住。", {正在检查:room, 次晚空房:secondNight});
    }
  }
  record("done", "只认两张清单都出现的房号；清单为空就不能承诺同房连住。", {首晚空房:firstNight, 次晚空房:secondNight, 两晚都空:shared});
  return shared; // @done
}

function reserveRoom(occupied, failAfterNight) {
  const nights = [2, 3]; // @dates
  record("dates", "2 日入住、4 日退房。只看唯一候选房 101 的这两晚。", {要住的夜晚:nights, 别人的占用:occupied});
  for (const night of nights) {
    if (occupied.includes(night)) { // @check
      record("check", "选房时就查到别人已经订了这一晚。没有开始写本次房晚。", {检查几号:night, 别人的占用:occupied});
      record("reject", "保存本次被拒的决定（REJECTED）。没有为本客人新增任何房晚。", {本次预订:"REJECTED", 本次房晚:[], 别人的占用:occupied});
      return { booking: "REJECTED", nights: [] }; // @reject
    }
    record("check", "101 在这一晚空着；还要检查剩余夜晚。", {检查几号:night, 别人的占用:occupied});
  }
  const draft = { booking: "BOOKED", nights: [] }; // @record
  record("record", "两晚都能住 101，暂写一条预订（BOOKED）。还没提交。", {本次预订:draft.booking, 本次房晚:draft.nights, 别人的占用:occupied});
  for (const night of nights) {
    draft.nights.push(night); // @write
    record("write", "在草稿里记下 101 的一晚。原库在这里写房晚明细和当前占用。", {本次预订:draft.booking, 本次房晚:draft.nights, 别人的占用:occupied});
    if (failAfterNight) {
      record("rollback", "首晚写入后触发 reserve_after_night 故障。撤销预订和首晚；库中没有本次决定。", {本次预订:"无记录", 本次房晚:[], 别人的占用:occupied});
      return { booking: null, nights: [] }; // @rollback
    }
  }
  record("commit", "两晚写完，一起提交。现在这位客人名下有一条预订和两晚房。", {本次预订:draft.booking, 本次房晚:draft.nights, 别人的占用:occupied});
  return draft; // @commit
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
