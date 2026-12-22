#!/usr/bin/env python3
"""
초기 1회 (통합)유량관측소_점용관리대장(2026.12.22.).xlsx -> khydro.db 적재 스크립트
"""
import os
import re
import sqlite3
import unicodedata
import openpyxl

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(BASE_DIR, "data", "khydro.db")
EXCEL_DIR = os.path.join(os.path.dirname(BASE_DIR), "03_현황자료_및_원본문서")


def find_excel():
    for f in os.listdir(EXCEL_DIR):
        if "2026.12.22" in unicodedata.normalize("NFC", f) and f.endswith(".xlsx") and not f.startswith("~$"):
            return os.path.join(EXCEL_DIR, f)
    raise FileNotFoundError("점용관리대장 엑셀 파일을 찾을 수 없습니다.")


def fmt_date(val):
    if val is None:
        return ""
    if hasattr(val, "strftime"):
        return val.strftime("%Y-%m-%d")
    s = str(val).strip()
    if s in ("", "-", "영구"):
        return s
    m = re.search(r"(\d{4})[.\-/년\s]+(\d{1,2})[.\-/월\s]+(\d{1,2})", s)
    if m:
        return f"{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"
    return s


def norm_code(val):
    if val is None:
        return ""
    if isinstance(val, (int, float)):
        return str(int(val))
    return str(val).strip().replace(".0", "")


