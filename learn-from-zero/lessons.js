"use strict";
// Option triples: statement, correct?, and an explanation shown after checking.
const lessons = [
  {
    id:"sale", group:"销售源码", title:"最后一件卖给谁", tags:["事务","条件扣减"], level:"入门",
    question:"你点下单时还剩一件，别人刚买走，这笔单会留下吗？",
    concept:"事务：把写单、扣库存和记流水当成一笔操作。提交就是全部保存；回滚就是撤销这一次的暂写。",
    input:"同一份请求不动，只改下单前的账本：库存还有 1 件，或赢家已拿走最后一件。",
    boundary:"浏览器模拟 · 本函数用数组模拟一张新订单。原项目还会定价、汇总金额；在线实验台可看两个请求同时抢最后一件的实测记录。",
    quizzes:[
      {prompt:"输掉最后一件的请求结束后，哪些记录应该留下？",options:[
        ["赢家的订单",true,"它在这笔失败的事务之前就已提交。"],
        ["输家的暂写订单",false,"扣减没有改到库存行，整笔撤销。"],
        ["赢家的销售流水",true,"失败不能倒扣别人已经保存的记录。"]]},
      {prompt:"库存只有 1 件，两个顾客各买 1 件。下面的说法哪些正确？",options:[
        ["两个都可能成功，只要他们不是同一秒点的",false,"成败不取决于请求发出的时间，而取决于数据库扣减那一刻的库存。"],
        ["只有一个成功，另一个整单撤销",true,"先提交的事务把库存改成 0；后一个事务的条件扣减改不到行，回滚。"],
        ["两个都成功，库存变成 -1",false,"条件扣减只在库存足够时才改行，不会扣成负数。"]]},
      {prompt:"教学函数把「写订单」和「扣库存」放在同一份草稿里，是为了什么？",options:[
        ["代码更短",false,"这是事务带来的效果，不是目的。"],
        ["扣库存失败时，刚写的订单要一起消失",true,"同一事务内的写入一起提交或一起撤销。"],
        ["为了先扣库存再写单",false,"先后顺序和是否同一事务是两回事。"]]}
    ],
    interviews:[
      {ask:"两个请求同时抢最后一件，为什么只有一个人抢到，账本里最终却有两笔订单？",
        answer:"条件扣减 `UPDATE ... WHERE available >= ?` 让数据库在改行那一刻判断库存。先提交的事务把库存改成 0；后一个事务执行同一条 UPDATE 时条件不成立、改动行数为 0，于是抛 409 并回滚，它的订单头也一起消失。最终的两笔订单 = 抢之前就已经存在的那一笔 + 赢家的这一笔；输家一笔都没有留下。",
        followUp:{ask:"那先 SELECT 查库存、再 UPDATE 扣减，不行吗？",answer:"两个请求可能都读到 1，然后都去扣，库存变成 -1（超卖）。把判断写进 UPDATE 的条件里，让数据库在改行时原子地完成「够不够」的检查，才是并发安全的做法。"}},
      {ask:"输家收到 409 之后，应该怎么处理？",
        answer:"409 INSUFFICIENT_STOCK 表示整单没有创建。顾客端应提示缺货并刷新库存；如果顾客用同一个请求键重试，因为上一次没有落库，这次会当成新请求重新下单，而不是取回旧单。",
        followUp:{ask:"409 和 400 有什么区别？",answer:"400 表示请求本身格式不对；409 表示请求与当前资源状态冲突（这里是库存），请求本身是合法的。"}},
      {ask:"原项目为什么把「先建订单头」放在扣库存之前？",
        answer:"订单头是明细和流水的父记录，外键需要它先存在。顺序本身不是关键，关键是它们在同一个事务里：任何一步失败，前面写的都会被撤销。"}
    ],
    deep:{
      label:"原项目对照",
      lead:"教学函数用数组模拟订单表和库存；原项目用一条带条件的 UPDATE 把「判断库存够不够」和「扣减」合成一步，并靠事务把失败的订单头一起撤销。",
      compare:[
        ["判断库存","if (draft.stock < item.quantity)：先比较再扣","UPDATE inventory SET available=available-? WHERE ... AND available>=?：改不到行就是不够"],
        ["扣减失败","return 409 和原账本","rowcount != 1 → raise BusinessError(409, INSUFFICIENT_STOCK) → 事务回滚"],
        ["商品顺序","按请求里的顺序处理","先按 product_id 排序并算摘要，再写入"],
        ["并发","不模拟","BEGIN IMMEDIATE 让写事务排队；第二个事务的条件扣减在第一个提交后才执行"],
        ["返回","{status, tables}","POST /orders 固定回 201；失败由 BusinessError 变成 409 响应"]],
      snippet:{file:"app/service.py · place_order", href:"https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L85-L96",
        code:`order_id = uuid4().hex
c.execute("INSERT INTO orders(id,request_key,request_hash,status,total_cents) VALUES(?,?,?,'PLACED',0)",
          (order_id, data.request_key, digest))
total = 0
for item in items:
    product_id, quantity = item["product_id"], item["quantity"]
    product = require_product(c, product_id, active=True)
    # 条件扣减：不能把先查询的库存当作并发安全保证。
    updated = c.execute("UPDATE inventory SET available=available-? WHERE product_id=? AND available>=?",
                        (quantity, product_id, quantity))
    if updated.rowcount != 1:
        raise BusinessError(409, "INSUFFICIENT_STOCK", "库存不足，整单未创建")`,
        note:"订单头先 INSERT，再条件扣减；扣不到就抛错，整个 with 块回滚，刚插的订单头也被撤销。"},
      pitfalls:[
        "**先查再改**不是并发安全的：两个请求可能都读到「还有 1 件」。判断要写进 `UPDATE` 的条件里。",
        "409 不是「请求写错了」，而是「请求与当前库存冲突」。请求格式合法，只是库存不够。",
        "输家的订单头在事务里短暂存在过，但提交前就回滚了；查账本时看不到它。"],
      labs:["sale-rollback"]
    }
  },
  {
    id:"conflict", group:"销售源码", title:"HTTP 409 · 同键改数量", tags:["幂等","请求键","409"], level:"入门",
    question:"下单没收到回复，再点一次，系统怎么认出是原来那笔？",
    concept:"请求键是顾客交给服务的一张取单号。同键同内容会取回原单；同键改数量会收到 409，表示请求与已有记录冲突。",
    input:"K1 的原单是 1 件，库存已是 0。再用 K1 买同一商品：填 1 件，本课回 200 并返回原单；改填 2 件，回 409。",
    boundary:"浏览器模拟 · 回放用 200 是本课约定，不是所有接口的规则。K1 是教学简写；原项目要求更长的键，并比较整份明细。原项目的 POST /orders 首次创建和成功取回原单都回 201。",
    quizzes:[
      {prompt:"同一请求键又出现了，哪些说法对？",options:[
        ["内容一样可以返回旧单",true,"不用再次扣货。"],
        ["数量变了也应覆盖旧单",false,"这个接口用于下单，不是修改订单。"],
        ["原项目回 201 不足以证明新扣了一件",true,"原项目的 POST /orders 在取回原单时也回 201，库存不变。"]]},
      {prompt:"同键同内容的重试成功时，为什么不会再扣一次库存？",options:[
        ["因为库存已经是 0",false,"即使库存充足也不会扣，这是由请求键判断决定的。"],
        ["服务端先用请求键找到旧单，比对内容一致就直接返回旧单",true,"命中旧单后不再走库存扣减。"],
        ["因为请求被浏览器缓存了",false,"请求确实到达了服务端，是服务端做了识别。"]]},
      {prompt:"请求键应该由谁生成？",options:[
        ["服务端每次收到请求时随机生成",false,"那每次重试都是新键，无法识别重试。"],
        ["客户端为「同一笔意图」生成一次，重试时沿用",true,"键要唯一、稳定，并和这次意图绑定。"],
        ["用当前时间戳即可",false,"同一毫秒两次点击会撞键；需要唯一且稳定的生成方式。"]]}
    ],
    interviews:[
      {ask:"库存已经是 0，为什么原请求仍能重试成功？",
        answer:"服务先按请求键查旧单，命中且内容一致就直接返回旧单，根本不会走到库存扣减。重试拿到的是原单，而不是一张新单。",
        followUp:{ask:"如果顾客第二次把数量从 1 改成 2 呢？",answer:"同一个键对应的内容摘要不同，服务端回 409 IDEMPOTENCY_CONFLICT，不创建新单，也不改旧单。顾客要换一个请求键重新下单。"}},
      {ask:"幂等键和「请求号」有什么区别？",
        answer:"请求号通常用来追踪和排错，重复了也不影响业务；幂等键是业务承诺：同一个键只产生一次效果。两者可以共用一个字段，但要求不同（唯一、稳定、与内容绑定）。"},
      {ask:"原项目的幂等为什么还要比较 request_hash？",
        answer:"只认键不认内容，会让「同一个键、不同商品」的第二次请求被当成重试，从而吞掉一次真实的新下单。比较内容摘要，才能确认两次请求确实是同一笔意图。"}
    ],
    deep:{
      label:"原项目对照",
      lead:"教学函数用 Map 按键取旧记录、比较数量；原项目把 request_key 和 request_hash 存在订单表里，用摘要比较整份明细。",
      compare:[
        ["存键","Map：键 → 旧记录","orders.request_key + orders.request_hash"],
        ["比较内容","previous.qty !== request.qty","sha256(排序后的 items JSON) 与 request_hash 比对"],
        ["同键同内容","返回 200 和原单（课程约定）","返回 order_detail(旧单)；POST 路由固定回 201"],
        ["同键改内容","返回 409","raise BusinessError(409, 'IDEMPOTENCY_CONFLICT')"],
        ["键的格式","K1 教学简写","OrderCreate 校验：更长的字符串、正整数件数"]],
      snippet:{file:"app/service.py · place_order 开头", href:"https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L76-L84",
        code:`items = sorted((item.model_dump() for item in data.items), key=lambda item: item["product_id"])
digest = hashlib.sha256(json.dumps(items, sort_keys=True).encode()).hexdigest()
with db.transaction() as c:
    old = c.execute("SELECT id,request_hash FROM orders WHERE request_key=?", (data.request_key,)).fetchone()
    if old:
        if old["request_hash"] != digest:
            raise BusinessError(409, "IDEMPOTENCY_CONFLICT", "同一幂等键对应不同订单")
        return order_detail(c, old["id"])`,
        note:"摘要先排序再计算，所以商品顺序不同也算同一份内容。"},
      pitfalls:[
        "**201 不等于新建**：原项目对成功取回原单也回 201。判断有没有重复扣库存，要看账本，不要只看状态码。",
        "幂等键要和**内容**绑定：只认键会把「同键不同单」误当重试。",
        "同一个键在并发下同时到达，靠订单表上 request_key 的唯一约束兜底；应用层先查后插不是全部。"]
    }
  },
  {
    id:"dates", group:"酒店源码", title:"退房日不占房", tags:["日期区间","房晚"], level:"入门",
    question:"12 月 2 日入住、4 日退房，房间到底占哪几晚？",
    concept:"一房晚就是一间房住一个夜晚。入住日算第一晚；到了退房日就停止。",
    input:"只改退房日：4 日、3 日，或与入住同一天。",
    boundary:"浏览器模拟 · 用同月日号代替真实日期。原项目用日期差产生夜晚，要求退房晚于入住。",
    quizzes:[
      {prompt:"2 日住到 4 日，以下哪些说法对？",options:[
        ["需占 2 日和 3 日两晚",true,"夜晚的起点都早于 4 日。"],
        ["4 日晚也要留给这位客人",false,"那晚已在入住区间之外。"],
        ["4 日可以衔接下一单",true,"两段住宿不共用任何房晚。"]]},
      {prompt:"12 月 31 日入住、1 月 2 日退房，占哪几晚？",options:[
        ["31 日、1 日",true,"按完整日期相差两天，只占这两个夜晚。"],
        ["1 日、2 日",false,"入住日就是第一晚，31 日要占。"],
        ["31 日、1 日、2 日",false,"退房日 2 日不占。"]]},
      {prompt:"把「夜晚」存成一行一条房晚，而不是只存入住和退房两个日期，好处是什么？",options:[
        ["方便按晚查冲突：某一晚有没有被占一目了然",true,"主键 (room_id, night) 直接表达「一房一晚至多一条」。"],
        ["节省存储",false,"反而多用行。"],
        ["让退房日也算一晚",false,"退房日仍然不占。"]]}
    ],
    interviews:[
      {ask:"如果 31 日入住、下月 1 日退房呢？",
        answer:"按完整日期算相差一天，只占 31 日晚。教学函数的同月日号不能用于跨月。",
        followUp:{ask:"退房当天中午 12 点前，房间还算被占着吗？",answer:"按房晚模型，退房日不再占用这一晚；但清洁和交接是运营规则，不在「夜晚」的存储里。"}},
      {ask:"为什么 nights_between 要求 1 到 30 晚？",
        answer:"拒绝 0 晚（当天入住退房不构成住宿）和超长入住；也避免错误日期（比如年月填反）产生巨大的循环。"},
      {ask:"日期用什么类型存？",
        answer:"原项目用 Python 的 date，并明确拒绝 datetime：时间部分会让「同一天」比较出错。SQLite 里以 ISO 字符串保存，排序和比较仍然正确。"}
    ],
    deep:{
      label:"原项目对照",
      lead:"教学函数用日号循环 day < checkOut；原项目用真正的 date 相减，返回一列 date。",
      compare:[
        ["输入","同月日号：2、4","date 对象，拒绝 datetime"],
        ["产生夜晚","for day = checkIn; day < checkOut","(end - start).days 天，再逐天加 timedelta"],
        ["范围限制","只要求退房晚于入住","1 ≤ 晚数 ≤ 30，否则 ValueError"],
        ["存储","数组 [2, 3]","booking_nights 每晚一行（room_id, night）"]],
      snippet:{file:"hotel_sim/allocation.py · nights_between", href:"https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/allocation.py#L23-L29",
        code:`def nights_between(start: date, end: date) -> tuple[date, ...]:
    if type(start) is not date or type(end) is not date:
        raise ValueError("stay dates must be dates, not datetimes")
    count = (end - start).days
    if not 1 <= count <= 30:
        raise ValueError("stay must contain 1 to 30 nights")
    return tuple(start + timedelta(days=index) for index in range(count))`},
      pitfalls:[
        "退房日**不占房**。把退房日也写成房晚会凭空制造一晚冲突。",
        "日期要按**整天**比较；带时间的 datetime 会让「同一天」判断不可靠。",
        "跨月、跨年的夜晚要用完整日期算，不能用日号。"]
    }
  },
  {
    id:"rooms", group:"酒店源码", title:"连续入住与交集", tags:["集合","选房"], level:"入门",
    question:"两晚各有空房，为什么不能保证客人不换房？",
    concept:"交集就是两张清单里都有的房号。连续入住不换房，要求同一个房号每晚都空。",
    input:"固定首晚空房 101、102，只改次晚空房清单。",
    boundary:"浏览器模拟 · 用两张清单解释原项目逐房、逐晚检查的规则；不模拟床型、升级、辅助床等额外条件。",
    quizzes:[
      {prompt:"首晚只有 101，次晚只有 102。哪些说法对？",options:[
        ["每天都有空房",true,"两天的空房清单都非空。"],
        ["可承诺同一间连住",false,"两个房号不同。"],
        ["允许中途换房是另一项业务规则",true,"它不满足本例的不换房条件。"]]},
      {prompt:"首晚空 101、102，次晚空 102、103。哪些房可以承诺不换房连住？",options:[
        ["101",false,"次晚清单里没有 101。"],
        ["102",true,"两晚都有 102。"],
        ["103",false,"首晚清单里没有 103。"]]},
      {prompt:"原项目逐房检查时，某间房首晚被占、次晚空着，会怎样？",options:[
        ["仍列为候选，让顾客首晚换房",false,"规则是一间房覆盖整段，不换房。"],
        ["跳过这间房，看下一间",true,"any(day in occupied for day in nights) 为真，continue。"],
        ["拒绝整个请求",false,"还有别的候选房。"]]}
    ],
    interviews:[
      {ask:"为什么不能只比较两晚的空房数量？",
        answer:"数量只告诉你各晚有几间，不告诉你房号是否相同。连住要求同一个房号每晚都空，所以要比较房号集合的交集。",
        followUp:{ask:"如果交集为空，但顾客愿意中途换房，可以怎么设计？",answer:"那是另一条业务规则：把住宿拆成两段分别选房。原项目不这么做，一次预订只记一个 room_id。"}},
      {ask:"房间越多、住得越久，这种逐房逐晚检查的代价怎么变？",
        answer:"候选房数 × 晚数。教学模型只有两间房两晚；原项目还要过滤房型、床型、人数和辅助床，先筛掉不合格的房，减少逐晚检查的数量。"},
      {ask:"REJECTED 时为什么要把拒绝原因记下来？",
        answer:"让顾客和运营知道为什么订不到（床型不符、整段没有同一间房、超出库存范围），而不是只看到「失败」。"}
    ],
    deep:{
      label:"原项目对照",
      lead:"教学函数算两张清单的交集；原项目对每间候选房检查整段日期内有没有被占，并记录拒绝原因。",
      compare:[
        ["候选房","全部房号","先按房型、床型、人数、辅助床筛一遍"],
        ["检查方式","secondNight.includes(room)","any(day in blocked or (room_id, day) in occupied for day in nights)"],
        ["结果","交集数组","Decision：接受时带 room_id 和 nights，否则带拒绝原因集合"],
        ["换房","不支持","不支持：一间房要覆盖整段"]],
      snippet:{file:"hotel_sim/allocation.py · Allocator.allocate", href:"https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/allocation.py#L239-L241",
        code:`for room in self.rooms:
    if room.room_type not in allowed:
        continue
    if room.bed_type not in request.accepted_bed_types:
        reasons.add("BED_TYPE_INCOMPATIBLE"); continue
    ...
    if any(day in room.blocked_dates or (room.room_id, day) in self._occupied for day in nights):
        reasons.add("NO_SAME_ROOM_FOR_ENTIRE_STAY")
        continue`,
        note:"被占的夜晚来自 active_room_nights：别的客人已经提交的房晚。"},
      pitfalls:[
        "**每晚都有空房 ≠ 能连住**。房号不重合就不行。",
        "先筛掉不合格的房，再做逐晚检查，否则检查代价会白白放大。",
        "拒绝原因要**保留下来**：下次排查「为什么订不到」靠它。"]
    }
  },
  {
    id:"nights", group:"酒店源码", title:"房晚也要一起提交", tags:["事务","回滚","唯一约束"], level:"进阶",
    question:"同样没有订到房，为什么一次能查到被拒记录，另一次连记录都没有？",
    concept:"先选房，再写入。选房失败是一个可保存的决定；写到一半出错才撤销本次预订和房晚。",
    input:"从「两晚都可写」出发，只改一项：让第二晚被人占用，或在首晚写入后打开故障开关。",
    boundary:"浏览器模拟 · 只看 101，把房晚明细与当前占用合成一张清单。原库的唯一约束指同一房号、同一夜至多一条当前占用；选房时发现已占并非撞到这个约束。",
    quizzes:[
      {prompt:"第二晚已被占，和首晚暂写后故障，哪些结果正确？",options:[
        ["第二晚已占会保存 REJECTED",true,"选房时已知道订不成，保存被拒决定，不写本次房晚。"],
        ["故障也会留一条 REJECTED",false,"原项目返回 ROLLED_BACK（已回滚）；这不是落库的预订状态。"],
        ["故障不会留下本次首晚",true,"预订和已暂写的第一晚在同一事务中撤销。"]]},
      {prompt:"中途故障后，为什么连「本次被拒的记录」都没有？",options:[
        ["因为被拒记录要事后补写",false,"没有补写这回事。"],
        ["故障发生在事务里，整笔回滚，本次写入的预订、房晚、事件都不留",true,"回滚撤销的是本次事务的全部写入。"],
        ["数据库会自动删除失败的预订",false,"是回滚，不是事后删除。"]]},
      {prompt:"原库 active_room_nights 的主键 (room_id, night) 保证了什么？",options:[
        ["同一间房同一晚至多一个当前占用",true,"第二次插入同房同晚会直接违反约束。"],
        ["同一客人不能订两晚",false,"约束里没有客人。"],
        ["退房日不能被占",false,"退房日根本不会被写成房晚。"]]}
    ],
    interviews:[
      {ask:"怎么用两张表区分「被拒」和「中途故障」？",
        answer:"查本次请求号：被拒时 bookings 有 REJECTED，booking_nights 没有行；中途故障时两张表都没有本次行。",
        followUp:{ask:"ROLLED_BACK 是什么？",answer:"它是返回给调用者的结果，不是一张落库的预订状态。故障时连 REJECTED 都没有，因为回滚把一切撤回去了。"}},
      {ask:"为什么选房阶段发现已占不算撞到唯一约束？",
        answer:"唯一约束是最后一道防线：它只在真正写房晚时触发。选房先检查占用并提前拒绝，是为了给出明确原因、避免白写。",
        followUp:{ask:"如果两个请求同时选中间一间房的同一晚呢？",answer:"BEGIN IMMEDIATE 让写事务排队；后到的请求在选房时能看到先到者已提交的占用。即使漏掉，主键也会让写入失败并整笔回滚。"}},
      {ask:"酒店写到一半失败，对比中途回滚和一开始就拒单，分别会留下什么记录？",
        answer:"中途回滚：bookings、booking_nights、active_room_nights、reservation_events 都没有本次的行，账本与发请求前相同。一开始拒单：bookings 一行 status=REJECTED，reservation_events 一行 REJECTED，booking_nights 和 active_room_nights 零新增。"}
    ],
    deep:{
      label:"原项目对照",
      lead:"教学函数用「草稿 / 已保存」演示整笔提交或撤销；原项目在一个 BEGIN IMMEDIATE 事务里依次写预订、房晚、当前占用和事件，任何一步抛错就全部回滚。",
      compare:[
        ["写顺序","预订 → 两晚房晚","bookings → 辅助用品 → booking_nights + active_room_nights（每晚）→ reservation_events"],
        ["提前拒绝","保存 REJECTED，不写房晚","status=REJECTED，只写 bookings 和事件"],
        ["中途故障","返回原账本","InjectedFailure → transaction 回滚；返回 ROLLED_BACK"],
        ["约束","不模拟","active_room_nights 主键 (room_id, night)：一房一晚一条"]],
      snippet:{file:"hotel_sim/sqlite_store.py · SQLiteHotel.reserve（节选）", href:"https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/sqlite_store.py#L226-L250",
        code:`with self.transaction() as connection:
    ...
    decision = planner.allocate(request)
    status = 'BOOKED' if decision.accepted else 'REJECTED'
    connection.execute('INSERT INTO bookings(...) VALUES(?,?,?,?,?)', (...))
    if decision.accepted:
        for night in decision.nights:
            connection.execute('INSERT INTO booking_nights VALUES(?,?,?,?,?)', (...))
            connection.execute('INSERT INTO active_room_nights VALUES(?,?,?)', (...))
            self._checkpoint('reserve_after_night', connection)
    connection.execute('INSERT INTO reservation_events(request_id,event_type) VALUES(?,?)', (request.request_id, status))`,
        note:"_checkpoint 在首晚写完后注入故障；异常冒泡到 transaction()，整个 with 块回滚。"},
      pitfalls:[
        "**REJECTED 是记录，ROLLED_BACK 不是**：前者是落库的决定，后者只是回包。",
        "回滚不是「删掉刚写的」，而是**当没发生过**：别人的占用、辅助用品计数都不会变。",
        "唯一约束是**最后防线**，不是常规流程；常规流程靠选房提前拒绝。"],
      labs:["sql-night-conflict","sql-night-ok"]
    }
  },
  {
    id:"transaction", group:"教学扩展", title:"事务与回滚", tags:["事务","ACID","回滚"], level:"入门",
    question:"订单暂时写了，最后加积分失败，顾客还会被扣库存吗？",
    concept:"事务就像一张还没入账的草稿：全部做完才提交（保存）；出错就回滚（撤销草稿）。",
    input:"先跑「有货」，看草稿怎样暂记一单、扣一件、加十分，再一起提交。切到「缺货」或「积分写入失败」，看函数在哪一步返回原账本。",
    boundary:"浏览器模拟 · saved 是已保存的账本，draft 是本次草稿。这里用替换整份账本演示数据库提交；积分与订单在同一事务里是本课的假设。",
    quizzes:[
      {prompt:"库存原有 1 件，暂扣后写积分失败。最终哪些说法对？",options:[
        ["库存还是 1",true,"没有提交扣库存的草稿。"],
        ["没有新增订单",true,"同一事务的暂写一起撤销。"],
        ["积分仍会增加 10",false,"失败时直接回到原记录。"]]},
      {prompt:"下列哪些操作应该放进同一个事务？",options:[
        ["写订单和扣库存",true,"少一个都不算一次完整下单。"],
        ["写订单和发确认邮件",false,"外部调用慢且不可回滚，应放在事务提交之后。"],
        ["扣库存和记积分（按本课假设）",true,"本课假设两者必须一起成功或一起失败。"]]},
      {prompt:"缺货分支里，函数 return saved，而不是把草稿里的订单「删掉」，为什么？",options:[
        ["草稿只是副本，丢掉它就等于撤销，不需要逐项删除",true,"structuredClone 保证草稿和原件是两份对象。"],
        ["saved 和 draft 是同一个对象",false,"它们是两份独立的副本。"],
        ["因为数据库要求必须返回 saved",false,"这是教学函数的返回约定，与数据库无关。"]]}
    ],
    interviews:[
      {ask:"写了一条订单，和订单提交成功，有什么区别？",
        answer:"事务内可以看到自己的暂写；只有提交后，这张草稿才成为保存的结果。提交前崩溃或回滚，别人看不到这张订单，库存也没变。",
        followUp:{ask:"如果提交之后、回复之前进程崩了，顾客会怎样？",answer:"顾客没收到回复，但订单已经保存。重试要用同一个请求键，服务端会取回原单而不是再下一单（见「同键改数量」）。"}},
      {ask:"原项目的 Database.transaction 是怎么做到「要么全成、要么全撤」的？",
        answer:"进入时执行 BEGIN IMMEDIATE，with 块正常结束就 commit；任何异常都 rollback 再抛出。业务代码不需要手动管提交。",
        followUp:{ask:"为什么用 BEGIN IMMEDIATE 而不是普通 BEGIN？",answer:"IMMEDIATE 一开始就拿写锁，避免事务中途才升级锁时撞上别的写入、导致 SQLITE_BUSY。"}},
      {ask:"回滚之后，库存为什么不需要「加回去」？",
        answer:"扣库存写在草稿（事务内）里，从未提交。回滚就是丢掉草稿，已保存的账本里库存一直是 1。"}
    ],
    deep:{
      label:"原项目对照",
      lead:"草稿/已保存的比喻对应数据库的事务：暂写在提交前只对自己可见，提交后一次性生效，回滚就当没发生过。",
      compare:[
        ["草稿","structuredClone(saved)","BEGIN 后的连接：改动暂存在事务里"],
        ["提交","saved = draft","connection.commit()"],
        ["回滚","return saved（丢掉 draft）","connection.rollback()"],
        ["失败信号","if 分支","raise 异常，with 块捕获后回滚"],
        ["真实 SQL","无","在线实验台在浏览器里真的执行 BEGIN/INSERT/UPDATE/ROLLBACK"]],
      snippet:{file:"app/db.py · Database.transaction", href:"https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/db.py#L74-L83",
        code:`@contextmanager
def transaction(self):
    with self.connection() as connection:
        connection.execute("BEGIN IMMEDIATE")
        try:
            yield connection
            connection.commit()
        except BaseException:
            connection.rollback()
            raise`,
        note:"业务代码写在 with 里；正常退出就提交，异常就回滚并把异常继续抛出。"},
      pitfalls:[
        "事务不是「补偿」：回滚不是再去执行一遍反向操作，而是撤销未提交的改动。",
        "**外部调用别放进事务**：发邮件、调第三方接口慢且不可回滚，会拉长锁持有时间。",
        "提交前崩掉，什么都没发生；提交后崩掉，数据已在。区别只在 commit 那一刻。"]
    }
  },
  {
    id:"outbox", group:"教学扩展", title:"Outbox 和重试", tags:["Outbox","幂等消费","重试"], level:"进阶",
    question:"订单已保存，积分也发了，但确认回复丢了，再发一次会怎样？",
    concept:"Outbox 是待发送任务表。把任务和订单一起保存；发放方要记得已经处理过的事件号。",
    input:"只改变积分服务的首次回复是否送达，对照重发前后的积分。",
    boundary:"浏览器模拟 · Outbox 和积分都是教学扩展，未作为销售原项目功能。内存记录不具备断电后恢复能力。",
    quizzes:[
      {prompt:"没有收到回复时，哪些做法正确？",options:[
        ["重发沿用同一事件号",true,"接收方据此识别旧事件。"],
        ["一律再加 10 分",false,"上次可能已经加过分。"],
        ["接收记录和积分应一起保存",true,"否则崩溃可能留下只做了一半的结果。"]]},
      {prompt:"为什么要把「待发任务」和订单一起保存？",options:[
        ["这样任务不会因为进程崩溃而丢失",true,"两者在同一个事务里提交，有单必有消息。"],
        ["为了让发送更快",false,"发送速度与此无关。"],
        ["为了替代事务",false,"它依赖事务，不是替代。"]]},
      {prompt:"接收方怎样识别「这个事件我已经处理过」？",options:[
        ["按事件内容里有没有「积分」两个字",false,"内容相同不代表是同一次事件。"],
        ["按事件号：处理前先记下事件号，再发",true,"收件记录和业务写入在同一个事务里。"],
        ["按发送方的时间戳",false,"重发时时间戳会变，不能用来识别。"]]}
    ],
    interviews:[
      {ask:"待发是否代表积分一定还没到账？",
        answer:"不一定。它只说明发送方还没确认完成；接收方可能已经完成了发放，只是回执丢了。",
        followUp:{ask:"所以重发时接收方必须怎么做？",answer:"幂等：按事件号先查「是否已处理」，已处理就直接回执成功，不再加分。"}},
      {ask:"接收方「记下已处理」和「加积分」为什么要在同一个事务？",
        answer:"否则两步之间崩溃，会留下「加了分但没记」或「记了但没加分」：前者导致重发时再加一次，后者导致永远少加。"},
      {ask:"Outbox 模式解决了什么问题？",
        answer:"「写库」和「发消息」不在同一个事务里，可能在写库后、发消息前崩溃。把消息先写进同一张库的 Outbox 表并一起提交，再由后台扫描发送，就保证「有单必有消息」。"}
    ],
    deep:{
      label:"原项目对照",
      lead:"教学模型用数组模拟 Outbox 和接收记录；真实系统里 Outbox 是与业务表同库的一张表，靠事务一起提交、靠事件号幂等。下面是在线实验台真正执行的 SQL。",
      compare:[
        ["Outbox","数组：待发事件","与业务表同库的一张表，与订单一起提交"],
        ["发送","sender 状态切换","后台进程扫描未完成行，调用接收方，收到回执后标记完成"],
        ["幂等","received 记录事件号","接收方把「已处理事件号」和业务写入放在同一事务"],
        ["回执丢失","sender 仍为待发","标记未更新，下次扫描重发；接收方按事件号去重"]],
      snippet:{file:"在线实验台 · 两个独立的内存 SQLite（发送方 / 接收方）",
        code:`-- 发送方：订单和待发消息一起提交
BEGIN; INSERT INTO orders VALUES (101); INSERT INTO outbox VALUES ('E101', 0); COMMIT;
-- 接收方：收件记录和加分在同一个事务里
BEGIN;
INSERT OR IGNORE INTO receipts VALUES ('E101');   -- 已收过则插入被忽略
SELECT changes();                                 -- 新增收件记录数为 1 才加分
UPDATE wallet SET points = points + 10;
COMMIT;
-- 发送方收到回执后才标记
UPDATE outbox SET sent = 1 WHERE event = 'E101';`,
        note:"在线实验台用两个内存库分别扮演发送方和接收方，SQL 由浏览器里的 SQLite 真正执行。"},
      pitfalls:[
        "**重发前先问接收方有没有做过**：没有幂等消费的重试就是重复加分。",
        "Outbox 行要和业务写入**同一个事务**提交，否则「有单无消息」仍可能发生。",
        "回执丢失不等于处理失败：发送方看到的「待发」只是它自己的视角。"]
    }
  },
  {
    id:"ok", group:"网络", title:"HTTP 200 · 读取成功", tags:["HTTP","GET","状态码"], level:"入门",
    question:"打开订单详情，浏览器凭什么知道查到了？",
    concept:"HTTP 是请求与回复的约定。GET 表示读取；200 是回复中的状态码，在这里表示查到了订单。",
    input:"只改订单是否存在，比较状态码和回复正文。",
    boundary:"浏览器模拟 · 生成示例回复，没有发送真实 HTTP 请求。销售原项目的 GET /orders/{order_id} 调用 order_detail。",
    quizzes:[
      {prompt:"读详情收到 200，能知道什么？",options:[
        ["本次读取成功",true,"状态码描述当前请求。"],
        ["一定新建了订单",false,"这里用 GET 读取旧记录。"],
        ["还应看返回的订单内容",true,"状态码不是订单本身。"]]},
      {prompt:"GET 请求一般不应该做什么？",options:[
        ["修改订单状态",true,"GET 应该是安全、幂等的读取。"],
        ["按订单号查询",false,"这正是 GET 该做的事。"],
        ["返回订单内容",false,"读取结果随回复返回。"]]},
      {prompt:"200 和 204 的区别？",options:[
        ["200 通常带正文，204 表示成功但没有正文",true,"204 No Content 常用于删除成功等场景。"],
        ["204 表示部分成功",false,"部分成功不是 204 的含义。"],
        ["200 只能用于 GET",false,"POST、PUT 的成功也可以回 200。"]]}
    ],
    interviews:[
      {ask:"找不到这笔单时为什么是 404？",
        answer:"404 表示请求的订单不存在，不能用成功且有详情的回复代替。",
        followUp:{ask:"401、403、404 的区别？",answer:"401 没登录（未认证）；403 登录了但没权限；404 资源不存在（有时故意用 404 隐藏无权限的资源）。"}},
      {ask:"GET 是「安全且幂等」的，什么意思？",
        answer:"安全：不改变服务端状态；幂等：执行一次和执行多次效果相同。所以浏览器可以预取、缓存、重试 GET。"},
      {ask:"原项目 order_detail 为什么要查两张表？",
        answer:"订单头（id、status、total）在 orders，明细在 order_items；先查头，再按 order_id 查明细拼成一份回复。"}
    ],
    deep:{
      label:"延伸阅读",
      lead:"课程函数只生成一份示例回复；真实接口由 Web 框架解析路由、序列化模型并写出状态码。",
      extras:[
        ["FastAPI 的 GET 路由","原项目 `@app.get(\"/orders/{order_id}\")` 把路径参数转成字符串，函数返回值经 response_model 校验后序列化成 JSON，默认状态码 200。"],
        ["状态码分类","2xx 成功、3xx 重定向、4xx 客户端问题、5xx 服务端问题。200 OK、201 Created、204 No Content 都属于成功。"],
        ["读取也要防并发写？","原项目读详情用 read_snapshot：BEGIN 后多次查询读同一个快照，并开 PRAGMA query_only=ON 禁止写入。"]]
    }
  },
  {
    id:"created", group:"网络", title:"HTTP 201 · 创建成功", tags:["HTTP","POST","201 vs 409"], level:"入门",
    question:"第一次买到货，接口用什么数字表示订单已经建好？",
    concept:"HTTP 201 表示成功创建资源，这里的资源就是订单。库存已售罄时，本例回 409，表示与当前库存冲突。",
    input:"只改下单前是否有库存，看创建成功和冲突的回复。",
    boundary:"浏览器模拟 · 本课演示首次创建。原项目的 POST /orders 在同键同内容重试成功时也回 201；「同键改数量」课用 200 帮你区分取回旧单和首次创建。",
    quizzes:[
      {prompt:"关于首次下单的回复，哪些正确？",options:[
        ["201 表明新订单建立",true,"这是一次成功创建。"],
        ["售罄也回 201",false,"没有创建订单。"],
        ["查详情常用 200",true,"读取成功不等于新建。"]]},
      {prompt:"201 响应通常还应带什么？",options:[
        ["新建资源的内容或地址",true,"原项目返回 order_detail，顾客据此拿到订单号。"],
        ["一个错误码",false,"错误码属于 4xx/5xx 回复。"],
        ["库存不足的提示",false,"库存不足不会创建成功，是 409。"]]},
      {prompt:"下面哪种情况应回 409？",options:[
        ["库存不足，整单未创建",true,"请求合法，但与当前库存冲突。"],
        ["请求体里件数写成了 -1",false,"请求本身不合法，是 400/422。"],
        ["顾客没有登录",false,"未认证是 401。"]]}
    ],
    interviews:[
      {ask:"服务端已返回 201，但回复在途中丢了，能用新请求号再买吗？",
        answer:"不要仅因超时就换号。沿用原键重试，服务端可以识别原订单。",
        followUp:{ask:"如果顾客执意换号重试，会怎样？",answer:"服务端会当成新单再扣一次库存；库存不够时反而回 409，造成「买了两次」或「看起来失败但其实成功」的混乱。"}},
      {ask:"为什么 POST /orders 创建成功回 201，而不是 200？",
        answer:"201 明确表示「创建了新资源」，调用方可以据此决定提示文案和后续跳转。原项目在路由上写 status_code=201，所以同键重试取回旧单也回 201。"},
      {ask:"422 和 409 的区别？",
        answer:"422（或 400）是请求本身不合法，比如件数是负数，进不了业务逻辑；409 是请求合法但和当前状态冲突，比如库存不够。"}
    ],
    deep:{
      label:"延伸阅读",
      lead:"课程函数用一个数字模拟状态码；真实接口由路由声明状态码，失败通过异常变成 4xx。",
      extras:[
        ["路由上固定 201","`@app.post(\"/orders\", status_code=201, response_model=OrderRead)`：只要函数正常返回，状态码就是 201。失败走 BusinessError → HTTPException，变成 4xx。"],
        ["幂等重试也回 201","同键同内容时 place_order 返回旧单，路由照样回 201；调用方要靠订单号判断是否新单。"],
        ["Location 头","RFC 9110 建议 201 响应带 Location 指向新资源；本课用返回体里的订单号即可定位。"]]
    }
  },
  {
    id:"tcp", group:"网络", title:"TCP 重传和业务重试", tags:["TCP","重传","幂等"], level:"进阶",
    question:"网络补送丢失的数据，和顾客再点一次下单，是同一回事吗？",
    concept:"TCP 按序号把字节交付给应用；同一段重传不再交付。重新发 HTTP 请求是另一段新的应用数据。",
    input:"只改第二次送来的是什么：同一段数据，或新的请求。",
    boundary:"浏览器模拟 · 不发网络包，不模拟真实握手、拥塞、乱序或完整序号空间。",
    quizzes:[
      {prompt:"哪些操作可能再次执行下单逻辑？",options:[
        ["应用再发一次完整请求",true,"服务端可能再次执行接口。"],
        ["TCP 补送同一段就必然多一单",false,"重复字节不会再交付。"],
        ["业务键可用于识别应用重试",true,"传输层可靠不能代替业务去重。"]]},
      {prompt:"TCP 重传同一段数据，应用层会不会收到两份？",options:[
        ["不会，重复的序号不再交付",true,"接收方按序号去重。"],
        ["会，所以应用要自己去重",false,"这是 UDP 或应用层重试才需要面对的问题。"],
        ["取决于应用",false,"TCP 的交付语义由协议保证。"]]},
      {prompt:"为什么 TCP 可靠，下单却还要幂等键？",options:[
        ["因为 TCP 可能丢数据",false,"TCP 会重传，丢的不是数据本身。"],
        ["因为业务重试是另一段新的应用数据，TCP 不知道它们是同一笔意图",true,"TCP 只保证字节到达，不保证业务只执行一次。"],
        ["因为 HTTP 不可靠",false,"HTTP 基于 TCP，丢的是整个回复或连接。"]]}
    ],
    interviews:[
      {ask:"TCP 可靠能保证订单只建一次吗？",
        answer:"不能。它负责字节流的交付，不负责识别两份有效请求是否是在买同一单。",
        followUp:{ask:"那超时之后客户端重发，TCP 层面发生了什么？",answer:"如果连接还在，重发的是一段新的字节流；如果连接已断，重新握手再发。两种情况服务端都会收到一个完整的、合法的新请求。"}},
      {ask:"什么情况下应用层会重试？",
        answer:"没收到回复（超时）、连接被重置、5xx。每种情况下服务端可能已经执行过了，所以重试必须带同一个幂等键。"},
      {ask:"TCP 的「按序交付」和 UDP 的「数据报」在接收端代码上有什么差别？",
        answer:"TCP 读到的是连续字节流，需要自己切消息边界；UDP 一次收到一份完整数据报，但可能丢、可能乱序。"}
    ],
    deep:{
      label:"延伸阅读",
      lead:"课程函数用序号和暂存区模拟一次到达过程；真实 TCP 还有握手、拥塞窗口和超时重传。",
      extras:[
        ["序号与确认","TCP 给每个字节编号，接收方确认已收到的位置；发送方超时未确认就重传。重复的序号会被接收方丢弃，不交给应用。"],
        ["Nagle 与延迟","小包合并发送能减少网络开销，但会增加等待；交互式服务常设置 TCP_NODELAY。"],
        ["重试与幂等","HTTP 客户端重试（如网络超时重发 POST）必须配幂等键；否则 TCP 再可靠也挡不住重复下单。"]]
    }
  },
  {
    id:"tree", group:"索引", title:"B+ 树的叶子和路标", tags:["B+ 树","索引","范围查询"], level:"进阶",
    question:"订单号 30 既出现在上层又在底层，为什么不是两笔订单？",
    concept:"底层叶子保存有序键，上层的键负责指路。相邻叶子还会相连，便于顺序读取。",
    input:"插入相同的四个键，只改查询：找 30，或找 15 到 35。",
    boundary:"浏览器执行 JS · 教学模型只演示一次叶子分裂和查询，不是数据库存储引擎。",
    quizzes:[
      {prompt:"上层的 30 是什么意思？",options:[
        ["是右叶最小键的路标",true,"用它决定走哪一侧。"],
        ["增加了一笔订单",false,"数据仍只在叶子里计算。"],
        ["范围查询可以沿叶子链继续读",true,"不必每取一个值都从顶上重找。"]]},
      {prompt:"范围查询 15–35 查到 30 后，下一步怎么做？",options:[
        ["沿叶子链读下一个叶子，看到 40 超界就停",true,"叶子有序，后面的键只会更大。"],
        ["回到根重新查 31",false,"范围查询不需要回根。"],
        ["从头扫描所有叶子",false,"那又变回全表扫描。"]]},
      {prompt:"叶子分裂时，上层新出现的键来自哪里？",options:[
        ["右叶子的最小键",true,"路标指向右侧子树，所以取右叶最小键。"],
        ["随机生成",false,"路标必须与叶子里的键对应。"],
        ["左叶子的最大键",false,"那会指向左侧子树，起不到分流作用。"]]}
    ],
    interviews:[
      {ask:"查 15 到 35，四个键 10、20、30、40 中应取哪些？",
        answer:"20 和 30。读到 40 已经超过右边界。",
        followUp:{ask:"数据库怎么知道可以停？",answer:"叶子有序；当前键大于右边界，后面的只会更大，直接结束。"}},
      {ask:"为什么数据只放叶子，上层只放路标？",
        answer:"上层节点越小，一次页读取能装的路标越多，树就越矮；叶子之间再链起来，范围查询不用回根。"},
      {ask:"为什么 B+ 树比二叉搜索树更适合数据库？",
        answer:"磁盘按页读写，B+ 树一个节点就是一页、包含很多路标，树高很低（3–4 层）；二叉树每个节点只有两个分支，树高与 log₂(n) 成正比，页读取次数多得多。"}
    ],
    deep:{
      label:"延伸阅读",
      lead:"课程函数演示一次叶子分裂；数据库存储引擎里的 B+ 树按页组织、自底向上分裂。",
      extras:[
        ["SQLite 的页","每页默认 4096 字节；叶子和内部页都是 B 树节点，根页号记在 sqlite_master。"],
        ["整数主键","INTEGER PRIMARY KEY 就是 rowid，整棵表是一棵按 rowid 排序的 B 树。"],
        ["范围查询与 ORDER BY","索引本身有序，范围查询和 ORDER BY 可以直接沿叶子链读取，不用额外排序。"]]
    }
  },
  {
    id:"twosum", group:"算法", title:"哈希表查补数", tags:["哈希表","两数之和","O(n)"], level:"入门",
    question:"哪两项小票金额加起来刚好等于目标金额？",
    concept:"哈希表是按键取值的备忘录。先查还差的金额，再记下当前金额的位置。",
    input:"换成两项都是 3 的小票、目标为 6，观察得到的是哪两个位置。",
    boundary:"浏览器执行 JS · 直接执行 Map 查找，不调用线上判题。",
    quizzes:[
      {prompt:"为什么先查再记？",options:[
        ["不把当前项用两次",true,"表里只含先前位置。"],
        ["重复金额也可有解",true,"两个 3 可以位于两个位置。"],
        ["必须先排序",false,"查的是键，不依赖数组顺序。"]]},
      {prompt:"这个解法的时间复杂度和额外空间是？",options:[
        ["时间 O(n)、空间 O(n)",true,"每个元素一次查、一次记；哈希表最多存 n 项。"],
        ["时间 O(n²)、空间 O(1)",false,"那是暴力双重循环。"],
        ["时间 O(1)、空间 O(1)",false,"至少要看完所有元素。"]]},
      {prompt:"目标为 6，数组 [3, 3]。先查再记，会返回哪两个位置？",options:[
        ["下标 0 和 1",true,"处理第二个 3 时，表里已有第一个 3。"],
        ["下标 0 和 0",false,"当前项还没记入表，不会找到自己。"],
        ["无解",false,"两个 3 之和等于 6。"]]}
    ],
    interviews:[
      {ask:"用额外空间换到了什么？",
        answer:"用最多 n 个键值对，省去反复扫描前面的项；平均查找为常数时间，整体平均 O(n)。",
        followUp:{ask:"哈希表最坏情况呢？",answer:"大量键冲突时退化为 O(n)，整体 O(n²)；好的哈希函数和扩容让这种情况很少见。"}},
      {ask:"为什么先查再记？",
        answer:"不把当前项用两次。如果先记，target=6、当前项 3 时会找到自己。"},
      {ask:"如果数组有序，有没有空间 O(1) 的方法？",
        answer:"双指针：一头一尾，和小于目标就左指针右移，大于就右指针左移。时间 O(n)，但需要先排序（排序本身 O(n log n)）。"}
    ],
    deep:{
      label:"延伸阅读",
      lead:"课程函数直接执行 Map 查找；面试里这题常被追问复杂度、变体和哈希表的实现。",
      extras:[
        ["LeetCode 1. 两数之和","原题要求返回下标，所以哈希表存「值 → 下标」。"],
        ["变体：两数之差","求 a - b = target 时仍是一遍哈希：查 current - target 和 current + target。"],
        ["Python 的 dict","基于开放寻址的哈希表，平均 O(1)；`setdefault` 或 `dict.get` 可以一次完成查补与插入。"]]
    }
  },
  {
    id:"binary", group:"算法", title:"二分查找", tags:["二分","有序数组","O(log n)"], level:"入门",
    question:"订单号已经排好，怎样不用逐项对照就找到一个号？",
    concept:"二分查找先比较区间中点。因为有序，可以连同中点一起排除不可能的一侧。",
    input:"只改目标订单号，从存在的 40 改成不存在的 25。",
    boundary:"浏览器执行 JS · 直接执行搜索，不调用线上判题。",
    quizzes:[
      {prompt:"二分什么时候可以结束？",options:[
        ["中点就是目标时",true,"直接返回该位置。"],
        ["只要第一次没找到",false,"另一侧尚未排除。"],
        ["左边界超过右边界时",true,"区间里已经没有候选位置。"]]},
      {prompt:"在 1024 个元素里二分查找，最多比较大约几次？",options:[
        ["约 10 次",true,"2¹⁰ = 1024，每次比较排除一半。"],
        ["约 1024 次",false,"那是逐项查找。"],
        ["约 512 次",false,"二分远快于此。"]]},
      {prompt:"目标 25 不在 [10, 20, 30, 40] 里，循环何时结束？",options:[
        ["left 超过 right",true,"区间为空，没有候选。"],
        ["第一次比较中点 20 不等",false,"还要继续在右侧找。"],
        ["查到数组末尾",false,"二分不会逐个走到末尾。"]]}
    ],
    interviews:[
      {ask:"如果更新边界时不排除刚比较的中点呢？",
        answer:"只剩一个候选时，区间可能不再收缩，导致循环停不下来。",
        followUp:{ask:"mid 用 (left + right) // 2 在什么情况下会溢出？",answer:"两者都很大时相加可能超过整数上限；Java 用 left + (right - left) / 2，Python 整数不溢出。"}},
      {ask:"二分的前提是什么？排好序的代价算不算？",
        answer:"必须有序。如果只查一次，先排序 O(n log n) 再二分不如直接线性扫；查很多次时排序的代价可以摊薄。"},
      {ask:"数据库里用得上二分吗？",
        answer:"B+ 树的每个节点内部按键有序，查找时先在节点内二分定位下一个子页，再往下走。"}
    ],
    deep:{
      label:"延伸阅读",
      lead:"课程函数执行真实的二分；工程里直接用标准库，面试里常被追问边界写法。",
      extras:[
        ["Python 的 bisect","`bisect_left` / `bisect_right` 在有序列表里找插入点；`insort` 同时插入。"],
        ["左闭右开写法","`while left < right`，`mid = (left + right) // 2`；边界更难写错。"],
        ["变体：找第一个 ≥ target","即 bisect_left；查「最后一个 ≤ target」则用 bisect_right - 1。"]]
    }
  }
];
