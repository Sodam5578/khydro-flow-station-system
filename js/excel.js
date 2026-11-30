/**
 * ExcelManager
 * Handles Professional Styled Multi-Sheet Excel (.xlsx) Export, Modular Tab Exports, 
 * and Full System Snapshot JSON Backup / Restore.
 * Powered by xlsx-js-style for rich colors, borders, font formatting, and auto-fitting column widths.
 */
class ExcelManager {
  constructor() {
    this.defaultFont = "맑은 고딕";
  }

  // =========================================================================
  // 1. STYLING UTILITIES (Borders, Headers, Status Highlights, Column Widths)
  // =========================================================================
  getStyles(headerBg = "1E3A8A") {
    const thinBorder = { style: "thin", color: { rgb: "CBD5E1" } };
    const borderAll = { top: thinBorder, bottom: thinBorder, left: thinBorder, right: thinBorder };
    const headerBorder = {
      top: { style: "thin", color: { rgb: "94A3B8" } },
      bottom: { style: "medium", color: { rgb: "0F172A" } },
      left: { style: "thin", color: { rgb: "94A3B8" } },
      right: { style: "thin", color: { rgb: "94A3B8" } }
    };

    return {
      titleBanner: {
        fill: { fgColor: { rgb: "0F172A" } },
        font: { name: this.defaultFont, sz: 14, bold: true, color: { rgb: "FFFFFF" } },
        alignment: { horizontal: "left", vertical: "center", indent: 1 }
      },
      subBanner: {
        fill: { fgColor: { rgb: "1E293B" } },
        font: { name: this.defaultFont, sz: 9.5, italic: true, color: { rgb: "CBD5E1" } },
        alignment: { horizontal: "left", vertical: "center", indent: 1 }
      },
      guideBanner: {
        fill: { fgColor: { rgb: "FEF9C3" } },
        font: { name: this.defaultFont, sz: 9, bold: true, color: { rgb: "854D0E" } },
        alignment: { horizontal: "left", vertical: "center", indent: 1 },
        border: {
          top: { style: "thin", color: { rgb: "FDE047" } },
          bottom: { style: "thin", color: { rgb: "FACC15" } },
          left: { style: "thin", color: { rgb: "FDE047" } },
          right: { style: "thin", color: { rgb: "FDE047" } }
        }
      },
      header: {
        fill: { fgColor: { rgb: headerBg } },
        font: { name: this.defaultFont, sz: 10, bold: true, color: { rgb: "FFFFFF" } },
        alignment: { horizontal: "center", vertical: "center", wrapText: true },
        border: headerBorder
      },
      makeHeader: (bgHex) => ({
        fill: { fgColor: { rgb: bgHex || headerBg } },
        font: { name: this.defaultFont, sz: 10, bold: true, color: { rgb: "FFFFFF" } },
        alignment: { horizontal: "center", vertical: "center", wrapText: true },
        border: headerBorder
      }),
      makeTintedCell: (bgHex, align = "left", bold = false, textHex = "334155") => ({
        fill: { fgColor: { rgb: bgHex } },
        font: { name: this.defaultFont, sz: 9.5, bold, color: { rgb: textHex } },
        alignment: { horizontal: align, vertical: "center", wrapText: true },
        border: borderAll
      }),
      cellLeft: {
        font: { name: this.defaultFont, sz: 9.5, color: { rgb: "1E293B" } },
        alignment: { horizontal: "left", vertical: "center" },
        border: borderAll
      },
      cellCenter: {
        font: { name: this.defaultFont, sz: 9.5, color: { rgb: "1E293B" } },
        alignment: { horizontal: "center", vertical: "center" },
        border: borderAll
      },
      cellRight: {
        font: { name: this.defaultFont, sz: 9.5, color: { rgb: "1E293B" } },
        alignment: { horizontal: "right", vertical: "center" },
        border: borderAll
      },
      cellZebraLeft: {
        fill: { fgColor: { rgb: "F8FAFC" } },
        font: { name: this.defaultFont, sz: 9.5, color: { rgb: "1E293B" } },
        alignment: { horizontal: "left", vertical: "center" },
        border: borderAll
      },
      cellZebraCenter: {
        fill: { fgColor: { rgb: "F8FAFC" } },
        font: { name: this.defaultFont, sz: 9.5, color: { rgb: "1E293B" } },
        alignment: { horizontal: "center", vertical: "center" },
        border: borderAll
      },
      cellZebraRight: {
        fill: { fgColor: { rgb: "F8FAFC" } },
        font: { name: this.defaultFont, sz: 9.5, color: { rgb: "1E293B" } },
        alignment: { horizontal: "right", vertical: "center" },
        border: borderAll
      },
      statusGreen: {
        fill: { fgColor: { rgb: "DCFCE7" } },
        font: { name: this.defaultFont, sz: 9.5, bold: true, color: { rgb: "166534" } },
        alignment: { horizontal: "center", vertical: "center" },
        border: borderAll
      },
      statusAmber: {
        fill: { fgColor: { rgb: "FEF3C7" } },
        font: { name: this.defaultFont, sz: 9.5, bold: true, color: { rgb: "92400E" } },
        alignment: { horizontal: "center", vertical: "center" },
        border: borderAll
      },
      statusRed: {
        fill: { fgColor: { rgb: "FEE2E2" } },
        font: { name: this.defaultFont, sz: 9.5, bold: true, color: { rgb: "991B1B" } },
        alignment: { horizontal: "center", vertical: "center" },
        border: borderAll
      },
      statusBlue: {
        fill: { fgColor: { rgb: "EFF6FF" } },
        font: { name: this.defaultFont, sz: 9.5, bold: true, color: { rgb: "1E40AF" } },
        alignment: { horizontal: "center", vertical: "center" },
        border: borderAll
      },
      statusPurple: {
        fill: { fgColor: { rgb: "F3E8FF" } },
        font: { name: this.defaultFont, sz: 9.5, bold: true, color: { rgb: "6B21A8" } },
        alignment: { horizontal: "center", vertical: "center" },
        border: borderAll
      }
    };
  }

  calculateColWidths(headers, rows) {
    const colWidths = headers.map(h => {
      let len = 0;
      for (const char of String(h)) {
        len += char.charCodeAt(0) > 127 ? 2.1 : 1.1;
      }
      return Math.max(10, Math.ceil(len + 4));
    });

    for (const row of rows) {
      row.forEach((val, colIdx) => {
        if (val !== null && val !== undefined) {
          const str = String(val);
          let len = 0;
          for (const char of str) {
            len += char.charCodeAt(0) > 127 ? 2.1 : 1.1;
          }
          if (len + 3 > colWidths[colIdx]) {
            colWidths[colIdx] = Math.min(65, Math.ceil(len + 3));
          }
        }
      });
    }

    return colWidths.map(w => ({ wch: w }));
  }

