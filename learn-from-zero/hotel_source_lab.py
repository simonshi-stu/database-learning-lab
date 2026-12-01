"""Run the pinned hotel's real reservation code using a disposable SQLite workspace.

Usage: python hotel_source_lab.py E:/Projects/learn-source-hotel-7151 [--export replays/hotel.js]
"""

import argparse
from datetime import date
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory


PINNED_HEAD = "7151ff8ca479b2887706ce3f2186611a06454c1b"
MODE = "strict"
NO_SAME_ROOM = "NO_SAME_ROOM_FOR_ENTIRE_STAY"
SOURCE = f"https://github.com/simonshi-stu/hotel-reservation-lab/blob/{PINNED_HEAD}/"


def expect(label, actual, expected):
    if actual != expected:
        raise AssertionError(f"{label}: expected {expected!r}, got {actual!r}")


def verify_upstream(upstream):
    git = ["git", "--no-optional-locks", "-C", str(upstream)]
    try:
        root, head = subprocess.check_output(
            [*git, "rev-parse", "--show-toplevel", "HEAD"], text=True
        ).splitlines()
        changed = subprocess.check_output(
            [*git, "status", "--porcelain", "--untracked-files=all"], text=True
        )
    except (OSError, subprocess.CalledProcessError) as error:
        raise ValueError(f"cannot verify the upstream Git clone: {error}") from error
    if Path(root).resolve() != upstream or head != PINNED_HEAD:
        raise ValueError(f"expected the upstream clone root at HEAD {PINNED_HEAD}; got {root} at {head}")
    if changed:
        raise ValueError("the upstream worktree must be clean to run the pinned source")


def request(request_id, check_in, check_out, *, room_type="suite", bed_type="king", child_ages=()):
    return {
        "request_id": request_id,
        "check_in": check_in,
        "check_out": check_out,
        "requested_type": room_type,
        "accepted_bed_types": [bed_type],
        "adults": 2,
        "child_ages": list(child_ages),
    }


def reserve(workspace, raw, *, simulate_failure=False):
    # The demo parses this raw request before sending it to SQLiteHotel.reserve.
    result = workspace.reserve({
        "generation": workspace.generation,
        "mode": MODE,
        "simulate_failure": simulate_failure,
        "request": raw,
    })
    request_id = raw["request_id"]
    expect(f"{request_id} audit healthy", result["audit"]["healthy"], True)
    expect(f"{request_id} audit complete", result["audit"]["verification_complete"], True)
    return result


def read_ledger(store):
    with store.read_snapshot() as connection:
        return {
            "bookings": {
                row["request_id"]: dict(row)
                for row in connection.execute("SELECT * FROM bookings")
            },
            "history": [
                tuple(row) for row in connection.execute(
                    "SELECT * FROM booking_nights ORDER BY request_id, night"
                )
            ],
            "active": [
                tuple(row) for row in connection.execute(
                    "SELECT * FROM active_room_nights ORDER BY request_id, night"
                )
            ],
            "events": [
                tuple(row) for row in connection.execute(
                    "SELECT * FROM reservation_events ORDER BY sequence"
                )
            ],
            "auxiliary": [
                tuple(row) for row in connection.execute(
                    "SELECT * FROM auxiliary_inventory ORDER BY night"
                )
            ],
        }


def free_rooms(store, room_type, night):
    with store.read_snapshot() as connection:
        rows = connection.execute(
            """SELECT c.room_id
               FROM room_calendar c
               LEFT JOIN active_room_nights a USING (room_id, night)
               WHERE c.room_type = ? AND c.night = ? AND c.blocked = 0
                     AND a.room_id IS NULL
               ORDER BY c.room_id""",
            (room_type, night),
        )
        return [row["room_id"] for row in rows]


