"""真实销售实验：python -B sales_source_lab.py <commerce-ledger 源码目录> [--export 回放.js]"""

import argparse
import asyncio
import json
import os
import sqlite3
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing, contextmanager, nullcontext
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Barrier
from unittest.mock import patch


PIN = "0659bd591d3b23b05f21e07609acd3dbe8f18c8b"
SOURCE = f"https://github.com/simonshi-stu/commerce-ledger/blob/{PIN}/app/"


def verify_checkout(checkout):
    def git(*args):
        return subprocess.check_output(
            ["git", "--no-optional-locks", "-C", str(checkout), *args], text=True
        ).strip()

    head = git("rev-parse", "HEAD")
    if head != PIN:
        raise SystemExit(f"Expected HEAD {PIN}, got {head}")
    if git("status", "--porcelain", "--untracked-files=all", "--", "app"):
        raise SystemExit("The checkout has local changes under app/.")
    print(f"commerce-ledger HEAD: {head}")


def expect(response, status, error=None):
    assert response.status_code == status, (response.status_code, response.text)
    body = response.json()
    if error:
        assert body["error"]["code"] == error, body
    return body


def order_body(key, product_id, quantity):
    return {"request_key": key, "items": [{"product_id": product_id, "quantity": quantity}]}


def ledger(db_path):
    # Check committed rows on a separate read-only connection.
    with closing(sqlite3.connect(db_path.as_uri() + "?mode=ro", uri=True)) as db:
        db.execute("BEGIN")
        return {
            "inventory": db.execute("SELECT product_id, available FROM inventory ORDER BY product_id").fetchall(),
            "orders": db.execute("SELECT request_key, id, status, total_cents FROM orders ORDER BY request_key").fetchall(),
            "items": db.execute("SELECT order_id, product_id, quantity, unit_price_cents FROM order_items ORDER BY rowid").fetchall(),
            "movements": db.execute("SELECT kind, product_id, delta, reference FROM stock_movements ORDER BY id").fetchall(),
        }


def frame(stage, title, note, values, source=None):
    result = {"stage": stage, "title": title, "note": note, "values": values}
    if source:
        result["source"] = SOURCE + source
    return result


def ledger_frame(title, rows, stocked, empty):
    stock = dict(rows["inventory"])
    sales = [delta for kind, _, delta, _ in rows["movements"] if kind == "SALE"]
    return frame("账本", title, "实验用独立的只读连接，在同一快照中查库存、订单、明细和流水。",
                 {"茶库存（件）": stock[stocked], "咖啡库存（件）": stock[empty],
                  "订单数": len(rows["orders"]), "明细行数": len(rows["items"]),
                  "销售流水（件）": "、".join(map(str, sales)) or "无"})


