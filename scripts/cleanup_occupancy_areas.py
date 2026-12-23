#!/usr/bin/env python3
"""
Clean up `occupancy_permit_history.area_text` and related `occupancy_permits` rows:
1. Area changes (당초 → 변경): preserve the BEFORE area as a separate historical
   record (`과거/변경전(허가증)`) when not already present, and keep ONLY the AFTER
   area on the change/latest records (including updating `occupancy_permits.area_sqm`
   where a changed permit still held the old area).
2. Permanent + Temporary dual permits: format clearly as `영구 X㎡ / 일시 Y㎡`.
3. Duplicate / mis-extracted areas (e.g. 울산시(덕신교), 오산시(탑동대교), 예천군(구담교)):
   deduplicate and fix OCR garbage.
"""

import argparse
import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "khydro.db"


def insert_before_history(cur, src_row, before_area: str, before_content: str, dry_run: bool, logs: list):
    st_code = src_row["station_code"]
    ptype = src_row["permit_type"]
    existing = cur.execute(
        "SELECT id, area_text FROM occupancy_permit_history WHERE station_code=? AND permit_type=?",
        (st_code, ptype),
    ).fetchall()
    norm_target = before_area.replace(" ", "")
    if any(norm_target in (r["area_text"] or "").replace(" ", "") and r["id"] != src_row["id"] for r in existing):
        logs.append(f"  [SKIP INSERT BEFORE] {src_row['station_name']} ({ptype}) already has {before_area}")
        return

    logs.append(f"  [INSERT BEFORE] {src_row['station_name']} ({ptype}) dt={src_row['issue_date']} area='{before_area}' content='{before_content}'")
    if dry_run:
        return

    mx_no = cur.execute("SELECT COALESCE(MAX(history_no), 0) FROM occupancy_permit_history").fetchone()[0]
    new_seq = max(1, (src_row["history_seq"] or 1))
    # Shift seq >= new_seq up by 1 for same station+type so the before-entry appears strictly prior
    cur.execute(
        "UPDATE occupancy_permit_history SET history_seq = history_seq + 1 WHERE station_code=? AND permit_type=? AND history_seq >= ?",
        (st_code, ptype, new_seq),
    )
    cur.execute(
        """
        INSERT INTO occupancy_permit_history (
          history_no, permit_type, station_id, station_code, station_name,
          permit_branch, history_seq, history_type, source_ref, base_year,
          issue_date, permit_no, period_text, permit_agency, holder_name,
          area_text, content, note_path, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            mx_no + 1,
            ptype,
            src_row["station_id"],
            st_code,
            src_row["station_name"],
            src_row["permit_branch"] or "기본",
            new_seq,
            "과거/변경전(허가증)",
            "변경전 면적 분리정리",
            src_row["base_year"] or "",
            src_row["issue_date"] or "-",
            src_row["permit_no"] or "-",
            src_row["period_text"] or "-",
            src_row["permit_agency"] or "-",
            src_row["holder_name"] or "-",
            before_area,
            before_content,
            src_row["note_path"] or "",
            "area-cleanup-script",
        ),
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()
    logs = []

    # 1) Change-area splits (hist_id -> (before_area, before_content, after_area, new_htype_or_None, after_content_or_None))
    change_splits = {
        529: ("30.91㎡", "유량관측소(자동유량측정시설) [변경 전 면적]", "33.90㎡", "기본허가(허가증(변경))", "유량관측소(자동유량측정시설) (30.91㎡ → 33.90㎡ 변경)"),
        532: ("33㎡", "유량관측소(자동유량측정시설) [변경 전 면적]", "45.69㎡", "기본허가(허가증(변경))", "유량관측소(자동유량측정시설) (33㎡ → 45.69㎡ 변경)"),
        5: ("1㎡", "수위측정 장비 및 거치대 설치 [변경 전]", "16.3㎡", "기본허가(허가증(변경))", "유량측정을 위한 계측장비 설치 (1㎡ → 16.3㎡ 변경)"),
        55: ("18㎡", "유량측정장비 보관용 컨테이너 설치 [변경 전]", "15㎡", "기본허가(허가증(변경))", "유량측정장비 보관용 컨테이너 설치 (18㎡ → 15㎡ 변경)"),
        82: ("1㎡", "이동식자동유속측정시스템 설치 [변경 전]", "41.944㎡", None, "유량측정 계측장비 설치 (1㎡ → 41.944㎡ 변경)"),
        88: ("1㎡", "유량측정시스템 설치 [변경 전]", "81.944㎡", "과거/변경전(허가증(변경))", "유량측정을 위한 계측장비 및 부대시설 설치 (1㎡ → 81.944㎡ 변경)"),
        128: ("1㎡", "도로점용 [변경 전 면적]", "84.194㎡", "기본허가(허가증(변경))", None),
        152: ("1㎡", "유량측정을 위한 계측장비 [변경 전]", "23㎡", "기본허가(허가증(변경))", "유량측정을 위한 계측장비 및 부대시설 설치 (1㎡ → 23㎡ 변경)"),
        162: ("0.75㎡", "유량측정 계측장비 및 부대시설 설치 [변경 전 면적]", "45.743㎡", "기본허가(허가증(변경))", None),
        175: ("0.5㎡", "유량측정을 위한 계측장비 [변경 전 면적]", "40.66㎡", "기본허가(허가증(변경))", None),
        522: ("2.0㎡", "유량측정 계측장비 설치 [변경 전 면적]", "13.94㎡", None, "유량측정 계측장비 설치 (2.0㎡ → 13.94㎡ 변경)"),
    }

    for hid, (b_area, b_cont, a_area, new_ht, a_cont) in change_splits.items():
        row = cur.execute("SELECT * FROM occupancy_permit_history WHERE id=?", (hid,)).fetchone()
        if not row:
            continue
        insert_before_history(cur, row, b_area, b_cont, args.dry_run, logs)
        logs.append(f"  [UPDATE HIST id={hid}] {row['station_name']} area: '{row['area_text']}' -> '{a_area}'")
        if not args.dry_run:
            cur.execute(
                """
                UPDATE occupancy_permit_history
                SET area_text = ?,
                    history_type = COALESCE(?, history_type),
                    content = COALESCE(?, content)
                WHERE id = ?
                """,
                (a_area, new_ht, a_cont, hid),
            )

    # 2) Direct area_text updates (where before-record already exists, or dual perm+temp, or duplicate/OCR fix)
    direct_updates = {
        # Before-record already exists in history
        601: "14.04㎡",
        605: "43.944㎡",
        202: "61.76㎡",
        333: "58.54㎡",
        119: "88.09㎡",
        121: "88.09㎡",
        # Permanent + Temporary dual permits (clear distinction)
        587: "영구 0.49㎡ / 일시 81㎡",
        590: "영구 0.49㎡ / 일시 81㎡",
        598: "영구 24.16㎡ / 일시 162.00㎡",
        600: "영구 24.16㎡ / 일시 162.00㎡",
        811: "영구 167.39㎡ / 일시 15㎡",
        823: "영구 26.09㎡ / 일시 10.2㎡",
        824: "영구 167.39㎡ / 일시 15㎡",
        887: "영구 217.5㎡ / 일시 150.6㎡",
        920: "영구 23.95㎡ / 일시 81.0㎡",
        923: "영구 23.95㎡ / 일시 81.0㎡",
        940: "영구 32.46㎡ / 일시 81㎡",
        941: "영구 32.46㎡ / 일시 81㎡",
        1014: "영구 13.52㎡ / 일시 130㎡",
        1016: "영구 13.52㎡ / 일시 130㎡",
        485: "영구 0.66㎡·2.88㎡ / 일시 24.63㎡",
        487: "영구 0.66㎡·2.88㎡ / 일시 24.63㎡",
        1021: "영구 26.78㎡ / 일시 46.8㎡",
        1024: "영구 26.78㎡ / 일시 46.8㎡",
        1035: "영구 8.48㎡ / 일시 30㎡",
        1036: "영구 8.48㎡ / 일시 16.8㎡",
        1038: "영구 8.48㎡ / 일시 30㎡",
        1071: "영구 45.9㎡ / 일시 74.8㎡",
        1074: "영구 45.9㎡ / 일시 74.8㎡",
        1076: "영구 5.7㎡ / 일시 16.4㎡",
        1079: "영구 5.7㎡ / 일시 16.4㎡",
        693: "영구 89.18㎡ / 일시 1,327㎡",
        696: "영구 89.18㎡ / 일시 1,327㎡",
        715: "영구 89.18㎡ / 일시 1,327㎡",
        718: "영구 89.18㎡ / 일시 1,327㎡",
        753: "영구 333.22㎡ / 일시 1,047㎡",
        759: "영구 333.22㎡ / 일시 1,047㎡",
        765: "영구 333.22㎡ / 일시 1,047㎡",
        771: "영구 333.22㎡ / 일시 1,047㎡",
        724: "영구 599.49㎡ / 일시 665㎡",
        730: "영구 599.49㎡ / 일시 665㎡",
        736: "영구 599.49㎡ / 일시 665㎡",
        # Unified multi-station & sum/component cleanups
        654: "65.014㎡",
        159: "61.38㎡",
        422: "통합: 세내교 34.13㎡ / 서천교 48.01㎡",
        426: "통합: 서천교 48.01㎡ / 세내교 34.13㎡",
        984: "통합 132.553㎡ (지점별 35.90·37.00·1.553㎡ 등)",
        986: "통합 132.553㎡ (지점별 35.90·37.00·1.553㎡ 등)",
        993: "통합 132.553㎡ (지점별 35.90·37.00·1.553㎡ 등)",
        1006: "통합 132.553㎡ (지점별 35.90·37.00·1.553㎡ 등)",
        1008: "통합 132.553㎡ (지점별 35.90·37.00·1.553㎡ 등)",
        1009: "통합 132.553㎡ (지점별 35.90·37.00·1.553㎡ 등)",
        1011: "통합 132.553㎡ (지점별 35.90·37.00·1.553㎡ 등)",
        # Duplicate / OCR error fixes
        284: "21.09㎡",
        285: "21.09㎡",
    }

    for hid, new_area in direct_updates.items():
        row = cur.execute("SELECT id, station_name, area_text FROM occupancy_permit_history WHERE id=?", (hid,)).fetchone()
        if not row or row["area_text"] == new_area:
            continue
        logs.append(f"  [UPDATE AREA id={hid}] {row['station_name']}: '{row['area_text']}' -> '{new_area}'")
        if not args.dry_run:
            cur.execute("UPDATE occupancy_permit_history SET area_text = ? WHERE id = ?", (new_area, hid))

    # 3) 울산시(덕신교) 도로점용 OCR duplicate/misparsed date cleanup
    row_286 = cur.execute("SELECT id, station_name, issue_date, area_text FROM occupancy_permit_history WHERE id=286").fetchone()
    if row_286:
        logs.append(f"  [DELETE DUPLICATE OCR id=286] {row_286['station_name']} dt={row_286['issue_date']} area='{row_286['area_text']}'")
        if not args.dry_run:
            cur.execute("DELETE FROM occupancy_permit_history WHERE id=286")

    row_287 = cur.execute("SELECT id, station_name, issue_date, area_text FROM occupancy_permit_history WHERE id=287").fetchone()
    if row_287:
        logs.append(f"  [FIX OCR id=287] {row_287['station_name']} dt: '{row_287['issue_date']}' -> '-', area: '{row_287['area_text']}' -> '21.09㎡'")
        if not args.dry_run:
            cur.execute(
                "UPDATE occupancy_permit_history SET area_text = ?, issue_date = '-', base_year = '' WHERE id = 287",
                ("21.09㎡",),
            )

    # 4) Sync `occupancy_permits` current records:
    # - 예천군(구담교) id=43 (제2023-504-2호 변경허가): area_sqm 22.0 -> 62.0
    p43 = cur.execute("SELECT id, station_name, permit_no, area_sqm FROM occupancy_permits WHERE id=43").fetchone()
    if p43 and p43["area_sqm"] != 62.0:
        logs.append(f"  [UPDATE PERMIT id=43] {p43['station_name']} ({p43['permit_no']}) area_sqm: {p43['area_sqm']} -> 62.0")
        if not args.dry_run:
            cur.execute(
                "UPDATE occupancy_permits SET area_sqm = 62.0, remarks = CASE WHEN remarks IS NULL OR remarks = '-' THEN '[면적변경] 변경허가(제2023-504-2호) 반영 (당초 22㎡ → 변경 62㎡)' ELSE remarks END WHERE id = 43"
            )

    # - Add clear 영구/일시 distinction in `occupancy_permits.remarks` for dual permits where remarks is '-'
    dual_permit_remarks = {
        19: "[영구/일시병행] 영구 0.49㎡ · 일시 81㎡",
        23: "[영구/일시병행] 영구 24.16㎡ · 일시 162㎡",
        106: "[영구/일시병행] 영구 23.95㎡ · 일시 81㎡",
        133: "[영구/일시병행] 영구 13.52㎡ · 일시 130㎡",
    }
    for pid, rem in dual_permit_remarks.items():
        prow = cur.execute("SELECT id, station_name, remarks FROM occupancy_permits WHERE id=?", (pid,)).fetchone()
        if prow and (not prow["remarks"] or prow["remarks"] == "-"):
            logs.append(f"  [UPDATE PERMIT REMARKS id={pid}] {prow['station_name']}: '-' -> '{rem}'")
            if not args.dry_run:
                cur.execute("UPDATE occupancy_permits SET remarks = ? WHERE id = ?", (rem, pid))

    print(f"Dry-run={args.dry_run} | Total planned/applied operations: {len(logs)}")
    for line in logs:
        print(line)

    if not args.dry_run:
        conn.commit()
        print("Committed occupancy area cleanup to", DB_PATH)


if __name__ == "__main__":
    main()