def verify_rejection(store, result, ledger):
    request_id = result["request_id"]
    expect(f"{request_id} status", result["status"], "REJECTED")
    expect(f"{request_id} inventory delta", result["inventory_delta_nights"], 0)
    expect(f"{request_id} saved decision", store.get_booking(request_id), result["record"])
    expect(f"{request_id} rejection reason",
           result["record"]["original_decision"]["rejection_reasons"], [NO_SAME_ROOM])
    expect(f"{request_id} stored status", ledger["bookings"][request_id]["status"], "REJECTED")
    expect(f"{request_id} stored event", [row[2] for row in ledger["events"] if row[1] == request_id], ["REJECTED"])
    expect(f"{request_id} history", [row for row in ledger["history"] if row[0] == request_id], [])
    expect(f"{request_id} occupied nights", [row for row in ledger["active"] if row[2] == request_id], [])


def step(stage, title, note, values, source):
    return dict(stage=stage, title=title, note=note, values=values, source=SOURCE + source)


def run_case(workspace, store, cases, case_id, title, raw, selection_note, *, simulate_failure=False):
    from hotel_sim.allocation import nights_between

    request_id = raw["request_id"]
    nights = [day.isoformat() for day in nights_between(date.fromisoformat(raw["check_in"]),
                                                        date.fromisoformat(raw["check_out"]))]
    before = read_ledger(store)
    available = {night: free_rooms(store, raw["requested_type"], night) for night in nights}
    result = reserve(workspace, raw, simulate_failure=simulate_failure)
    after = read_ledger(store)
    status = result["status"]
    trace = [entry["code"] for entry in result["trace"]]
    steps = [
        step("请求", "客人想怎么住？", "入住当天算第一晚，退房当天不占房。",
             {"请求编号": request_id, "入住日": raw["check_in"], "退房日": raw["check_out"],
              "房型": {"suite": "套房", "family": "家庭房"}[raw["requested_type"]],
              "可接受的床型": "、".join(raw["accepted_bed_types"]), "成人数": raw["adults"],
              "儿童年龄": "、".join(f"{age} 岁" for age in raw["child_ages"]) or "无"},
             "hotel_demo/server.py#L113-L126"),
        step("选房", "同一个房号能住满这几晚吗？", selection_note,
             {f"{night} 空房": "、".join(rooms) or "无" for night, rooms in available.items()},
             "hotel_sim/allocation.py#L223-L241"),
    ]
    decision_values = {"返回状态": status, "事务结束标记": trace[-1],
                       "本次净增占用房晚数": result["inventory_delta_nights"]}
    checkpoints = trace.count("reserve_after_night")
    if simulate_failure:
        expect("fault trace", trace, ["BEGIN", "reserve_after_record", "reserve_after_night",
                                     "INJECTED_FAILURE", "ROLLBACK"])
        steps.append(step("写入", "首晚写完时，程序触发了教学故障",
                          "此时事务还没提交。程序记录了走到哪一步，没有读出当时各表的行数。",
                          {"中断前的检查点": trace[-3], "已经过的逐晚写入次数": checkpoints,
                           "故障标记": trace[-2]}, "hotel_demo/server.py#L55-L62"))
        steps.append(step("回滚", "首晚的写入随整笔预订撤销",
                          "调用者收到 ROLLED_BACK。数据库没有保存这次决定，也没有保存首晚占用。",
                          decision_values, "hotel_sim/sqlite_store.py#L89-L105"))
        expect("all ledger rows unchanged after fault", after, before)
    else:
        decision = result["record"]["original_decision"]
        expect("committed trace", trace, ["BEGIN", "reserve_after_record",
               *(["reserve_after_night"] * len(nights) if decision["accepted"] else []),
               "reserve_before_commit", "COMMIT"])
        decision_values["逐晚写入次数"] = checkpoints
        if decision["accepted"]:
            decision_values["选中的房号"] = decision["room_id"]
            decision_title = "两晚都能住，提交预订"
            note = "系统为同一间房逐晚写入占用，然后保存预订事件并提交。"
        else:
            verify_rejection(store, result, after)
            decision_values["拒绝原因"] = "、".join(decision["rejection_reasons"])
            decision_title = "没有一间房能连住，提交拒绝决定"
            note = "系统在写入第一晚之前就发现冲突。拒绝决定和事件都保存了，房间没有被这笔请求占用。"
        steps.append(step("提交", decision_title, note, decision_values,
                          "hotel_sim/sqlite_store.py#L233-L254"))

    old_bookings = {key: row for key, row in after["bookings"].items() if key != request_id}
    old_active = [row for row in after["active"] if row[2] != request_id]
    expect("prior ledger preserved", {
        "bookings": old_bookings, "active": old_active, "auxiliary": after["auxiliary"],
        "history": [row for row in after["history"] if row[0] != request_id],
        "events": [row for row in after["events"] if row[1] != request_id],
    }, before)
    held = [f"{night} {room}" for room, night, owner in after["active"] if owner == request_id]
    events = [row[2] for row in after["events"] if row[1] == request_id]
    values = {"本单保存的状态": after["bookings"].get(request_id, {}).get("status", "无记录"),
              "本单占用的房晚": "、".join(held) or "无", "本单事件": "、".join(events) or "无"}
    if old_bookings:
        values["保留下来的旧预订记录数"] = len(old_bookings)
        values["保留下来的旧房晚占用数"] = len(old_active)
    if status == "REJECTED":
        values["这段日期仍由旧订单占用"] = "、".join(
            f"{night} {room}" for room, night, owner in old_active if night in nights)
    if simulate_failure:
        # auxiliary_inventory: night, cot_capacity, extra_capacity, cots_used, extras_used.
        for label, ledger in (("故障前", before), ("回滚后", after)):
            values[f"{label}首晚已用婴儿床数"] = next(row[3] for row in ledger["auxiliary"] if row[0] == nights[0])
    steps.append(step("查库", "另开只读连接，核对 SQLite 里的结果",
                      "按这次的请求编号查预订、房晚和事件。有旧数据时，也逐行核对它们是否和请求前相同。",
                      values, "hotel_sim/sqlite_store.py#L107-L118"))
    cases.append(dict(id=case_id, title=title, steps=steps))
    return result, after