class OrderTrace:
    """Pass the original cursor back to the service; sample writes on its connection."""

    def __init__(self, connection):
        self.connection = connection
        self.steps = []
        self.key = None
        self.old_order = False

    def execute(self, sql, params=()):
        cursor = self.connection.execute(sql, params)
        read = self.connection.execute
        if sql.startswith("SELECT id,request_hash FROM orders"):
            self.key, = params
            match = read("SELECT id FROM orders WHERE request_key=?", params).fetchone()
            self.old_order = match is not None
            values = {"请求键": self.key, "找到旧单": "是" if self.old_order else "否"}
            if self.old_order:
                items = read("SELECT product_id,quantity FROM order_items WHERE order_id=? ORDER BY product_id",
                             (match["id"],))
                values["旧单明细"] = "、".join(f"商品 {row['product_id']} × {row['quantity']} 件" for row in items)
            step = frame("处理", "用请求键找旧单", "实验在同一事务内另查旧单，若找到就展示原来的购物清单。源码比较两份清单的摘要来判断内容是否相同。",
                         values, "service.py#L76-L84")
        elif self.old_order and sql.startswith("SELECT id,status,total_cents,created_at FROM orders"):
            status, total = read("SELECT status,total_cents FROM orders WHERE id=?", params).fetchone()
            step = frame("处理", "找到原单，重新读详情", "服务进入了内容相同的分支。这里从同一条旧订单读出状态与总价。",
                         {"原单状态": status, "原单总价（分）": total}, "service.py#L76-L84")
        elif sql.startswith("INSERT INTO orders"):
            total = read("SELECT total_cents FROM orders WHERE id=?", (params[0],)).fetchone()[0]
            step = frame("处理", "先建一张待结算的订单", "订单头刚写入；这里读到的是事务内金额，还没有提交。",
                         {"请求键": self.key, "暂记金额（分）": total}, "service.py#L85-L88")
        elif sql.startswith("UPDATE inventory"):
            quantity, product_id, _ = params
            available = read("SELECT available FROM inventory WHERE product_id=?", (product_id,)).fetchone()[0]
            step = frame("处理", "库存够才扣", "改动行数来自扣库存语句；余量在语句执行后从同一连接读取。改动 0 行会触发整单回滚。",
                         {"商品号": product_id, "想买（件）": quantity, "改动行数": cursor.rowcount,
                          "事务内余量（件）": available}, "service.py#L89-L96")
        elif sql.startswith("INSERT INTO stock_movements"):
            product_id, _, order_id = params
            quantity, price = read("SELECT quantity,unit_price_cents FROM order_items WHERE order_id=? AND product_id=?",
                                   (order_id, product_id)).fetchone()
            delta = read("SELECT delta FROM stock_movements WHERE id=?", (cursor.lastrowid,)).fetchone()[0]
            step = frame("处理", "记下卖了什么、库存为何减少", "销售流水刚写入；用同一连接读取本单明细和这笔流水，两者都尚未提交。",
                         {"明细数量（件）": quantity, "单价（分）": price, "流水变动（件）": delta},
                         "service.py#L97-L101")
        elif sql.startswith("UPDATE orders SET total_cents"):
            total = read("SELECT total_cents FROM orders WHERE id=?", (params[1],)).fetchone()[0]
            step = frame("处理", "把明细金额汇总到订单", "服务写回总价后，实验从事务内的订单读取金额。",
                         {"订单金额（分）": total}, "service.py#L97-L103")
        else:
            return cursor
        self.steps.append(step)
        return cursor


def observe_orders(database, traces):
    original = database.transaction

    @contextmanager
    def observed():
        trace = None
        try:
            with original() as connection:
                trace = OrderTrace(connection)
                # BEGIN IMMEDIATE has already acquired the writer lock, also during the race.
                traces.append(trace)
                yield trace
        except Exception:
            if trace is not None and trace.key is not None:
                trace.steps.append(frame("处理", "整笔事务回滚", "异常退出了原项目的事务；这笔请求的临时写入不会留在账上。",
                                         {"请求键": trace.key}, "db.py#L74-L83"))
            raise
        else:
            trace.steps.append(frame("处理", "事务提交", "原项目的事务已正常退出；接下来可以从独立连接核对。",
                                     {"请求键": trace.key}, "db.py#L74-L83"))
    database.transaction = observed


def request_frame(response):
    request = response.request
    body = json.loads(request.content)
    return frame("请求", "客户提交购物清单", "取自这次 HTTP 请求的正文。请求键让服务识别同一笔下单。",
                 {"接口": f"{request.method} {request.url.path}", "请求键": body["request_key"],
                  "购买": "、".join(f"商品 {i['product_id']} × {i['quantity']} 件" for i in body["items"])},
                 "schemas.py#L43-L56")


def reply_frame(response, aliases):
    body = response.json()
    if "error" in body:
        title = "没有查到这张订单" if response.request.method == "GET" else "客户收到拒单原因"
        return frame("结果", title, "读取实际 HTTP 回包中的错误码和说明。",
                     {"HTTP": response.status_code, "错误码": body["error"]["code"], "说明": body["error"]["message"]},
                     "main.py#L65-L67")
    note = "读取实际回包；长订单号统一用短名显示，相同短名就是同一订单。"
    values = {"HTTP": response.status_code, "订单号（短名）": aliases[body["id"]], "状态": body["status"],
              "总价（分）": body["total_cents"]}
    if response.request.method == "GET":
        values["订单明细"] = "、".join(f"商品 {i['product_id']} × {i['quantity']} 件" for i in body["items"])
        return frame("结果", "客户读到已保存的订单", note, values, "main.py#L143-L146")
    return frame("结果", "客户收到订单详情", note + "此接口成功时返回 201，包括同内容重发。",
                 values, "main.py#L132-L134")


@contextmanager
def observe_detail_queries(database, tables):
    connect = database.connect

    def trace(sql):
        for table in ("orders", "order_items"):
            if sql.startswith("SELECT ") and f" FROM {table} WHERE " in sql:
                tables.append(table)

    def traced_connect():
        connection = connect()
        connection.set_trace_callback(trace)
        return connection

    with patch.object(database, "connect", traced_connect):
        yield


