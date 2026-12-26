const fs = require("fs");
const path = require("path");
const { db, dbService } = require("../server/db");

const RECON_PATH = "/Users/sechan/.gemini/antigravity/brain/10693035-3c49-4f7c-929f-e2dbc96a4b96/scratch/nov_reconcile_data.json";
const SOURCE_REF = "2026년 11월 유지관리 현황";
const ACTOR = "관리자 (11월 현황반영)";

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows || [])));
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row || null)));
  });
}

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

async function addAuditLog(equipmentId, fieldName, beforeVal, afterVal, reason) {
  if (String(beforeVal || "") === String(afterVal || "")) return;
  await run(
    `INSERT INTO equipment_audit_log (equipment_id, field_name, before_value, after_value, changed_by, reason, source)
     VALUES (?, ?, ?, ?, ?, ?, 'EXCEL_NOV_2026')`,
    [equipmentId, fieldName, String(beforeVal ?? ""), String(afterVal ?? ""), ACTOR, reason]
  );
}

async function nextRepairNo() {
  const row = await get(`SELECT COUNT(*) AS cnt FROM equipment_repair WHERE repair_no LIKE 'REP-2026-%'`);
  const num = (row ? row.cnt : 0) + 1;
  return `REP-2026-${String(num).padStart(4, "0")}`;
}

async function nextWorkNo() {
  const row = await get(`SELECT COUNT(*) AS cnt FROM equipment_work WHERE work_no LIKE 'WRK-2026-%'`);
  const num = (row ? row.cnt : 0) + 1;
  return `WRK-2026-${String(num).padStart(4, "0")}`;
}

