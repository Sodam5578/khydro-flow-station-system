#!/usr/bin/env python3
"""
점용 과거이력(occupancy_permit_history) 허가증 기준 중복 정리 및
일시점용(연장불필요) 구분 컬럼 반영 스크립트
"""
import os
import re
import sqlite3

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(BASE_DIR, "data", "khydro.db")


def norm(s):
    return re.sub(r"\s+", "", str(s or ""))


def core_pno(s):
    s = norm(s)
    m = re.findall(r"\d+(?:-\d+)*", s)
    return "-".join(m) if m else s


def is_gongmun(htype):
    return "공문" in (htype or "")


def score_row(r):
    htype = r["history_type"] or ""
    issue_date = r["issue_date"] or ""
    pno = r["permit_no"] or ""
    per = r["period_text"] or ""
    note = r["note_path"] or ""
    s = 0
    if "허가증" in htype:
        s += 100
    elif not is_gongmun(htype):
        s += 50
    if issue_date and issue_date != "-":
        s += 20
    if len(issue_date) == 10:
        s += 10
    if pno and pno != "-":
        s += 10
    if per and per != "-":
        s += 10
    if ">>" not in note:
        s += 5
    if ".pdf" in note.lower():
        s += 3
    if "[본문]" not in note:
        s += 2
    return (s, -r["id"])


def main():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()

    # 1. Ensure occupancy_kind column exists on occupancy_permits
    cols = [r["name"] for r in cur.execute("PRAGMA table_info(occupancy_permits)").fetchall()]
    if "occupancy_kind" not in cols:
        cur.execute("ALTER TABLE occupancy_permits ADD COLUMN occupancy_kind TEXT DEFAULT '정기(연장대상)'")

    cur.execute("UPDATE occupancy_permits SET occupancy_kind = '정기(연장대상)' WHERE occupancy_kind IS NULL OR occupancy_kind = ''")
    # Pure temporary construction/repair occupancy (e.g. 광진교 보수공사 선박 일시점용)
    cur.execute("""
        UPDATE occupancy_permits
        SET occupancy_kind = '일시점용(연장불필요)'
        WHERE (remarks LIKE '%[보수공사]%' AND remarks LIKE '%[일시점용]%')
           OR (purpose LIKE '%보수공사%' AND purpose LIKE '%일시점용%')
    """)
    temp_marked = cur.execute("SELECT station_code, station_name, permit_no, period_text FROM occupancy_permits WHERE occupancy_kind = '일시점용(연장불필요)'").fetchall()

    # 2. Deduplicate occupancy_permit_history (keep 허가증 + 구대장/협의/인수/준공 + unique 공문대체)
    rows = cur.execute("SELECT * FROM occupancy_permit_history ORDER BY id ASC").fetchall()
    non_g = [r for r in rows if not is_gongmun(r["history_type"])]

    ng_by_core = set()
    ng_by_period_holder = set()
    ng_by_station_holder_succ = set()
    for r in non_g:
        st, pt, htype = r["station_code"], r["permit_type"], r["history_type"] or ""
        pno, per, hol = r["permit_no"], r["period_text"], r["holder_name"]
        cp = core_pno(pno)
        if cp and cp != "-":
            ng_by_core.add((st, pt, cp, norm(hol)))
            ng_by_core.add((st, pt, cp, ""))
        if norm(per) not in ("", "-"):
            ng_by_period_holder.add((st, pt, norm(per), norm(hol)))
        if "승계" in htype:
            ng_by_station_holder_succ.add((st, pt, norm(hol)))

    gongmun_alt = set()
    for r in cur.execute("SELECT station_code, permit_type, remarks FROM occupancy_permits").fetchall():
        if r["remarks"] and "공문대체" in r["remarks"]:
            gongmun_alt.add((r["station_code"], r["permit_type"]))

    kept_gongmun = []
    for r in rows:
        if not is_gongmun(r["history_type"]):
            continue
        st, pt, htype = r["station_code"], r["permit_type"], r["history_type"] or ""
        pno, per, hol = r["permit_no"], r["period_text"], r["holder_name"]
        cp = core_pno(pno)
        has_cert_core = cp and cp != "-" and ((st, pt, cp, norm(hol)) in ng_by_core or (st, pt, cp, "") in ng_by_core)
        has_cert_per = norm(per) not in ("", "-") and (st, pt, norm(per), norm(hol)) in ng_by_period_holder
        if has_cert_core or has_cert_per:
            continue
        is_succ_only = ("승계" in htype) and ((st, pt, norm(hol)) not in ng_by_station_holder_succ)
        is_alt_station = (st, pt) in gongmun_alt
        if is_succ_only or is_alt_station:
            kept_gongmun.append(r)

    candidates = non_g + kept_gongmun
    groups = {}
    for r in candidates:
        st, pt = r["station_code"], r["permit_type"]
        htype, issue_dt = r["history_type"] or "", r["issue_date"] or ""
        pno, per, hol = r["permit_no"], r["period_text"], r["holder_name"]
        cp = core_pno(pno)
        np = norm(per)
        nh = norm(hol)
        if cp in ("", "-") and np in ("", "-"):
            k = (st, pt, htype, issue_dt, cp, np, nh)
        else:
            k = (st, pt, cp if cp not in ("", "-") else norm(pno), np, nh)
        groups.setdefault(k, []).append(r)

    deduped = [sorted(v, key=score_row, reverse=True)[0] for v in groups.values()]
    # Remove '-' permit_no shadow rows when the same station/type/issue_date/period/holder already has a real permit_no row
    real_keys = set(
        (r["station_code"], r["permit_type"], r["issue_date"] or "", norm(r["period_text"]), norm(r["holder_name"]))
        for r in deduped
        if norm(r["permit_no"]) not in ("", "-")
    )
    final_rows = [
        r for r in deduped
        if not (
            norm(r["permit_no"]) in ("", "-")
            and (r["station_code"], r["permit_type"], r["issue_date"] or "", norm(r["period_text"]), norm(r["holder_name"])) in real_keys
        )
    ]

    keep_ids = {r["id"] for r in final_rows}
    delete_ids = [r["id"] for r in rows if r["id"] not in keep_ids]

    if delete_ids:
        cur.executemany("DELETE FROM occupancy_permit_history WHERE id = ?", [(i,) for i in delete_ids])

    # Renumber history_no cleanly 1..N
    remaining = cur.execute("SELECT id FROM occupancy_permit_history ORDER BY station_code ASC, permit_type DESC, issue_date ASC, id ASC").fetchall()
    for idx, r in enumerate(remaining, 1):
        cur.execute("UPDATE occupancy_permit_history SET history_no = ? WHERE id = ?", (idx, r["id"]))

    conn.commit()
    conn.close()
    print(f"History deduplicated: {len(rows)} -> {len(remaining)} rows (removed {len(delete_ids)} duplicates)")
    print(f"Temporary permits marked '일시점용(연장불필요)': {[dict(x) for x in temp_marked]}")


if __name__ == "__main__":
    main()
