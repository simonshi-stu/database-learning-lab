const salesReplays = [
  {
    "id": "sale-create",
    "title": "第一次下单：买两件茶",
    "steps": [
      {
        "stage": "账本",
        "title": "发请求前：已提交的账本",
        "note": "实验用独立的只读连接，在同一快照中查库存、订单、明细和流水。",
        "values": {
          "茶库存（件）": 3,
          "咖啡库存（件）": 0,
          "订单数": 0,
          "明细行数": 0,
          "销售流水（件）": "无"
        }
      },
      {
        "stage": "请求",
        "title": "客户提交购物清单",
        "note": "取自这次 HTTP 请求的正文。请求键让服务识别同一笔下单。",
        "values": {
          "接口": "POST /orders",
          "请求键": "first-order",
          "购买": "商品 1 × 2 件"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/schemas.py#L43-L56"
      },
      {
        "stage": "处理",
        "title": "用请求键找旧单",
        "note": "实验在同一事务内另查旧单，若找到就展示原来的购物清单。源码比较两份清单的摘要来判断内容是否相同。",
        "values": {
          "请求键": "first-order",
          "找到旧单": "否"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L76-L84"
      },
      {
        "stage": "处理",
        "title": "先建一张待结算的订单",
        "note": "订单头刚写入；这里读到的是事务内金额，还没有提交。",
        "values": {
          "请求键": "first-order",
          "暂记金额（分）": 0
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L85-L88"
      },
      {
        "stage": "处理",
        "title": "库存够才扣",
        "note": "改动行数来自扣库存语句；余量在语句执行后从同一连接读取。改动 0 行会触发整单回滚。",
        "values": {
          "商品号": 1,
          "想买（件）": 2,
          "改动行数": 1,
          "事务内余量（件）": 1
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L89-L96"
      },
      {
        "stage": "处理",
        "title": "记下卖了什么、库存为何减少",
        "note": "销售流水刚写入；用同一连接读取本单明细和这笔流水，两者都尚未提交。",
        "values": {
          "明细数量（件）": 2,
          "单价（分）": 1250,
          "流水变动（件）": -2
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L97-L101"
      },
      {
        "stage": "处理",
        "title": "把明细金额汇总到订单",
        "note": "服务写回总价后，实验从事务内的订单读取金额。",
        "values": {
          "订单金额（分）": 2500
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L97-L103"
      },
      {
        "stage": "处理",
        "title": "事务提交",
        "note": "原项目的事务已正常退出；接下来可以从独立连接核对。",
        "values": {
          "请求键": "first-order"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/db.py#L74-L83"
      },
      {
        "stage": "结果",
        "title": "客户收到订单详情",
        "note": "读取实际回包；长订单号统一用短名显示，相同短名就是同一订单。此接口成功时返回 201，包括同内容重发。",
        "values": {
          "HTTP": 201,
          "订单号（短名）": "首单",
          "状态": "PLACED",
          "总价（分）": 2500
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/main.py#L132-L134"
      },
      {
        "stage": "账本",
        "title": "收到回包后：再查已提交的账本",
        "note": "实验用独立的只读连接，在同一快照中查库存、订单、明细和流水。",
        "values": {
          "茶库存（件）": 1,
          "咖啡库存（件）": 0,
          "订单数": 1,
          "明细行数": 1,
          "销售流水（件）": "-2"
        }
      }
    ]
  },
  {
    "id": "sale-retry",
    "title": "原样重发：拿回同一张订单",
    "steps": [
      {
        "stage": "账本",
        "title": "发请求前：已提交的账本",
        "note": "实验用独立的只读连接，在同一快照中查库存、订单、明细和流水。",
        "values": {
          "茶库存（件）": 1,
          "咖啡库存（件）": 0,
          "订单数": 1,
          "明细行数": 1,
          "销售流水（件）": "-2"
        }
      },
      {
        "stage": "请求",
        "title": "客户提交购物清单",
        "note": "取自这次 HTTP 请求的正文。请求键让服务识别同一笔下单。",
        "values": {
          "接口": "POST /orders",
          "请求键": "first-order",
          "购买": "商品 1 × 2 件"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/schemas.py#L43-L56"
      },
      {
        "stage": "处理",
        "title": "用请求键找旧单",
        "note": "实验在同一事务内另查旧单，若找到就展示原来的购物清单。源码比较两份清单的摘要来判断内容是否相同。",
        "values": {
          "请求键": "first-order",
          "找到旧单": "是",
          "旧单明细": "商品 1 × 2 件"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L76-L84"
      },
      {
        "stage": "处理",
        "title": "找到原单，重新读详情",
        "note": "服务进入了内容相同的分支。这里从同一条旧订单读出状态与总价。",
        "values": {
          "原单状态": "PLACED",
          "原单总价（分）": 2500
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L76-L84"
      },
      {
        "stage": "处理",
        "title": "事务提交",
        "note": "原项目的事务已正常退出；接下来可以从独立连接核对。",
        "values": {
          "请求键": "first-order"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/db.py#L74-L83"
      },
      {
        "stage": "结果",
        "title": "客户收到订单详情",
        "note": "读取实际回包；长订单号统一用短名显示，相同短名就是同一订单。此接口成功时返回 201，包括同内容重发。",
        "values": {
          "HTTP": 201,
          "订单号（短名）": "首单",
          "状态": "PLACED",
          "总价（分）": 2500
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/main.py#L132-L134"
      },
      {
        "stage": "账本",
        "title": "收到回包后：再查已提交的账本",
        "note": "实验用独立的只读连接，在同一快照中查库存、订单、明细和流水。",
        "values": {
          "茶库存（件）": 1,
          "咖啡库存（件）": 0,
          "订单数": 1,
          "明细行数": 1,
          "销售流水（件）": "-2"
        }
      }
    ]
  },
  {
    "id": "sale-conflict",
    "title": "请求键没换，却改了数量",
    "steps": [
      {
        "stage": "账本",
        "title": "发请求前：已提交的账本",
        "note": "实验用独立的只读连接，在同一快照中查库存、订单、明细和流水。",
        "values": {
          "茶库存（件）": 1,
          "咖啡库存（件）": 0,
          "订单数": 1,
          "明细行数": 1,
          "销售流水（件）": "-2"
        }
      },
      {
        "stage": "请求",
        "title": "客户提交购物清单",
        "note": "取自这次 HTTP 请求的正文。请求键让服务识别同一笔下单。",
        "values": {
          "接口": "POST /orders",
          "请求键": "first-order",
          "购买": "商品 1 × 1 件"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/schemas.py#L43-L56"
      },
      {
        "stage": "处理",
        "title": "用请求键找旧单",
        "note": "实验在同一事务内另查旧单，若找到就展示原来的购物清单。源码比较两份清单的摘要来判断内容是否相同。",
        "values": {
          "请求键": "first-order",
          "找到旧单": "是",
          "旧单明细": "商品 1 × 2 件"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L76-L84"
      },
      {
        "stage": "处理",
        "title": "整笔事务回滚",
        "note": "异常退出了原项目的事务；这笔请求的临时写入不会留在账上。",
        "values": {
          "请求键": "first-order"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/db.py#L74-L83"
      },
      {
        "stage": "结果",
        "title": "客户收到拒单原因",
        "note": "读取实际 HTTP 回包中的错误码和说明。",
        "values": {
          "HTTP": 409,
          "错误码": "IDEMPOTENCY_CONFLICT",
          "说明": "同一幂等键对应不同订单"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/main.py#L65-L67"
      },
      {
        "stage": "账本",
        "title": "收到回包后：再查已提交的账本",
        "note": "实验用独立的只读连接，在同一快照中查库存、订单、明细和流水。",
        "values": {
          "茶库存（件）": 1,
          "咖啡库存（件）": 0,
          "订单数": 1,
          "明细行数": 1,
          "销售流水（件）": "-2"
        }
      }
    ]
  },
  {
    "id": "sale-rollback",
    "title": "咖啡缺货，茶也一起退回",
    "steps": [
      {
        "stage": "账本",
        "title": "发请求前：已提交的账本",
        "note": "实验用独立的只读连接，在同一快照中查库存、订单、明细和流水。",
        "values": {
          "茶库存（件）": 1,
          "咖啡库存（件）": 0,
          "订单数": 1,
          "明细行数": 1,
          "销售流水（件）": "-2"
        }
      },
      {
        "stage": "请求",
        "title": "客户提交购物清单",
        "note": "取自这次 HTTP 请求的正文。请求键让服务识别同一笔下单。",
        "values": {
          "接口": "POST /orders",
          "请求键": "mixed-order",
          "购买": "商品 1 × 1 件、商品 2 × 1 件"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/schemas.py#L43-L56"
      },
      {
        "stage": "处理",
        "title": "用请求键找旧单",
        "note": "实验在同一事务内另查旧单，若找到就展示原来的购物清单。源码比较两份清单的摘要来判断内容是否相同。",
        "values": {
          "请求键": "mixed-order",
          "找到旧单": "否"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L76-L84"
      },
      {
        "stage": "处理",
        "title": "先建一张待结算的订单",
        "note": "订单头刚写入；这里读到的是事务内金额，还没有提交。",
        "values": {
          "请求键": "mixed-order",
          "暂记金额（分）": 0
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L85-L88"
      },
      {
        "stage": "处理",
        "title": "库存够才扣",
        "note": "改动行数来自扣库存语句；余量在语句执行后从同一连接读取。改动 0 行会触发整单回滚。",
        "values": {
          "商品号": 1,
          "想买（件）": 1,
          "改动行数": 1,
          "事务内余量（件）": 0
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L89-L96"
      },
      {
        "stage": "处理",
        "title": "记下卖了什么、库存为何减少",
        "note": "销售流水刚写入；用同一连接读取本单明细和这笔流水，两者都尚未提交。",
        "values": {
          "明细数量（件）": 1,
          "单价（分）": 1250,
          "流水变动（件）": -1
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L97-L101"
      },
      {
        "stage": "处理",
        "title": "库存够才扣",
        "note": "改动行数来自扣库存语句；余量在语句执行后从同一连接读取。改动 0 行会触发整单回滚。",
        "values": {
          "商品号": 2,
          "想买（件）": 1,
          "改动行数": 0,
          "事务内余量（件）": 0
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L89-L96"
      },
      {
        "stage": "处理",
        "title": "整笔事务回滚",
        "note": "异常退出了原项目的事务；这笔请求的临时写入不会留在账上。",
        "values": {
          "请求键": "mixed-order"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/db.py#L74-L83"
      },
      {
        "stage": "结果",
        "title": "客户收到拒单原因",
        "note": "读取实际 HTTP 回包中的错误码和说明。",
        "values": {
          "HTTP": 409,
          "错误码": "INSUFFICIENT_STOCK",
          "说明": "库存不足，整单未创建"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/main.py#L65-L67"
      },
      {
        "stage": "账本",
        "title": "收到回包后：再查已提交的账本",
        "note": "实验用独立的只读连接，在同一快照中查库存、订单、明细和流水。",
        "values": {
          "茶库存（件）": 1,
          "咖啡库存（件）": 0,
          "订单数": 1,
          "明细行数": 1,
          "销售流水（件）": "-2"
        }
      }
    ]
  },
  {
    "id": "sale-race",
    "title": "最后一件茶，两个客户同时买",
    "steps": [
      {
        "stage": "账本",
        "title": "发请求前：已提交的账本",
        "note": "实验用独立的只读连接，在同一快照中查库存、订单、明细和流水。",
        "values": {
          "茶库存（件）": 1,
          "咖啡库存（件）": 0,
          "订单数": 1,
          "明细行数": 1,
          "销售流水（件）": "-2"
        }
      },
      {
        "stage": "请求",
        "title": "两个客户同时抢最后一件",
        "note": "两个 POST /orders 都进入服务后，实验才同时放行。以下按实际拿到数据库写锁的顺序展示。",
        "values": {
          "race-key-A": "商品 1 × 1 件",
          "race-key-B": "商品 1 × 1 件"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/main.py#L132-L134"
      },
      {
        "stage": "处理",
        "title": "用请求键找旧单",
        "note": "实验在同一事务内另查旧单，若找到就展示原来的购物清单。源码比较两份清单的摘要来判断内容是否相同。",
        "values": {
          "请求键": "race-key-A",
          "找到旧单": "否"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L76-L84"
      },
      {
        "stage": "处理",
        "title": "先建一张待结算的订单",
        "note": "订单头刚写入；这里读到的是事务内金额，还没有提交。",
        "values": {
          "请求键": "race-key-A",
          "暂记金额（分）": 0
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L85-L88"
      },
      {
        "stage": "处理",
        "title": "库存够才扣",
        "note": "改动行数来自扣库存语句；余量在语句执行后从同一连接读取。改动 0 行会触发整单回滚。",
        "values": {
          "商品号": 1,
          "想买（件）": 1,
          "改动行数": 1,
          "事务内余量（件）": 0
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L89-L96"
      },
      {
        "stage": "处理",
        "title": "记下卖了什么、库存为何减少",
        "note": "销售流水刚写入；用同一连接读取本单明细和这笔流水，两者都尚未提交。",
        "values": {
          "明细数量（件）": 1,
          "单价（分）": 1250,
          "流水变动（件）": -1
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L97-L101"
      },
      {
        "stage": "处理",
        "title": "把明细金额汇总到订单",
        "note": "服务写回总价后，实验从事务内的订单读取金额。",
        "values": {
          "订单金额（分）": 1250
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L97-L103"
      },
      {
        "stage": "处理",
        "title": "事务提交",
        "note": "原项目的事务已正常退出；接下来可以从独立连接核对。",
        "values": {
          "请求键": "race-key-A"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/db.py#L74-L83"
      },
      {
        "stage": "处理",
        "title": "用请求键找旧单",
        "note": "实验在同一事务内另查旧单，若找到就展示原来的购物清单。源码比较两份清单的摘要来判断内容是否相同。",
        "values": {
          "请求键": "race-key-B",
          "找到旧单": "否"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L76-L84"
      },
      {
        "stage": "处理",
        "title": "先建一张待结算的订单",
        "note": "订单头刚写入；这里读到的是事务内金额，还没有提交。",
        "values": {
          "请求键": "race-key-B",
          "暂记金额（分）": 0
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L85-L88"
      },
      {
        "stage": "处理",
        "title": "库存够才扣",
        "note": "改动行数来自扣库存语句；余量在语句执行后从同一连接读取。改动 0 行会触发整单回滚。",
        "values": {
          "商品号": 1,
          "想买（件）": 1,
          "改动行数": 0,
          "事务内余量（件）": 0
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L89-L96"
      },
      {
        "stage": "处理",
        "title": "整笔事务回滚",
        "note": "异常退出了原项目的事务；这笔请求的临时写入不会留在账上。",
        "values": {
          "请求键": "race-key-B"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/db.py#L74-L83"
      },
      {
        "stage": "结果",
        "title": "两份回包：一单成功，一单缺货",
        "note": "等两份 HTTP 回包都收到后一起核对，不表示回包抵达的先后。",
        "values": {
          "race-key-A": "201 · PLACED · 1250 分",
          "race-key-B": "409 · INSUFFICIENT_STOCK"
        }
      },
      {
        "stage": "账本",
        "title": "收到回包后：再查已提交的账本",
        "note": "实验用独立的只读连接，在同一快照中查库存、订单、明细和流水。",
        "values": {
          "茶库存（件）": 0,
          "咖啡库存（件）": 0,
          "订单数": 2,
          "明细行数": 2,
          "销售流水（件）": "-2、-1"
        }
      }
    ]
  },
  {
    "id": "sale-read",
    "title": "凭订单号查到首单",
    "steps": [
      {
        "stage": "账本",
        "title": "发请求前：已提交的账本",
        "note": "实验用独立的只读连接，在同一快照中查库存、订单、明细和流水。",
        "values": {
          "茶库存（件）": 0,
          "咖啡库存（件）": 0,
          "订单数": 2,
          "明细行数": 2,
          "销售流水（件）": "-2、-1"
        }
      },
      {
        "stage": "请求",
        "title": "按订单号查详情",
        "note": "GET 路径中带的是订单号。已创建的长订单号在回放里用短名显示。",
        "values": {
          "接口": "GET /orders/{order_id}",
          "订单号": "首单"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/main.py#L143-L146"
      },
      {
        "stage": "处理",
        "title": "服务先查订单，找到才读明细",
        "note": "SQLite 执行记录列出这次查询读表的先后。源码在找不到订单时直接返回错误。",
        "values": {
          "实际读表顺序": "orders → order_items"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L66-L73"
      },
      {
        "stage": "结果",
        "title": "客户读到已保存的订单",
        "note": "读取实际回包；长订单号统一用短名显示，相同短名就是同一订单。",
        "values": {
          "HTTP": 200,
          "订单号（短名）": "首单",
          "状态": "PLACED",
          "总价（分）": 2500,
          "订单明细": "商品 1 × 2 件"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/main.py#L143-L146"
      },
      {
        "stage": "账本",
        "title": "收到回包后：再查已提交的账本",
        "note": "实验用独立的只读连接，在同一快照中查库存、订单、明细和流水。",
        "values": {
          "茶库存（件）": 0,
          "咖啡库存（件）": 0,
          "订单数": 2,
          "明细行数": 2,
          "销售流水（件）": "-2、-1"
        }
      }
    ]
  },
  {
    "id": "sale-missing",
    "title": "查询一个不存在的订单号",
    "steps": [
      {
        "stage": "账本",
        "title": "发请求前：已提交的账本",
        "note": "实验用独立的只读连接，在同一快照中查库存、订单、明细和流水。",
        "values": {
          "茶库存（件）": 0,
          "咖啡库存（件）": 0,
          "订单数": 2,
          "明细行数": 2,
          "销售流水（件）": "-2、-1"
        }
      },
      {
        "stage": "请求",
        "title": "按订单号查详情",
        "note": "GET 路径中带的是订单号。已创建的长订单号在回放里用短名显示。",
        "values": {
          "接口": "GET /orders/{order_id}",
          "订单号": "missing-order"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/main.py#L143-L146"
      },
      {
        "stage": "处理",
        "title": "服务先查订单，找到才读明细",
        "note": "SQLite 执行记录列出这次查询读表的先后。源码在找不到订单时直接返回错误。",
        "values": {
          "实际读表顺序": "orders"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/service.py#L66-L73"
      },
      {
        "stage": "结果",
        "title": "没有查到这张订单",
        "note": "读取实际 HTTP 回包中的错误码和说明。",
        "values": {
          "HTTP": 404,
          "错误码": "ORDER_NOT_FOUND",
          "说明": "订单不存在"
        },
        "source": "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/app/main.py#L65-L67"
      },
      {
        "stage": "账本",
        "title": "收到回包后：再查已提交的账本",
        "note": "实验用独立的只读连接，在同一快照中查库存、订单、明细和流水。",
        "values": {
          "茶库存（件）": 0,
          "咖啡库存（件）": 0,
          "订单数": 2,
          "明细行数": 2,
          "销售流水（件）": "-2、-1"
        }
      }
    ]
  }
];
