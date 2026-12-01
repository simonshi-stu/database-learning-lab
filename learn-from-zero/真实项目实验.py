"""教学扩展，不调用原项目。运行 python project_lab.py，使用真实内存 SQLite。

积分和 Outbox 是假设场景。酒店例故意跳过选房，直接写重复键来观察
数据库约束；原项目的提前拒绝与首晚故障分别见 hotel_source_lab.py。
"""
import sqlite3
from contextlib import closing


def sales(stock, points_fail=False):
    with closing(sqlite3.connect(":memory:", isolation_level=None)) as db:
        db.executescript("""
        CREATE TABLE inventory (stock INTEGER NOT NULL CHECK(stock >= 0));
        CREATE TABLE orders (id INTEGER PRIMARY KEY);
        CREATE TABLE points (order_id INTEGER PRIMARY KEY, amount INTEGER);
        """)
        db.execute("INSERT INTO inventory VALUES (?)", (stock,))
        db.execute("BEGIN")
        try:
            db.execute("INSERT INTO orders VALUES (101)")
            print("销售 · 暂写订单:", db.execute("SELECT * FROM orders").fetchall())
            rows = db.execute("UPDATE inventory SET stock=stock-1 WHERE stock>=1").rowcount
            print("销售 · 扣库存影响行数:", rows)
            if not rows:
                raise ValueError("库存不足")
            if points_fail:
                raise ValueError("模拟积分写入失败")
            db.execute("INSERT INTO points VALUES (101,10)")
            db.commit()
        except ValueError as exc:
            db.rollback()
            print("销售 · 回滚:", exc)
        actual = tuple(db.execute("SELECT * FROM " + tbl).fetchall()
                       for tbl in ("orders", "inventory", "points"))
        print("销售 · 最终三表:", actual)
        return actual


def hotel(conflict):
    with closing(sqlite3.connect(":memory:", isolation_level=None)) as db:
        db.executescript("""
        CREATE TABLE bookings (id INTEGER PRIMARY KEY);
        CREATE TABLE nights (day TEXT, room TEXT, booking_id INTEGER,
                             PRIMARY KEY (day, room));
        """)
        if conflict:
            db.execute("INSERT INTO nights VALUES ('12-03','101',400)")
        db.execute("BEGIN")
        try:
            db.execute("INSERT INTO bookings VALUES (501)")
            for day in ("12-02", "12-03"):
                db.execute("INSERT INTO nights VALUES (?,'101',501)", (day,))
                print("酒店 · 暂写房晚:", day, "101")
            db.commit()
        except sqlite3.IntegrityError:
            db.rollback()
            print("酒店 · 房晚冲突，整笔预订回滚")
        actual = (db.execute("SELECT * FROM bookings").fetchall(),
                  db.execute("SELECT * FROM nights ORDER BY day,room").fetchall())
        print("酒店 · 最终两表:", actual)
        return actual


def outbox():
    with closing(sqlite3.connect(":memory:")) as sender, closing(sqlite3.connect(":memory:")) as receiver:
        sender.executescript("CREATE TABLE orders(id INTEGER PRIMARY KEY);"
                             "CREATE TABLE outbox(event TEXT PRIMARY KEY, sent INTEGER);")
        receiver.executescript("CREATE TABLE receipts(event TEXT PRIMARY KEY);"
                               "CREATE TABLE wallet(points INTEGER); INSERT INTO wallet VALUES(0);")
        with sender:  # 订单与待发记录同一次提交
            sender.execute("INSERT INTO orders VALUES(101)")
            sender.execute("INSERT INTO outbox VALUES('E101',0)")
        for response_arrives in (False, True):
            event = sender.execute("SELECT event FROM outbox WHERE sent=0").fetchone()[0]
            with receiver:  # 收件记录与积分同一次提交
                changed = receiver.execute("INSERT OR IGNORE INTO receipts VALUES (?)", (event,)).rowcount
                if changed:
                    receiver.execute("UPDATE wallet SET points=points+10")
            if response_arrives:
                with sender:
                    sender.execute("UPDATE outbox SET sent=1 WHERE event=?", (event,))
            current = (sender.execute("SELECT sent FROM outbox").fetchone()[0],
                       receiver.execute("SELECT COUNT(*) FROM receipts").fetchone()[0],
                       receiver.execute("SELECT points FROM wallet").fetchone()[0])
            print("Outbox · 已确认 / 收件记录数 / 积分:", current)
            assert current == (int(response_arrives), 1, 10)


if __name__ == "__main__":
    assert sales(0) == ([], [(0,)], [])
    assert sales(1) == ([(101,)], [(0,)], [(101, 10)])
    assert sales(1, True) == ([], [(1,)], [])
    assert hotel(True) == ([], [("12-03", "101", 400)])
    assert hotel(False) == ([(501,)], [("12-02", "101", 501), ("12-03", "101", 501)])
    outbox()
    print("全部断言通过")