  buildStyledSheet(title, subtitle, headers, rows, options = {}) {
    const headerBg = options.headerBg || "1E3A8A";
    const styles = this.getStyles(headerBg);
    const aligns = options.aligns || [];
    const numFmts = options.numFmts || [];
    const statusCols = options.statusCols || [];
    const colHeaderBgs = options.colHeaderBgs || {}; // { colIdx: "HEX" }
    const colTints = options.colTints || {};         // { colIdx: "HEX" } for locked/key or highlighted columns
    const guideText = options.guideText || "";

    const aoa = [];
    let startRowIdx = 0;
    let guideRowIdx = -1;

    if (title) {
      aoa.push([title]);
      aoa.push([subtitle || `기준일시: ${new Date().toLocaleString("ko-KR")} | 한국수자원조사기술원 HydroHub (자동유량측정시설 통합관리시스템)`]);
      if (guideText) {
        guideRowIdx = 2;
        aoa.push([guideText]);
        startRowIdx = 3;
      } else {
        aoa.push([]); // blank spacing row
        startRowIdx = 3;
      }
    } else if (guideText) {
      guideRowIdx = 0;
      aoa.push([guideText]);
      startRowIdx = 1;
    }

    const headerRowIdx = startRowIdx;
    aoa.push(headers);

    const sanitizedRows = rows.map(r =>
      r.map(cell => {
        if (cell === null || cell === undefined) return "";
        if (typeof cell === "number") return cell;
        const s = String(cell).trim();
        return s === "-" ? "" : cell;
      })
    );

    for (const r of sanitizedRows) {
      aoa.push(r);
    }

    const ws = XLSX.utils.aoa_to_sheet(aoa);

    // Merges for title/subtitle/guide banners
    const merges = [];
    if (title) {
      merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: headers.length - 1 } });
      merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: headers.length - 1 } });
    }
    if (guideRowIdx >= 0) {
      merges.push({ s: { r: guideRowIdx, c: 0 }, e: { r: guideRowIdx, c: headers.length - 1 } });
    }
    if (merges.length > 0) ws["!merges"] = merges;

    // AutoFilter on header row (improves Excel usability immediately)
    if (headers.length > 0 && sanitizedRows.length > 0) {
      const startRef = XLSX.utils.encode_cell({ r: headerRowIdx, c: 0 });
      const endRef = XLSX.utils.encode_cell({ r: headerRowIdx + sanitizedRows.length, c: headers.length - 1 });
      ws["!autofilter"] = { ref: `${startRef}:${endRef}` };
    }

    // Set Row Heights
    const rowHeights = [];
    if (title) {
      rowHeights.push({ hpt: 30 }); // Title
      rowHeights.push({ hpt: 19 }); // Subtitle
      rowHeights.push({ hpt: guideRowIdx >= 0 ? 22 : 8 }); // Guide or Gap
    } else if (guideRowIdx >= 0) {
      rowHeights.push({ hpt: 22 });
    }
    rowHeights.push({ hpt: 28 }); // Header
    for (let i = 0; i < sanitizedRows.length; i++) {
      rowHeights.push({ hpt: 21 }); // Data rows
    }
    ws["!rows"] = rowHeights;

    // Set Column Widths
    ws["!cols"] = options.colWidths || this.calculateColWidths(headers, sanitizedRows);

    // Pre-build per-column header styles & tint styles for performance
    const colHeaderStyleCache = {};
    const colTintStyleCache = {};
    for (let c = 0; c < headers.length; c++) {
      if (colHeaderBgs[c]) {
        colHeaderStyleCache[c] = styles.makeHeader(colHeaderBgs[c]);
      }
      if (colTints[c]) {
        const align = aligns[c] || "left";
        colTintStyleCache[c] = styles.makeTintedCell(colTints[c], align, false, "334155");
      }
    }

    // Apply Cell Styles
    const totalCols = headers.length;
    const totalRows = aoa.length;

    for (let r = 0; r < totalRows; r++) {
      for (let c = 0; c < totalCols; c++) {
        const cellRef = XLSX.utils.encode_cell({ r, c });
        if (!ws[cellRef]) {
          if (r >= headerRowIdx || r === guideRowIdx) {
            ws[cellRef] = { t: "s", v: "" };
          } else {
            continue;
          }
        }

        if (title && r === 0) {
          ws[cellRef].s = styles.titleBanner;
        } else if (title && r === 1) {
          ws[cellRef].s = styles.subBanner;
        } else if (r === guideRowIdx) {
          ws[cellRef].s = styles.guideBanner;
        } else if (title && r === 2) {
          // spacing
        } else if (r === headerRowIdx) {
          ws[cellRef].s = colHeaderStyleCache[c] || styles.header;
        } else {
          // Data Row
          const isZebra = (r - headerRowIdx) % 2 === 0;
          const align = aligns[c] || "left";
          const val = ws[cellRef].v;
          const strVal = String(val || "").trim();

          let appliedStyle = null;

          // Check Status Column Highlights
          if (statusCols.includes(c)) {
            if (["-", "", "단독", "대상외", "미운영/대상외", "비대상"].includes(strVal)) {
              appliedStyle = null;
            } else if (["완료", "종료", "정상운영", "운영중", "설치완료", "설치", "대상지점", "검정완료", "유효", "이내", "정상", "○", "O", "y", "Y", "적합"].includes(strVal)) {
              appliedStyle = styles.statusGreen;
            } else if (["대기", "진행중", "조치중", "점검중", "미설치", "대기중", "시험·검정중", "추진중", "검정대기", "대기·예정", "예비품", "수리중", "금년만료(검정필요)", "보통"].includes(strVal)) {
              appliedStyle = styles.statusAmber;
            } else if (["미운영", "추가조치필요", "경계", "부적합", "장애", "취소", "미종료", "조치요청", "검정만료", "초과", "불용/폐기", "높음", "긴급"].includes(strVal) || strVal.includes("미종료")) {
              appliedStyle = styles.statusRed;
            } else if (strVal.includes("기술원") || strVal === "무선" || strVal.includes("모니터링")) {
              appliedStyle = styles.statusBlue;
            } else if (strVal.includes("리버앤씨") || strVal.includes("RNS")) {
              appliedStyle = styles.statusAmber;
            } else if (["EWSV", "ADVM", "DUAL", "이중화"].includes(strVal) || strVal.includes("유지관리")) {
              appliedStyle = styles.statusPurple;
            }
          }

          if (!appliedStyle) {
            if (colTintStyleCache[c]) {
              appliedStyle = colTintStyleCache[c];
            } else if (align === "center") appliedStyle = isZebra ? styles.cellZebraCenter : styles.cellCenter;
            else if (align === "right") appliedStyle = isZebra ? styles.cellZebraRight : styles.cellRight;
            else appliedStyle = isZebra ? styles.cellZebraLeft : styles.cellLeft;
          }

          ws[cellRef].s = appliedStyle;

          // Number Formats
          if (numFmts[c] && typeof val === "number") {
            ws[cellRef].z = numFmts[c];
          }
        }
      }
    }

    return ws;
  }

  // Shared Station Master Table Schema (Identical for Export & Admin Push Round-Trip)
  buildStationMasterSheetData(dataList) {
    const headers = [
      "연번", "관할권역", "하천명", "관측소명(지점명)", "지점코드", "위치(주소)",
      "경도(DMS)", "위도(DMS)", "경도(십진수)", "위도(십진수)",
      "설치년도", "관측개시년도", "2026년 운영여부", "설치방향", "설치방식", "국사형태",
      "홍수특보", "갈수예보", "배수영향", "조위영향", "오염총량",
      "유속계 형식", "이중화 지점", "ADVM 수량(대)", "EWSV 수량(대)", "EWSV 무선지점",
      "26년 검정대상", "26년 검정수량(대)", "태양광 설치 지점", "기준수위", "수위계 방식",
      "RV박스 상태", "로거PC 에이전트", "샌더PC 에이전트", "특이사항 및 비고"
    ];

    const cleanStr = (v) => {
      const s = String(v ?? "").trim();
      return s === "-" ? "" : s;
    };

    const fmtCount = (v) => {
      const s = String(v ?? "").trim();
      if (!s || s === "-" || s === "0") return "";
      const n = Number(s);
      return !isNaN(n) && n > 0 ? n : s;
    };

    const rows = dataList.map(st => {
      const isDual = !!st.isDualGauge || st.gaugeCategory === "DUAL" || (st.gaugeType && st.gaugeType.includes("EWSV") && st.gaugeType.includes("ADVM"));
      const isWireless = !!(st.ewsvWireless || st.maintenance?.ewsvWireless);
      const installDir = cleanStr(st.installDirection || st.maintenance?.installDirection);
      const mountType = cleanStr(st.mountType || st.maintenance?.mountType);
      const shelterType = cleanStr(st.shelterType || st.maintenance?.shelterType);
      const isDrainage = !!(st.drainage || st.maintenance?.drainage);
      const isTide = !!(st.tide || st.maintenance?.tide);

      const rv = st.rvBox || {};
      const agents = Array.isArray(st.rvBoxAgents) ? st.rvBoxAgents : (Array.isArray(rv.agents) ? rv.agents : []);
      const rvStatus = cleanStr(st.rvBoxStatus || rv.status || (st.rvBoxInstalled === true ? "설치완료" : (st.rvBoxInstalled === false ? "미설치" : "")));
      const loggerAgent = cleanStr(rv.logger?.agentName || agents.find(a => a.endsWith("_L") || a.includes("양수장")));
      const senderAgent = cleanStr(rv.sender?.agentName || agents.find(a => a.endsWith("_S")));

      return [
        st.seq || st.id,
        cleanStr(st.region),
        cleanStr(st.river),
        cleanStr(st.name),
        cleanStr(st.code),
        cleanStr(st.address),
        cleanStr(st.coords?.lonDMS),
        cleanStr(st.coords?.latDMS),
        st.coords?.lon ?? "",
        st.coords?.lat ?? "",
        cleanStr(st.installYear),
        cleanStr(st.obsStartYear),
        st.isOperating2026 ? "정상운영" : "미운영",
        installDir,
        mountType,
        shelterType,
        st.floodAlert ? "○" : "",
        st.droughtAlert ? "○" : "",
        isDrainage ? "○" : "",
        isTide ? "○" : "",
        st.pollutionTotal ? "○" : "",
        cleanStr(st.gaugeType),
        isDual ? "○" : "",
        fmtCount(st.advmCount),
        fmtCount(st.ewsvCount),
        isWireless ? "○" : "",
        st.calib2026 ? "○" : "",
        fmtCount(st.calibCount2026),
        st.solarInstall ? "○" : "",
        cleanStr(st.refWaterLevel),
        cleanStr(st.waterLevelType),
        rvStatus === "미운영/대상외" || rvStatus === "대상외" ? "" : rvStatus,
        loggerAgent,
        senderAgent,
        cleanStr(st.memo)
      ];
    });

    const aligns = [
      "center", "center", "center", "left", "center", "left",
      "center", "center", "right", "right",
      "center", "center", "center", "center", "center", "center",
      "center", "center", "center", "center", "center",
      "center", "center", "center", "center", "center",
      "center", "center", "center", "center", "center",
      "center", "left", "left", "left"
    ];

    const statusCols = [12, 16, 17, 18, 19, 20, 22, 25, 26, 28, 31];

    return { headers, rows, aligns, statusCols };
  }

  // =========================================================================
  // 2. MASTER MULTI-SHEET EXCEL EXPORT (All 5 Core Datasets in One .xlsx)
  // =========================================================================
  async exportMasterPack() {
    if (window.apiClient && window.apiClient.user?.role !== "admin") {
      alert("전국 시설 종합 마스터팩 일괄 다운로드는 최고 관리자(admin) 전용 기능입니다.\n개별 엑셀 파일은 각 업무 메뉴(관측시설, 유지관리, 검정, 일정표) 화면에서 직접 다운로드해 주세요.");
      return;
    }

    const wb = XLSX.utils.book_new();
    const today = new Date().toISOString().slice(0, 10);
    const todayFormatted = today.replace(/-/g, "");

    // -------------------------------------------------------------
    // SHEET 1: 전국 관측시설 종합 제원 및 현황 (223개소)
    // -------------------------------------------------------------
    const stations = window.dataManager.getAll();
    const {
      headers: sheet1Headers,
      rows: sheet1Rows,
      aligns: sheet1Aligns,
      statusCols: sheet1StatusCols
    } = this.buildStationMasterSheetData(stations);

    const ws1 = this.buildStyledSheet(
      "🌊 한국수자원조사기술원 전국 자동유량관측시설 기본정보 대장",
      `총 ${stations.length}개소 관측시설 기본정보 데이터 | 기준일: ${today}`,
      sheet1Headers,
      sheet1Rows,
      { headerBg: "1E3A8A", aligns: sheet1Aligns, statusCols: sheet1StatusCols }
    );
    XLSX.utils.book_append_sheet(wb, ws1, "1.관측시설_기본정보");

    // -------------------------------------------------------------
    // SHEET 2: 2026년 유지관리 18종 과업 총괄 현황표
    // -------------------------------------------------------------
    const sheet2Headers = [
      "연번", "권역", "하천명", "관측소명", "지점코드", "과업건수", "완료건수", "추진율(%)",
      "자동복구누전차단기", "배터리교체", "태양광판넬", "소화기(RNS)", "소화기(기술원)",
      "DP컨버터", "Win11업그레이드", "로거(Logger)", "샌더(Sender)", "리모트뷰박스",
      "유속계이중화", "수위계점검", "풍향풍속계", "시설현황판", "점용표지(낙동)", "점용표지(영산)",
      "CCTV유선", "CCTV신규", "NVR설치"
    ];

    const taskKeys = [
      "circuitBreaker", "battery", "solarPanel", "extinguisherRns", "extinguisherKihs",
      "dpConverter", "osUpgrade", "logger", "sender", "rvBox",
      "dualGaugeSync", "waterLevel", "anemometer", "statusBoard", "signNakdong", "signYeongsan",
      "cctvWired", "cctvNew", "nvr"
    ];

    const sheet2Rows = stations.map(st => {
      const m = st.maintenance || {};
      const tasks = m.tasks || {};
      const completed = m.completedTasks || {};

      let totalTasks = 0;
      let completedTasks = 0;

      const taskStatuses = taskKeys.map(k => {
        const req = tasks[k];
        const isTarget = (typeof req === "boolean" && req) || (typeof req === "string" && req !== "");
        if (isTarget) {
          totalTasks++;
          const isDone = completed[k]?.completed;
          if (isDone) completedTasks++;
          return isDone ? "완료" : "대기";
        }
        return "-";
      });

      const rate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 100;

      return [
        st.seq || st.id,
        st.region || "",
        st.river || "",
        st.name || "",
        st.code || "",
        totalTasks,
        completedTasks,
        `${rate}%`,
        ...taskStatuses
      ];
    });

    const sheet2Aligns = ["center", "center", "center", "left", "center", "center", "center", "center", ...taskKeys.map(() => "center")];
    const sheet2StatusCols = [7, ...taskKeys.map((_, i) => 8 + i)];

    const ws2 = this.buildStyledSheet(
      "🛠️ 2026년 자동유량관측시설 유지관리 18개 과업 현황 총괄표",
      `18종 유지관리 과업 지점별 대상 지정 및 조치완료율 현황 | 기준일: ${today}`,
      sheet2Headers,
      sheet2Rows,
      { headerBg: "047857", aligns: sheet2Aligns, statusCols: sheet2StatusCols }
    );
    XLSX.utils.book_append_sheet(wb, ws2, "2.2026_유지관리과업현황");

    // -------------------------------------------------------------
    // SHEET 3: 전국 시설 유지관리 조치 이력 대장 (누적 로그)
    // -------------------------------------------------------------
    let historyList = [];
    try {
      const histRes = await window.apiClient.getMaintenanceHistory();
      if (histRes.success && histRes.data) {
        historyList = histRes.data;
      }
    } catch (e) {
      console.warn("Failed to fetch full history for excel:", e);
    }

    const sheet3Headers = [
      "순번", "문제발생(인지)일", "조치완료(작업)일", "관측소명", "조치구분",
      "과업분류", "대상장비 및 부품", "조치 내용 및 결과", "수행주체", "작업자/담당자",
      "조치상태", "소요비용(원)", "특이사항 및 비고", "등록자"
    ];

    const sheet3Rows = historyList.map((h, idx) => [
      idx + 1,
      h.issue_date || h.action_date || "-",
      h.action_date || "-",
      h.station_name || "-",
      h.action_type || "-",
      h.category || "-",
      h.target_equipment || "-",
      h.description || "-",
      h.actor_type || "-",
      h.worker_name || "-",
      h.result_status || "-",
      h.cost || 0,
      h.memo || "-",
      h.created_by || "-"
    ]);

    const sheet3Aligns = [
      "center", "center", "center", "left", "center",
      "center", "left", "left", "center", "center",
      "center", "right", "left", "left"
    ];
    const sheet3NumFmts = [];
    sheet3NumFmts[11] = "₩#,##0";
    const sheet3StatusCols = [4, 8, 10];

    const ws3 = this.buildStyledSheet(
      "📜 전국 관측시설 유지관리 조치 이력 대장 (누적 로그)",
      `현장 점검, 보수, 부품교체, 정비 등 누적 조치 실적 | 총 ${historyList.length}건`,
      sheet3Headers,
      sheet3Rows,
      { headerBg: "1E40AF", aligns: sheet3Aligns, numFmts: sheet3NumFmts, statusCols: sheet3StatusCols }
    );
    XLSX.utils.book_append_sheet(wb, ws3, "3.누적_유지관리조치이력");

    // -------------------------------------------------------------
    // SHEET 4: 2026년 유속계 정도검정 현황
    // -------------------------------------------------------------
    const calibStations = stations.filter(s => s.calib2026 || parseInt(s.calibCount2026, 10) > 0);
    const totalCalibUnits = calibStations.reduce((acc, s) => acc + (parseInt(s.calibCount2026, 10) || 0), 0);
    const sheet4Headers = [
      "순번", "권역", "하천명", "관측소명", "지점코드", "유속계 형식",
      "검정대상 대수(대)", "검정 진행상태", "검정완료일자", "검정 성적서 번호", "특이사항"
    ];

    const sheet4Rows = calibStations.map((s, idx) => {
      const statusMap = { "completed": "검정완료", "ongoing": "시험·검정중", "pending": "검정대기" };
      const curStatus = s.calibrationStatus || s.calibStatus || "pending";
      return [
        idx + 1,
        s.region || "",
        s.river || "",
        s.name || "",
        s.code || "",
        s.gaugeType || "",
        parseInt(s.calibCount2026, 10) || 0,
        statusMap[curStatus] || curStatus || "검정대기",
        s.calibrationDate || s.calibDate || "-",
        s.calibrationCertNo || s.calibCertNo || "-",
        s.memo || ""
      ];
    });

    const sheet4Aligns = ["center", "center", "center", "left", "center", "center", "center", "center", "center", "center", "left"];
    const sheet4StatusCols = [7];

    const ws4 = this.buildStyledSheet(
      "🎯 2026년 유속계 정기 정도검정 추진 현황",
      `법정 정도검정 대상 지점: ${calibStations.length}개소 | 총 검정 대상 유속계: ${totalCalibUnits}대`,
      sheet4Headers,
      sheet4Rows,
      { headerBg: "6B21A8", aligns: sheet4Aligns, statusCols: sheet4StatusCols }
    );
    XLSX.utils.book_append_sheet(wb, ws4, "4.2026_유속계정도검정");

    // -------------------------------------------------------------
    // SHEET 5: 팀원 업무 및 현장점검 일정 현황
    // -------------------------------------------------------------
    let scheduleList = [];
    if (window.scheduleManager && window.scheduleManager.schedules && window.scheduleManager.schedules.length > 0) {
      scheduleList = window.scheduleManager.schedules;
    }
    if (scheduleList.length === 0 && window.apiClient) {
      try {
        const schedRes = await window.apiClient.getSchedules();
        if (schedRes && schedRes.success) {
          scheduleList = schedRes.schedules || schedRes.data || [];
        }
      } catch (e) {
        console.warn("Failed to fetch schedules for excel:", e);
      }
    }

    const sheet5Headers = [
      "순번", "일정구분", "일정명(제목)", "관련 관측소", "시작일자", "종료일자",
      "담당자", "동행자/참석자", "진행상태", "상세내용 및 비고", "등록자"
    ];

    const schedTypeMap = {
      "inspection": "현장 점검·출장",
      "check": "현장 점검·출장",
      "maint": "유지관리 조치",
      "maintenance": "유지관리 조치",
      "calib": "유속계 검정",
      "calibration": "유속계 검정",
      "meeting": "회의 및 내부업무",
      "vacation": "휴가·연차",
      "emergency": "긴급 보수",
      "other": "기타"
    };

    const schedStatusMap = {
      "scheduled": "대기·예정",
      "pending": "대기·예정",
      "in_progress": "진행중",
      "ongoing": "진행중",
      "completed": "완료",
      "done": "완료",
      "cancelled": "취소"
    };

    const sheet5Rows = scheduleList.map((sc, idx) => {
      const rawType = sc.schedule_type || sc.scheduleType || "";
      const rawStatus = sc.status || "scheduled";
      let stName = sc.station_name || sc.stationName || "";

      if (!stName) {
        let stIds = sc.stationIds || [];
        if (stIds.length === 0 && sc.station_id) {
          if (String(sc.station_id).startsWith("[")) {
            try { stIds = JSON.parse(sc.station_id); } catch(e) { stIds = [sc.station_id]; }
          } else {
            stIds = String(sc.station_id).split(",").map(id => parseInt(id.trim(), 10)).filter(id => !isNaN(id));
          }
        }
        if (stIds.length > 0) {
          stName = stIds.map(id => window.dataManager.getById(id)?.name).filter(Boolean).join(", ");
        }
      }

      return [
        idx + 1,
        schedTypeMap[rawType] || rawType || "-",
        sc.title || "-",
        stName || "-",
        sc.start_date || sc.startDate || "-",
        sc.end_date || sc.endDate || sc.start_date || sc.startDate || "-",
        sc.assignee || "-",
        sc.attendees || "-",
        schedStatusMap[rawStatus] || rawStatus || "-",
        sc.description || "-",
        sc.created_by || sc.createdBy || "-"
      ];
    });

    const sheet5Aligns = ["center", "center", "left", "left", "center", "center", "center", "left", "center", "left", "left"];
    const sheet5StatusCols = [1, 8];

    const ws5 = this.buildStyledSheet(
      "📅 한국수자원조사기술원 수자원인프라팀 업무 및 현장점검 일정표",
      `현장 출장, 정기점검, 긴급보수 및 팀 업무 일정 | 총 ${scheduleList.length}건 수록`,
      sheet5Headers,
      sheet5Rows,
      { headerBg: "B45309", aligns: sheet5Aligns, statusCols: sheet5StatusCols }
    );
    XLSX.utils.book_append_sheet(wb, ws5, "5.팀원_업무점검일정");

    // -------------------------------------------------------------
    // SHEET 6: 시스템 작업 이력 및 보안 감사 로그 (관리자 감사용)
    // -------------------------------------------------------------
    let auditLogs = [];
    if (window.logsManager && window.logsManager.logs && window.logsManager.logs.length > 0) {
      auditLogs = window.logsManager.logs;
    } else if (window.apiClient) {
      try {
        const logRes = await window.apiClient.getLogs("all", "all", 300);
        if (logRes && logRes.success && logRes.data) {
          auditLogs = logRes.data;
        }
      } catch (e) {
        console.warn("Failed to fetch logs for master pack:", e);
      }
    }

    if (auditLogs.length > 0) {
      const sheet6Headers = [
        "로그ID", "작업일시", "작업자 성명", "직책", "계정ID", "작업 유형", "대상 관측소", "상세 변경 내용 및 비고", "접속 IP"
      ];

      const sheet6Rows = auditLogs.map((l, idx) => [
        l.id || (idx + 1),
        l.created_at ? l.created_at.replace("T", " ").slice(0, 19) : "-",
        l.name || "-",
        l.position || "팀원",
        l.username || "-",
        l.action_type || "-",
        l.target_name || "-",
        l.details || "-",
        l.ip_address || "-"
      ]);

      const sheet6Aligns = ["center", "center", "center", "center", "center", "center", "left", "left", "center"];
      const sheet6StatusCols = [5];

      const ws6 = this.buildStyledSheet(
        "🛡️ 한국수자원조사기술원 시스템 작업 이력 및 보안 감사 로그",
        `사용자 활동 및 변경 내역 실시간 감사 추적 (최근 ${auditLogs.length}건) | 기준일: ${today}`,
        sheet6Headers,
        sheet6Rows,
        { headerBg: "334155", aligns: sheet6Aligns, statusCols: sheet6StatusCols }
      );
      XLSX.utils.book_append_sheet(wb, ws6, "6.시스템_작업감사로그");
    }

    // File Output
    const fileName = `한국수자원조사기술원_자동유량관측시설_종합마스터팩_${todayFormatted}.xlsx`;
    XLSX.writeFile(wb, fileName);

    const sheetCount = auditLogs.length > 0 ? 6 : 5;
    window.app.showToast(`[${fileName}] ${sheetCount}개 시트 종합 마스터팩 엑셀이 생성되었습니다.`, "success");
  }

  // =========================================================================
  // 3. DEDICATED MODULAR EXCEL EXPORTS (Per Tab)
  // =========================================================================

  // A. 관측시설 기본정보 엑셀 (.xlsx)
  exportStationsMaster(onlyFiltered = false) {
    const dataList = onlyFiltered && window.tableManager?.filteredData 
      ? window.tableManager.filteredData 
      : window.dataManager.getAll();

    if (!dataList || dataList.length === 0) {
      alert("내보낼 관측시설 데이터가 없습니다.");
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const todayFormatted = today.replace(/-/g, "");
    const { headers, rows, aligns, statusCols } = this.buildStationMasterSheetData(dataList);

    const wb = XLSX.utils.book_new();
    const colHeaderBgs = { 0: "475569", 4: "475569", 21: "047857", 22: "047857", 23: "047857", 24: "047857", 25: "047857", 26: "6B21A8", 27: "6B21A8", 28: "B45309", 31: "0369A1", 32: "0369A1", 33: "0369A1" };
    const colTints = { 0: "F1F5F9", 4: "F1F5F9" };
    const ws = this.buildStyledSheet(
      "🌊 한국수자원조사기술원 전국 자동유량관측시설 기본정보 현황",
      `${onlyFiltered ? `[필터 적용 조회결과: ${dataList.length}개소]` : `[전국 ${dataList.length}개소 전체]`} | 기준일: ${today}`,
      headers,
      rows,
      {
        headerBg: "1E3A8A",
        aligns,
        statusCols,
        colHeaderBgs,
        colTints,
        guideText: "📌 [양식 안내] 회색 헤더(연번·지점코드)는 매칭 식별키입니다. 내용 수정 후 [섹션 1: 관측시설 기본정보] 밀어넣기에 업로드하세요."
      }
    );

    XLSX.utils.book_append_sheet(wb, ws, "관측시설_기본정보");
    const fileName = `관측시설_기본정보_${onlyFiltered ? "필터추출_" : "전체_"}${todayFormatted}.xlsx`;
    XLSX.writeFile(wb, fileName);
    window.app.showToast(`[${fileName}] 엑셀 파일이 다운로드되었습니다.`, "success");
  }

  // Alias for backward compatibility
  exportToExcel(onlyFiltered = false) {
    return this.exportStationsMaster(onlyFiltered);
  }

  // B. 연도별 유지관리 과업 현황 엑셀 (.xlsx) - Dynamic Multi-Year Tasks
  exportMaintenanceChecklist(targetYear = null) {
    const stations = window.dataManager.getAll();
    const today = new Date().toISOString().slice(0, 10);
    const todayFormatted = today.replace(/-/g, "");
    const year = Number(targetYear || window.maintenanceManager?.selectedYear || 2026);
    const yearCfg = window.maintenanceManager?.getYearConfig ? window.maintenanceManager.getYearConfig(year) : null;
    const taskDefs = (yearCfg && Array.isArray(yearCfg.taskDefinitions) && yearCfg.taskDefinitions.length > 0)
      ? yearCfg.taskDefinitions
      : (window.maintenanceManager?.default2026Tasks || []);

    const headers = [
      "연번", "권역", "하천명", "관측소명", "지점코드", "과업건수", "완료건수", "추진율(%)",
      ...taskDefs.map(t => t.name)
    ];

    const rows = stations.map(st => {
      const ym = window.maintenanceManager?.getStationYearMaint
        ? window.maintenanceManager.getStationYearMaint(st, year)
        : { tasks: st.maintenance?.tasks || {}, completedTasks: st.maintenance?.completedTasks || {} };
      const tasks = ym.tasks || {};
      const completed = ym.completedTasks || {};

      let totalTasks = 0;
      let completedTasks = 0;

      const taskStatuses = taskDefs.map(t => {
        const req = tasks[t.key];
        const isTarget = (typeof req === "boolean" && req) || (typeof req === "string" && req !== "");
        if (isTarget) {
          totalTasks++;
          const isDone = completed[t.key]?.completed;
          if (isDone) completedTasks++;
          return isDone ? "완료" : "대기";
        }
        return "-";
      });

      const rate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

      return [
        st.seq || st.id,
        st.region || "",
        st.river || "",
        st.name || "",
        st.code || "",
        totalTasks,
        completedTasks,
        totalTasks > 0 ? `${rate}%` : "-",
        ...taskStatuses
      ];
    });

    const aligns = ["center", "center", "center", "left", "center", "center", "center", "center", ...taskDefs.map(() => "center")];
    const statusCols = [7, ...taskDefs.map((_, i) => 8 + i)];

    const wb = XLSX.utils.book_new();
    const colHeaderBgs = { 0: "475569", 1: "475569", 2: "475569", 3: "1E3A8A", 4: "475569", 5: "334155", 6: "334155", 7: "334155" };
    const colTints = { 0: "F1F5F9", 4: "F1F5F9", 5: "F8FAFC", 6: "F8FAFC" };
    const ws = this.buildStyledSheet(
      `🛠️ ${year}년 자동유량관측시설 유지관리 과업 총괄 관리대장`,
      `${year}년 ${taskDefs.length}종 유지관리 과업 대상 지정 및 현장 조치 진행률 현황 | 기준일: ${today}`,
      headers,
      rows,
      {
        headerBg: "047857",
        aligns,
        statusCols,
        colHeaderBgs,
        colTints,
        guideText: `📌 [양식 안내 · ${year}년] 초록색 헤더의 과업 셀에 '완료' / '대기' / '-' 를 입력한 뒤 [섹션 3: 연도별 과업 밀어넣기]에 업로드하면 ${year}년 데이터로 자동 반영됩니다.`
      }
    );

    XLSX.utils.book_append_sheet(wb, ws, `${year}_유지관리과업총괄`);
    const fileName = `${year}년_유지관리_과업총괄현황_${todayFormatted}.xlsx`;
    XLSX.writeFile(wb, fileName);
    window.app.showToast(`[${fileName}] ${year}년 유지관리 과업(${taskDefs.length}종) 엑셀이 다운로드되었습니다.`, "success");
  }

  // C. 누적 유지관리 조치 이력 대장 엑셀 (.xlsx)
  async exportMaintenanceHistory(onlyFiltered = false) {
    let list = [];
    if (onlyFiltered && window.maintenanceHistoryManager?.historyList) {
      list = window.maintenanceHistoryManager.historyList;
    } else {
      try {
        const res = await window.apiClient.getMaintenanceHistory();
        if (res.success && res.data) list = res.data;
      } catch (e) {
        list = window.maintenanceHistoryManager?.historyList || [];
      }
    }

    if (!list || list.length === 0) {
      alert("내보낼 유지관리 조치 이력 데이터가 없습니다.");
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const todayFormatted = today.replace(/-/g, "");

    const headers = [
      "이력ID(수정불가)", "순번", "문제발생(인지)일", "조치완료(작업)일", "관측소명", "조치구분",
      "과업분류", "원인분류", "대상장비 및 부품", "세부조치방식", "조치 내용 및 결과", "수행주체", "작업자/담당자",
      "조치상태", "소요비용(원)", "특이사항 및 비고", "등록자"
    ];

    const rows = list.map((h, idx) => [
      h.id || "",
      idx + 1,
      h.issue_date || h.action_date || "-",
      h.action_date || "-",
      h.station_name || "-",
      h.action_type || "-",
      h.category || "-",
      h.cause_category || "-",
      h.target_equipment || "-",
      h.action_method || "-",
      h.description || "-",
      h.actor_type || "-",
      h.worker_name || "-",
      h.result_status || "-",
      h.cost || 0,
      h.memo || "-",
      h.created_by || "-"
    ]);

    const aligns = [
      "center", "center", "center", "center", "left", "center",
      "center", "center", "left", "left", "left", "center", "center",
      "center", "right", "left", "left"
    ];
    const numFmts = [];
    numFmts[14] = "₩#,##0";
    const statusCols = [5, 11, 13];
    const colHeaderBgs = { 0: "475569", 1: "475569", 16: "475569" };
    const colTints = { 0: "F1F5F9" };

    const wb = XLSX.utils.book_new();
    const ws = this.buildStyledSheet(
      "📜 전국 관측시설 유지관리 조치 이력 대장 (누적 로그)",
      `현장 점검, 긴급보수, 부품교체, 정비 등 누적 조치 실적 (총 ${list.length}건) | 기준일: ${today}`,
      headers,
      rows,
      {
        headerBg: "1E40AF",
        aligns,
        numFmts,
        statusCols,
        colHeaderBgs,
        colTints,
        guideText: "📌 [양식 안내] 기존 행 수정 시 '이력ID(수정불가)'를 유지하고, 신규 추가 시 빈칸으로 두세요. [섹션 4: 유지관리 조치이력]에 업로드하면 중복 없이 반영됩니다."
      }
    );

    XLSX.utils.book_append_sheet(wb, ws, "유지관리_조치이력대장");
    const fileName = `유지관리_누적조치이력대장_${todayFormatted}.xlsx`;
    XLSX.writeFile(wb, fileName);
    window.app.showToast(`[${fileName}] 엑셀 파일이 다운로드되었습니다.`, "success");
  }

  // C-2. 지점별 실시간 이상 조치 및 유지관리 이력 대장 엑셀 (.xlsx)
  async exportStationMaintenanceHistory(stationId, stationName) {
    if (!stationId) {
      alert("다운로드할 관측시설을 선택해주세요.");
      return;
    }

    const stId = parseInt(stationId, 10);
    const stations = window.dataManager ? window.dataManager.getAll() : [];
    const station = stations.find(s => s.id === stId) || {};
    const finalName = station.name || stationName || "관측시설";
    const finalCode = station.code || "-";
    const finalRiver = station.river || station.region || "-";
    const finalBasin = station.basin || "-";
    const finalGauge = station.gaugeType || "-";

    let list = [];
    try {
      const res = await window.apiClient.getStationMaintenanceHistory(stId);
      if (res.success && res.data) list = res.data;
    } catch (e) {
      console.error("fetch station maintenance history error:", e);
    }

    if (!list || list.length === 0) {
      alert(`[${finalName}] 관측소에 등록된 조치 이력 데이터가 없습니다.`);
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const todayFormatted = today.replace(/-/g, "");

    const headers = [
      "순번", "문제발생(인지)일", "조치완료(작업)일", "관측소명", "관측소코드", "수계/하천", "유속계형식",
      "조치구분", "과업분류", "원인분류", "대상장비 및 부품", "세부조치방식",
      "작업 상세 내용 및 조치 결과", "수행주체", "작업자/담당자", "조치상태", "소요비용(원)", "특이사항 및 비고", "등록자"
    ];

    const rows = list.map((h, idx) => [
      idx + 1,
      h.issue_date || h.action_date || "-",
      h.action_date || "-",
      h.station_name || finalName,
      finalCode,
      `${finalBasin} / ${finalRiver}`,
      finalGauge,
      h.action_type || "-",
      h.category || "-",
      h.cause_category || "-",
      h.target_equipment || "-",
      h.action_method || "-",
      h.description || "-",
      h.actor_type || "-",
      h.worker_name || "-",
      h.result_status || "-",
      h.cost || 0,
      h.memo || "-",
      h.created_by || "-"
    ]);

    const aligns = [
      "center", "center", "center", "left", "center", "center", "center",
      "center", "center", "center", "left", "left",
      "left", "center", "center", "center", "right", "left", "left"
    ];
    const numFmts = [];
    numFmts[16] = "₩#,##0";
    const statusCols = [7, 13, 15];

    const wb = XLSX.utils.book_new();
    const ws = this.buildStyledSheet(
      `📍 [${finalName}] 자동유량관측시설 유지관리 및 조치 이력 대장`,
      `관측소 코드: ${finalCode} | 수계/하천: ${finalBasin} / ${finalRiver} | 유속계: ${finalGauge} | 총 누적 조치: ${list.length}건 | 기준일: ${today}`,
      headers,
      rows,
      { headerBg: "1E3A8A", aligns, numFmts, statusCols }
    );

    const safeSheetName = `${finalName.slice(0, 18)}_조치이력`;
    XLSX.utils.book_append_sheet(wb, ws, safeSheetName);
    const fileName = `${finalName}_유지관리조치이력_${todayFormatted}.xlsx`;
    XLSX.writeFile(wb, fileName);
    if (window.app) {
      window.app.showToast(`[${fileName}] 엑셀 파일이 성공적으로 다운로드되었습니다.`, "success");
    }
  }

  // D. 2026년 유속계 정도검정 현황 엑셀 (.xlsx)
  exportCalibration() {
    const stations = window.dataManager.getAll();
    const calibStations = stations.filter(s => s.calib2026 || parseInt(s.calibCount2026, 10) > 0);

    if (calibStations.length === 0) {
      alert("검정 대상 지점 데이터가 없습니다.");
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const todayFormatted = today.replace(/-/g, "");

    const headers = [
      "순번", "권역", "하천명", "관측소명", "지점코드", "유속계 형식",
      "검정대상 대수(대)", "검정 진행상태", "검정완료일자", "검정 성적서 번호", "특이사항"
    ];

    const totalCalibUnits = calibStations.reduce((acc, s) => acc + (parseInt(s.calibCount2026, 10) || 0), 0);
    const statusMap = { "completed": "검정완료", "ongoing": "시험·검정중", "pending": "검정대기" };

    const rows = calibStations.map((s, idx) => {
      const curStatus = s.calibrationStatus || s.calibStatus || "pending";
      return [
        idx + 1,
        s.region || "",
        s.river || "",
        s.name || "",
        s.code || "",
        s.gaugeType || "",
        parseInt(s.calibCount2026, 10) || 0,
        statusMap[curStatus] || curStatus || "검정대기",
        s.calibrationDate || s.calibDate || "-",
        s.calibrationCertNo || s.calibCertNo || "-",
        s.memo || ""
      ];
    });

    const aligns = ["center", "center", "center", "left", "center", "center", "center", "center", "center", "center", "left"];
    const statusCols = [7];

    const wb = XLSX.utils.book_new();
    const colHeaderBgs = { 0: "475569", 1: "475569", 2: "475569", 3: "1E3A8A", 4: "475569", 5: "475569", 6: "475569" };
    const colTints = { 0: "F1F5F9", 4: "F1F5F9" };
    const ws = this.buildStyledSheet(
      "🎯 2026년 유속계 정기 정도검정 추진 현황 대장",
      `검정 대상 ${calibStations.length}개소 (총 ${totalCalibUnits}대 유속계) 시험·검정 및 교정 결과 | 기준일: ${today}`,
      headers,
      rows,
      {
        headerBg: "6B21A8",
        aligns,
        statusCols,
        colHeaderBgs,
        colTints,
        guideText: "📌 [양식 안내] 보라색 헤더(검정 진행상태·완료일자·성적서 번호·특이사항)를 수정 후 [섹션 3: 유속계 정도검정] 밀어넣기에 업로드하세요."
      }
    );

    XLSX.utils.book_append_sheet(wb, ws, "2026_유속계정도검정");
    const fileName = `2026년_유속계_정도검정현황_${todayFormatted}.xlsx`;
    XLSX.writeFile(wb, fileName);
    window.app.showToast(`[${fileName}] 엑셀 파일이 다운로드되었습니다.`, "success");
  }

  // E. 업무 및 현장점검 일정표 엑셀 (.xlsx)
  // E. 업무 및 현장점검 일정표 엑셀 (.xlsx)
  async exportSchedules() {
    let list = [];
    if (window.scheduleManager && window.scheduleManager.schedules && window.scheduleManager.schedules.length > 0) {
      list = window.scheduleManager.schedules;
    }
    if (list.length === 0 && window.apiClient) {
      try {
        const res = await window.apiClient.getSchedules();
        if (res && res.success) {
          list = res.schedules || res.data || [];
        }
      } catch (e) {
        list = [];
      }
    }

    if (!list || list.length === 0) {
      alert("내보낼 일정 데이터가 없습니다.");
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const todayFormatted = today.replace(/-/g, "");

    const headers = [
      "순번", "일정구분", "일정명(제목)", "관련 관측소", "시작일자", "종료일자",
      "담당자", "동행자/참석자", "진행상태", "상세내용 및 비고", "등록자"
    ];

    const schedTypeMap = {
      "inspection": "현장 점검·출장",
      "check": "현장 점검·출장",
      "maint": "유지관리 조치",
      "maintenance": "유지관리 조치",
      "calib": "유속계 검정",
      "calibration": "유속계 검정",
      "meeting": "회의 및 내부업무",
      "vacation": "휴가·연차",
      "emergency": "긴급 보수",
      "other": "기타"
    };

    const schedStatusMap = {
      "scheduled": "대기·예정",
      "pending": "대기·예정",
      "in_progress": "진행중",
      "ongoing": "진행중",
      "completed": "완료",
      "done": "완료",
      "cancelled": "취소"
    };

    const rows = list.map((sc, idx) => {
      const rawType = sc.schedule_type || sc.scheduleType || "";
      const rawStatus = sc.status || "scheduled";
      let stName = sc.station_name || sc.stationName || "";

      if (!stName) {
        let stIds = sc.stationIds || [];
        if (stIds.length === 0 && sc.station_id) {
          if (String(sc.station_id).startsWith("[")) {
            try { stIds = JSON.parse(sc.station_id); } catch(e) { stIds = [sc.station_id]; }
          } else {
            stIds = String(sc.station_id).split(",").map(id => parseInt(id.trim(), 10)).filter(id => !isNaN(id));
          }
        }
        if (stIds.length > 0) {
          stName = stIds.map(id => window.dataManager.getById(id)?.name).filter(Boolean).join(", ");
        }
      }

      return [
        idx + 1,
        schedTypeMap[rawType] || rawType || "-",
        sc.title || "-",
        stName || "-",
        sc.start_date || sc.startDate || "-",
        sc.end_date || sc.endDate || sc.start_date || sc.startDate || "-",
        sc.assignee || "-",
        sc.attendees || "-",
        schedStatusMap[rawStatus] || rawStatus || "-",
        sc.description || "-",
        sc.created_by || sc.createdBy || "-"
      ];
    });

    const aligns = ["center", "center", "left", "left", "center", "center", "center", "left", "center", "left", "left"];
    const statusCols = [1, 8];

    const wb = XLSX.utils.book_new();
    const ws = this.buildStyledSheet(
      "📅 한국수자원조사기술원 수자원인프라팀 업무 및 현장점검 일정 관리대장",
      `현장 출장, 정기점검, 긴급보수 및 팀 업무 일정 (총 ${list.length}건) | 기준일: ${today}`,
      headers,
      rows,
      { headerBg: "B45309", aligns, statusCols }
    );

    XLSX.utils.book_append_sheet(wb, ws, "업무점검일정");
    const fileName = `수자원인프라팀_업무점검일정표_${todayFormatted}.xlsx`;
    XLSX.writeFile(wb, fileName);
    window.app.showToast(`[${fileName}] 엑셀 파일이 다운로드되었습니다.`, "success");
  }

  // F. 관리자 작업 이력 및 보안 감사 로그 엑셀 (.xlsx)
  async exportLogs(onlyFiltered = false) {
    let list = [];
    if (onlyFiltered && window.logsManager?.logs && window.logsManager.logs.length > 0) {
      list = [...window.logsManager.logs];
      if (window.logsManager.filterUser !== "all") {
        list = list.filter(l => l.username === window.logsManager.filterUser);
      }
      if (window.logsManager.filterAction !== "all") {
        list = list.filter(l => l.action_type === window.logsManager.filterAction);
      }
    } else {
      if (window.apiClient) {
        try {
          const res = await window.apiClient.getLogs("all", "all", 500);
          if (res && res.success && res.data) {
            list = res.data;
          }
        } catch (e) {
          list = window.logsManager?.logs || [];
        }
      } else {
        list = window.logsManager?.logs || [];
      }
    }

    if (!list || list.length === 0) {
      alert("내보낼 작업 이력 및 감사 로그 데이터가 없습니다.");
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const todayFormatted = today.replace(/-/g, "");

    const headers = [
      "로그ID", "작업일시", "작업자 성명", "직책", "계정ID", "작업 유형", "대상 관측소(지점)", "상세 변경 내용 및 비고", "접속 IP"
    ];

    const rows = list.map((l, idx) => [
      l.id || (idx + 1),
      l.created_at ? l.created_at.replace("T", " ").slice(0, 19) : "-",
      l.name || "-",
      l.position || "팀원",
      l.username || "-",
      l.action_type || "-",
      l.target_name || "-",
      l.details || "-",
      l.ip_address || "-"
    ]);

    const aligns = ["center", "center", "center", "center", "center", "center", "left", "left", "center"];
    const statusCols = [5];

    const wb = XLSX.utils.book_new();
    const ws = this.buildStyledSheet(
      "🛡️ 한국수자원조사기술원 시스템 관리자 작업 이력 및 감사 로그",
      `${onlyFiltered ? `[필터 적용 조회결과: ${list.length}건]` : `[전체 감사 기록: ${list.length}건]`} | 기준일: ${today}`,
      headers,
      rows,
      { headerBg: "334155", aligns, statusCols }
    );

    XLSX.utils.book_append_sheet(wb, ws, "시스템_작업감사로그");
    const fileName = `시스템_작업이력_감사로그_${todayFormatted}.xlsx`;
    XLSX.writeFile(wb, fileName);
    window.app.showToast(`[${fileName}] 작업 이력 엑셀 파일이 다운로드되었습니다.`, "success");
  }

  // =========================================================================
  // 4. FULL SYSTEM SNAPSHOT JSON BACKUP & RESTORE
  // =========================================================================
  async exportBackupJSON() {
    try {
      const stations = window.dataManager.getAll();
      let maintenanceHistory = [];
      let schedules = [];
      let notifyConfig = null;

      try {
        const hRes = await window.apiClient.getMaintenanceHistory();
        if (hRes.success) maintenanceHistory = hRes.data;
      } catch (e) {}

      try {
        const sRes = await window.apiClient.getSchedules();
        if (sRes.success) schedules = sRes.data;
      } catch (e) {}

      try {
        const nRes = await window.apiClient.getNotificationConfig();
        if (nRes.success) notifyConfig = nRes.data;
      } catch (e) {}

      const backupSnapshot = {
        system: "K-Hydro Flow Station Management System",
        version: "2.2",
        exportedAt: new Date().toISOString(),
        exportedBy: window.apiClient?.user?.name || "관리자",
        counts: {
          stations: stations.length,
          maintenanceHistory: maintenanceHistory.length,
          schedules: schedules.length
        },
        data: {
          stations,
          maintenanceHistory,
          schedules,
          notifyConfig
        }
      };

      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(backupSnapshot, null, 2));
      const dlAnchorElem = document.createElement("a");
      const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
      dlAnchorElem.setAttribute("href", dataStr);
      dlAnchorElem.setAttribute("download", `khydro_full_system_snapshot_${today}.json`);
      dlAnchorElem.click();
      window.app.showToast("전체 시스템 통합 JSON 스냅샷 백업이 생성되었습니다.", "success");
    } catch (err) {
      console.error("Backup JSON error:", err);
      alert("백업 파일 생성 중 오류가 발생했습니다: " + err.message);
    }
  }

  triggerJSONUpload() {
    if (window.apiClient && window.apiClient.user?.role !== "admin") {
      alert("JSON 백업 파일 복원은 최고 관리자(admin)만 가능합니다.");
      return;
    }
    const input = document.getElementById("json-file-input");
    if (input) input.click();
  }

  importBackupJSON(file) {
    if (window.apiClient && window.apiClient.user?.role !== "admin") {
      alert("JSON 데이터 복원은 최고 관리자(admin) 계정만 실행할 수 있습니다.");
      return;
    }

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const parsed = JSON.parse(e.target.result);
        
        // 1. Full Snapshot Schema Check
        if (parsed.data && Array.isArray(parsed.data.stations)) {
          const stCount = parsed.data.stations.length;
          const histCount = parsed.data.maintenanceHistory?.length || 0;
          const schedCount = parsed.data.schedules?.length || 0;

          const msg = `📦 [시스템 종합 스냅샷 복원]\n\n` +
                      `- 관측시설: ${stCount}개소\n` +
                      `- 유지관리 이력: ${histCount}건\n` +
                      `- 업무/점검 일정: ${schedCount}건\n` +
                      `- 백업 생성일: ${parsed.exportedAt || "알수없음"}\n\n` +
                      `해당 스냅샷으로 시스템 전체 데이터를 복원하시겠습니까?`;

          if (!confirm(msg)) return;

          // Restore stations
          window.dataManager.importAll(parsed.data.stations);
          if (window.apiClient) {
            await window.apiClient.batchUpdateStations(parsed.data.stations);
          }

          // Restore maintenance history (if any)
          if (Array.isArray(parsed.data.maintenanceHistory) && parsed.data.maintenanceHistory.length > 0 && window.apiClient) {
            await window.apiClient.batchImportMaintenanceHistory(parsed.data.maintenanceHistory);
          }

          window.app.refreshAll();
          window.app.showToast(`전체 시스템 데이터가 성공적으로 복원되었습니다. (시설: ${stCount}개소)`, "success");
        } 
        // 2. Legacy Stations Array Schema Check
        else if (Array.isArray(parsed) && parsed.length > 0) {
          if (confirm(`JSON 파일에서 ${parsed.length}개의 지점 데이터를 복원하시겠습니까?`)) {
            window.dataManager.importAll(parsed);
            if (window.apiClient) {
              await window.apiClient.batchUpdateStations(parsed);
            }
            window.app.refreshAll();
            window.app.showToast(`${parsed.length}개 지점이 복원되었습니다.`, "success");
          }
        } else {
          alert("올바르지 않은 JSON 백업 파일 형식입니다.");
        }
      } catch (err) {
        console.error("JSON restore error:", err);
        alert("JSON 파싱 및 복원 중 오류가 발생했습니다: " + err.message);
      }
    };
    reader.readAsText(file);
  }

  // =========================================================================
  // =========================================================================
  // 5. EXCEL UPLOAD & DATA PUSH ENGINE (Admin Only - Section-Aware)
  // =========================================================================
  triggerExcelUpload() {
    return this.triggerSectionUpload("auto");
  }

  triggerSectionUpload(sectionType = "auto") {
    if (window.apiClient && window.apiClient.user?.role !== "admin") {
      alert("엑셀 파일 업로드 및 데이터 일괄 밀어넣기(반영)는 최고 관리자(admin)만 가능합니다.");
      return;
    }

    // Delegate specialized sections that have their own dedicated preview/modal pipelines
    if (sectionType === "station_assignments") {
      const assignInput = document.getElementById("st-assign-excel-file-input");
      if (assignInput) {
        assignInput.value = "";
        assignInput.click();
        return;
      }
    }

    if (sectionType === "equipment") {
      // Switch to Equipment -> Bulk Upload tab or directly trigger its file input + jump to preview
      if (window.app && window.equipmentManager) {
        window.app.switchTab("equipment");
        window.equipmentManager.switchTab("bulkupload");
        setTimeout(() => {
          const eqInput = document.getElementById("eq-bulk-file-input");
          if (eqInput) {
            eqInput.value = "";
            eqInput.click();
          }
        }, 150);
        return;
      }
    }

    this.pendingUploadSection = sectionType || "auto";
    const input = document.getElementById("excel-file-input");
    if (input) {
      input.value = ""; // reset file input
      input.click();
    }
  }

  // Smart Parser: Extracts structured row objects by detecting actual header row (ignoring title/guide banners)
  parseSheetToObjects(worksheet) {
    const rawAoa = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: "" });
    if (!rawAoa || rawAoa.length === 0) return [];

    let headerRowIdx = -1;
    for (let r = 0; r < Math.min(12, rawAoa.length); r++) {
      const row = rawAoa[r];
      if (Array.isArray(row)) {
        const nonEmptyCount = row.filter(c => String(c || "").trim() !== "").length;
        if (nonEmptyCount < 3) continue; // Skip merged 1-cell title/subtitle/guide banner rows
        const rowStr = row.map(c => String(c || "")).join(" ");
        if (
          rowStr.includes("연번") ||
          rowStr.includes("관할권역") ||
          rowStr.includes("관할명") ||
          rowStr.includes("하천명") ||
          rowStr.includes("관측소명") ||
          rowStr.includes("지점명") ||
          rowStr.includes("과업건수") ||
          rowStr.includes("자동복구누전차단기") ||
          rowStr.includes("문제발생") ||
          rowStr.includes("조치구분") ||
          rowStr.includes("검정 진행상태") ||
          rowStr.includes("검정대상") ||
          rowStr.includes("장비ID") ||
          rowStr.includes("이력ID") ||
          rowStr.includes("최초발생일") ||
          rowStr.includes("표준 오류명") ||
          rowStr.includes("HydroMonitor")
        ) {
          headerRowIdx = r;
          break;
        }
      }
    }

    if (headerRowIdx === -1) {
      return XLSX.utils.sheet_to_json(worksheet);
    }

    const headers = rawAoa[headerRowIdx].map(h => String(h || "").trim());
    const objects = [];

    for (let r = headerRowIdx + 1; r < rawAoa.length; r++) {
      const row = rawAoa[r];
      if (!row || row.length === 0 || row.every(c => c === "" || c === null || c === undefined)) continue;
      
      const obj = {};
      let hasVal = false;
      headers.forEach((h, colIdx) => {
        if (h) {
          const val = row[colIdx] !== undefined ? row[colIdx] : "";
          obj[h] = val;
          if (val !== "" && val !== null && val !== undefined) hasVal = true;
        }
      });
      if (hasVal) objects.push(obj);
    }

    return objects;
  }

  // Parse DMS coordinate string to decimal
  parseDMSCoords(dmsStr) {
    if (!dmsStr) return null;
    const parts = String(dmsStr).split("-").map(p => parseFloat(p.trim()));
    if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
      return Number((parts[0] + parts[1] / 60 + parts[2] / 3600).toFixed(6));
    }
    return null;
  }

  // Main Excel Import Controller (Supports Strict Section Mode & Multi-Sheet Master Pack)
  importExcel(file, explicitSection = null) {
    if (window.apiClient && window.apiClient.user?.role !== "admin") {
      alert("데이터 업로드 및 갱신은 최고 관리자(admin) 계정만 실행할 수 있습니다.");
      return;
    }

    const targetSection = explicitSection || this.pendingUploadSection || "auto";
    this.pendingUploadSection = "auto"; // reset for next upload

    const sectionLabels = {
      auto: "통합 자동 판별 (마스터팩/개별양식)",
      stations: "섹션 1 · 관측시설 기본정보 (223개소)",
      maintenance_tasks: "섹션 3 · 2026 유지관리 18개 과업 현황표",
      calibration: "섹션 3 · 2026 유속계 정도검정 대장",
      maintenance_history: "섹션 4 · 유지관리 누적 조치이력 대장",
      monitoring_logs: "섹션 4 · 모니터링 조치·오류관리대장"
    };

    const allow = (sec) => targetSection === "auto" || targetSection === sec;

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: "array" });

        const currentStations = window.dataManager.getAll();
        const stationMapByCode = new Map();
        const stationMapByName = new Map();
        const stationMapBySeq = new Map();
        const stationMapById = new Map();
        const touchedStationIds = new Set();

        currentStations.forEach(st => {
          const c = String(st.code || "").trim();
          if (c && c !== "-") stationMapByCode.set(c, st);
          if (st.name) stationMapByName.set(String(st.name).trim(), st);
          if (st.seq) stationMapBySeq.set(Number(st.seq), st);
          stationMapById.set(Number(st.id), st);
        });

        const pickVal = (row, keys) => {
          for (const k of keys) {
            if (Object.prototype.hasOwnProperty.call(row, k) && row[k] !== undefined) {
              return row[k];
            }
          }
          return undefined;
        };

        const isChecked = (val) => {
          const s = String(val ?? "").trim();
          return ["○", "O", "o", "1", "Y", "y", "true", "TRUE", "운영", "정상운영", "운영중", "이중화", "무선", "설치", "설치완료", "대상", "대상지점", "지정", "해당"].includes(s);
        };

        const normCount = (val) => {
          const s = String(val ?? "").trim();
          return (s === "" || s === "-" || s === "0") ? "" : s;
        };

        let updatedStationsCount = 0;
        let updatedTasksCount = 0;
        let updatedCalibCount = 0;
        let newHistoryRecords = [];
        let monitoringLogRecords = [];

        // Task Column mapping for 18 maintenance items
        const taskColumnMap = {
          "자동복구누전차단기": "circuitBreaker",
          "배터리교체": "battery",
          "태양광판넬": "solarPanel",
          "소화기(RNS)": "extinguisherRns",
          "소화기(기술원)": "extinguisherKihs",
          "DP컨버터": "dpConverter",
          "Win11업그레이드": "osUpgrade",
          "로거(Logger)": "logger",
          "로거": "logger",
          "샌더(Sender)": "sender",
          "샌더": "sender",
          "리모트뷰박스": "rvBox",
          "RV박스": "rvBox",
          "유속계이중화": "dualGaugeSync",
          "수위계점검": "waterLevel",
          "풍향풍속계": "anemometer",
          "시설현황판": "statusBoard",
          "점용표지(낙동)": "signNakdong",
          "점용표지(영산)": "signYeongsan",
          "CCTV유선": "cctvWired",
          "CCTV신규": "cctvNew",
          "NVR설치": "nvr"
        };

        const today = new Date().toISOString().slice(0, 10);

        // Iterate through all sheets in the uploaded workbook
        for (const sheetName of workbook.SheetNames) {
          const ws = workbook.Sheets[sheetName];
          const rows = this.parseSheetToObjects(ws);
          if (!rows || rows.length === 0) continue;

          const sampleKeys = Object.keys(rows[0] || {}).join(" ");

          // 1. Station Master Specs
          if (
            allow("stations") &&
            (sampleKeys.includes("위치") || sampleKeys.includes("유속계 형식") || sampleKeys.includes("형식(유속계)") || sampleKeys.includes("국사형태")) &&
            !sampleKeys.includes("검정 진행상태") &&
            !sampleKeys.includes("자동복구누전차단기")
          ) {
            const maxExistingId = currentStations.reduce((m, s) => Math.max(m, Number(s.id) || 0), 0);
            let nextNewId = maxExistingId + 1;

            rows.forEach((r, idx) => {
              const codeRaw = pickVal(r, ["지점코드"]);
              const code = String(codeRaw ?? "").trim();
              const nameRaw = pickVal(r, ["관측소명(지점명)", "지점명(관측소)", "지점명", "관측소명"]);
              const name = String(nameRaw ?? "").trim();
              const seqParsed = parseInt(pickVal(r, ["연번", "순번"]), 10);
              const seq = !isNaN(seqParsed) ? seqParsed : (idx + 1);

              // Skip empty summary/footer rows that lack station identity
              if (!name && (!code || code === "-") && isNaN(seqParsed)) return;

              let targetStation =
                (code && code !== "-" ? stationMapByCode.get(code) : null) ||
                (!isNaN(seqParsed) ? stationMapBySeq.get(seqParsed) : null) ||
                (name ? stationMapByName.get(name) : null) ||
                (!isNaN(seqParsed) ? stationMapById.get(seqParsed) : null);

              if (!targetStation) {
                const newId = (!isNaN(seqParsed) && !stationMapById.has(seqParsed)) ? seqParsed : nextNewId++;
                targetStation = {
                  id: newId,
                  seq: seq,
                  maintenance: { completedTasks: {}, tasks: {} }
                };
                currentStations.push(targetStation);
                if (code && code !== "-") stationMapByCode.set(code, targetStation);
                if (name) stationMapByName.set(name, targetStation);
                stationMapBySeq.set(seq, targetStation);
                stationMapById.set(newId, targetStation);
              }

              if (!targetStation.maintenance || typeof targetStation.maintenance !== "object") {
                targetStation.maintenance = { completedTasks: {}, tasks: {} };
              }

              if (!isNaN(seqParsed)) targetStation.seq = seqParsed;

              const regionVal = pickVal(r, ["관할권역", "관할명", "권역"]);
              if (regionVal !== undefined && String(regionVal).trim() !== "") {
                targetStation.region = String(regionVal).trim();
              }

              const riverVal = pickVal(r, ["하천명"]);
              if (riverVal !== undefined && String(riverVal).trim() !== "") {
                targetStation.river = String(riverVal).trim();
              }

              if (name) targetStation.name = name;
              if (code) targetStation.code = code;

              const addrVal = pickVal(r, ["위치(주소)", "위치", "주소"]);
              if (addrVal !== undefined && String(addrVal).trim() !== "") {
                targetStation.address = String(addrVal).trim();
              }

              const instYearVal = pickVal(r, ["설치년도"]);
              if (instYearVal !== undefined && String(instYearVal).trim() !== "") {
                targetStation.installYear = String(instYearVal).trim();
              }

              const obsYearVal = pickVal(r, ["관측개시년도"]);
              if (obsYearVal !== undefined) {
                targetStation.obsStartYear = String(obsYearVal).trim() || "-";
              }

              const opVal = pickVal(r, ["2026년 운영여부", "2026년 운영"]);
              if (opVal !== undefined) {
                targetStation.isOperating2026 = isChecked(opVal);
              }

              const dirVal = pickVal(r, ["설치방향"]);
              if (dirVal !== undefined) {
                const cleanDir = String(dirVal).trim();
                targetStation.installDirection = cleanDir === "-" ? "" : cleanDir;
                targetStation.maintenance.installDirection = targetStation.installDirection;
              }

              const mountVal = pickVal(r, ["설치방식"]);
              if (mountVal !== undefined) {
                targetStation.mountType = String(mountVal).trim() || "-";
                targetStation.maintenance.mountType = targetStation.mountType;
              }

              const shelterVal = pickVal(r, ["국사형태"]);
              if (shelterVal !== undefined) {
                targetStation.shelterType = String(shelterVal).trim() || "-";
                targetStation.maintenance.shelterType = targetStation.shelterType;
              }

              const floodVal = pickVal(r, ["홍수특보"]);
              if (floodVal !== undefined) targetStation.floodAlert = isChecked(floodVal);

              const droughtVal = pickVal(r, ["갈수예보"]);
              if (droughtVal !== undefined) targetStation.droughtAlert = isChecked(droughtVal);

              const drainVal = pickVal(r, ["배수영향", "배수"]);
              if (drainVal !== undefined) {
                targetStation.drainage = isChecked(drainVal);
                targetStation.maintenance.drainage = targetStation.drainage;
              }

              const tideVal = pickVal(r, ["조위영향", "조위"]);
              if (tideVal !== undefined) {
                targetStation.tide = isChecked(tideVal);
                targetStation.maintenance.tide = targetStation.tide;
              }

              const pollVal = pickVal(r, ["오염총량"]);
              if (pollVal !== undefined) targetStation.pollutionTotal = isChecked(pollVal);

              // Velocity Gauge Type & Dual Gauge Status
              const gaugeRaw = pickVal(r, ["유속계 형식", "형식(유속계)"]);
              const gaugeType = gaugeRaw !== undefined && String(gaugeRaw).trim() !== ""
                ? String(gaugeRaw).trim()
                : String(targetStation.gaugeType || "").trim();

              const dualRaw = pickVal(r, ["이중화 지점", "이중화여부"]);
              let isDual = false;
              if (dualRaw !== undefined) {
                const dualStr = String(dualRaw).trim();
                if (isChecked(dualStr)) {
                  isDual = true;
                } else if (dualStr === "단독" || dualStr === "미해당") {
                  isDual = false;
                } else {
                  isDual = (gaugeType.includes("EWSV") && gaugeType.includes("ADVM")) || gaugeType.includes(",");
                }
              } else {
                isDual = (gaugeType.includes("EWSV") && gaugeType.includes("ADVM")) || gaugeType.includes(",") || !!targetStation.isDualGauge;
              }

              targetStation.gaugeType = gaugeType;
              targetStation.isDualGauge = isDual;
              targetStation.gaugeCategory = isDual ? "DUAL" : (gaugeType.includes("EWSV") ? "EWSV" : "ADVM");

              // ADVM / EWSV Counts
              const advmRaw = pickVal(r, ["ADVM 수량(대)", "ADVM (대)"]);
              if (advmRaw !== undefined) {
                targetStation.advmCount = normCount(advmRaw);
              }
              const ewsvRaw = pickVal(r, ["EWSV 수량(대)", "EWSV (대)"]);
              if (ewsvRaw !== undefined) {
                targetStation.ewsvCount = normCount(ewsvRaw);
              }

              // EWSV Wireless Station Flag
              const wirelessRaw = pickVal(r, ["EWSV 무선지점", "무선지점"]);
              if (wirelessRaw !== undefined) {
                targetStation.ewsvWireless = isChecked(wirelessRaw);
                targetStation.maintenance.ewsvWireless = targetStation.ewsvWireless;
              }

              // 2026 Calibration Target & Count
              const calibRaw = pickVal(r, ["26년 검정대상", "26년 유속계 검정지점"]);
              if (calibRaw !== undefined) {
                targetStation.calib2026 = isChecked(calibRaw);
              }
              const calibCountRaw = pickVal(r, ["26년 검정수량(대)", "26년 검정대상 유속계(대)"]);
              if (calibCountRaw !== undefined) {
                targetStation.calibCount2026 = normCount(calibCountRaw);
              }

              // Solar Power Installation
              const solarRaw = pickVal(r, ["태양광 설치 지점", "태양광 설치"]);
              if (solarRaw !== undefined) {
                targetStation.solarInstall = isChecked(solarRaw);
              }

              // Water Level Reference & Sensor Type
              const refWlRaw = pickVal(r, ["기준수위", "기준수위(m)"]);
              if (refWlRaw !== undefined) {
                const s = String(refWlRaw).trim();
                targetStation.refWaterLevel = s === "-" ? "" : s;
              }
              const wlTypeRaw = pickVal(r, ["수위계 방식"]);
              if (wlTypeRaw !== undefined) {
                targetStation.waterLevelType = String(wlTypeRaw).trim() || "-";
              }

              // RV Box Status & Logger/Sender Agents
              const rvRaw = pickVal(r, ["RV박스 상태"]);
              const loggerRaw = pickVal(r, ["로거PC 에이전트"]);
              const senderRaw = pickVal(r, ["샌더PC 에이전트"]);
              if (rvRaw !== undefined) {
                const rvStr = String(rvRaw).trim();
                targetStation.rvBoxStatus = rvStr || undefined;
                targetStation.rvBoxInstalled = (rvStr.includes("설치완료") || rvStr === "○" || rvStr === "O")
                  ? true
                  : (rvStr.includes("미설치") ? false : null);
              }
              if (loggerRaw !== undefined || senderRaw !== undefined) {
                const nextAgents = [];
                const lStr = String(loggerRaw ?? "").trim();
                const sStr = String(senderRaw ?? "").trim();
                if (lStr && lStr !== "-") nextAgents.push(lStr);
                if (sStr && sStr !== "-") nextAgents.push(sStr);
                targetStation.rvBoxAgents = nextAgents;
              }

              // Memo
              const memoRaw = pickVal(r, ["특이사항 및 비고", "비고"]);
              if (memoRaw !== undefined) {
                const mStr = String(memoRaw).trim();
                targetStation.memo = mStr === "-" ? "" : mStr;
              }

              // Coordinates (Supports both DMS and Decimal Lat/Lon edits)
              const prevLonDMS = targetStation.coords?.lonDMS || "";
              const prevLatDMS = targetStation.coords?.latDMS || "";
              const lonDMSRaw = pickVal(r, ["경도(DMS)", "경도"]);
              const latDMSRaw = pickVal(r, ["위도(DMS)", "위도"]);
              const lonDecRaw = pickVal(r, ["경도(십진수)"]);
              const latDecRaw = pickVal(r, ["위도(십진수)"]);

              const lonDMS = lonDMSRaw !== undefined && String(lonDMSRaw).trim() !== ""
                ? String(lonDMSRaw).trim()
                : prevLonDMS;
              const latDMS = latDMSRaw !== undefined && String(latDMSRaw).trim() !== ""
                ? String(latDMSRaw).trim()
                : prevLatDMS;

              let lon = targetStation.coords?.lon ?? null;
              let lat = targetStation.coords?.lat ?? null;

              if (lonDMS && lonDMS !== prevLonDMS) {
                lon = this.parseDMSCoords(lonDMS) ?? lon;
              } else if (lonDecRaw !== undefined && String(lonDecRaw).trim() !== "" && !isNaN(parseFloat(lonDecRaw))) {
                lon = parseFloat(lonDecRaw);
              } else if (!lon && lonDMS) {
                lon = this.parseDMSCoords(lonDMS);
              }

              if (latDMS && latDMS !== prevLatDMS) {
                lat = this.parseDMSCoords(latDMS) ?? lat;
              } else if (latDecRaw !== undefined && String(latDecRaw).trim() !== "" && !isNaN(parseFloat(latDecRaw))) {
                lat = parseFloat(latDecRaw);
              } else if (!lat && latDMS) {
                lat = this.parseDMSCoords(latDMS);
              }

              targetStation.coords = { lonDMS, latDMS, lon, lat };

              touchedStationIds.add(targetStation.id);
              updatedStationsCount++;
            });
          }

          // 2. Check if Sheet represents Annual Maintenance Tasks Checklist (Dynamic Year-Aware!)
          else if (allow("maintenance_tasks") && (sampleKeys.includes("과업건수") || sampleKeys.includes("자동복구") || sampleKeys.includes("Win11업그레이드") || sampleKeys.includes("추진율(%)"))) {
            // Detect year from sheet name (e.g. "2027_유지관리과업총괄") or fallback to currently selected year
            const yrMatch = String(sheetName || "").match(/(20\d{2})/);
            const targetYr = yrMatch ? parseInt(yrMatch[1], 10) : Number(window.maintenanceManager?.selectedYear || 2026);
            const yrKey = String(targetYr);

            // Build dynamic column map from that year's taskDefinitions + legacy aliases
            const dynamicTaskColMap = {
              "자동복구누전차단기": "breaker",
              "자동복구 누전차단기": "breaker",
              "배터리교체": "battery",
              "노후 배터리 교체": "battery",
              "태양광판넬": "solar",
              "태양광 설비 정비": "solar",
              "소화기(RNS)": "extinguisherRNS",
              "소화기 비치 (용역사)": "extinguisherRNS",
              "소화기(기술원)": "extinguisherKIHS",
              "소화기 비치 (기술원)": "extinguisherKIHS",
              "DP컨버터": "dpConverter",
              "DP컨버터 교체/설치": "dpConverter",
              "Win11업그레이드": "osUpgrade",
              "OS 업그레이드": "osUpgrade",
              "로거(Logger)": "logger",
              "Logger(로거) 교체": "logger",
              "샌더(Sender)": "sender",
              "Sender(센더) 교체": "sender",
              "리모트뷰박스": "rvBox",
              "RV박스 정비/교체": "rvBox",
              "유속계이중화": "dualGaugeUpdate",
              "유속계(2대) 현행화": "dualGaugeUpdate",
              "수위계점검": "waterLevelGauge",
              "수위계 신설/정비": "waterLevelGauge",
              "풍향풍속계": "anemometer",
              "풍향풍속계 설치": "anemometer",
              "시설현황판": "infoBoard",
              "관측소 현황판 설치": "infoBoard",
              "점용표지(낙동)": "signNakdong",
              "점용표지판 (낙동강)": "signNakdong",
              "점용표지(영산)": "signYeongsan",
              "점용표지판 (영산강)": "signYeongsan",
              "CCTV유선": "cctvWired",
              "CCTV 유선 연결": "cctvWired",
              "CCTV신규": "cctvNew",
              "CCTV 신규 설치": "cctvNew",
              "NVR설치": "nvr",
              "NVR(녹화기) 설치": "nvr"
            };
            const yrCfg = window.maintenanceManager?.getYearConfig ? window.maintenanceManager.getYearConfig(targetYr) : null;
            if (yrCfg && Array.isArray(yrCfg.taskDefinitions)) {
              yrCfg.taskDefinitions.forEach(td => {
                if (td.name && td.key) dynamicTaskColMap[td.name] = td.key;
              });
            }

            rows.forEach((r, idx) => {
              const code = String(r["지점코드"] || "").trim();
              const name = String(r["관측소명"] || r["지점명"] || "").trim();
              const seqParsed = parseInt(r["연번"] || r["순번"], 10);

              const st =
                (code && code !== "-" ? stationMapByCode.get(code) : null) ||
                (!isNaN(seqParsed) ? stationMapBySeq.get(seqParsed) : null) ||
                stationMapByName.get(name) ||
                stationMapById.get(seqParsed || (idx + 1));
              if (!st) return;

              if (!st.maintenance) st.maintenance = {};
              if (!st.maintenance.yearly) st.maintenance.yearly = {};
              if (!st.maintenance.yearly[yrKey]) {
                st.maintenance.yearly[yrKey] = yrKey === "2026"
                  ? { tasks: { ...(st.maintenance.tasks || {}) }, completedTasks: { ...(st.maintenance.completedTasks || {}) }, customTasks: [...(st.maintenance.customTasks || [])] }
                  : { tasks: {}, completedTasks: {}, customTasks: [] };
              }
              const targetBucket = st.maintenance.yearly[yrKey];

              Object.keys(dynamicTaskColMap).forEach(colName => {
                if (r[colName] !== undefined) {
                  const taskKey = dynamicTaskColMap[colName];
                  const val = String(r[colName]).trim();

                  if (val === "완료" || val === "○" || val === "O" || val === "Y" || val === "y") {
                    targetBucket.tasks[taskKey] = true;
                    targetBucket.completedTasks[taskKey] = {
                      completed: true,
                      completedDate: today,
                      user: "관리자 (엑셀반영)"
                    };
                  } else if (val === "대기" || val === "대기중" || val === "미완료" || val === "진행중") {
                    targetBucket.tasks[taskKey] = true;
                    delete targetBucket.completedTasks[taskKey];
                  } else if (val === "-" || val === "미대상" || val === "") {
                    targetBucket.tasks[taskKey] = false;
                    delete targetBucket.completedTasks[taskKey];
                  }
                }
              });

              // Mirror back to legacy top-level fields if 2026
              if (yrKey === "2026") {
                st.maintenance.tasks = { ...targetBucket.tasks };
                st.maintenance.completedTasks = { ...targetBucket.completedTasks };
              }

              st.maintenance.hasMaintData = true;
              touchedStationIds.add(st.id);
              updatedTasksCount++;
            });
          }

          // 3. Check if Sheet represents Flowmeter Calibration
          else if (allow("calibration") && (sampleKeys.includes("검정 진행상태") || sampleKeys.includes("검정 성적서 번호") || sampleKeys.includes("검정완료일자"))) {
            rows.forEach((r, idx) => {
              const code = String(r["지점코드"] || "").trim();
              const name = String(r["관측소명"] || r["지점명"] || "").trim();
              const seqParsed = parseInt(r["순번"] || r["연번"], 10);

              const st =
                (code && code !== "-" ? stationMapByCode.get(code) : null) ||
                stationMapByName.get(name) ||
                (!isNaN(seqParsed) ? stationMapBySeq.get(seqParsed) : null) ||
                stationMapById.get(seqParsed || (idx + 1));
              if (!st) return;

              const statusStr = String(r["검정 진행상태"] || r["검정상태"] || "").trim();
              if (statusStr) {
                const normStatus = statusStr.includes("완료")
                  ? "completed"
                  : ((statusStr.includes("시험") || statusStr.includes("검정중") || statusStr.includes("진행")) ? "ongoing" : "pending");
                st.calibrationStatus = normStatus;
                st.calibStatus = normStatus;
              }

              if (r["검정완료일자"] !== undefined) {
                const dVal = String(r["검정완료일자"] || "").trim();
                st.calibrationDate = dVal === "-" ? "" : dVal;
                st.calibDate = st.calibrationDate;
              }
              if (r["검정 성적서 번호"] !== undefined || r["성적서번호"] !== undefined) {
                const cVal = String(r["검정 성적서 번호"] !== undefined ? r["검정 성적서 번호"] : r["성적서번호"]).trim();
                st.calibrationCertNo = cVal === "-" ? "" : cVal;
                st.calibCertNo = st.calibrationCertNo;
              }

              touchedStationIds.add(st.id);
              updatedCalibCount++;
            });
          }

          // 4. Check if Sheet represents Maintenance Action History Logs
          else if (allow("maintenance_history") && (sampleKeys.includes("조치구분") || sampleKeys.includes("문제발생(인지)일") || sampleKeys.includes("조치 내용 및 결과") || sampleKeys.includes("소요비용"))) {
            rows.forEach(r => {
              const stName = String(r["관측소명"] || r["관측소명(지점명)"] || r["지점명"] || "").trim();
              if (!stName) return;
              const st = stationMapByName.get(stName) || (stName ? currentStations.find(s => s.name && s.name.includes(stName)) : null);
              const stId = st ? st.id : (parseInt(r["지점코드"] || 0, 10) || 1);

              const costRaw = String(r["소요비용(원)"] || r["소요비용"] || "0").replace(/[^\d]/g, "");
              const cost = parseInt(costRaw, 10) || 0;
              const recId = parseInt(r["이력ID(수정불가)"] || r["이력ID"] || r["ID"] || "", 10);

              const record = {
                id: !isNaN(recId) && recId > 0 ? recId : undefined,
                station_id: stId,
                station_name: stName || (st ? st.name : "미지정"),
                issue_date: String(r["문제발생(인지)일"] || r["문제발생일"] || r["등록일"] || today).trim(),
                action_date: String(r["조치완료(작업)일"] || r["조치일"] || r["작업일자"] || today).trim(),
                action_type: String(r["조치구분"] || r["조치유형"] || "정기점검").trim(),
                category: String(r["과업분류"] || r["분류"] || "전원·안전").trim(),
                cause_category: String(r["원인분류"] || "").trim(),
                target_equipment: String(r["대상장비 및 부품"] || r["대상장비"] || "-").trim(),
                action_method: String(r["세부조치방식"] || "").trim(),
                description: String(r["조치 내용 및 결과"] || r["조치내용"] || "-").trim(),
                actor_type: String(r["수행주체"] || "기술원(자체)").trim(),
                worker_name: String(r["작업자/담당자"] || r["작업자"] || "-").trim(),
                result_status: String(r["조치상태"] || "완료").trim(),
                cost: cost,
                memo: String(r["특이사항 및 비고"] || r["비고"] || "").trim(),
                created_by: `관리자 (엑셀일괄반영)`
              };

              newHistoryRecords.push(record);
            });
          }

          // 5. Check if Sheet represents Monitoring Error & Action Ledger
          else if (allow("monitoring_logs") && (sampleKeys.includes("최초발생일") || sampleKeys.includes("HydroMonitor 규칙코드") || sampleKeys.includes("표준 오류명"))) {
            rows.forEach(r => {
              const stName = String(r["관측소명"] || r["지점명"] || "").trim();
              const stCode = String(r["관측소코드"] || r["지점코드"] || "").trim();
              if (!stName && !stCode) return;

              const st = (stCode && stCode !== "-" ? stationMapByCode.get(stCode) : null) || stationMapByName.get(stName);
              const recId = parseInt(r["이력ID(수정불가)"] || r["이력ID"] || r["ID"] || "", 10);
              const rawTeam = String(r["담당팀"] || "").replace(/[^0-9]/g, "").trim();

              monitoringLogRecords.push({
                id: !isNaN(recId) && recId > 0 ? recId : undefined,
                station_id: st ? st.id : null,
                station_code: stCode || (st ? st.code : ""),
                station_name: stName || (st ? st.name : ""),
                region: String(r["수계(권역)"] || r["권역"] || (st ? st.region : "한강")).trim(),
                install_method: String(r["측정방식"] || (st ? st.gaugeType : "EWSV")).trim(),
                assigned_team: rawTeam || "",
                assigned_manager: String(r["지점담당자"] || "").replace(/^-$/, "").trim(),
                first_occur_date: String(r["최초발생일"] || today).trim(),
                check_date: String(r["최근확인일"] || r["최초발생일"] || today).trim(),
                end_date: String(r["종료일"] || "").replace(/^-$/, "").trim(),
                error_status: String(r["진행상태"] || "조치요청").trim(),
                discoverer: String(r["발견자(모니터링)"] || "미기록").trim(),
                error_code: String(r["HydroMonitor 규칙코드"] || r["규칙코드"] || "EWSV-R01").trim(),
                error_name: String(r["표준 오류명"] || r["오류명"] || "자료 미수신").trim(),
                priority: String(r["우선순위"] || "높음").trim(),
                cause_basis: String(r["추정 원인"] || "-").trim(),
                action_actor_category: String(r["조치 배정 구분"] || "").trim(),
                actual_worker: String(r["실제 조치자(수기)"] || r["실제 조치자"] || "").trim(),
                action_request: String(r["조치 요청/수행 내용"] || "-").trim(),
                memo: String(r["상세 비고 (조치내용 및 경과)"] || r["비고"] || "").trim()
              });
            });
          }
        }

        // Summary Confirmation Modal
        const totalDetected = updatedStationsCount + updatedTasksCount + updatedCalibCount + newHistoryRecords.length + monitoringLogRecords.length;
        if (totalDetected === 0) {
          alert(
            `⚠️ [${sectionLabels[targetSection] || targetSection}] 양식 검증 실패!\n\n` +
            `업로드하신 파일(${file.name})에서 해당 섹션에 맞는 필수 열(헤더)을 찾지 못했습니다.\n` +
            `반드시 해당 섹션의 [양식·현황 다운로드]로 내려받은 엑셀 파일을 수정하여 업로드해 주세요.`
          );
          return;
        }

        const summaryMsg = [
          `📋 [엑셀 검증 완료 — ${sectionLabels[targetSection] || targetSection}]`,
          `파일명: ${file.name}`,
          "",
          updatedStationsCount > 0 ? `• 관측시설 기본정보: ${updatedStationsCount}개소 갱신` : null,
          updatedTasksCount > 0 ? `• 2026 유지관리 18개 과업: ${updatedTasksCount}개소 갱신` : null,
          updatedCalibCount > 0 ? `• 2026 유속계 정도검정: ${updatedCalibCount}개소 갱신` : null,
          newHistoryRecords.length > 0 ? `• 유지관리 누적 조치이력: ${newHistoryRecords.length}건 (ID 기준 수정 / 신규 추가 · 중복 자동제외)` : null,
          monitoringLogRecords.length > 0 ? `• 모니터링 조치·오류관리대장: ${monitoringLogRecords.length}건 (ID 기준 수정 / 신규 추가 · 중복 자동제외)` : null,
          "",
          "위 내용을 시스템 데이터베이스에 일괄 밀어넣기(반영)하시겠습니까?"
        ].filter(line => line !== null).join("\n");

        if (confirm(summaryMsg)) {
          const resultNotes = [];

          // 1. Save touched station updates to Local Cache & Server DB
          if (updatedStationsCount > 0 || updatedTasksCount > 0 || updatedCalibCount > 0) {
            window.dataManager.importAll(currentStations);
            const stationsToPush = touchedStationIds.size > 0
              ? currentStations.filter(s => touchedStationIds.has(s.id))
              : currentStations;

            if (window.apiClient && stationsToPush.length > 0) {
              const batchRes = await window.apiClient.batchUpdateStations(stationsToPush);
              if (!batchRes || !batchRes.success) {
                throw new Error(batchRes?.message || "서버 데이터베이스 일괄 저장에 실패했습니다.");
              }
              resultNotes.push(`관측시설/과업/검정 ${stationsToPush.length}개소`);
            }
          }

          // 2. Save maintenance history records if any
          if (newHistoryRecords.length > 0 && window.apiClient) {
            const mhRes = await window.apiClient.batchImportMaintenanceHistory(newHistoryRecords);
            if (!mhRes || !mhRes.success) {
              throw new Error(mhRes?.message || "유지관리 이력 일괄 반영 실패");
            }
            resultNotes.push(`유지관리이력(신규 ${mhRes.inserted || 0}/수정 ${mhRes.updated || 0}/중복제외 ${mhRes.skipped || 0})`);
          }

          // 3. Save monitoring error ledger records if any
          if (monitoringLogRecords.length > 0 && window.apiClient) {
            const monRes = await window.apiClient.batchUpsertMonitoringLogs(monitoringLogRecords);
            if (!monRes || !monRes.success) {
              throw new Error(monRes?.message || "모니터링 오류관리대장 일괄 반영 실패");
            }
            resultNotes.push(`모니터링대장(신규 ${monRes.inserted || 0}/수정 ${monRes.updated || 0}/중복제외 ${monRes.skipped || 0})`);
          }

          // 4. Reload canonical DB state & refresh UI
          await window.dataManager.init();
          window.app.refreshAll();
          if (window.maintenanceHistoryManager) {
            await window.maintenanceHistoryManager.fetchHistory();
          }
          if (window.errorLedgerManager) {
            await window.errorLedgerManager.loadLedger(true);
          }
          if (window.logsManager) {
            await window.logsManager.fetchLogs();
          }

          window.app.showToast(`✅ 엑셀 반영 완료: ${resultNotes.join(" · ")}`, "success");
        }
      } catch (err) {
        console.error("Excel import error:", err);
        alert("엑셀 파일 파싱 및 밀어넣기 중 오류가 발생했습니다: " + err.message);
      }
    };
    reader.readAsArrayBuffer(file);
  }
}

window.excelManager = new ExcelManager();