def run_lab(upstream, temp_dir):
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(upstream))
    from hotel_demo.server import DemoWorkspace
    from hotel_sim.sqlite_store import SQLiteHotel

    print(f"Upstream HEAD: {PINNED_HEAD}")
    cases = []
    with TemporaryDirectory(prefix="hotel-source-lab-", dir=temp_dir) as state_dir:
        workspace = DemoWorkspace(state_dir)
        store = SQLiteHotel(workspace.path / workspace.generation / f"{MODE}.db")

        success, ledger = run_case(
            workspace, store, cases, "hotel-booked", "同一间套房连住两晚",
            request("success", "2026-12-07", "2026-12-09"),
            "提交前查房态，两晚的空房清单里都有 Q401。这笔预订可以从入住一直住到退房。")
        expect("success status", success["status"], "BOOKED")
        expect("success inventory delta", success["inventory_delta_nights"], 2)
        expect("success saved booking", store.get_booking("success"), success["record"])
        nights = ["2026-12-07", "2026-12-08"]
        expect("success decision nights", success["record"]["original_decision"]["nights"], nights)
        expect("success history", ledger["history"], [("success", "Q401", night, 0, 0) for night in nights])
        expect("success active nights", ledger["active"], [("Q401", night, "success") for night in nights])
        expect("success event", [event[1:3] for event in ledger["events"]], [("success", "BOOKED")])
        print("BOOKED: Q401 on 2026-12-07 and 2026-12-08; checkout 2026-12-09 excluded (+2 nights).")

        blocker = reserve(workspace, request("second-night-blocker", "2026-12-10", "2026-12-11"))
        expect("second-night blocker status", blocker["status"], "BOOKED")
        expect("Q401 free on first night", free_rooms(store, "suite", "2026-12-09"), ["Q401"])
        expect("Q401 occupied on second night", free_rooms(store, "suite", "2026-12-10"), [])
        occupied, _ = run_case(
            workspace, store, cases, "hotel-rejected", "第二晚已被预订",
            request("second-night-conflict", "2026-12-09", "2026-12-11"),
            "客人发来请求前，另一笔预订就占了 Q401 的第二晚。第一晚空着也接不了这笔两晚的订单。")
        expect("occupied status", occupied["status"], "REJECTED")
        print("REJECTED: Q401 free on 2026-12-09, occupied on 2026-12-10; decision and event saved (+0 nights).")

        # F302 is blocked on Dec 12 by the upstream week fixture.
        blocker = reserve(workspace, request("split-blocker", "2026-12-11", "2026-12-12",
                                             room_type="family", bed_type="family"))
        expect("split-night blocker status", blocker["status"], "BOOKED")
        expect("split-night blocker room", blocker["record"]["original_decision"]["room_id"], "F301")
        expect("free family rooms on first night", free_rooms(store, "family", "2026-12-11"), ["F302"])
        expect("free family rooms on second night", free_rooms(store, "family", "2026-12-12"), ["F301"])
        split, _ = run_case(
            workspace, store, cases, "hotel-split", "每天都有空房，却住不满两晚",
            request("split-night-conflict", "2026-12-11", "2026-12-13",
                    room_type="family", bed_type="family"),
            "提交前查房态，第一晚只空 F302，第二晚只空 F301。客人要连住同一间，两个房号不能拼在一起。")
        expect("split status", split["status"], "REJECTED")
        print(f"REJECTED: F302 free on 2026-12-11, F301 free on 2026-12-12; {NO_SAME_ROOM} (+0 nights).")

        fault, _ = run_case(workspace, store, cases, "hotel-fault", "首晚写完后出故障",
                            request("first-night-fault", "2026-12-11", "2026-12-13", child_ages=(1,)),
                            "提交前查房态，两晚都有同一间套房可用。客人带着一岁孩子，还需要婴儿床。",
                            simulate_failure=True)
        expect("fault status", fault["status"], "ROLLED_BACK")
        expect("fault record", fault["record"], None)
        expect("fault inventory delta", fault["inventory_delta_nights"], 0)
        print("ROLLED_BACK: reserve_after_night left no booking, room nights, or event; prior rows and cot counts unchanged.")

    print("All four cases passed; temporary SQLite workspace removed.")
    return cases


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("upstream", type=Path, help="upstream Git clone at the pinned revision")
    parser.add_argument("--export", type=Path, help="write the verified cases as a classic JavaScript file")
    parser.add_argument("--temp-dir", type=Path, default=Path(__file__).resolve().parent,
                        help="existing directory for a temporary database (default: beside this script)")
    args = parser.parse_args()
    upstream = args.upstream.resolve()
    temp_dir = args.temp_dir.resolve()
    if not temp_dir.is_dir() or temp_dir.is_relative_to(upstream):
        parser.error("--temp-dir must exist outside the upstream clone")
    for name in ("TEMP", "TMP", "TMPDIR"):
        os.environ[name] = str(temp_dir)
    try:
        verify_upstream(upstream)
    except ValueError as error:
        parser.error(str(error))
    if args.export and args.export.resolve().is_relative_to(upstream):
        parser.error("--export must be outside the upstream clone")
    cases = run_lab(upstream, temp_dir)
    if args.export:
        args.export.parent.mkdir(parents=True, exist_ok=True)
        script = "const hotelReplays = " + json.dumps(cases, ensure_ascii=False, indent=2) + ";\n"
        args.export.write_bytes(script.encode("utf-8"))
        print(f"Exported {len(cases)} cases to {args.export}")


if __name__ == "__main__":
    main()