def main():
    xlsx_path = find_excel()
    print(f"Loading Excel: {xlsx_path}")
    wb = openpyxl.load_workbook(xlsx_path, data_only=True)

    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()

    # Ensure tables exist
    cur.executescript("""
      CREATE TABLE IF NOT EXISTS occupancy_permits (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        seq_no INTEGER DEFAULT 0,
        permit_type TEXT NOT NULL,
        region TEXT DEFAULT '',
        basin TEXT DEFAULT '',
        river_grade TEXT DEFAULT '',
        station_id INTEGER,
        station_code TEXT NOT NULL,
        station_name TEXT NOT NULL,
        install_year INTEGER,
        occupancy_year TEXT DEFAULT '',
        permit_no TEXT DEFAULT '',
        prev_permit_no TEXT DEFAULT '-',
        permit_agency TEXT DEFAULT '',
        applicant_agency TEXT DEFAULT '',
        period_text TEXT DEFAULT '',
        first_permit_date TEXT DEFAULT '',
        expiry_type TEXT DEFAULT 'DATE',
        expiry_date TEXT DEFAULT '',
        area_sqm REAL,
        purpose TEXT DEFAULT '',
        succession_status TEXT DEFAULT '',
        succession_date TEXT DEFAULT '',
        remarks TEXT DEFAULT '',
        verify_memo TEXT DEFAULT '',
        history_summary TEXT DEFAULT '',
        renewal_status TEXT DEFAULT '해당없음',
        renewal_memo TEXT DEFAULT '',
        updated_by TEXT DEFAULT '',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_occ_permits_code ON occupancy_permits(station_code);
      CREATE INDEX IF NOT EXISTS idx_occ_permits_type ON occupancy_permits(permit_type);
      CREATE INDEX IF NOT EXISTS idx_occ_permits_expiry ON occupancy_permits(expiry_date);

      CREATE TABLE IF NOT EXISTS occupancy_permit_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        history_no INTEGER DEFAULT 0,
        permit_type TEXT NOT NULL,
        station_id INTEGER,
        station_code TEXT NOT NULL,
        station_name TEXT NOT NULL,
        permit_branch TEXT DEFAULT '기본',
        history_seq INTEGER DEFAULT 1,
        history_type TEXT DEFAULT '',
        source_ref TEXT DEFAULT '',
        base_year TEXT DEFAULT '',
        issue_date TEXT DEFAULT '',
        permit_no TEXT DEFAULT '',
        period_text TEXT DEFAULT '',
        permit_agency TEXT DEFAULT '',
        holder_name TEXT DEFAULT '',
        area_text TEXT DEFAULT '',
        content TEXT DEFAULT '',
        note_path TEXT DEFAULT '',
        created_by TEXT DEFAULT '',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_occ_history_code ON occupancy_permit_history(station_code, permit_type);
    """)

    stations = {str(r[1]).strip(): r[0] for r in cur.execute("SELECT id, code FROM stations").fetchall() if r[1]}
    stations_by_name = {str(r[1]).strip(): (r[0], str(r[2]).strip()) for r in cur.execute("SELECT id, name, code FROM stations").fetchall()}

    cur.execute("DELETE FROM occupancy_permits")
    cur.execute("DELETE FROM occupancy_permit_history")

    permit_count = 0
    unmatched = set()
    for sheet_name in ["하천점용", "도로점용"]:
        ws = wb[sheet_name]
        for r in range(2, ws.max_row + 1):
            vals = [ws.cell(r, c).value for c in range(1, 23)]
            if not any(v is not None for v in vals):
                continue
            code = norm_code(vals[5])
            name = str(vals[4] or "").strip()
            st_id = stations.get(code)
            if not st_id and name in stations_by_name:
                st_id, code = stations_by_name[name]
            if not st_id:
                unmatched.add((code, name))

            first_dt = fmt_date(vals[13])
            raw_exp = vals[14]
            if hasattr(raw_exp, "strftime"):
                expiry_type = "DATE"
                expiry_date = raw_exp.strftime("%Y-%m-%d")
            else:
                s_exp = str(raw_exp or "").strip()
                if s_exp == "영구":
                    expiry_type = "영구"
                    expiry_date = ""
                elif re.match(r"^\d{4}-\d{2}-\d{2}$", fmt_date(s_exp)):
                    expiry_type = "DATE"
                    expiry_date = fmt_date(s_exp)
                else:
                    expiry_type = "협의·기타"
                    expiry_date = ""

            area_val = None
            if vals[15] is not None and str(vals[15]).strip() not in ("", "-"):
                try:
                    area_val = float(vals[15])
                except ValueError:
                    area_val = None

            remarks = str(vals[19] or "-").strip()
            renewal_status = "연장신청중" if "[연장진행]" in remarks else "해당없음"

            cur.execute("""
              INSERT INTO occupancy_permits (
                seq_no, permit_type, region, basin, river_grade,
                station_id, station_code, station_name, install_year, occupancy_year,
                permit_no, prev_permit_no, permit_agency, applicant_agency,
                period_text, first_permit_date, expiry_type, expiry_date,
                area_sqm, purpose, succession_status, succession_date,
                remarks, verify_memo, history_summary, renewal_status, updated_by
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                int(vals[0]) if vals[0] is not None else permit_count + 1,
                sheet_name,
                str(vals[1] or "").strip(),
                str(vals[2] or "").strip(),
                str(vals[3] or "").strip(),
                st_id,
                code,
                name,
                int(vals[6]) if vals[6] is not None and str(vals[6]).isdigit() else None,
                str(vals[7] or "").strip(),
                str(vals[8] or "-").strip(),
                str(vals[9] or "-").strip(),
                str(vals[10] or "").strip(),
                str(vals[11] or "-").strip(),
                str(vals[12] or "-").strip(),
                first_dt or "-",
                expiry_type,
                expiry_date,
                area_val,
                str(vals[16] or "").strip(),
                str(vals[17] or "").strip(),
                fmt_date(vals[18]),
                remarks,
                str(vals[20] or "-").strip(),
                str(vals[21] or "").strip(),
                renewal_status,
                "initial-excel-seed"
            ))
            permit_count += 1

    ws_hist = wb["과거이력_상세"]
    hist_count = 0
    for r in range(2, ws_hist.max_row + 1):
        vals = [ws_hist.cell(r, c).value for c in range(1, 18)]
        if not any(v is not None for v in vals):
            continue
        code = norm_code(vals[2])
        name = str(vals[3] or "").strip()
        st_id = stations.get(code)
        if not st_id and name in stations_by_name:
            st_id, code = stations_by_name[name]

        cur.execute("""
          INSERT INTO occupancy_permit_history (
            history_no, permit_type, station_id, station_code, station_name,
            permit_branch, history_seq, history_type, source_ref, base_year,
            issue_date, permit_no, period_text, permit_agency, holder_name,
            area_text, content, note_path, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            int(vals[0]) if vals[0] is not None else hist_count + 1,
            str(vals[1] or "하천점용").strip(),
            st_id,
            code,
            name,
            str(vals[4] or "기본").strip(),
            int(vals[5]) if vals[5] is not None and str(vals[5]).isdigit() else 1,
            str(vals[6] or "").strip(),
            str(vals[7] or "").strip(),
            str(vals[8] or "").strip(),
            fmt_date(vals[9]),
            str(vals[10] or "-").strip(),
            str(vals[11] or "-").strip(),
            str(vals[12] or "-").strip(),
            str(vals[13] or "-").strip(),
            str(vals[14] or "-").strip(),
            str(vals[15] or "").strip(),
            str(vals[16] or "").strip(),
            "initial-excel-seed"
        ))
        hist_count += 1

    conn.commit()
    conn.close()
    print(f"Seeded occupancy_permits: {permit_count}, occupancy_permit_history: {hist_count}, unmatched: {unmatched}")


if __name__ == "__main__":
    main()
