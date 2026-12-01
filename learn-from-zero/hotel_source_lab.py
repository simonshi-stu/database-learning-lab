"""Run the pinned hotel's real reservation code using a disposable SQLite workspace.

Usage: python hotel_source_lab.py E:/Projects/learn-source-hotel-7151
"""

import argparse
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory


PINNED_HEAD = "7151ff8ca479b2887706ce3f2186611a06454c1b"
MODE = "strict"
NO_SAME_ROOM = "NO_SAME_ROOM_FOR_ENTIRE_STAY"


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


def reserve(workspace, request_id, check_in, check_out, *,
            room_type="suite", bed_type="king", child_ages=(), simulate_failure=False):
    # The demo parses this raw request before sending it to SQLiteHotel.reserve.
    result = workspace.reserve({
        "generation": workspace.generation,
        "mode": MODE,
        "simulate_failure": simulate_failure,
        "request": {
            "request_id": request_id,
            "check_in": check_in,
            "check_out": check_out,
            "requested_type": room_type,
            "accepted_bed_types": [bed_type],
            "adults": 2,
            "child_ages": list(child_ages),
        },
    })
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


def verify_rejection(store, before, result):
    request_id = result["request_id"]
    expect(f"{request_id} status", result["status"], "REJECTED")
    expect(f"{request_id} inventory delta", result["inventory_delta_nights"], 0)
    expect(f"{request_id} saved decision", store.get_booking(request_id), result["record"])
    expect(f"{request_id} rejection reason",
           result["record"]["original_decision"]["rejection_reasons"], [NO_SAME_ROOM])
    after = read_ledger(store)
    expect(f"{request_id} stored status", after["bookings"].pop(request_id)["status"], "REJECTED")
    event = after["events"].pop()
    expect(f"{request_id} stored event", event[1:3], (request_id, "REJECTED"))
    expect(f"{request_id} remaining ledger unchanged", after, before)


def run_lab(upstream, temp_dir):
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(upstream))
    from hotel_demo.server import DemoWorkspace
    from hotel_sim.sqlite_store import SQLiteHotel

    print(f"Upstream HEAD: {PINNED_HEAD}")
    with TemporaryDirectory(prefix="hotel-source-lab-", dir=temp_dir) as state_dir:
        workspace = DemoWorkspace(state_dir)
        store = SQLiteHotel(workspace.path / workspace.generation / f"{MODE}.db")

        success = reserve(workspace, "success", "2026-12-07", "2026-12-09")
        expect("success status", success["status"], "BOOKED")
        expect("success inventory delta", success["inventory_delta_nights"], 2)
        expect("success saved booking", store.get_booking("success"), success["record"])
        ledger = read_ledger(store)
        nights = ["2026-12-07", "2026-12-08"]
        expect("success decision nights", success["record"]["original_decision"]["nights"], nights)
        expect("success history", ledger["history"], [("success", "Q401", night, 0, 0) for night in nights])
        expect("success active nights", ledger["active"], [("Q401", night, "success") for night in nights])
        expect("success event", [event[1:3] for event in ledger["events"]], [("success", "BOOKED")])
        print("BOOKED: Q401 on 2026-12-07 and 2026-12-08; checkout 2026-12-09 excluded (+2 nights).")

        blocker = reserve(workspace, "second-night-blocker", "2026-12-10", "2026-12-11")
        expect("second-night blocker status", blocker["status"], "BOOKED")
        expect("Q401 free on first night", free_rooms(store, "suite", "2026-12-09"), ["Q401"])
        expect("Q401 occupied on second night", free_rooms(store, "suite", "2026-12-10"), [])
        before = read_ledger(store)
        occupied = reserve(workspace, "second-night-conflict", "2026-12-09", "2026-12-11")
        verify_rejection(store, before, occupied)
        print("REJECTED: Q401 free on 2026-12-09, occupied on 2026-12-10; decision and event saved (+0 nights).")

        # F302 is blocked on Dec 12 by the upstream week fixture.
        blocker = reserve(workspace, "split-blocker", "2026-12-11", "2026-12-12",
                          room_type="family", bed_type="family")
        expect("split-night blocker status", blocker["status"], "BOOKED")
        expect("split-night blocker room", blocker["record"]["original_decision"]["room_id"], "F301")
        expect("free family rooms on first night", free_rooms(store, "family", "2026-12-11"), ["F302"])
        expect("free family rooms on second night", free_rooms(store, "family", "2026-12-12"), ["F301"])
        before = read_ledger(store)
        split = reserve(workspace, "split-night-conflict", "2026-12-11", "2026-12-13",
                        room_type="family", bed_type="family")
        verify_rejection(store, before, split)
        print(f"REJECTED: F302 free on 2026-12-11, F301 free on 2026-12-12; {NO_SAME_ROOM} (+0 nights).")

        before = read_ledger(store)
        fault = reserve(workspace, "first-night-fault", "2026-12-11", "2026-12-13",
                        child_ages=(1,), simulate_failure=True)
        expect("fault status", fault["status"], "ROLLED_BACK")
        expect("fault record", fault["record"], None)
        expect("fault inventory delta", fault["inventory_delta_nights"], 0)
        expect("fault trace", [entry["code"] for entry in fault["trace"]],
               ["BEGIN", "reserve_after_record", "reserve_after_night", "INJECTED_FAILURE", "ROLLBACK"])
        expect("all ledger rows unchanged after fault", read_ledger(store), before)
        print("ROLLED_BACK: reserve_after_night left no booking, room nights, or event; prior rows and cot counts unchanged.")

    print("All four cases passed; temporary SQLite workspace removed.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("upstream", type=Path, help="upstream Git clone at the pinned revision")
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
    run_lab(upstream, temp_dir)


if __name__ == "__main__":
    main()
