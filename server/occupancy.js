/**
 * OccupancyService (하천·도로 점용현황 관리 백엔드 서비스)
 * - 점용허가 마스터(occupancy_permits) 및 과거 점용이력(occupancy_permit_history) 관리
 * - 만료 도래 D-Day 계산, 연장/변경 처리(자동 이력 축적), 엑셀 일괄 업로드/다운로드 지원
 */
const { db, dbService } = require("./db");

function dbAll(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows || [])));
  });
}

function dbGet(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row || null)));
  });
}

function dbRun(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function getTodayKstStr() {
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

function parseDateDays(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function normalizeDateStr(val) {
  if (val === null || val === undefined) return "";
  const s = String(val).trim();
  if (!s || s === "-" || s === "영구") return "";
  const m = s.match(/(\d{4})[.\-/년\s]+(\d{1,2})[.\-/월\s]+(\d{1,2})/);
  if (m) {
    return `${m[1]}-${String(m[2]).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}`;
  }
  return s;
}

function normalizeExpiry(expiryTypeInput, expiryDateInput) {
  const rawType = String(expiryTypeInput || "").trim();
  const rawDate = String(expiryDateInput || "").trim();

  if (rawType === "영구" || rawDate === "영구") {
    return { expiry_type: "영구", expiry_date: "" };
  }
  const iso = normalizeDateStr(rawDate);
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return { expiry_type: "DATE", expiry_date: iso };
  }
  if (rawType === "협의·기타" || rawDate === "-" || !rawDate) {
    return { expiry_type: "협의·기타", expiry_date: "" };
  }
  return { expiry_type: "협의·기타", expiry_date: "" };
}

function buildPeriodText(firstDate, expiryType, expiryDate, fallbackText = "") {
  const f = normalizeDateStr(firstDate);
  if (expiryType === "영구") {
    return f ? `${f} ~ 영구` : "영구";
  }
  if (expiryType === "DATE" && expiryDate) {
    return f ? `${f} ~ ${expiryDate}` : `~ ${expiryDate}`;
  }
  return fallbackText || "-";
}

function computeExpiryMeta(row, todayDays) {
  const isTemporary = row.occupancy_kind === "일시점용(연장불필요)";
  const expType = row.expiry_type || (row.expiry_date ? "DATE" : "협의·기타");

  if (isTemporary) {
    if (expType !== "DATE" || !row.expiry_date) {
      return {
        daysLeft: null,
        expiryBucket: "temp_ended",
        expiryLabel: "기간종료(일시)",
        dDayLabel: "일시종료",
        sortOrder: 850000
      };
    }
    const expDays = parseDateDays(row.expiry_date);
    if (expDays === null) {
      return {
        daysLeft: null,
        expiryBucket: "temp_ended",
        expiryLabel: "기간종료(일시)",
        dDayLabel: "일시종료",
        sortOrder: 850000
      };
    }
    const daysLeft = expDays - todayDays;
    if (daysLeft < 0) {
      return {
        daysLeft,
        expiryBucket: "temp_ended",
        expiryLabel: "기간종료(일시)",
        dDayLabel: "일시 종료",
        sortOrder: 860000 + Math.abs(daysLeft)
      };
    }
    return {
      daysLeft,
      expiryBucket: "temp_active",
      expiryLabel: "일시점용(진행)",
      dDayLabel: daysLeft === 0 ? "일시 D-Day" : `일시 D-${daysLeft}`,
      sortOrder: 500000 + daysLeft
    };
  }

  if (expType === "영구") {
    return {
      daysLeft: null,
      expiryBucket: "permanent",
      expiryLabel: "영구",
      dDayLabel: "영구",
      sortOrder: 999998
    };
  }
  if (expType !== "DATE" || !row.expiry_date) {
    return {
      daysLeft: null,
      expiryBucket: "consultation",
      expiryLabel: "협의·기타",
      dDayLabel: "협의·기타",
      sortOrder: 999999
    };
  }

  const expDays = parseDateDays(row.expiry_date);
  if (expDays === null) {
    return {
      daysLeft: null,
      expiryBucket: "consultation",
      expiryLabel: "협의·기타",
      dDayLabel: "-",
      sortOrder: 999999
    };
  }

  const daysLeft = expDays - todayDays;
  let expiryBucket = "normal";
  let expiryLabel = "정상";
  let dDayLabel = `D-${daysLeft}`;

  if (daysLeft < 0) {
    expiryBucket = "expired";
    expiryLabel = "만료경과";
    dDayLabel = `D+${Math.abs(daysLeft)} 경과`;
  } else if (daysLeft === 0) {
    expiryBucket = "urgent_90";
    expiryLabel = "오늘만료";
    dDayLabel = "D-Day";
  } else if (daysLeft <= 90) {
    expiryBucket = "urgent_90";
    expiryLabel = "긴급(3개월)";
    dDayLabel = `D-${daysLeft}`;
  } else if (daysLeft <= 180) {
    expiryBucket = "soon_180";
    expiryLabel = "임박(6개월)";
    dDayLabel = `D-${daysLeft}`;
  } else if (daysLeft <= 365) {
    expiryBucket = "year_365";
    expiryLabel = "예정(1년내)";
    dDayLabel = `D-${daysLeft}`;
  }

  return {
    daysLeft,
    expiryBucket,
    expiryLabel,
    dDayLabel,
    sortOrder: daysLeft
  };
}

class OccupancyService {
  async _loadStationLookup() {
    const rows = await dbAll("SELECT id, code, name, region, river, install_year FROM stations");
    const byCode = new Map();
    const byName = new Map();
    for (const r of rows) {
      if (r.code) byCode.set(String(r.code).trim(), r);
      if (r.name) byName.set(String(r.name).trim(), r);
    }
    return { byCode, byName, rows };
  }

  async getAllPermits(filters = {}) {
    await dbService.ensureOccupancyHydrated();
    const rows = await dbAll(`
      SELECT p.*
      FROM occupancy_permits p
      ORDER BY p.permit_type DESC, p.seq_no ASC, p.id ASC
    `);

    const histCounts = await dbAll(`
      SELECT station_code, permit_type, COUNT(*) AS cnt
      FROM occupancy_permit_history
      GROUP BY station_code, permit_type
    `);
    const histMap = new Map();
    const stationHistTotalMap = new Map();
    for (const h of histCounts) {
      const code = String(h.station_code || "").trim();
      histMap.set(`${code}__${h.permit_type}`, h.cnt);
      stationHistTotalMap.set(code, (stationHistTotalMap.get(code) || 0) + h.cnt);
    }

    const todayDays = parseDateDays(getTodayKstStr());
    let enriched = rows.map((r) => {
      const meta = computeExpiryMeta(r, todayDays);
      const code = String(r.station_code || "").trim();
      return {
        ...r,
        ...meta,
        historyCount: histMap.get(`${code}__${r.permit_type}`) || 0,
        stationHistoryTotal: stationHistTotalMap.get(code) || 0
      };
    });

    if (filters.permitType && filters.permitType !== "ALL") {
      enriched = enriched.filter((r) => r.permit_type === filters.permitType);
    }
    if (filters.region && filters.region !== "ALL") {
      enriched = enriched.filter((r) => r.region === filters.region);
    }
    if (filters.applicant && filters.applicant !== "ALL") {
      enriched = enriched.filter((r) => (r.applicant_agency || "-") === filters.applicant);
    }
    if (filters.expiryBucket && filters.expiryBucket !== "ALL") {
      if (filters.expiryBucket === "urgent_all") {
        enriched = enriched.filter((r) => ["expired", "urgent_90", "soon_180"].includes(r.expiryBucket));
      } else {
        enriched = enriched.filter((r) => r.expiryBucket === filters.expiryBucket);
      }
    }
    if (filters.expiryYear && filters.expiryYear !== "ALL") {
      enriched = enriched.filter((r) => r.expiry_type === "DATE" && String(r.expiry_date || "").startsWith(filters.expiryYear));
    }
    if (filters.renewalStatus && filters.renewalStatus !== "ALL") {
      enriched = enriched.filter((r) => (r.renewal_status || "해당없음") === filters.renewalStatus);
    }
    if (filters.occupancyKind && filters.occupancyKind !== "ALL") {
      enriched = enriched.filter((r) => (r.occupancy_kind || "정기(연장대상)") === filters.occupancyKind);
    }
    if (filters.hasRemarks === "true" || filters.hasRemarks === true) {
      enriched = enriched.filter((r) => r.remarks && r.remarks.trim() !== "" && r.remarks.trim() !== "-");
    }
    if (filters.search) {
      const q = String(filters.search).trim().toLowerCase();
      enriched = enriched.filter((r) => {
        return (
          String(r.station_name || "").toLowerCase().includes(q) ||
          String(r.station_code || "").toLowerCase().includes(q) ||
          String(r.permit_no || "").toLowerCase().includes(q) ||
          String(r.prev_permit_no || "").toLowerCase().includes(q) ||
          String(r.permit_agency || "").toLowerCase().includes(q) ||
          String(r.applicant_agency || "").toLowerCase().includes(q) ||
          String(r.river_grade || "").toLowerCase().includes(q) ||
          String(r.remarks || "").toLowerCase().includes(q) ||
          String(r.purpose || "").toLowerCase().includes(q)
        );
      });
    }

    if (filters.sort === "expiry") {
      enriched.sort((a, b) => a.sortOrder - b.sortOrder || String(a.station_name).localeCompare(String(b.station_name)));
    }

    return enriched;
  }

  async getSummary() {
    const permits = await this.getAllPermits();
    const totalHistoryRow = await dbGet("SELECT COUNT(*) AS cnt FROM occupancy_permit_history");
    const uniqueStations = new Set(permits.map((p) => String(p.station_code)));

    const kpi = {
      totalPermits: permits.length,
      totalStations: uniqueStations.size,
      totalHistory: totalHistoryRow ? totalHistoryRow.cnt : 0,
      riverCount: permits.filter((p) => p.permit_type === "하천점용").length,
      roadCount: permits.filter((p) => p.permit_type === "도로점용").length,
      expiredCount: permits.filter((p) => p.expiryBucket === "expired").length,
      urgent90Count: permits.filter((p) => p.expiryBucket === "urgent_90").length,
      soon180Count: permits.filter((p) => p.expiryBucket === "soon_180").length,
      year365Count: permits.filter((p) => p.expiryBucket === "year_365").length,
      permanentCount: permits.filter((p) => p.expiryBucket === "permanent").length,
      consultationCount: permits.filter((p) => p.expiryBucket === "consultation").length,
      tempActiveCount: permits.filter((p) => p.expiryBucket === "temp_active").length,
      tempEndedCount: permits.filter((p) => p.expiryBucket === "temp_ended").length,
      inProgressRenewalCount: permits.filter((p) => ["연장준비", "연장신청중", "변경신청중"].includes(p.renewal_status)).length
    };

    const byType = ["하천점용", "도로점용"].map((type) => {
      const list = permits.filter((p) => p.permit_type === type);
      return {
        permitType: type,
        total: list.length,
        stationCount: new Set(list.map((p) => p.station_code)).size,
        permanent: list.filter((p) => p.expiry_type === "영구").length,
        dated: list.filter((p) => p.expiry_type === "DATE").length,
        consultation: list.filter((p) => p.expiry_type !== "영구" && p.expiry_type !== "DATE").length,
        expiredOrSoon: list.filter((p) => ["expired", "urgent_90", "soon_180"].includes(p.expiryBucket)).length
      };
    });

    const regions = ["한강", "낙동강", "금강", "영산강"];
    const byRegion = regions.map((reg) => {
      const list = permits.filter((p) => p.region === reg);
      return {
        region: reg,
        stationCount: new Set(list.map((p) => p.station_code)).size,
        river: list.filter((p) => p.permit_type === "하천점용").length,
        road: list.filter((p) => p.permit_type === "도로점용").length,
        total: list.length,
        expiredOrSoon: list.filter((p) => ["expired", "urgent_90", "soon_180", "year_365"].includes(p.expiryBucket)).length
      };
    });

    const yearMap = new Map();
    for (const p of permits) {
      if (p.occupancy_kind === "일시점용(연장불필요)") continue;
      if (p.expiry_type === "DATE" && p.expiry_date && /^\d{4}/.test(p.expiry_date)) {
        const y = p.expiry_date.slice(0, 4);
        if (!yearMap.has(y)) yearMap.set(y, { year: y, river: 0, road: 0, total: 0 });
        const item = yearMap.get(y);
        if (p.permit_type === "하천점용") item.river++;
        else item.road++;
        item.total++;
      }
    }
    const byExpiryYear = Array.from(yearMap.values()).sort((a, b) => a.year.localeCompare(b.year));

    const applicantSet = new Set();
    const regionSet = new Set();
    for (const p of permits) {
      applicantSet.add(p.applicant_agency || "-");
      if (p.region) regionSet.add(p.region);
    }

    return {
      today: getTodayKstStr(),
      kpi,
      byType,
      byRegion,
      byExpiryYear,
      applicantOptions: Array.from(applicantSet).sort((a, b) => (a === "-" ? 1 : b === "-" ? -1 : a.localeCompare(b, "ko"))),
      regionOptions: regions.filter((r) => regionSet.has(r)).concat(Array.from(regionSet).filter((r) => !regions.includes(r)))
    };
  }

  async getStationOccupancy(stationCodeOrId) {
    const key = String(stationCodeOrId || "").trim();
    const station = await dbGet(
      "SELECT id, code, name, region, river, install_year FROM stations WHERE code = ? OR CAST(id AS TEXT) = ?",
      [key, key]
    );
    const targetCode = station ? String(station.code).trim() : key;
    const permits = await this.getAllPermits({ sort: "expiry" });
    const stationPermits = permits.filter((p) => String(p.station_code).trim() === targetCode);
    const history = await this.getStationHistory(targetCode);
    return {
      station: station || { code: targetCode },
      permits: stationPermits,
      history
    };
  }

  async getStationHistory(stationCode, permitType = null) {
    await dbService.ensureOccupancyHydrated();
    const code = String(stationCode || "").trim();
    const orderClause = `
      ORDER BY
        CASE WHEN issue_date IS NULL OR TRIM(issue_date) = '' OR TRIM(issue_date) = '-' THEN 1 ELSE 0 END ASC,
        issue_date DESC,
        history_seq DESC,
        id DESC
    `;
    if (permitType && permitType !== "ALL") {
      return await dbAll(
        `SELECT * FROM occupancy_permit_history
         WHERE station_code = ? AND permit_type = ?
         ${orderClause}`,
        [code, permitType]
      );
    }
    return await dbAll(
      `SELECT * FROM occupancy_permit_history
       WHERE station_code = ?
       ${orderClause}`,
      [code]
    );
  }

  async createPermit(data, user) {
    const lookup = await this._loadStationLookup();
    const stCode = String(data.station_code || "").trim();
    const st = lookup.byCode.get(stCode) || lookup.byName.get(String(data.station_name || "").trim());

    const permitType = data.permit_type === "도로점용" ? "도로점용" : "하천점용";
    const { expiry_type, expiry_date } = normalizeExpiry(data.expiry_type, data.expiry_date);
    const firstDate = normalizeDateStr(data.first_permit_date);
    const periodText = data.period_text && String(data.period_text).trim()
      ? String(data.period_text).trim()
      : buildPeriodText(firstDate, expiry_type, expiry_date);

    const maxSeqRow = await dbGet("SELECT COALESCE(MAX(seq_no), 0) AS mx FROM occupancy_permits WHERE permit_type = ?", [permitType]);
    const nextSeq = (maxSeqRow ? maxSeqRow.mx : 0) + 1;

    const areaVal = data.area_sqm !== "" && data.area_sqm !== null && data.area_sqm !== undefined && !isNaN(Number(data.area_sqm))
      ? Number(data.area_sqm)
      : null;

    const res = await dbRun(`
      INSERT INTO occupancy_permits (
        seq_no, permit_type, region, basin, river_grade,
        station_id, station_code, station_name, install_year, occupancy_year,
        permit_no, prev_permit_no, permit_agency, applicant_agency,
        period_text, first_permit_date, expiry_type, expiry_date,
        area_sqm, purpose, succession_status, succession_date,
        remarks, verify_memo, history_summary, renewal_status, renewal_memo, occupancy_kind, updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      Number(data.seq_no) || nextSeq,
      permitType,
      data.region || (st ? st.region : ""),
      data.basin || (st ? st.region : ""),
      data.river_grade || (st ? st.river : ""),
      st ? st.id : null,
      st ? String(st.code) : stCode,
      data.station_name || (st ? st.name : ""),
      data.install_year ? Number(data.install_year) : (st ? st.install_year : null),
      String(data.occupancy_year || (firstDate ? firstDate.slice(0, 4) : "")),
      String(data.permit_no || "-").trim(),
      String(data.prev_permit_no || "-").trim(),
      String(data.permit_agency || "").trim(),
      String(data.applicant_agency || "-").trim(),
      periodText,
      firstDate || "-",
      expiry_type,
      expiry_date,
      areaVal,
      String(data.purpose || "").trim(),
      String(data.succession_status || "").trim(),
      normalizeDateStr(data.succession_date),
      String(data.remarks || "-").trim(),
      String(data.verify_memo || "-").trim(),
      String(data.history_summary || "").trim(),
      String(data.renewal_status || "해당없음").trim(),
      String(data.renewal_memo || "").trim(),
      data.occupancy_kind === "일시점용(연장불필요)" ? "일시점용(연장불필요)" : "정기(연장대상)",
      user ? `${user.name}(${user.username})` : "system"
    ]);

    if (data.addInitialHistory) {
      await this.addHistoryItem({
        permit_type: permitType,
        station_code: st ? String(st.code) : stCode,
        station_name: data.station_name || (st ? st.name : ""),
        permit_branch: "기본",
        history_type: "신규허가(시스템등록)",
        source_ref: "HydroHub 직접등록",
        base_year: (firstDate || getTodayKstStr()).slice(0, 4),
        issue_date: firstDate || getTodayKstStr(),
        permit_no: String(data.permit_no || "-").trim(),
        period_text: periodText,
        permit_agency: String(data.permit_agency || "").trim(),
        holder_name: String(data.applicant_agency || "-").trim(),
        area_text: areaVal !== null ? `${areaVal}㎡` : "-",
        content: String(data.purpose || "").trim(),
        note_path: String(data.remarks || "").trim()
      }, user, false);
    }

    await dbService.syncOccupancyToCloud();
    return { success: true, id: res.lastID };
  }

  async updatePermit(id, data, user) {
    const existing = await dbGet("SELECT * FROM occupancy_permits WHERE id = ?", [id]);
    if (!existing) throw new Error("해당 점용허가 정보를 찾을 수 없습니다.");

    const lookup = await this._loadStationLookup();
    const stCode = String(data.station_code !== undefined ? data.station_code : existing.station_code).trim();
    const st = lookup.byCode.get(stCode) || lookup.byName.get(String(data.station_name || existing.station_name).trim());

    const permitType = data.permit_type || existing.permit_type;
    const { expiry_type, expiry_date } = normalizeExpiry(
      data.expiry_type !== undefined ? data.expiry_type : existing.expiry_type,
      data.expiry_date !== undefined ? data.expiry_date : existing.expiry_date
    );
    const firstDate = data.first_permit_date !== undefined ? normalizeDateStr(data.first_permit_date) : existing.first_permit_date;
    const periodText = data.period_text && String(data.period_text).trim()
      ? String(data.period_text).trim()
      : buildPeriodText(firstDate, expiry_type, expiry_date, existing.period_text);

    const areaVal = data.area_sqm !== undefined
      ? (data.area_sqm !== "" && data.area_sqm !== null && !isNaN(Number(data.area_sqm)) ? Number(data.area_sqm) : null)
      : existing.area_sqm;

    await dbRun(`
      UPDATE occupancy_permits SET
        permit_type = ?, region = ?, basin = ?, river_grade = ?,
        station_id = ?, station_code = ?, station_name = ?,
        install_year = ?, occupancy_year = ?,
        permit_no = ?, prev_permit_no = ?, permit_agency = ?, applicant_agency = ?,
        period_text = ?, first_permit_date = ?, expiry_type = ?, expiry_date = ?,
        area_sqm = ?, purpose = ?, succession_status = ?, succession_date = ?,
        remarks = ?, verify_memo = ?, renewal_status = ?, renewal_memo = ?, occupancy_kind = ?,
        updated_by = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [
      permitType,
      data.region !== undefined ? data.region : existing.region,
      data.basin !== undefined ? data.basin : existing.basin,
      data.river_grade !== undefined ? data.river_grade : existing.river_grade,
      st ? st.id : existing.station_id,
      stCode,
      data.station_name !== undefined ? data.station_name : existing.station_name,
      data.install_year !== undefined ? (data.install_year ? Number(data.install_year) : null) : existing.install_year,
      data.occupancy_year !== undefined ? String(data.occupancy_year) : existing.occupancy_year,
      data.permit_no !== undefined ? String(data.permit_no).trim() : existing.permit_no,
      data.prev_permit_no !== undefined ? String(data.prev_permit_no).trim() : existing.prev_permit_no,
      data.permit_agency !== undefined ? String(data.permit_agency).trim() : existing.permit_agency,
      data.applicant_agency !== undefined ? String(data.applicant_agency).trim() : existing.applicant_agency,
      periodText,
      firstDate || "-",
      expiry_type,
      expiry_date,
      areaVal,
      data.purpose !== undefined ? String(data.purpose).trim() : existing.purpose,
      data.succession_status !== undefined ? String(data.succession_status).trim() : existing.succession_status,
      data.succession_date !== undefined ? normalizeDateStr(data.succession_date) : existing.succession_date,
      data.remarks !== undefined ? String(data.remarks).trim() : existing.remarks,
      data.verify_memo !== undefined ? String(data.verify_memo).trim() : existing.verify_memo,
      data.renewal_status !== undefined ? String(data.renewal_status).trim() : existing.renewal_status,
      data.renewal_memo !== undefined ? String(data.renewal_memo).trim() : existing.renewal_memo,
      data.occupancy_kind !== undefined
        ? (data.occupancy_kind === "일시점용(연장불필요)" ? "일시점용(연장불필요)" : "정기(연장대상)")
        : (existing.occupancy_kind || "정기(연장대상)"),
      user ? `${user.name}(${user.username})` : "system",
      id
    ]);

    await dbService.syncOccupancyToCloud();
    return { success: true, id };
  }

  async deletePermit(id) {
    const existing = await dbGet("SELECT * FROM occupancy_permits WHERE id = ?", [id]);
    if (!existing) throw new Error("해당 점용허가 정보를 찾을 수 없습니다.");
    await dbRun("DELETE FROM occupancy_permits WHERE id = ?", [id]);
    await dbService.syncOccupancyToCloud();
    return { success: true, deleted: existing };
  }

  async archiveTemporaryPermit(id, user) {
    const existing = await dbGet("SELECT * FROM occupancy_permits WHERE id = ?", [id]);
    if (!existing) throw new Error("해당 점용허가 정보를 찾을 수 없습니다.");

    const issueDate = existing.expiry_date || getTodayKstStr();
    await this.addHistoryItem({
      permit_type: existing.permit_type,
      station_code: existing.station_code,
      station_name: existing.station_name,
      permit_branch: "기본",
      history_type: "일시점용 종료(공사완료)",
      source_ref: "HydroHub 일시점용 종료이관",
      base_year: issueDate.slice(0, 4),
      issue_date: issueDate,
      permit_no: existing.permit_no || "-",
      period_text: existing.period_text || "-",
      permit_agency: existing.permit_agency || "-",
      holder_name: existing.applicant_agency || "-",
      area_text: existing.area_sqm !== null && existing.area_sqm !== undefined ? `${existing.area_sqm}㎡` : "-",
      content: existing.purpose || "일시점용 완료 및 종료",
      note_path: existing.remarks && existing.remarks !== "-" ? existing.remarks : "일시점용 기간 종료로 과거이력 이관"
    }, user, false);

    await dbRun("DELETE FROM occupancy_permits WHERE id = ?", [id]);
    await dbService.syncOccupancyToCloud();
    return { success: true, archived: existing };
  }

  async processRenewal(id, data, user) {
    const existing = await dbGet("SELECT * FROM occupancy_permits WHERE id = ?", [id]);
    if (!existing) throw new Error("해당 점용허가 정보를 찾을 수 없습니다.");

    const actionMode = data.action_mode || "status_only"; // 'status_only' | 'complete'
    const renewalStatus = String(data.renewal_status || (actionMode === "complete" ? "갱신완료" : "연장신청중")).trim();
    const renewalMemo = String(data.renewal_memo || "").trim();
    const issueDate = normalizeDateStr(data.issue_date) || getTodayKstStr();

    if (actionMode === "complete") {
      const newPermitNo = String(data.new_permit_no || existing.permit_no).trim();
      const prevPermitNo = newPermitNo !== existing.permit_no && existing.permit_no && existing.permit_no !== "-"
        ? existing.permit_no
        : existing.prev_permit_no;

      const { expiry_type, expiry_date } = normalizeExpiry(data.new_expiry_type || "DATE", data.new_expiry_date);
      const newFirstDate = normalizeDateStr(data.new_start_date) || existing.first_permit_date;
      const newPeriodText = buildPeriodText(newFirstDate, expiry_type, expiry_date);
      const newArea = data.new_area_sqm !== "" && data.new_area_sqm !== undefined && data.new_area_sqm !== null && !isNaN(Number(data.new_area_sqm))
        ? Number(data.new_area_sqm)
        : existing.area_sqm;
      const newApplicant = data.new_applicant_agency ? String(data.new_applicant_agency).trim() : existing.applicant_agency;
      const newAgency = data.new_permit_agency ? String(data.new_permit_agency).trim() : existing.permit_agency;
      const newPurpose = data.new_purpose !== undefined && String(data.new_purpose).trim() !== ""
        ? String(data.new_purpose).trim()
        : existing.purpose;
      const newRemarks = data.new_remarks !== undefined ? String(data.new_remarks).trim() : existing.remarks;

      // 1) 직전 허가 내역이 과거이력에 없으면 누락 방지를 위해 자동 보존
      const oldPnoClean = String(existing.permit_no || "").replace(/\s+/g, "");
      const oldAreaStr = existing.area_sqm !== null && existing.area_sqm !== undefined ? `${existing.area_sqm}㎡` : "";
      if (oldPnoClean && oldPnoClean !== "-") {
        const existingHist = await dbAll(
          "SELECT id, permit_no, period_text, area_text FROM occupancy_permit_history WHERE station_code = ? AND permit_type = ?",
          [existing.station_code, existing.permit_type]
        );
        const alreadyArchived = existingHist.some((h) => {
          const hp = String(h.permit_no || "").replace(/\s+/g, "");
          const samePeriod = !existing.period_text || existing.period_text === "-" || String(h.period_text || "").trim() === String(existing.period_text || "").trim();
          const sameArea = !oldAreaStr || String(h.area_text || "").replace(/\s+/g, "") === oldAreaStr.replace(/\s+/g, "");
          return hp === oldPnoClean && samePeriod && sameArea;
        });
        if (!alreadyArchived) {
          await this.addHistoryItem({
            permit_type: existing.permit_type,
            station_code: existing.station_code,
            station_name: existing.station_name,
            permit_branch: "기본",
            history_type: "직전 유효허가(갱신전 보존)",
            source_ref: "HydroHub 연장/변경 자동보존",
            base_year: (existing.first_permit_date && existing.first_permit_date !== "-" ? existing.first_permit_date : issueDate).slice(0, 4),
            issue_date: existing.first_permit_date && existing.first_permit_date !== "-" ? existing.first_permit_date : issueDate,
            permit_no: existing.permit_no || "-",
            period_text: existing.period_text || "-",
            permit_agency: existing.permit_agency || "-",
            holder_name: existing.applicant_agency || "-",
            area_text: oldAreaStr || "-",
            content: existing.purpose || "",
            note_path: "연장·변경 완료 처리 전 유효 허가 내역 자동 보존"
          }, user, false);
        }
      }

      // 2) 현행 허가 최신 정보 업데이트 (허가번호·기간·허가기관·신청기관·면적·점용내용·비고)
      await dbRun(`
        UPDATE occupancy_permits SET
          permit_no = ?, prev_permit_no = ?, permit_agency = ?, applicant_agency = ?,
          first_permit_date = ?, expiry_type = ?, expiry_date = ?, period_text = ?,
          area_sqm = ?, purpose = ?, remarks = ?, renewal_status = ?, renewal_memo = ?,
          updated_by = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `, [
        newPermitNo, prevPermitNo, newAgency, newApplicant,
        newFirstDate, expiry_type, expiry_date, newPeriodText,
        newArea, newPurpose, newRemarks, renewalStatus, renewalMemo,
        user ? `${user.name}(${user.username})` : "system",
        id
      ]);

      // 3) 새 연장/변경 허가증을 과거 점용이력에도 최신 이력으로 기록
      const changeNotes = [];
      if (existing.permit_no && newPermitNo !== existing.permit_no) {
        changeNotes.push(`허가번호: ${existing.permit_no} → ${newPermitNo}`);
      }
      if (existing.permit_agency && newAgency !== existing.permit_agency) {
        changeNotes.push(`허가기관 변경: ${existing.permit_agency} → ${newAgency}`);
      }
      if (existing.period_text && newPeriodText !== existing.period_text) {
        changeNotes.push(`점용기간: ${existing.period_text} → ${newPeriodText}`);
      }
      if (newArea !== existing.area_sqm) {
        changeNotes.push(`점용면적: ${existing.area_sqm ?? "-"}㎡ → ${newArea ?? "-"}㎡`);
      }
      if (renewalMemo) changeNotes.push(renewalMemo);

      await this.addHistoryItem({
        permit_type: existing.permit_type,
        station_code: existing.station_code,
        station_name: existing.station_name,
        permit_branch: "기본",
        history_type: data.history_type || "기간연장 허가(시스템갱신)",
        source_ref: "HydroHub 연장/변경 처리",
        base_year: issueDate.slice(0, 4),
        issue_date: issueDate,
        permit_no: newPermitNo,
        period_text: newPeriodText,
        permit_agency: newAgency,
        holder_name: newApplicant,
        area_text: newArea !== null && newArea !== undefined ? `${newArea}㎡` : "-",
        content: newPurpose || existing.purpose || "점용기간 연장/변경 허가 완료",
        note_path: changeNotes.join(" / ") || `[이전허가] ${existing.permit_no} (${existing.period_text})`
      }, user, false);

      await dbService.syncOccupancyToCloud();
      return { success: true, id, mode: "complete" };
    }

    // status_only: 신청 진행상태 및 메모 기록
    await dbRun(`
      UPDATE occupancy_permits SET
        renewal_status = ?, renewal_memo = ?,
        remarks = COALESCE(NULLIF(?, ''), remarks),
        updated_by = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [
      renewalStatus,
      renewalMemo,
      data.new_remarks !== undefined ? String(data.new_remarks).trim() : "",
      user ? `${user.name}(${user.username})` : "system",
      id
    ]);

    if (data.record_history) {
      await this.addHistoryItem({
        permit_type: existing.permit_type,
        station_code: existing.station_code,
        station_name: existing.station_name,
        permit_branch: "기본",
        history_type: `${renewalStatus}(진행기록)`,
        source_ref: "HydroHub 연장/변경 관리",
        base_year: issueDate.slice(0, 4),
        issue_date: issueDate,
        permit_no: existing.permit_no,
        period_text: existing.period_text,
        permit_agency: existing.permit_agency,
        holder_name: existing.applicant_agency,
        area_text: existing.area_sqm !== null && existing.area_sqm !== undefined ? `${existing.area_sqm}㎡` : "-",
        content: renewalMemo || `${renewalStatus} 상태 기록`,
        note_path: ""
      }, user, false);
    }

    await dbService.syncOccupancyToCloud();
    return { success: true, id, mode: "status_only" };
  }

  async addHistoryItem(data, user, syncCloud = true) {
    const lookup = await this._loadStationLookup();
    const stCode = String(data.station_code || "").trim();
    const st = lookup.byCode.get(stCode) || lookup.byName.get(String(data.station_name || "").trim());

    const maxRow = await dbGet(
      "SELECT COALESCE(MAX(history_no), 0) AS mxNo FROM occupancy_permit_history"
    );
    const maxSeqRow = await dbGet(
      "SELECT COALESCE(MAX(history_seq), 0) AS mxSeq FROM occupancy_permit_history WHERE station_code = ? AND permit_type = ?",
      [stCode, data.permit_type || "하천점용"]
    );

    const res = await dbRun(`
      INSERT INTO occupancy_permit_history (
        history_no, permit_type, station_id, station_code, station_name,
        permit_branch, history_seq, history_type, source_ref, base_year,
        issue_date, permit_no, period_text, permit_agency, holder_name,
        area_text, content, note_path, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      Number(data.history_no) || ((maxRow ? maxRow.mxNo : 0) + 1),
      data.permit_type === "도로점용" ? "도로점용" : "하천점용",
      st ? st.id : null,
      st ? String(st.code) : stCode,
      data.station_name || (st ? st.name : ""),
      String(data.permit_branch || "기본").trim(),
      Number(data.history_seq) || ((maxSeqRow ? maxSeqRow.mxSeq : 0) + 1),
      String(data.history_type || "기타이력").trim(),
      String(data.source_ref || "직접입력").trim(),
      String(data.base_year || (data.issue_date ? String(data.issue_date).slice(0, 4) : "")).trim(),
      String(data.issue_date || getTodayKstStr()).trim(),
      String(data.permit_no || "-").trim(),
      String(data.period_text || "-").trim(),
      String(data.permit_agency || "-").trim(),
      String(data.holder_name || "-").trim(),
      String(data.area_text || "-").trim(),
      String(data.content || "").trim(),
      String(data.note_path || "").trim(),
      user ? `${user.name}(${user.username})` : "system"
    ]);

    if (syncCloud) await dbService.syncOccupancyToCloud();
    return { success: true, id: res.lastID };
  }

  async updateHistoryItem(id, data, user) {
    const existing = await dbGet("SELECT * FROM occupancy_permit_history WHERE id = ?", [id]);
    if (!existing) throw new Error("해당 과거 점용이력을 찾을 수 없습니다.");

    const issueDate = data.issue_date !== undefined ? String(data.issue_date).trim() : existing.issue_date;
    const baseYear = data.base_year !== undefined
      ? String(data.base_year).trim()
      : (issueDate && issueDate !== "-" ? issueDate.slice(0, 4) : "");

    await dbRun(`
      UPDATE occupancy_permit_history SET
        permit_type = ?,
        permit_branch = ?,
        history_type = ?,
        base_year = ?,
        issue_date = ?,
        permit_no = ?,
        period_text = ?,
        permit_agency = ?,
        holder_name = ?,
        area_text = ?,
        content = ?,
        note_path = ?
      WHERE id = ?
    `, [
      data.permit_type === "도로점용" ? "도로점용" : (data.permit_type === "하천점용" ? "하천점용" : existing.permit_type),
      data.permit_branch !== undefined ? String(data.permit_branch || "기본").trim() : existing.permit_branch,
      data.history_type !== undefined ? String(data.history_type).trim() : existing.history_type,
      baseYear,
      issueDate,
      data.permit_no !== undefined ? String(data.permit_no || "-").trim() : existing.permit_no,
      data.period_text !== undefined ? String(data.period_text || "-").trim() : existing.period_text,
      data.permit_agency !== undefined ? String(data.permit_agency || "-").trim() : existing.permit_agency,
      data.holder_name !== undefined ? String(data.holder_name || "-").trim() : existing.holder_name,
      data.area_text !== undefined ? String(data.area_text || "-").trim() : existing.area_text,
      data.content !== undefined ? String(data.content).trim() : existing.content,
      data.note_path !== undefined ? String(data.note_path).trim() : existing.note_path,
      id
    ]);

    await dbService.syncOccupancyToCloud();
    return { success: true, id };
  }

  async deleteHistoryItem(id) {
    await dbRun("DELETE FROM occupancy_permit_history WHERE id = ?", [id]);
    await dbService.syncOccupancyToCloud();
    return { success: true };
  }

  async bulkImportFromJson({ permits = [], history = [], mode = "replace" }, user) {
    const lookup = await this._loadStationLookup();
    const actor = user ? `${user.name}(${user.username})` : "excel-import";

    await dbRun("BEGIN TRANSACTION");
    try {
      if (mode === "replace") {
        if (permits.length > 0) await dbRun("DELETE FROM occupancy_permits");
        if (history.length > 0) await dbRun("DELETE FROM occupancy_permit_history");
      }

      let permitInserted = 0;
      let permitUpdated = 0;
      let unmatchedCodes = new Set();

      for (let i = 0; i < permits.length; i++) {
        const p = permits[i];
        const rawCode = String(p.station_code || "").trim().replace(/\.0$/, "");
        const st = lookup.byCode.get(rawCode) || lookup.byName.get(String(p.station_name || "").trim());
        if (!st && rawCode) unmatchedCodes.add(rawCode);

        const stCode = st ? String(st.code) : rawCode;
        const permitType = p.permit_type === "도로점용" ? "도로점용" : "하천점용";
        const { expiry_type, expiry_date } = normalizeExpiry(p.expiry_type, p.expiry_date);
        const firstDate = normalizeDateStr(p.first_permit_date);
        const periodText = p.period_text && String(p.period_text).trim()
          ? String(p.period_text).trim()
          : buildPeriodText(firstDate, expiry_type, expiry_date);
        const areaVal = p.area_sqm !== "" && p.area_sqm !== null && p.area_sqm !== undefined && !isNaN(Number(p.area_sqm))
          ? Number(p.area_sqm)
          : null;
        const remarksStr = String(p.remarks || "-").trim();
        const autoRenewal = p.renewal_status
          ? String(p.renewal_status).trim()
          : (remarksStr.includes("[연장진행]") ? "연장신청중" : "해당없음");

        if (mode === "upsert") {
          const existing = await dbGet(
            "SELECT id FROM occupancy_permits WHERE permit_type = ? AND station_code = ? AND permit_no = ?",
            [permitType, stCode, String(p.permit_no || "-").trim()]
          );
          if (existing) {
            await dbRun(`
              UPDATE occupancy_permits SET
                region = ?, basin = ?, river_grade = ?, station_id = ?, station_name = ?,
                install_year = ?, occupancy_year = ?, prev_permit_no = ?, permit_agency = ?,
                applicant_agency = ?, period_text = ?, first_permit_date = ?, expiry_type = ?,
                expiry_date = ?, area_sqm = ?, purpose = ?, succession_status = ?,
                succession_date = ?, remarks = ?, verify_memo = ?, history_summary = ?,
                renewal_status = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP
              WHERE id = ?
            `, [
              p.region || (st ? st.region : ""),
              p.basin || (st ? st.region : ""),
              p.river_grade || (st ? st.river : ""),
              st ? st.id : null,
              p.station_name || (st ? st.name : ""),
              p.install_year ? Number(p.install_year) : (st ? st.install_year : null),
              String(p.occupancy_year || ""),
              String(p.prev_permit_no || "-").trim(),
              String(p.permit_agency || "").trim(),
              String(p.applicant_agency || "-").trim(),
              periodText, firstDate || "-", expiry_type, expiry_date, areaVal,
              String(p.purpose || "").trim(),
              String(p.succession_status || "").trim(),
              normalizeDateStr(p.succession_date),
              remarksStr,
              String(p.verify_memo || "-").trim(),
              String(p.history_summary || "").trim(),
              autoRenewal, actor, existing.id
            ]);
            permitUpdated++;
            continue;
          }
        }

        await dbRun(`
          INSERT INTO occupancy_permits (
            seq_no, permit_type, region, basin, river_grade,
            station_id, station_code, station_name, install_year, occupancy_year,
            permit_no, prev_permit_no, permit_agency, applicant_agency,
            period_text, first_permit_date, expiry_type, expiry_date,
            area_sqm, purpose, succession_status, succession_date,
            remarks, verify_memo, history_summary, renewal_status, updated_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
          Number(p.seq_no) || (i + 1),
          permitType,
          p.region || (st ? st.region : ""),
          p.basin || (st ? st.region : ""),
          p.river_grade || (st ? st.river : ""),
          st ? st.id : null,
          stCode,
          p.station_name || (st ? st.name : ""),
          p.install_year ? Number(p.install_year) : (st ? st.install_year : null),
          String(p.occupancy_year || ""),
          String(p.permit_no || "-").trim(),
          String(p.prev_permit_no || "-").trim(),
          String(p.permit_agency || "").trim(),
          String(p.applicant_agency || "-").trim(),
          periodText,
          firstDate || "-",
          expiry_type,
          expiry_date,
          areaVal,
          String(p.purpose || "").trim(),
          String(p.succession_status || "").trim(),
          normalizeDateStr(p.succession_date),
          remarksStr,
          String(p.verify_memo || "-").trim(),
          String(p.history_summary || "").trim(),
          autoRenewal,
          actor
        ]);
        permitInserted++;
      }

      let historyInserted = 0;
      for (let i = 0; i < history.length; i++) {
        const h = history[i];
        const rawCode = String(h.station_code || "").trim().replace(/\.0$/, "");
        const st = lookup.byCode.get(rawCode) || lookup.byName.get(String(h.station_name || "").trim());
        const stCode = st ? String(st.code) : rawCode;
        await dbRun(`
          INSERT INTO occupancy_permit_history (
            history_no, permit_type, station_id, station_code, station_name,
            permit_branch, history_seq, history_type, source_ref, base_year,
            issue_date, permit_no, period_text, permit_agency, holder_name,
            area_text, content, note_path, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
          Number(h.history_no) || (i + 1),
          h.permit_type === "도로점용" ? "도로점용" : "하천점용",
          st ? st.id : null,
          stCode,
          h.station_name || (st ? st.name : ""),
          String(h.permit_branch || "기본").trim(),
          Number(h.history_seq) || 1,
          String(h.history_type || "").trim(),
          String(h.source_ref || "").trim(),
          String(h.base_year || "").trim(),
          String(h.issue_date || "").trim(),
          String(h.permit_no || "-").trim(),
          String(h.period_text || "-").trim(),
          String(h.permit_agency || "-").trim(),
          String(h.holder_name || "-").trim(),
          String(h.area_text || "-").trim(),
          String(h.content || "").trim(),
          String(h.note_path || "").trim(),
          actor
        ]);
        historyInserted++;
      }

      await dbRun("COMMIT");
      await dbService.syncOccupancyToCloud();
      return {
        success: true,
        mode,
        permitInserted,
        permitUpdated,
        historyInserted,
        unmatchedCodes: Array.from(unmatchedCodes)
      };
    } catch (err) {
      await dbRun("ROLLBACK");
      throw err;
    }
  }

  async validateRoundTripExcel({ permits = [] }) {
    const lookup = await this._loadStationLookup();
    const existingRows = await dbAll("SELECT * FROM occupancy_permits");
    const byId = new Map(existingRows.map((r) => [Number(r.id), r]));
    const byKey = new Map();
    for (const r of existingRows) {
      const k = `${r.permit_type}__${String(r.station_code).trim()}__${String(r.permit_no || "").trim()}`;
      if (!byKey.has(k)) byKey.set(k, r);
    }

    const normStr = (v) => (v === null || v === undefined ? "" : String(v).trim());
    const normNum = (v) => {
      if (v === null || v === undefined || String(v).trim() === "" || String(v).trim() === "-") return null;
      const n = Number(v);
      return Number.isNaN(n) ? null : Math.round(n * 1000) / 1000;
    };

    const compareSpecs = [
      { key: "region", label: "권역명" },
      { key: "river_grade", label: "하천명" },
      { key: "station_code", label: "관측소코드" },
      { key: "station_name", label: "지점명" },
      { key: "permit_no", label: "점용허가번호" },
      { key: "prev_permit_no", label: "허가번호 변경" },
      { key: "permit_agency", label: "허가기관" },
      { key: "applicant_agency", label: "신청기관" },
      { key: "period_text", label: "점용기간" },
      { key: "first_permit_date", label: "최초허가일" },
      { key: "expiry_type", label: "만료구분" },
      { key: "expiry_date", label: "허가만료일" },
      { key: "area_sqm", label: "점용면적(㎡)", numeric: true },
      { key: "purpose", label: "점용내용" },
      { key: "occupancy_kind", label: "점용성격" },
      { key: "renewal_status", label: "연장진행상태" },
      { key: "remarks", label: "비고" }
    ];

    const createItems = [];
    const updateItems = [];
    const warnings = [];
    let unchangedCount = 0;

    for (let i = 0; i < permits.length; i++) {
      const row = permits[i];
      const permitType = row.permit_type === "도로점용" ? "도로점용" : "하천점용";
      const rawId = row.id !== undefined && row.id !== null && String(row.id).trim() !== "" ? Number(row.id) : null;
      const rawCode = normStr(row.station_code).replace(/\.0$/, "");
      const st = lookup.byCode.get(rawCode) || lookup.byName.get(normStr(row.station_name));
      const stCode = st ? String(st.code) : rawCode;

      if (!st) {
        warnings.push(`${permitType} #${i + 1} (${normStr(row.station_name)} / ${rawCode}): DB 관측소 마스터와 일치하지 않음`);
      }

      const { expiry_type, expiry_date } = normalizeExpiry(row.expiry_type, row.expiry_date);
      const firstDate = normalizeDateStr(row.first_permit_date) || "-";
      const areaVal = normNum(row.area_sqm);
      const normalizedItem = {
        permit_type: permitType,
        region: normStr(row.region) || (st ? st.region : ""),
        basin: normStr(row.basin) || (st ? st.region : ""),
        river_grade: normStr(row.river_grade) || (st ? st.river : ""),
        station_id: st ? st.id : null,
        station_code: stCode,
        station_name: normStr(row.station_name) || (st ? st.name : ""),
        permit_no: normStr(row.permit_no) || "-",
        prev_permit_no: normStr(row.prev_permit_no) || "-",
        permit_agency: normStr(row.permit_agency),
        applicant_agency: normStr(row.applicant_agency) || "-",
        first_permit_date: firstDate,
        expiry_type,
        expiry_date,
        period_text: normStr(row.period_text) || buildPeriodText(firstDate === "-" ? "" : firstDate, expiry_type, expiry_date),
        area_sqm: areaVal,
        purpose: normStr(row.purpose),
        occupancy_kind: normStr(row.occupancy_kind) === "일시점용(연장불필요)" ? "일시점용(연장불필요)" : "정기(연장대상)",
        renewal_status: normStr(row.renewal_status) || "해당없음",
        remarks: normStr(row.remarks) || "-"
      };

      let target = rawId && byId.has(rawId) ? byId.get(rawId) : null;
      if (!target && !rawId) {
        const fallbackKey = `${permitType}__${stCode}__${normalizedItem.permit_no}`;
        if (byKey.has(fallbackKey)) target = byKey.get(fallbackKey);
      }

      if (rawId && !byId.has(rawId)) {
        warnings.push(`${permitType} #${i + 1} (${normalizedItem.station_name}): 점용ID ${rawId}를 찾을 수 없어 신규 등록 대상으로 분류되었습니다.`);
      }

      if (!target) {
        createItems.push({ ...normalizedItem, stationMatched: Boolean(st) });
        continue;
      }

      const diffs = [];
      for (const spec of compareSpecs) {
        if (spec.numeric) {
          const bv = normNum(target[spec.key]);
          const av = normNum(normalizedItem[spec.key]);
          if (bv !== av) {
            diffs.push({ field: spec.label, before: bv ?? "-", after: av ?? "-" });
          }
        } else {
          const bv = normStr(target[spec.key]);
          const av = normStr(normalizedItem[spec.key]);
          if (bv !== av) {
            diffs.push({ field: spec.label, before: bv || "-", after: av || "-" });
          }
        }
      }

      if (diffs.length === 0) {
        unchangedCount++;
      } else {
        const isRenewalChange =
          normStr(target.permit_no) !== normalizedItem.permit_no ||
          normStr(target.expiry_date) !== normalizedItem.expiry_date ||
          normStr(target.expiry_type) !== normalizedItem.expiry_type;
        updateItems.push({
          id: target.id,
          ...normalizedItem,
          isRenewalChange,
          oldPermitNo: normStr(target.permit_no) || "-",
          oldPeriodText: normStr(target.period_text) || "-",
          diffs
        });
      }
    }

    return {
      totalUploaded: permits.length,
      createItems,
      updateItems,
      unchangedCount,
      warnings
    };
  }

  async applyRoundTripImport({ createItems = [], updateItems = [], autoBackupHistory = true, addInitialHistoryForNew = true }, user) {
    const actor = user ? `${user.name}(${user.username})` : "excel-roundtrip";
    const todayStr = getTodayKstStr();

    await dbRun("BEGIN TRANSACTION");
    try {
      let updatedCount = 0;
      let createdCount = 0;
      let historyBackedUpCount = 0;

      for (const item of updateItems) {
        const existing = await dbGet("SELECT * FROM occupancy_permits WHERE id = ?", [item.id]);
        if (!existing) continue;

        let prevPermitNo = item.prev_permit_no || existing.prev_permit_no || "-";
        const permitNoChanged = String(existing.permit_no || "-").trim() !== String(item.permit_no || "-").trim();
        const expiryChanged =
          String(existing.expiry_date || "").trim() !== String(item.expiry_date || "").trim() ||
          String(existing.expiry_type || "").trim() !== String(item.expiry_type || "").trim();

        if (autoBackupHistory && (permitNoChanged || expiryChanged)) {
          if (permitNoChanged && existing.permit_no && existing.permit_no !== "-" && prevPermitNo === (existing.prev_permit_no || "-")) {
            prevPermitNo = existing.permit_no;
          }
          const maxNoRow = await dbGet("SELECT COALESCE(MAX(history_no), 0) AS mx FROM occupancy_permit_history");
          const maxSeqRow = await dbGet(
            "SELECT COALESCE(MAX(history_seq), 0) AS mx FROM occupancy_permit_history WHERE station_code = ? AND permit_type = ?",
            [existing.station_code, existing.permit_type]
          );
          await dbRun(`
            INSERT INTO occupancy_permit_history (
              history_no, permit_type, station_id, station_code, station_name,
              permit_branch, history_seq, history_type, source_ref, base_year,
              issue_date, permit_no, period_text, permit_agency, holder_name,
              area_text, content, note_path, created_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `, [
            (maxNoRow ? maxNoRow.mx : 0) + 1,
            existing.permit_type,
            existing.station_id,
            existing.station_code,
            existing.station_name,
            "기본",
            (maxSeqRow ? maxSeqRow.mx : 0) + 1,
            permitNoChanged ? "변경전 허가(엑셀자동백업)" : "연장전 허가(엑셀자동백업)",
            "엑셀 일괄업로드 자동백업",
            todayStr.slice(0, 4),
            todayStr,
            existing.permit_no || "-",
            existing.period_text || "-",
            existing.permit_agency || "-",
            existing.applicant_agency || "-",
            existing.area_sqm !== null && existing.area_sqm !== undefined ? `${existing.area_sqm}㎡` : "-",
            existing.purpose || "",
            `[엑셀갱신전] ${existing.permit_no || "-"} (${existing.period_text || "-"}) → ${item.permit_no || "-"} (${item.period_text || "-"})`,
            actor
          ]);
          historyBackedUpCount++;
        }

        await dbRun(`
          UPDATE occupancy_permits SET
            permit_type = ?, region = ?, basin = ?, river_grade = ?,
            station_id = COALESCE(?, station_id), station_code = ?, station_name = ?,
            permit_no = ?, prev_permit_no = ?, permit_agency = ?, applicant_agency = ?,
            period_text = ?, first_permit_date = ?, expiry_type = ?, expiry_date = ?,
            area_sqm = ?, purpose = ?, occupancy_kind = ?, renewal_status = ?, remarks = ?,
            updated_by = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `, [
          item.permit_type, item.region, item.basin || item.region, item.river_grade,
          item.station_id, item.station_code, item.station_name,
          item.permit_no, prevPermitNo, item.permit_agency, item.applicant_agency,
          item.period_text, item.first_permit_date, item.expiry_type, item.expiry_date,
          item.area_sqm, item.purpose, item.occupancy_kind || "정기(연장대상)", item.renewal_status || "해당없음", item.remarks || "-",
          actor, item.id
        ]);
        updatedCount++;
      }

      for (const item of createItems) {
        const maxSeqRow = await dbGet("SELECT COALESCE(MAX(seq_no), 0) AS mx FROM occupancy_permits WHERE permit_type = ?", [item.permit_type]);
        const nextSeq = (maxSeqRow ? maxSeqRow.mx : 0) + 1;
        await dbRun(`
          INSERT INTO occupancy_permits (
            seq_no, permit_type, region, basin, river_grade,
            station_id, station_code, station_name, occupancy_year,
            permit_no, prev_permit_no, permit_agency, applicant_agency,
            period_text, first_permit_date, expiry_type, expiry_date,
            area_sqm, purpose, occupancy_kind, renewal_status, remarks, updated_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
          nextSeq,
          item.permit_type, item.region, item.basin || item.region, item.river_grade,
          item.station_id, item.station_code, item.station_name,
          item.first_permit_date && item.first_permit_date !== "-" ? item.first_permit_date.slice(0, 4) : todayStr.slice(0, 4),
          item.permit_no, item.prev_permit_no || "-", item.permit_agency, item.applicant_agency,
          item.period_text, item.first_permit_date, item.expiry_type, item.expiry_date,
          item.area_sqm, item.purpose, item.occupancy_kind || "정기(연장대상)", item.renewal_status || "해당없음", item.remarks || "-",
          actor
        ]);

        if (addInitialHistoryForNew) {
          const maxNoRow = await dbGet("SELECT COALESCE(MAX(history_no), 0) AS mx FROM occupancy_permit_history");
          const maxHSeqRow = await dbGet(
            "SELECT COALESCE(MAX(history_seq), 0) AS mx FROM occupancy_permit_history WHERE station_code = ? AND permit_type = ?",
            [item.station_code, item.permit_type]
          );
          await dbRun(`
            INSERT INTO occupancy_permit_history (
              history_no, permit_type, station_id, station_code, station_name,
              permit_branch, history_seq, history_type, source_ref, base_year,
              issue_date, permit_no, period_text, permit_agency, holder_name,
              area_text, content, note_path, created_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `, [
            (maxNoRow ? maxNoRow.mx : 0) + 1,
            item.permit_type, item.station_id, item.station_code, item.station_name,
            "기본", (maxHSeqRow ? maxHSeqRow.mx : 0) + 1,
            "신규허가(엑셀등록)", "엑셀 일괄업로드",
            (item.first_permit_date && item.first_permit_date !== "-" ? item.first_permit_date : todayStr).slice(0, 4),
            item.first_permit_date && item.first_permit_date !== "-" ? item.first_permit_date : todayStr,
            item.permit_no, item.period_text, item.permit_agency, item.applicant_agency,
            item.area_sqm !== null && item.area_sqm !== undefined ? `${item.area_sqm}㎡` : "-",
            item.purpose, item.remarks && item.remarks !== "-" ? item.remarks : "",
            actor
          ]);
        }
        createdCount++;
      }

      await dbRun("COMMIT");
      await dbService.syncOccupancyToCloud();
      return { success: true, updatedCount, createdCount, historyBackedUpCount };
    } catch (err) {
      await dbRun("ROLLBACK");
      throw err;
    }
  }

  async getExportData() {
    const permits = await this.getAllPermits();
    const history = await dbAll(`
      SELECT * FROM occupancy_permit_history
      ORDER BY history_no ASC, id ASC
    `);
    const summary = await this.getSummary();
    return { summary, permits, history };
  }
}

module.exports = new OccupancyService();
