const hotelReplays = [
  {
    "id": "hotel-booked",
    "title": "同一间套房连住两晚",
    "steps": [
      {
        "stage": "请求",
        "title": "客人想怎么住？",
        "note": "入住当天算第一晚，退房当天不占房。",
        "values": {
          "请求编号": "success",
          "入住日": "2026-12-07",
          "退房日": "2026-12-09",
          "房型": "套房",
          "可接受的床型": "king",
          "成人数": 2,
          "儿童年龄": "无"
        },
        "source": "https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_demo/server.py#L113-L126"
      },
      {
        "stage": "选房",
        "title": "同一个房号能住满这几晚吗？",
        "note": "提交前查房态，两晚的空房清单里都有 Q401。这笔预订可以从入住一直住到退房。",
        "values": {
          "2026-12-07 空房": "Q401",
          "2026-12-08 空房": "Q401"
        },
        "source": "https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/allocation.py#L223-L241"
      },
      {
        "stage": "提交",
        "title": "两晚都能住，提交预订",
        "note": "系统为同一间房逐晚写入占用，然后保存预订事件并提交。",
        "values": {
          "返回状态": "BOOKED",
          "事务结束标记": "COMMIT",
          "本次净增占用房晚数": 2,
          "逐晚写入次数": 2,
          "选中的房号": "Q401"
        },
        "source": "https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/sqlite_store.py#L233-L254"
      },
      {
        "stage": "查库",
        "title": "另开只读连接，核对 SQLite 里的结果",
        "note": "按这次的请求编号查预订、房晚和事件。有旧数据时，也逐行核对它们是否和请求前相同。",
        "values": {
          "本单保存的状态": "BOOKED",
          "本单占用的房晚": "2026-12-07 Q401、2026-12-08 Q401",
          "本单事件": "BOOKED"
        },
        "source": "https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/sqlite_store.py#L107-L118"
      }
    ]
  },
  {
    "id": "hotel-rejected",
    "title": "第二晚已被预订",
    "steps": [
      {
        "stage": "请求",
        "title": "客人想怎么住？",
        "note": "入住当天算第一晚，退房当天不占房。",
        "values": {
          "请求编号": "second-night-conflict",
          "入住日": "2026-12-09",
          "退房日": "2026-12-11",
          "房型": "套房",
          "可接受的床型": "king",
          "成人数": 2,
          "儿童年龄": "无"
        },
        "source": "https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_demo/server.py#L113-L126"
      },
      {
        "stage": "选房",
        "title": "同一个房号能住满这几晚吗？",
        "note": "客人发来请求前，另一笔预订就占了 Q401 的第二晚。第一晚空着也接不了这笔两晚的订单。",
        "values": {
          "2026-12-09 空房": "Q401",
          "2026-12-10 空房": "无"
        },
        "source": "https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/allocation.py#L223-L241"
      },
      {
        "stage": "提交",
        "title": "没有一间房能连住，提交拒绝决定",
        "note": "系统在写入第一晚之前就发现冲突。拒绝决定和事件都保存了，房间没有被这笔请求占用。",
        "values": {
          "返回状态": "REJECTED",
          "事务结束标记": "COMMIT",
          "本次净增占用房晚数": 0,
          "逐晚写入次数": 0,
          "拒绝原因": "NO_SAME_ROOM_FOR_ENTIRE_STAY"
        },
        "source": "https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/sqlite_store.py#L233-L254"
      },
      {
        "stage": "查库",
        "title": "另开只读连接，核对 SQLite 里的结果",
        "note": "按这次的请求编号查预订、房晚和事件。有旧数据时，也逐行核对它们是否和请求前相同。",
        "values": {
          "本单保存的状态": "REJECTED",
          "本单占用的房晚": "无",
          "本单事件": "REJECTED",
          "保留下来的旧预订记录数": 2,
          "保留下来的旧房晚占用数": 3,
          "这段日期仍由旧订单占用": "2026-12-10 Q401"
        },
        "source": "https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/sqlite_store.py#L107-L118"
      }
    ]
  },
  {
    "id": "hotel-split",
    "title": "每天都有空房，却住不满两晚",
    "steps": [
      {
        "stage": "请求",
        "title": "客人想怎么住？",
        "note": "入住当天算第一晚，退房当天不占房。",
        "values": {
          "请求编号": "split-night-conflict",
          "入住日": "2026-12-11",
          "退房日": "2026-12-13",
          "房型": "家庭房",
          "可接受的床型": "family",
          "成人数": 2,
          "儿童年龄": "无"
        },
        "source": "https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_demo/server.py#L113-L126"
      },
      {
        "stage": "选房",
        "title": "同一个房号能住满这几晚吗？",
        "note": "提交前查房态，第一晚只空 F302，第二晚只空 F301。客人要连住同一间，两个房号不能拼在一起。",
        "values": {
          "2026-12-11 空房": "F302",
          "2026-12-12 空房": "F301"
        },
        "source": "https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/allocation.py#L223-L241"
      },
      {
        "stage": "提交",
        "title": "没有一间房能连住，提交拒绝决定",
        "note": "系统在写入第一晚之前就发现冲突。拒绝决定和事件都保存了，房间没有被这笔请求占用。",
        "values": {
          "返回状态": "REJECTED",
          "事务结束标记": "COMMIT",
          "本次净增占用房晚数": 0,
          "逐晚写入次数": 0,
          "拒绝原因": "NO_SAME_ROOM_FOR_ENTIRE_STAY"
        },
        "source": "https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/sqlite_store.py#L233-L254"
      },
      {
        "stage": "查库",
        "title": "另开只读连接，核对 SQLite 里的结果",
        "note": "按这次的请求编号查预订、房晚和事件。有旧数据时，也逐行核对它们是否和请求前相同。",
        "values": {
          "本单保存的状态": "REJECTED",
          "本单占用的房晚": "无",
          "本单事件": "REJECTED",
          "保留下来的旧预订记录数": 4,
          "保留下来的旧房晚占用数": 4,
          "这段日期仍由旧订单占用": "2026-12-11 F301"
        },
        "source": "https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/sqlite_store.py#L107-L118"
      }
    ]
  },
  {
    "id": "hotel-fault",
    "title": "首晚写完后出故障",
    "steps": [
      {
        "stage": "请求",
        "title": "客人想怎么住？",
        "note": "入住当天算第一晚，退房当天不占房。",
        "values": {
          "请求编号": "first-night-fault",
          "入住日": "2026-12-11",
          "退房日": "2026-12-13",
          "房型": "套房",
          "可接受的床型": "king",
          "成人数": 2,
          "儿童年龄": "1 岁"
        },
        "source": "https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_demo/server.py#L113-L126"
      },
      {
        "stage": "选房",
        "title": "同一个房号能住满这几晚吗？",
        "note": "提交前查房态，两晚都有同一间套房可用。客人带着一岁孩子，还需要婴儿床。",
        "values": {
          "2026-12-11 空房": "Q401",
          "2026-12-12 空房": "Q401"
        },
        "source": "https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/allocation.py#L223-L241"
      },
      {
        "stage": "写入",
        "title": "首晚写完时，程序触发了教学故障",
        "note": "此时事务还没提交。程序记录了走到哪一步，没有读出当时各表的行数。",
        "values": {
          "中断前的检查点": "reserve_after_night",
          "已经过的逐晚写入次数": 1,
          "故障标记": "INJECTED_FAILURE"
        },
        "source": "https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_demo/server.py#L55-L62"
      },
      {
        "stage": "回滚",
        "title": "首晚的写入随整笔预订撤销",
        "note": "调用者收到 ROLLED_BACK。数据库没有保存这次决定，也没有保存首晚占用。",
        "values": {
          "返回状态": "ROLLED_BACK",
          "事务结束标记": "ROLLBACK",
          "本次净增占用房晚数": 0
        },
        "source": "https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/sqlite_store.py#L89-L105"
      },
      {
        "stage": "查库",
        "title": "另开只读连接，核对 SQLite 里的结果",
        "note": "按这次的请求编号查预订、房晚和事件。有旧数据时，也逐行核对它们是否和请求前相同。",
        "values": {
          "本单保存的状态": "无记录",
          "本单占用的房晚": "无",
          "本单事件": "无",
          "保留下来的旧预订记录数": 5,
          "保留下来的旧房晚占用数": 4,
          "故障前首晚已用婴儿床数": 0,
          "回滚后首晚已用婴儿床数": 0
        },
        "source": "https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/hotel_sim/sqlite_store.py#L107-L118"
      }
    ]
  }
];