async function main() {
  const data = JSON.parse(fs.readFileSync(RECON_PATH, "utf8"));
  const stations = await all(`SELECT id, name, code, region FROM stations`);
  const stById = new Map(stations.map((s) => [s.id, s]));
  const stByName = new Map(stations.map((s) => [s.name, s]));

  // =========================================================================
  // 1. 유지관리 과업 완료 체크 반영 (확정 346건 + 승인된 2건 = 348건)
  // =========================================================================
  const extraApprovedTasks = [
    {
      sid: stByName.get("고령군(회천교)")?.id,
      station: "고령군(회천교)",
      task_key: "infoBoard",
      task_name: "관측시설 현황판 정비",
      date: "2026-09-01",
      org: "리버앤씨",
      workers: "김세종 외2명",
      clause: "배터리자동충전기, 지점현황판, 자동복구 누전차단기 교체"
    },
    {
      sid: stByName.get("의성군(장송교)")?.id,
      station: "의성군(장송교)",
      task_key: "dpConverter",
      task_name: "DP 컨버터(단자대)",
      date: "2026-11-17",
      org: "리버앤씨",
      workers: "서준석 외2명",
      clause: "DP 컨버터 2EA"
    }
  ].filter((t) => t.sid);

  const allTasks = [...data.confirmed_tasks, ...extraApprovedTasks];
  const tasksByStation = new Map();
  for (const t of allTasks) {
    if (!tasksByStation.has(t.sid)) tasksByStation.set(t.sid, []);
    tasksByStation.get(t.sid).push(t);
  }

  let updatedStationsCount = 0;
  let completedTasksCount = 0;

  for (const [sid, tList] of tasksByStation.entries()) {
    const stRow = await get(`SELECT id, name, maintenance_json, rv_box_installed FROM stations WHERE id = ?`, [sid]);
    if (!stRow) continue;
    let m = {};
    try {
      m = JSON.parse(stRow.maintenance_json || "{}");
    } catch (_) {
      m = {};
    }
    if (!m.completedTasks) m.completedTasks = {};

    let changed = false;
    let rvBoxDone = false;

    for (const t of tList) {
      const existing = m.completedTasks[t.task_key];
      if (existing && existing.completed) continue;
      const userLabel = t.org === "KIHS" ? "기술원 (자체)" : "용역사 (RNS)";
      m.completedTasks[t.task_key] = {
        completed: true,
        completedDate: t.date,
        user: userLabel,
        note: `${SOURCE_REF} (${t.clause.slice(0, 60)})`
      };
      // Mirror into maintenance.years["2026"] if present
      if (m.years && m.years["2026"]) {
        if (!m.years["2026"].completedTasks) m.years["2026"].completedTasks = {};
        m.years["2026"].completedTasks[t.task_key] = { ...m.completedTasks[t.task_key] };
      }
      if (t.task_key === "rvBox") rvBoxDone = true;
      completedTasksCount++;
      changed = true;
    }

    if (changed) {
      const updateFields = { maintenance_json: JSON.stringify(m) };
      if (rvBoxDone) updateFields.rv_box_installed = 1;
      await dbService.updateStation(sid, updateFields);
      updatedStationsCount++;
    }
  }

  console.log(`✅ [1. 유지관리 과업 완료] ${updatedStationsCount}개 지점, 총 ${completedTasksCount}건 완료 체크 및 Supabase 동기화 완료`);

  // =========================================================================
  // 2. 장비 S/N 교체 9건 반영 + 회수 장비 REPAIRING & equipment_repair 자동등록 + audit_log + work/action
  // =========================================================================
  const snSwaps = [
    {
      date: "2026-09-02",
      station: "창녕군(청암리)",
      cat: "FLOWMETER",
      oldEqId: "EQ-00286",
      oldModel: "CM300",
      oldSn: "22396",
      newEqId: "EQ-00010",
      newModel: "CM300",
      newSn: "23665",
      workers: "서준석 외2명",
      clause: "유속계 (CM300 (22396) -> CM300 (23665)) 교체"
    },
    {
      date: "2026-09-03",
      station: "부산시(원동교)",
      cat: "FLOWMETER",
      oldEqId: "EQ-00317",
      oldModel: "CM1200",
      oldSn: "23803",
      newEqId: "EQ-00276",
      newModel: "CM600",
      newSn: "25076",
      workers: "서준석 외2명",
      clause: "유속계 (CM1200 (23803) -> CM600 (25076)) 교체"
    },
    {
      date: "2026-09-08",
      station: "영암군(동암교)",
      cat: "WATER_LEVEL",
      oldEqId: "EQ-00716",
      oldModel: "LT500",
      oldSn: "184985",
      newEqId: "EQ-00830",
      newModel: "LT500",
      newSn: "1169354",
      workers: "서준석 외2명",
      clause: "수위계 (LT500 (184985, 엑셀오기 184983) -> LT500 (1169354)) 1EA 교체"
    },
    {
      date: "2026-09-18",
      station: "하동군(읍내리)",
      cat: "FLOWMETER",
      oldEqId: "EQ-00504",
      oldModel: "CM600",
      oldSn: "24632",
      newEqId: "EQ-00440",
      newModel: "CM600",
      newSn: "24921",
      workers: "서준석 외2명",
      clause: "유속계 (CM600 (24632) -> CM600 (24921)) 교체"
    },
    {
      date: "2026-11-10",
      station: "광양시(고사리)",
      cat: "WATER_LEVEL",
      oldEqId: "EQ-00708",
      oldModel: "AT200",
      oldSn: "1059141",
      newEqId: "EQ-00839",
      newModel: "MK31-CTD",
      newSn: "2633004",
      workers: "서준석 외2명",
      clause: "수위계 교체(AT200(1059141)→MK31-CTD(2633004, 엑셀오기 263004))"
    },
    {
      date: "2026-11-11",
      station: "하동군(읍내리)",
      cat: "WATER_LEVEL",
      oldEqId: "EQ-00709",
      oldModel: "LT400",
      oldSn: "1292337",
      newEqId: "EQ-00841",
      newModel: "MK31-CTD",
      newSn: "2633006",
      workers: "서준석 외2명",
      clause: "수위계 교체(LT400(1292337)→MK31-CTD(2633006))"
    },
    {
      date: "2026-11-18",
      station: "울산시(태화교)",
      cat: "WATER_LEVEL",
      oldEqId: "EQ-00691",
      oldModel: "AT200",
      oldSn: "1172700",
      newEqId: "EQ-00838",
      newModel: "MK31-CTD",
      newSn: "2633003",
      workers: "김세종 외2명",
      clause: "수위계 1EA 교체(AT200(1172700)→MK31-CTD(2633003, 엑셀오기 MK21-CTD))"
    },
    {
      date: "2026-11-25",
      station: "함안군(송도교)",
      cat: "WATER_LEVEL",
      oldEqId: "EQ-00683",
      oldModel: "LT400",
      oldSn: "784587",
      newEqId: "EQ-00833",
      newModel: "LT400",
      newSn: "1291386",
      workers: "김세종 외2명",
      clause: "수위계 교체(LT400(784587)→LT400(1291386))"
    },
    {
      date: "2026-11-27",
      station: "합천군(적포교)",
      cat: "WATER_LEVEL",
      oldEqId: "EQ-00681",
      oldModel: "LT400",
      oldSn: "1033296",
      newEqId: "EQ-00834",
      newModel: "LT400",
      newSn: "1291400",
      workers: "김세종 외2명",
      clause: "수위계 교체(LT400(1033296)→LT400(1291400))"
    }
  ];

  let swapsApplied = 0;
  let repairsCreated = 0;
  let worksCreated = 0;

  for (const sw of snSwaps) {
    const st = stByName.get(sw.station);
    if (!st) {
      console.warn("⚠️ 지점 미발견:", sw.station);
      continue;
    }

    // 2-A. 회수 장비 -> REPAIRING + 미배정(NULL) + 리버앤씨(수리점검) + audit_log + equipment_repair
    const oldDev = await get(`SELECT * FROM equipment_master WHERE equipment_id = ?`, [sw.oldEqId]);
    if (oldDev) {
      const retireNote = `[${sw.date} ${sw.station} 고장 회수 → ${sw.newModel}(${sw.newSn}) 교체]`;
      const newMemo = oldDev.memo && !oldDev.memo.includes(retireNote) ? `${oldDev.memo} | ${retireNote}` : (oldDev.memo || retireNote);
      const reason = `${SOURCE_REF}: ${sw.station} 교체 회수 (${sw.newModel} ${sw.newSn} 투입)`;

      await addAuditLog(sw.oldEqId, "status", oldDev.status, "REPAIRING", reason);
      await addAuditLog(sw.oldEqId, "station_name", oldDev.station_name, "미배정(수리회수)", reason);
      await addAuditLog(sw.oldEqId, "location", oldDev.location, "리버앤씨(수리점검)", reason);

      await run(
        `UPDATE equipment_master
         SET status = 'REPAIRING', status_label = '수리중',
             station_id = NULL, station_code = '', station_name = '',
             location = '리버앤씨(수리점검)', memo = ?,
             version = COALESCE(version, 1) + 1, updated_at = CURRENT_TIMESTAMP
         WHERE equipment_id = ?`,
        [newMemo, sw.oldEqId]
      );

      // Auto-register equipment_repair if no active repair on same date
      const dupRep = await get(
        `SELECT id FROM equipment_repair WHERE equipment_id = ? AND received_date = ?`,
        [sw.oldEqId, sw.date]
      );
      if (!dupRep) {
        const repNo = await nextRepairNo();
        await run(
          `INSERT INTO equipment_repair (
             repair_no, equipment_id, equipment_name, station_id, station_name,
             stage, vendor, issue_desc, received_date, action_memo, created_by
           ) VALUES (?, ?, ?, ?, ?, '접수', '리버앤씨', ?, ?, ?, ?)`,
          [
            repNo,
            sw.oldEqId,
            `${oldDev.model_name || sw.oldModel} (S/N: ${oldDev.serial_no || sw.oldSn})`,
            st.id,
            st.name,
            `[${SOURCE_REF}] ${sw.clause}`,
            sw.date,
            `${sw.station}에서 교체 회수 (신규 투입: ${sw.newModel} ${sw.newSn})`,
            ACTOR
          ]
        );
        repairsCreated++;
      }
    }

    // 2-B. 신규 투입 장비 -> OPERATING + 해당 지점 배정 + 현장설치 + audit_log
    const newDev = await get(`SELECT * FROM equipment_master WHERE equipment_id = ?`, [sw.newEqId]);
    if (newDev) {
      const deployNote = `[${sw.date} ${sw.station} 교체 투입 (기존 ${sw.oldModel}(${sw.oldSn}) 회수)]`;
      const newMemo = newDev.memo && !newDev.memo.includes(deployNote) ? `${newDev.memo} | ${deployNote}` : (newDev.memo || deployNote);
      const reason = `${SOURCE_REF}: ${sw.station} 현장 교체 투입`;

      await addAuditLog(sw.newEqId, "status", newDev.status, "OPERATING", reason);
      await addAuditLog(sw.newEqId, "station_name", newDev.station_name || "미배정", st.name, reason);
      await addAuditLog(sw.newEqId, "location", newDev.location, "현장설치", reason);

      await run(
        `UPDATE equipment_master
         SET status = 'OPERATING', status_label = '운영중',
             station_id = ?, station_code = ?, station_name = ?,
             location = '현장설치', memo = ?,
             version = COALESCE(version, 1) + 1, updated_at = CURRENT_TIMESTAMP
         WHERE equipment_id = ?`,
        [st.id, st.code || "", st.name, newMemo, sw.newEqId]
      );
    }

    // 2-C. equipment_work + equipment_action 기록 (중복 방지)
    const dupAct = await get(
      `SELECT a.id FROM equipment_action a
       JOIN equipment_work w ON w.id = a.work_id
       WHERE w.station_id = ? AND w.work_date = ? AND a.after_sn = ?`,
      [st.id, sw.date, sw.newSn]
    );
    if (!dupAct) {
      const wrkNo = await nextWorkNo();
      const summary = `[${sw.cat === "FLOWMETER" ? "유속계" : "수위계"} 교체] ${sw.oldModel}(${sw.oldSn}) → ${sw.newModel}(${sw.newSn})`;
      const wrkRes = await run(
        `INSERT INTO equipment_work (
           work_no, station_id, station_name, station_code, work_date,
           work_type, workers, summary, detail_raw, source_ref, created_by
         ) VALUES (?, ?, ?, ?, ?, '수시점검', ?, ?, ?, ?, ?)`,
        [wrkNo, st.id, st.name, st.code || "", sw.date, sw.workers, summary, sw.clause, SOURCE_REF, ACTOR]
      );

      const actionCode = sw.cat === "FLOWMETER" ? "REPLACE_FLOW" : "REPLACE_WATER";
      const actionName = sw.cat === "FLOWMETER" ? "유속계 교체 · 설치" : "수위계 교체 · 설치";
      const partName = sw.cat === "FLOWMETER" ? "유속계 본체" : "수위계 본체";

      await run(
        `INSERT INTO equipment_action (
           work_id, equipment_id, action_category, action_code, action_name,
           before_model, before_sn, after_model, after_sn, part_name, part_qty, detail_text
         ) VALUES (?, ?, '센서교체', ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        [wrkRes.lastID, sw.newEqId, actionCode, actionName, sw.oldModel, sw.oldSn, sw.newModel, sw.newSn, partName, sw.clause]
      );
      worksCreated++;
    }
    swapsApplied++;
  }

  console.log(`✅ [2. 장비 S/N 교체] ${swapsApplied}건 반영 | 수리 자동접수 ${repairsCreated}건 | 조치이력 ${worksCreated}건 생성`);

  // =========================================================================
  // 3. 비-S/N 장비 회수·임시교체·재설치 이력 11건 (equipment_work + equipment_action)
  // =========================================================================
  const nonSnEvents = [
    { date: "2026-09-08", station: "논산시(풋개다리)", code: "COMM_PARTS", name: "통신·원격장치 회수", part: "리모트뷰 박스", detail: "리모트 뷰 박스 이상 확인 후 현장 회수" },
    { date: "2026-10-16", station: "나주시(나주대교)", code: "REPLACE_FLOW", name: "유속계 고장 회수", part: "전자파표면유속계(ESVFlow)", detail: "ESVFlow 고장 확인 후 현장 회수 (수리대기)" },
    { date: "2026-10-30", station: "나주시(나주대교)", code: "INSTALL_FLOW", name: "임시 유속계 설치", part: "임시 유속계(ESVFlow)", detail: "ESVFlow 설치(임시 유속계)" },
    { date: "2026-11-12", station: "광주특별시(장록교)", code: "CCTV_SURVEIL", name: "CCTV 고장 회수", part: "CCTV 카메라", detail: "CCTV 카메라 고장 확인 후 현장 회수" },
    { date: "2026-11-13", station: "고령군(귀원교)", code: "CCTV_SURVEIL", name: "CCTV 이상 회수", part: "CCTV 카메라", detail: "CCTV 이상으로 회수 조치" },
    { date: "2026-11-16", station: "여주시(원부교)", code: "INSTALL_FLOW", name: "수리완료 유속계 재설치", part: "전자파표면유속계 3EA", detail: "수리 완료 전자파표면유속계 3EA 재설치 (11/20 미처리 부분 완료)" },
    { date: "2026-11-17", station: "금산군(제원대교)", code: "INSTALL_FLOW", name: "임시회수 및 유속계 재설치", part: "전자파표면유속계 3EA", detail: "임시 유속계 회수 및 수리 완료 전자파표면유속계 3EA 재설치" },
    { date: "2026-11-17", station: "의성군(장송교)", code: "INSTALL_FLOW", name: "임시회수 및 유속계 재설치", part: "전자파표면유속계 3EA", detail: "임시 유속계 회수 및 수리 완료 전자파표면유속계 3EA 재설치" },
    { date: "2026-11-17", station: "금산군(제원교)", code: "INSTALL_FLOW", name: "임시회수 및 유속계 재설치", part: "전자파표면유속계 2EA", detail: "임시 유속계 회수 및 수리 완료 전자파표면유속계 2EA 재설치" },
    { date: "2026-11-19", station: "광주특별시(평림교)", code: "INSTALL_FLOW", name: "임시회수 및 유속계 재설치", part: "전자파표면유속계 2EA", detail: "임시 유속계 회수 및 수리 완료 전자파표면유속계 2EA 재설치" },
    { date: "2026-11-26", station: "논산시(풋개다리)", code: "INSTALL_FLOW", name: "임시회수 및 유속계 재설치", part: "전자파표면유속계 3EA", detail: "임시 유속계 회수 및 수리 완료 전자파표면유속계 3EA 재설치" },
    { date: "2026-11-26", station: "의령군(정암교)", code: "REPLACE_FLOW", name: "유속계 고장 회수", part: "전자파표면유속계(ESV-Flow)", detail: "ESV-Flow 고장 확인 후 회수 (25년 개선보수)" }
  ];

  let nonSnCreated = 0;
  for (const ev of nonSnEvents) {
    const st = stByName.get(ev.station);
    if (!st) continue;
    const dup = await get(
      `SELECT id FROM equipment_work WHERE station_id = ? AND work_date = ? AND source_ref = ? AND summary = ?`,
      [st.id, ev.date, SOURCE_REF, `[${ev.name}] ${ev.part}`]
    );
    if (dup) continue;
    const wrkNo = await nextWorkNo();
    const wrkRes = await run(
      `INSERT INTO equipment_work (
         work_no, station_id, station_name, station_code, work_date,
         work_type, workers, summary, detail_raw, source_ref, created_by
       ) VALUES (?, ?, ?, ?, ?, '수시점검', '리버앤씨', ?, ?, ?, ?)`,
      [wrkNo, st.id, st.name, st.code || "", ev.date, `[${ev.name}] ${ev.part}`, ev.detail, SOURCE_REF, ACTOR]
    );
    await run(
      `INSERT INTO equipment_action (
         work_id, action_category, action_code, action_name, part_name, part_qty, detail_text
       ) VALUES (?, '장비이동', ?, ?, ?, 1, ?)`,
      [wrkRes.lastID, ev.code, ev.name, ev.part, ev.detail]
    );
    nonSnCreated++;
  }

  console.log(`✅ [3. 비-S/N 회수·재설치 이력] ${nonSnCreated}건 조치이력 등록 완료`);
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ 오류 발생:", err);
  process.exit(1);
});
