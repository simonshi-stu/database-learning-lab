"""真实销售实验：python -B sales_source_lab.py <commerce-ledger 源码目录>"""

import argparse
import asyncio
import os
import sqlite3
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Barrier


PIN = "0659bd591d3b23b05f21e07609acd3dbe8f18c8b"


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
        return {
            "inventory": db.execute("SELECT product_id, available FROM inventory ORDER BY product_id").fetchall(),
            "orders": db.execute("SELECT request_key, id, status, total_cents FROM orders ORDER BY request_key").fetchall(),
            "items": db.execute("SELECT order_id, product_id, quantity, unit_price_cents FROM order_items ORDER BY rowid").fetchall(),
            "movements": db.execute("SELECT kind, product_id, delta, reference FROM stock_movements ORDER BY id").fetchall(),
        }


def run_lab(client, db_path):
    def product(sku):
        body = {"sku": sku, "name": sku, "price_cents": 1250}
        return expect(client.post("/products", json=body), 201)["id"]

    stocked, empty = product("TEA"), product("COFFEE")
    expect(client.post(f"/products/{stocked}/stock-adjustments", json={
        "delta": 3, "request_key": "opening-stock", "reason": "实验入库",
    }), 201)

    normal = order_body("first-order", stocked, 2)
    first = expect(client.post("/orders", json=normal), 201)
    first_id = first["id"]
    assert first["total_cents"] == 2500 and first["status"] == "PLACED", first
    expected = {
        "inventory": [(stocked, 1), (empty, 0)],
        "orders": [("first-order", first_id, "PLACED", 2500)],
        "items": [(first_id, stocked, 2, 1250)],
        "movements": [("ADJUST", stocked, 3, "opening-stock"), ("SALE", stocked, -2, first_id)],
    }
    assert ledger(db_path) == expected
    print(f"普通订单: POST /orders -> 201, id={first_id}, 2500 分, 库存 3 -> 1")

    replay = expect(client.post("/orders", json=normal), 201)
    assert replay == first and ledger(db_path) == expected
    print(f"同键同内容: POST /orders -> 201, id={replay['id']}, 四表未变")

    changed = order_body("first-order", stocked, 1)
    expect(client.post("/orders", json=changed), 409, "IDEMPOTENCY_CONFLICT")
    assert ledger(db_path) == expected
    print("同键改数量: 409 IDEMPOTENCY_CONFLICT, 四表未变")

    # The second item fails after the first deduction; verify rollback of both.
    mixed = order_body("mixed-order", stocked, 1)
    mixed["items"].append({"product_id": empty, "quantity": 1})
    expect(client.post("/orders", json=mixed), 409, "INSUFFICIENT_STOCK")
    assert ledger(db_path) == expected
    print("两商品整单回滚: 409 INSUFFICIENT_STOCK, 第一项库存仍为 1, 四表未变")

    def buy_last(key):
        return client.post("/orders", json=order_body(key, stocked, 1), headers={"X-Lab-Race": "1"})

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
    assert ledger(db_path) == expected
    print(f"并发抢最后一件: {winner} -> 201, {loser} -> 409 INSUFFICIENT_STOCK")
    print("最终库存 0；订单 2 笔，明细 2 行，SALE 流水 2 行 (-2, -1)。全部断言通过。")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("checkout", type=Path)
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
            run_lab(client, db_path)


if __name__ == "__main__":
    main()