def run_lab(client, db_path, export=False):
    def product(sku):
        body = {"sku": sku, "name": sku, "price_cents": 1250}
        return expect(client.post("/products", json=body), 201)["id"]

    stocked, empty = product("TEA"), product("COFFEE")
    expect(client.post(f"/products/{stocked}/stock-adjustments", json={
        "delta": 3, "request_key": "opening-stock", "reason": "实验入库",
    }), 201)

    cases, traces, aliases = [], [], {}
    if export:
        observe_orders(client.app.state.db, traces)

    def record(case_id, title, before, request, reply, after, read_steps=()):
        steps = [ledger_frame("发请求前：已提交的账本", before, stocked, empty), request]
        for trace in traces:
            steps.extend(trace.steps)
        steps.extend(read_steps)
        steps.append(reply)
        steps.append(ledger_frame("收到回包后：再查已提交的账本", after, stocked, empty))
        cases.append({"id": case_id, "title": title, "steps": steps})
        traces.clear()

    def record_single(case_id, title, before, response, after):
        if export:
            assert len(traces) == 1
            record(case_id, title, before, request_frame(response), reply_frame(response, aliases), after)

    normal = order_body("first-order", stocked, 2)
    before = ledger(db_path)
    response = client.post("/orders", json=normal)
    first = expect(response, 201)
    first_id = first["id"]
    aliases[first_id] = "首单"
    assert first["total_cents"] == 2500 and first["status"] == "PLACED", first
    expected = {
        "inventory": [(stocked, 1), (empty, 0)],
        "orders": [("first-order", first_id, "PLACED", 2500)],
        "items": [(first_id, stocked, 2, 1250)],
        "movements": [("ADJUST", stocked, 3, "opening-stock"), ("SALE", stocked, -2, first_id)],
    }
    after = ledger(db_path)
    assert after == expected
    record_single("sale-create", "第一次下单：买两件茶", before, response, after)
    print(f"普通订单: POST /orders -> 201, id={first_id}, 2500 分, 库存 3 -> 1")

    before = ledger(db_path)
    response = client.post("/orders", json=normal)
    replay = expect(response, 201)
    after = ledger(db_path)
    assert replay == first and after == expected
    record_single("sale-retry", "原样重发：拿回同一张订单", before, response, after)
    print(f"同键同内容: POST /orders -> 201, id={replay['id']}, 四表未变")

    changed = order_body("first-order", stocked, 1)
    before = ledger(db_path)
    response = client.post("/orders", json=changed)
    expect(response, 409, "IDEMPOTENCY_CONFLICT")
    after = ledger(db_path)
    assert after == expected
    record_single("sale-conflict", "请求键没换，却改了数量", before, response, after)
    print("同键改数量: 409 IDEMPOTENCY_CONFLICT, 四表未变")

    # The second item fails after the first deduction; verify rollback of both.
    mixed = order_body("mixed-order", stocked, 1)
    mixed["items"].append({"product_id": empty, "quantity": 1})
    before = ledger(db_path)
    response = client.post("/orders", json=mixed)
    expect(response, 409, "INSUFFICIENT_STOCK")
    after = ledger(db_path)
    assert after == expected
    record_single("sale-rollback", "咖啡缺货，茶也一起退回", before, response, after)
    print("两商品整单回滚: 409 INSUFFICIENT_STOCK, 第一项库存仍为 1, 四表未变")

    def buy_last(key):
        return client.post("/orders", json=order_body(key, stocked, 1), headers={"X-Lab-Race": "1"})

    before = ledger(db_path)
    with ThreadPoolExecutor(max_workers=2) as pool:
        requests = {key: pool.submit(buy_last, key) for key in ("race-key-A", "race-key-B")}
        results = {key: task.result() for key, task in requests.items()}
    statuses = {key: response.status_code for key, response in results.items()}
    assert sorted(statuses.values()) == [201, 409], statuses
    winner, loser = sorted(results, key=statuses.get)
    winner_id = expect(results[winner], 201)["id"]
    expect(results[loser], 409, "INSUFFICIENT_STOCK")

    expected["inventory"] = [(stocked, 0), (empty, 0)]
    expected["orders"].append((winner, winner_id, "PLACED", 1250))
    expected["items"].append((winner_id, stocked, 1, 1250))
    expected["movements"].append(("SALE", stocked, -1, winner_id))
    after = ledger(db_path)
    assert after == expected
    if export:
        assert [trace.key for trace in traces] == [winner, loser]
        # Both callers entered ASGI before the barrier released either of them.
        bodies = [json.loads(response.request.content) for response in results.values()]
        purchases = {body["request_key"]: f"商品 {body['items'][0]['product_id']} × {body['items'][0]['quantity']} 件"
                     for body in bodies}
        race_requests = frame("请求", "两个客户同时抢最后一件", "两个 POST /orders 都进入服务后，实验才同时放行。以下按实际拿到数据库写锁的顺序展示。",
                              purchases, "main.py#L132-L134")
        success = results[winner].json()
        failure = results[loser].json()["error"]
        race_replies = frame("结果", "两份回包：一单成功，一单缺货", "等两份 HTTP 回包都收到后一起核对，不表示回包抵达的先后。",
                             {winner: f"{statuses[winner]} · {success['status']} · {success['total_cents']} 分",
                              loser: f"{statuses[loser]} · {failure['code']}"})
        record("sale-race", "最后一件茶，两个客户同时买", before, race_requests, race_replies, after)
    print(f"并发抢最后一件: {winner} -> 201, {loser} -> 409 INSUFFICIENT_STOCK")
    for case_id, title, order_id, status in (
        ("sale-read", "凭订单号查到首单", first_id, 200),
        ("sale-missing", "查询一个不存在的订单号", "missing-order", 404),
    ):
        before = ledger(db_path)
        tables = []
        with observe_detail_queries(client.app.state.db, tables) if export else nullcontext():
            response = client.get(f"/orders/{order_id}")
        if status == 200:
            assert expect(response, 200) == first
        else:
            expect(response, 404, "ORDER_NOT_FOUND")
        after = ledger(db_path)
        assert before == after == expected
        if export:
            assert tables == (["orders", "order_items"] if status == 200 else ["orders"])
            shown_id = aliases.get(order_id, order_id)
            request = frame("请求", "按订单号查详情", "GET 路径中带的是订单号。已创建的长订单号在回放里用短名显示。",
                            {"接口": "GET /orders/{order_id}", "订单号": shown_id}, "main.py#L143-L146")
            lookup = frame("处理", "服务先查订单，找到才读明细", "SQLite 执行记录列出这次查询读表的先后。源码在找不到订单时直接返回错误。",
                           {"实际读表顺序": " → ".join(tables)}, "service.py#L66-L73")
            record(case_id, title, before, request, reply_frame(response, aliases), after, [lookup])
        print(f"{title}: GET /orders/{{order_id}} -> {response.status_code}，四表未变")
    print("最终库存 0；订单 2 笔，明细 2 行，SALE 流水 2 行 (-2, -1)。全部断言通过。")
    return cases


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("checkout", type=Path)
    parser.add_argument("--export", type=Path, metavar="PATH", help="把本次实测写成浏览器可读的 JS 回放")
    args = parser.parse_args()
    if not __debug__:
        raise SystemExit("Run without -O so assertions are enabled.")
    checkout = args.checkout.resolve()
    verify_checkout(checkout)
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(checkout))
    with TemporaryDirectory(prefix="sales-lab-", dir=Path(__file__).resolve().parent) as tmp:
        for name in ("TEMP", "TMP", "TMPDIR"):
            os.environ[name] = tmp
        from fastapi.testclient import TestClient
        from app.main import create_app

        db_path = Path(tmp) / "sales.db"
        app = create_app(db_path, api_key="local-lab", read_api_key="")
        both_requests = Barrier(2)

        @app.middleware("http")
        async def start_race_together(request, call_next):
            # Release both callers after they enter ASGI, without blocking the event loop.
            if request.headers.get("X-Lab-Race"):
                await asyncio.to_thread(both_requests.wait, 10)
            return await call_next(request)

        with TestClient(app, headers={"X-API-Key": "local-lab"}) as client:
            cases = run_lab(client, db_path, export=args.export is not None)
    if args.export is not None:
        args.export.parent.mkdir(parents=True, exist_ok=True)
        args.export.write_text("const salesReplays = " + json.dumps(cases, ensure_ascii=False, indent=2) + ";\n",
                               encoding="utf-8")
        print(f"导出 {len(cases)} 个销售回放：{args.export}")


if __name__ == "__main__":
    main()
