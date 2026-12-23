/**
 * OccupancyManager (하천·도로 점용현황 관리 프론트엔드 컨트롤러)
 * - 만료·연장 집중관리, 전체 점용관리대장, 엑셀 일괄 업로드/다운로드
 * - 지점별 과거 점용이력 조회, 비고(특이사항) 확인, 연장/변경 처리(자동 이력화)
 * - 관측지점 제원 모달 내 점용현황 연동 및 대시보드 만료 도래 알림 위젯
 */
class OccupancyManager {
  constructor() {
    this.summary = null;
    this.permits = [];
    this.activeSubTab = "expiry"; // 'expiry' | 'ledger' | 'excel'
    this.expiryChart = null;
    this.selectedExpiryYear = "ALL";
    this.pendingImportData = null;

    // Filter states
    this.filters = {
      permitType: "ALL",
      region: "ALL",
      applicant: "ALL",
      expiryBucket: "ALL",
      renewalStatus: "ALL",
      occupancyKind: "ALL",
      includeTempInExpiry: false,
      hasRemarks: false,
      search: ""
    };

    // Sort state (default: 만료일 얼마 남지 않은 순 오름차순)
    this.sortField = "expiry"; // 'expiry' | 'upcoming' | 'station_name' | 'region' | 'permit_type' | 'permit_agency' | 'applicant_agency' | 'area_sqm' | 'historyCount' | 'seq_no'
    this.sortDir = "asc"; // 'asc' | 'desc'

    // Ledger station-grouped split-view state
    this.ledgerViewMode = "station"; // 'station' | 'table'
    this.selectedStationCode = null;
    this.selectedStationHistory = [];
    this.stationHistPermitFilter = "ALL";
    this.historySortDir = "desc"; // 'desc' (최신순) | 'asc' (과거순)
    this.historyFormContext = null;

    this.currentHistoryContext = null; // { stationCode, stationName, permitTypeFilter }
  }

  init() {
    this.refreshDashboardWidget();
  }

  async onTabActivated() {
    await this.loadData();
  }

  esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  async _api(path, options = {}) {
    const headers = window.apiClient ? window.apiClient.getHeaders() : { "Content-Type": "application/json" };
    const res = await fetch(`/api${path}`, {
      ...options,
      headers: { ...headers, ...(options.headers || {}) }
    });
    const data = await res.json();
    if (!res.ok || data.success === false) {
      throw new Error(data.error || data.message || `HTTP ${res.status}`);
    }
    return data;
  }

  async refreshDashboardWidget() {
    const widget = document.getElementById("dashboard-occupancy-alert");
    if (!widget) return;
    try {
      const data = await this._api("/occupancy/summary");
      this.summary = data;
      const k = data.kpi || {};
      const expired = k.expiredCount || 0;
      const u90 = k.urgent90Count || 0;
      const s180 = k.soon180Count || 0;
      const y365 = k.year365Count || 0;

      const setTxt = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
      };
      setTxt("dash-occ-expired", `${expired}건`);
      setTxt("dash-occ-u90", `${u90}건`);
      setTxt("dash-occ-s180", `${s180}건`);
      setTxt("dash-occ-y365", `${y365}건`);
      setTxt("dash-occ-total", `총 ${k.totalPermits || 0}건 (${k.totalStations || 0}개소)`);
      widget.style.display = "flex";
    } catch (e) {
      console.warn("[Occupancy] Dashboard widget load skipped:", e.message);
    }
  }

  jumpToExpiryBucket(bucket) {
    if (window.app) window.app.switchTab("occupancy");
    setTimeout(async () => {
      this.activeSubTab = "expiry";
      this.selectedExpiryYear = "ALL";
      this.filters.expiryBucket = bucket || "ALL";
      this.syncFilterInputs();
      this.switchSubTab("expiry");
    }, 80);
  }

  async loadData() {
    try {
      const [sumData, listData] = await Promise.all([
        this._api("/occupancy/summary"),
        this._api("/occupancy/permits?sort=expiry")
      ]);
      this.summary = sumData;
      this.permits = listData.permits || [];

      this.populateApplicantFilter();
      this.populateAgencyDatalist();
      this.renderKPIs();
      this.renderExpiryChart();
      this.renderSummaryTables();
      this.renderActiveList();
      this.refreshDashboardWidget();
    } catch (err) {
      console.error("[Occupancy] loadData error:", err);
      if (window.app?.showToast) window.app.showToast(`점용현황 조회 실패: ${err.message}`, "error");
    }
  }

  switchSubTab(subTab) {
    this.activeSubTab = subTab;
    document.querySelectorAll(".occ-subtab-btn").forEach((btn) => {
      const active = btn.dataset.subtab === subTab;
      btn.classList.toggle("active", active);
      btn.style.background = active ? "#1e40af" : "#ffffff";
      btn.style.color = active ? "#ffffff" : "#475569";
      btn.style.borderColor = active ? "#1e40af" : "#cbd5e1";
    });
    ["expiry", "ledger", "excel"].forEach((key) => {
      const panel = document.getElementById(`occ-panel-${key}`);
      if (panel) panel.style.display = key === subTab ? "block" : "none";
    });

    if (subTab === "expiry") {
      this.renderExpiryChart();
      this.renderActiveList();
    } else if (subTab === "ledger") {
      this.renderActiveList();
    }
  }

  populateAgencyDatalist() {
    const dl = document.getElementById("occ-hist-agency-list");
    if (!dl) return;
    const set = new Set();
    for (const p of this.permits || []) {
      const ag = String(p.permit_agency || "").trim();
      if (ag && ag !== "-") set.add(ag);
    }
    const sorted = Array.from(set).sort((a, b) => a.localeCompare(b, "ko"));
    dl.innerHTML = sorted.map((ag) => `<option value="${this.esc(ag)}"></option>`).join("");
  }

  _getHistoryFormPresets() {
    return {
      historyTypeGroups: [
        {
          label: "기본 · 신규 · 연장 · 변경",
          options: [
            "기본허가(허가증)",
            "기본허가(허가증(승계))",
            "기본허가(허가증(연장))",
            "기본허가(허가증(변경))",
            "기본허가(공문(승계수리/알림))",
            "기본허가(공문(허가알림/통보))",
            "기본허가(준공인가/확인)"
          ]
        },
        {
          label: "권리의무승계",
          options: [
            "권리의무승계(허가증(승계))",
            "권리의무승계(공문(승계수리/알림))",
            "권리의무승계(공문(협의/회신))"
          ]
        },
        {
          label: "과거 · 변경전 · 종료 · 협의",
          options: [
            "과거/변경전(허가증)",
            "과거/변경전(허가증(승계))",
            "과거/변경전(허가증(연장))",
            "과거/변경전(준공인가/확인)",
            "과거허가(대장)",
            "변경전번호(KIHS대장)",
            "변경/승격",
            "인수/협약",
            "협의/비대상",
            "일시점용 종료(공사완료)",
            "종료/철거"
          ]
        }
      ],
      holderOptions: [
        { value: "한국수자원조사기술원", label: "한국수자원조사기술원" },
        { value: "한강홍수통제소", label: "한강홍수통제소" },
        { value: "낙동강홍수통제소", label: "낙동강홍수통제소" },
        { value: "금강홍수통제소", label: "금강홍수통제소" },
        { value: "영산강홍수통제소", label: "영산강홍수통제소" },
        { value: "-", label: "미기재(-)" }
      ],
      contentPresets: [
        "자동유량측정시설 설치",
        "유량측정을 위한 계측장비 설치",
        "센서지지대 및 케이블 배관 설치",
        "자동유량측정시설 관리체계 일원화에 따른 승계",
        "협의(점용대상 아님)",
        "유량측정장비 보관용 컨테이너 설치",
        "원상복구 및 점용종료"
      ]
    };
  }

  _parseHistoryForForm(item, defaultPermitType = "하천점용") {
    const todayKst = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    const presets = this._getHistoryFormPresets();
    const allHtypes = presets.historyTypeGroups.flatMap((g) => g.options);

    const permitType = item?.permit_type === "도로점용"
      ? "도로점용"
      : (item?.permit_type === "하천점용" ? "하천점용" : (defaultPermitType === "도로점용" ? "도로점용" : "하천점용"));

    // Issue date
    let dateMode = "exact", dateExact = todayKst, dateText = "";
    if (item) {
      const rawDate = String(item.issue_date || item.base_year || "").trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
        dateMode = "exact"; dateExact = rawDate;
      } else if (!rawDate || rawDate === "-") {
        dateMode = "none"; dateExact = "";
      } else {
        dateMode = "text"; dateExact = ""; dateText = rawDate;
      }
    }

    // History type
    const rawHtype = String(item?.history_type || "").trim();
    let htypeSelect = "기본허가(허가증)", htypeCustom = "";
    if (item) {
      if (allHtypes.includes(rawHtype)) {
        htypeSelect = rawHtype;
      } else {
        htypeSelect = "__CUSTOM__";
        htypeCustom = rawHtype;
      }
    }

    // Branch
    const rawBranch = String(item?.permit_branch || "기본").trim() || "기본";
    const branchSelect = rawBranch === "기본" ? "기본" : "__CUSTOM__";
    const branchCustom = rawBranch === "기본" ? "" : rawBranch;

    // Holder
    const rawHolder = item ? (String(item.holder_name || "-").trim() || "-") : "한국수자원조사기술원";
    const hasHolder = presets.holderOptions.some((o) => o.value === rawHolder);
    const holderSelect = hasHolder ? rawHolder : "__CUSTOM__";
    const holderCustom = hasHolder ? "" : rawHolder;

    // Period
    let periodType = "RANGE", periodStart = todayKst, periodEnd = "", periodCustom = "";
    if (item) {
      const rawP = String(item.period_text || "").trim();
      const mRange = rawP.match(/^(\d{4}-\d{2}-\d{2})\s*~\s*(\d{4}-\d{2}-\d{2})$/);
      const mPerm = rawP.match(/^(\d{4}-\d{2}-\d{2})\s*~\s*영구$/);
      const mEnd = rawP.match(/^~\s*(\d{4}-\d{2}-\d{2})$/);
      if (!rawP || rawP === "-") {
        periodType = "NONE"; periodStart = ""; periodEnd = "";
      } else if (mRange) {
        periodType = "RANGE"; periodStart = mRange[1]; periodEnd = mRange[2];
      } else if (mPerm) {
        periodType = "PERMANENT"; periodStart = mPerm[1]; periodEnd = "";
      } else if (mEnd) {
        periodType = "END_ONLY"; periodStart = ""; periodEnd = mEnd[1];
      } else {
        periodType = "CUSTOM"; periodStart = ""; periodEnd = ""; periodCustom = rawP;
      }
    }

    // Area
    let areaUnit = "sqm", areaNum = "", areaTempNum = "", areaCustom = "";
    if (item) {
      const rawA = String(item.area_text || "").trim();
      const mDual = rawA.match(/^영구\s*([\d.,]+)\s*㎡\s*\/\s*일시\s*([\d.,]+)\s*㎡$/);
      const mSqm = rawA.match(/^(\d+(?:\.\d+)?)\s*㎡$/);
      const mLen = rawA.match(/^L\s*=?\s*(\d+(?:\.\d+)?)\s*m$/i);
      if (!rawA || rawA === "-") {
        areaUnit = "NONE";
      } else if (mDual) {
        areaUnit = "dual";
        areaNum = mDual[1].replace(/,/g, "");
        areaTempNum = mDual[2].replace(/,/g, "");
      } else if (mSqm) {
        areaUnit = "sqm"; areaNum = mSqm[1];
      } else if (mLen) {
        areaUnit = "m"; areaNum = mLen[1];
      } else {
        areaUnit = "CUSTOM"; areaCustom = rawA;
      }
    }

    const rawContent = String(item?.content || "").trim();
    const contentPreset = presets.contentPresets.includes(rawContent) ? rawContent : "";

    return {
      permitType,
      dateMode, dateExact, dateText,
      htypeSelect, htypeCustom,
      branchSelect, branchCustom,
      permitNo: item?.permit_no && item.permit_no !== "-" ? item.permit_no : "",
      permitAgency: item?.permit_agency && item.permit_agency !== "-" ? item.permit_agency : "",
      holderSelect, holderCustom,
      periodType, periodStart, periodEnd, periodCustom,
      areaUnit, areaNum, areaTempNum, areaCustom,
      contentPreset, content: rawContent,
      notePath: String(item?.note_path || "").trim()
    };
  }

  _buildStructuredHistoryFieldsHtml(prefix, item = null, defaultPermitType = "하천점용") {
    const v = this._parseHistoryForForm(item, defaultPermitType);
    const presets = this._getHistoryFormPresets();
    const lbl = (txt) => `<label style="display:block; font-size:0.75rem; font-weight:700; color:#334155; margin-bottom:4px;">${txt}</label>`;
    const ctrlStyle = "width:100%; min-height:38px; padding:7px 10px; font-size:0.85rem;";

    const htypeOptsHtml = presets.historyTypeGroups.map((g) => `
      <optgroup label="${this.esc(g.label)}">
        ${g.options.map((opt) => `<option value="${this.esc(opt)}" ${v.htypeSelect === opt ? "selected" : ""}>${this.esc(opt)}</option>`).join("")}
      </optgroup>
    `).join("") + `<option value="__CUSTOM__" ${v.htypeSelect === "__CUSTOM__" ? "selected" : ""}>직접입력...</option>`;

    const holderOptsHtml = presets.holderOptions.map((o) =>
      `<option value="${this.esc(o.value)}" ${v.holderSelect === o.value ? "selected" : ""}>${this.esc(o.label)}</option>`
    ).join("") + `<option value="__CUSTOM__" ${v.holderSelect === "__CUSTOM__" ? "selected" : ""}>직접입력...</option>`;

    const contentPresetOptsHtml = `<option value="">표준 허가내용 빠른 선택...</option>` +
      presets.contentPresets.map((c) => `<option value="${this.esc(c)}" ${v.contentPreset === c ? "selected" : ""}>${this.esc(c)}</option>`).join("");

    return `
      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap:12px 14px;">
        <div>
          ${lbl("점용 구분")}
          <select id="${prefix}-type" class="form-select" style="${ctrlStyle}">
            <option value="하천점용" ${v.permitType === "하천점용" ? "selected" : ""}>하천점용</option>
            <option value="도로점용" ${v.permitType === "도로점용" ? "selected" : ""}>도로점용</option>
          </select>
        </div>

        <div>
          ${lbl("이력 유형")}
          <select id="${prefix}-htype" class="form-select" style="${ctrlStyle}" onchange="window.occupancyManager.onHistFieldModeChange('${prefix}')">
            ${htypeOptsHtml}
          </select>
          <input type="text" id="${prefix}-htype-custom" class="form-input" value="${this.esc(v.htypeCustom)}" placeholder="이력유형 직접입력" style="${ctrlStyle} margin-top:6px; display:${v.htypeSelect === "__CUSTOM__" ? "block" : "none"};">
        </div>

        <div>
          ${lbl("허가 브랜치")}
          <select id="${prefix}-branch" class="form-select" style="${ctrlStyle}" onchange="window.occupancyManager.onHistFieldModeChange('${prefix}')">
            <option value="기본" ${v.branchSelect === "기본" ? "selected" : ""}>기본 (단일·주 허가)</option>
            <option value="__CUSTOM__" ${v.branchSelect === "__CUSTOM__" ? "selected" : ""}>개별/분리 브랜치 (직접입력)</option>
          </select>
          <input type="text" id="${prefix}-branch-custom" class="form-input" value="${this.esc(v.branchCustom)}" placeholder="예: 제2024-222호(변경)" style="${ctrlStyle} margin-top:6px; display:${v.branchSelect === "__CUSTOM__" ? "block" : "none"};">
        </div>

        <div>
          ${lbl("발급·기준일자")}
          <div style="display:flex; gap:6px; align-items:center;">
            <select id="${prefix}-date-mode" class="form-select" style="width:115px; flex-shrink:0; min-height:38px; padding:7px 8px; font-size:0.84rem;" onchange="window.occupancyManager.onHistFieldModeChange('${prefix}')">
              <option value="exact" ${v.dateMode === "exact" ? "selected" : ""}>일자 선택</option>
              <option value="text" ${v.dateMode === "text" ? "selected" : ""}>연·월 직접</option>
              <option value="none" ${v.dateMode === "none" ? "selected" : ""}>미상 (-)</option>
            </select>
            <input type="date" id="${prefix}-date" class="form-input" value="${this.esc(v.dateExact)}" style="flex:1; min-height:38px; padding:7px 10px; font-size:0.85rem; display:${v.dateMode === "exact" ? "block" : "none"};">
            <input type="text" id="${prefix}-date-text" class="form-input" value="${this.esc(v.dateText)}" placeholder="예: 2024 또는 2024-05" style="flex:1; min-height:38px; padding:7px 10px; font-size:0.85rem; display:${v.dateMode === "text" ? "block" : "none"};">
          </div>
        </div>

        <div>
          ${lbl("허가번호")}
          <input type="text" id="${prefix}-pno" class="form-input" value="${this.esc(v.permitNo)}" placeholder="예: 제2026-10호 (없으면 비움)" style="${ctrlStyle}">
        </div>

        <div>
          ${lbl("피허가자 (명의)")}
          <select id="${prefix}-holder" class="form-select" style="${ctrlStyle}" onchange="window.occupancyManager.onHistFieldModeChange('${prefix}')">
            ${holderOptsHtml}
          </select>
          <input type="text" id="${prefix}-holder-custom" class="form-input" value="${this.esc(v.holderCustom)}" placeholder="기관/명의 직접입력" style="${ctrlStyle} margin-top:6px; display:${v.holderSelect === "__CUSTOM__" ? "block" : "none"};">
        </div>

        <div style="grid-column: 1 / -1;">
          ${lbl("점용기간")}
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <select id="${prefix}-period-type" class="form-select" style="width:auto; min-width:190px; min-height:38px; padding:7px 10px; font-size:0.85rem;" onchange="window.occupancyManager.onHistFieldModeChange('${prefix}')">
              <option value="RANGE" ${v.periodType === "RANGE" ? "selected" : ""}>기간 지정 (시작 ~ 만료)</option>
              <option value="PERMANENT" ${v.periodType === "PERMANENT" ? "selected" : ""}>영구 점용 (시작 ~ 영구)</option>
              <option value="END_ONLY" ${v.periodType === "END_ONLY" ? "selected" : ""}>만료일만 기재 (~ 만료)</option>
              <option value="NONE" ${v.periodType === "NONE" ? "selected" : ""}>기간 없음 (-)</option>
              <option value="CUSTOM" ${v.periodType === "CUSTOM" ? "selected" : ""}>직접입력 (텍스트)</option>
            </select>
            <input type="date" id="${prefix}-period-start" class="form-input" value="${this.esc(v.periodStart)}" style="width:auto; min-width:150px; min-height:38px; padding:7px 10px; font-size:0.85rem; display:${["RANGE", "PERMANENT"].includes(v.periodType) ? "block" : "none"};">
            <span id="${prefix}-period-tilde" style="font-weight:700; color:#64748b; display:${["RANGE", "PERMANENT", "END_ONLY"].includes(v.periodType) ? "inline" : "none"};">~</span>
            <input type="date" id="${prefix}-period-end" class="form-input" value="${this.esc(v.periodEnd)}" style="width:auto; min-width:150px; min-height:38px; padding:7px 10px; font-size:0.85rem; display:${["RANGE", "END_ONLY"].includes(v.periodType) ? "block" : "none"};">
            <span id="${prefix}-period-perm-lbl" style="font-size:0.82rem; font-weight:700; color:#047857; background:#ecfdf5; border:1px solid #6ee7b7; padding:7px 12px; border-radius:6px; display:${v.periodType === "PERMANENT" ? "inline-block" : "none"};">영구</span>
            <input type="text" id="${prefix}-period-custom" class="form-input" value="${this.esc(v.periodCustom)}" placeholder="예: 허가일로부터 ~ 영구" style="flex:1; min-width:220px; min-height:38px; padding:7px 10px; font-size:0.85rem; display:${v.periodType === "CUSTOM" ? "block" : "none"};">
          </div>
        </div>

        <div>
          ${lbl("허가기관 (자동완성 지원)")}
          <input type="text" id="${prefix}-agency" class="form-input" list="occ-hist-agency-list" value="${this.esc(v.permitAgency)}" placeholder="예: 한강유역환경청(하천계획과)" style="${ctrlStyle}">
        </div>

        <div>
          ${lbl("점용면적 / 연장")}
          <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
            <select id="${prefix}-area-unit" class="form-select" style="width:145px; flex-shrink:0; min-height:38px; padding:7px 8px; font-size:0.84rem;" onchange="window.occupancyManager.onHistFieldModeChange('${prefix}')">
              <option value="sqm" ${v.areaUnit === "sqm" ? "selected" : ""}>면적 (㎡)</option>
              <option value="dual" ${v.areaUnit === "dual" ? "selected" : ""}>영구 + 일시 병행</option>
              <option value="m" ${v.areaUnit === "m" ? "selected" : ""}>연장 (L=m)</option>
              <option value="NONE" ${v.areaUnit === "NONE" ? "selected" : ""}>미기재 (-)</option>
              <option value="CUSTOM" ${v.areaUnit === "CUSTOM" ? "selected" : ""}>직접입력</option>
            </select>
            <input type="number" step="0.001" id="${prefix}-area-num" class="form-input" value="${this.esc(v.areaNum)}" placeholder="${v.areaUnit === "dual" ? "영구(㎡)" : "숫자만 (예: 33.9)"}" style="flex:1; min-width:105px; min-height:38px; padding:7px 10px; font-size:0.85rem; display:${["sqm", "dual", "m"].includes(v.areaUnit) ? "block" : "none"};">
            <span id="${prefix}-area-dual-sep" style="font-size:0.78rem; font-weight:700; color:#475569; white-space:nowrap; display:${v.areaUnit === "dual" ? "inline" : "none"};">/ 일시</span>
            <input type="number" step="0.001" id="${prefix}-area-temp-num" class="form-input" value="${this.esc(v.areaTempNum || "")}" placeholder="일시(㎡)" style="flex:1; min-width:105px; min-height:38px; padding:7px 10px; font-size:0.85rem; display:${v.areaUnit === "dual" ? "block" : "none"};">
            <input type="text" id="${prefix}-area-custom" class="form-input" value="${this.esc(v.areaCustom)}" placeholder="예: 1㎡, 16.3㎡" style="flex:1; min-height:38px; padding:7px 10px; font-size:0.85rem; display:${v.areaUnit === "CUSTOM" ? "block" : "none"};">
          </div>
        </div>

        <div style="grid-column: 1 / -1;">
          ${lbl("허가내용 (점용목적)")}
          <select id="${prefix}-content-preset" class="form-select" style="${ctrlStyle} margin-bottom:6px;" onchange="window.occupancyManager.onHistContentPresetChange('${prefix}')">
            ${contentPresetOptsHtml}
          </select>
          <textarea id="${prefix}-content" class="form-input" rows="3" placeholder="허가내용(점용목적)을 입력하거나 위 표준 문구를 선택하세요." style="width:100%; min-height:78px; padding:8px 10px; font-size:0.85rem; line-height:1.45; resize:vertical;">${this.esc(v.content)}</textarea>
        </div>
      </div>
    `;
  }

  onHistFieldModeChange(prefix) {
    const val = (suffix) => document.getElementById(`${prefix}-${suffix}`)?.value || "";
    const show = (suffix, cond, disp = "block") => {
      const el = document.getElementById(`${prefix}-${suffix}`);
      if (el) el.style.display = cond ? disp : "none";
    };

    show("htype-custom", val("htype") === "__CUSTOM__");
    show("branch-custom", val("branch") === "__CUSTOM__");
    show("holder-custom", val("holder") === "__CUSTOM__");

    const dm = val("date-mode");
    show("date", dm === "exact");
    show("date-text", dm === "text");

    const pt = val("period-type");
    show("period-start", pt === "RANGE" || pt === "PERMANENT");
    show("period-tilde", pt === "RANGE" || pt === "PERMANENT" || pt === "END_ONLY", "inline");
    show("period-end", pt === "RANGE" || pt === "END_ONLY");
    show("period-perm-lbl", pt === "PERMANENT", "inline-block");
    show("period-custom", pt === "CUSTOM");

    const au = val("area-unit");
    show("area-num", au === "sqm" || au === "dual" || au === "m");
    show("area-dual-sep", au === "dual", "inline");
    show("area-temp-num", au === "dual");
    show("area-custom", au === "CUSTOM");
    const numEl = document.getElementById(`${prefix}-area-num`);
    if (numEl) numEl.placeholder = au === "dual" ? "영구(㎡)" : "숫자만 (예: 33.9)";
  }

  onHistContentPresetChange(prefix) {
    const preset = document.getElementById(`${prefix}-content-preset`)?.value;
    const input = document.getElementById(`${prefix}-content`);
    if (preset && input) input.value = preset;
  }

  _collectStructuredHistoryPayload(prefix, stationCode, stationName) {
    const g = (suffix) => String(document.getElementById(`${prefix}-${suffix}`)?.value || "").trim();

    // Issue date
    const dateMode = g("date-mode");
    let issue_date = "-";
    if (dateMode === "exact") {
      issue_date = g("date");
      if (!issue_date) { alert("발급·기준일자를 선택해 주세요."); return null; }
    } else if (dateMode === "text") {
      issue_date = g("date-text");
      if (!issue_date) { alert("연도 또는 연·월을 입력해 주세요."); return null; }
    }

    // History type
    let history_type = g("htype");
    if (history_type === "__CUSTOM__") history_type = g("htype-custom");
    if (!history_type) history_type = "변경·연장이력";

    // Branch
    let permit_branch = g("branch");
    if (permit_branch === "__CUSTOM__") permit_branch = g("branch-custom");
    if (!permit_branch) permit_branch = "기본";

    // Holder
    let holder_name = g("holder");
    if (holder_name === "__CUSTOM__") holder_name = g("holder-custom");
    if (!holder_name) holder_name = "-";

    // Period
    const pt = g("period-type");
    const ps = g("period-start");
    const pe = g("period-end");
    let period_text = "-";
    if (pt === "RANGE") {
      if (ps && pe) period_text = `${ps} ~ ${pe}`;
      else if (ps) period_text = `${ps} ~`;
      else if (pe) period_text = `~ ${pe}`;
    } else if (pt === "PERMANENT") {
      period_text = ps ? `${ps} ~ 영구` : "허가일로부터 ~ 영구";
    } else if (pt === "END_ONLY") {
      period_text = pe ? `~ ${pe}` : "-";
    } else if (pt === "CUSTOM") {
      period_text = g("period-custom") || "-";
    }

    // Area
    const au = g("area-unit");
    const anum = g("area-num");
    const atemp = g("area-temp-num");
    let area_text = "-";
    if (au === "sqm") area_text = anum ? `${anum}㎡` : "-";
    else if (au === "dual") {
      if (anum && atemp) area_text = `영구 ${anum}㎡ / 일시 ${atemp}㎡`;
      else if (anum) area_text = `영구 ${anum}㎡`;
      else if (atemp) area_text = `일시 ${atemp}㎡`;
    }
    else if (au === "m") area_text = anum ? `L=${anum}m` : "-";
    else if (au === "CUSTOM") area_text = g("area-custom") || "-";

    return {
      permit_type: g("type") || "하천점용",
      station_code: stationCode,
      station_name: stationName,
      permit_branch,
      issue_date,
      base_year: issue_date !== "-" ? issue_date.slice(0, 4) : "",
      history_type,
      permit_no: g("pno") || "-",
      period_text,
      permit_agency: g("agency") || "-",
      holder_name,
      area_text,
      content: g("content"),
      note_path: this.historyFormContext?.existingNotePath || ""
    };
  }

  populateApplicantFilter() {
    const options = (this.summary && this.summary.applicantOptions) || [];
    ["occ-filter-applicant", "occ-ledger-applicant"].forEach((id) => {
      const sel = document.getElementById(id);
      if (!sel) return;
      const prev = this.filters.applicant || "ALL";
      sel.innerHTML = `<option value="ALL">신청기관 전체</option>` +
        options.map((a) => `<option value="${this.esc(a)}">${this.esc(a === "-" ? "미기재(-)" : a)}</option>`).join("");
      sel.value = prev;
    });
  }

  syncFilterInputs() {
    const pairs = [
      ["occ-filter-type", "occ-ledger-type", this.filters.permitType],
      ["occ-filter-region", "occ-ledger-region", this.filters.region],
      ["occ-filter-applicant", "occ-ledger-applicant", this.filters.applicant],
      ["occ-filter-expiry", "occ-ledger-expiry", this.filters.expiryBucket],
      ["occ-filter-renewal", "occ-ledger-renewal", this.filters.renewalStatus]
    ];
    for (const [id1, id2, val] of pairs) {
      const e1 = document.getElementById(id1);
      const e2 = document.getElementById(id2);
      if (e1) e1.value = val;
      if (e2) e2.value = val;
    }
    const kindSel = document.getElementById("occ-ledger-kind");
    if (kindSel) kindSel.value = this.filters.occupancyKind || "ALL";
    const incTempEl = document.getElementById("occ-filter-include-temp");
    if (incTempEl) incTempEl.checked = Boolean(this.filters.includeTempInExpiry);
    ["occ-filter-remarks", "occ-ledger-remarks"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.checked = Boolean(this.filters.hasRemarks);
    });
    ["occ-filter-search", "occ-ledger-search"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = this.filters.search || "";
    });
  }

  onFilterChange(sourcePrefix) {
    const p = sourcePrefix === "ledger" ? "occ-ledger" : "occ-filter";
    this.filters.permitType = document.getElementById(`${p}-type`)?.value || "ALL";
    this.filters.region = document.getElementById(`${p}-region`)?.value || "ALL";
    this.filters.applicant = document.getElementById(`${p}-applicant`)?.value || "ALL";
    this.filters.expiryBucket = document.getElementById(`${p}-expiry`)?.value || "ALL";
    this.filters.renewalStatus = document.getElementById(`${p}-renewal`)?.value || "ALL";
    if (sourcePrefix === "ledger") {
      this.filters.occupancyKind = document.getElementById("occ-ledger-kind")?.value || "ALL";
    }
    this.filters.hasRemarks = Boolean(document.getElementById(`${p}-remarks`)?.checked);
    this.filters.search = document.getElementById(`${p}-search`)?.value || "";
    this.syncFilterInputs();
    this.renderActiveList();
  }

  onIncludeTempChange() {
    this.filters.includeTempInExpiry = Boolean(document.getElementById("occ-filter-include-temp")?.checked);
    this.renderActiveList();
  }

  resetFilters() {
    this.selectedExpiryYear = "ALL";
    this.filters = {
      permitType: "ALL",
      region: "ALL",
      applicant: "ALL",
      expiryBucket: "ALL",
      renewalStatus: "ALL",
      occupancyKind: "ALL",
      includeTempInExpiry: false,
      hasRemarks: false,
      search: ""
    };
    this.sortField = "expiry";
    this.sortDir = "asc";
    this.syncFilterInputs();
    this.syncSortControls();
    this.updateYearFilterBadge();
    this.renderActiveList();
  }

  onSortSelectChange(sourcePrefix) {
    const id = sourcePrefix === "ledger" ? "occ-ledger-sort" : "occ-filter-sort";
    const val = document.getElementById(id)?.value || "expiry:asc";
    const [field, dir] = val.split(":");
    this.sortField = field || "expiry";
    this.sortDir = dir === "desc" ? "desc" : "asc";
    this.syncSortControls();
    this.renderActiveList();
  }

  toggleSort(field) {
    if (this.sortField === field) {
      this.sortDir = this.sortDir === "asc" ? "desc" : "asc";
    } else {
      this.sortField = field;
      // Default direction: area_sqm & historyCount default desc, others default asc
      this.sortDir = (field === "area_sqm" || field === "historyCount") ? "desc" : "asc";
    }
    this.syncSortControls();
    this.renderActiveList();
  }

  syncSortControls() {
    const combined = `${this.sortField}:${this.sortDir}`;
    ["occ-filter-sort", "occ-ledger-sort"].forEach((id) => {
      const sel = document.getElementById(id);
      if (!sel) return;
      const hasOpt = Array.from(sel.options).some((o) => o.value === combined);
      if (hasOpt) sel.value = combined;
    });

    // Update header ▲ / ▼ indicators
    document.querySelectorAll("#view-occupancy th[data-sort-col]").forEach((th) => {
      const col = th.dataset.sortCol;
      const ind = th.querySelector(".occ-sort-ind");
      const isActive = (col === this.sortField) || (this.sortField === "upcoming" && col === "expiry");
      if (ind) {
        if (isActive) {
          ind.textContent = this.sortDir === "asc" ? "▲" : "▼";
          ind.style.color = "#1d4ed8";
        } else {
          ind.textContent = "⇅";
          ind.style.color = "#94a3b8";
        }
      }
      th.style.color = isActive ? "#1e40af" : "";
    });
  }

  clickKpiFilter(bucket) {
    this.selectedExpiryYear = "ALL";
    this.filters.expiryBucket = this.filters.expiryBucket === bucket ? "ALL" : bucket;
    this.syncFilterInputs();
    this.updateYearFilterBadge();
    this.renderActiveList();
  }

  updateYearFilterBadge() {
    const badge = document.getElementById("occ-year-filter-pill");
    if (!badge) return;
    if (this.selectedExpiryYear && this.selectedExpiryYear !== "ALL") {
      badge.style.display = "inline-flex";
      badge.innerHTML = `📅 ${this.selectedExpiryYear}년 만료 필터 적용중 <button type="button" onclick="window.occupancyManager.clearYearFilter()" style="border:none;background:none;color:#1e40af;font-weight:800;cursor:pointer;margin-left:4px;">✕</button>`;
    } else {
      badge.style.display = "none";
    }
  }

  clearYearFilter() {
    this.selectedExpiryYear = "ALL";
    this.updateYearFilterBadge();
    this.renderActiveList();
  }

  getFilteredPermits(forExpiryFocus = false) {
    let list = [...this.permits];
    const f = this.filters;
    if (forExpiryFocus) {
      if (!f.includeTempInExpiry && f.expiryBucket !== "temp_active" && f.expiryBucket !== "temp_ended") {
        list = list.filter((r) => r.occupancy_kind !== "일시점용(연장불필요)");
      }
    } else if (f.occupancyKind && f.occupancyKind !== "ALL") {
      list = list.filter((r) => (r.occupancy_kind || "정기(연장대상)") === f.occupancyKind);
    }
    if (f.permitType !== "ALL") list = list.filter((r) => r.permit_type === f.permitType);
    if (f.region !== "ALL") list = list.filter((r) => r.region === f.region);
    if (f.applicant !== "ALL") list = list.filter((r) => (r.applicant_agency || "-") === f.applicant);
    if (f.expiryBucket !== "ALL") {
      if (f.expiryBucket === "urgent_all") {
        list = list.filter((r) => ["expired", "urgent_90", "soon_180"].includes(r.expiryBucket));
      } else {
        list = list.filter((r) => r.expiryBucket === f.expiryBucket);
      }
    }
    if (this.selectedExpiryYear !== "ALL") {
      list = list.filter((r) => r.expiry_type === "DATE" && String(r.expiry_date || "").startsWith(this.selectedExpiryYear));
    }
    if (f.renewalStatus !== "ALL") {
      list = list.filter((r) => (r.renewal_status || "해당없음") === f.renewalStatus);
    }
    if (f.hasRemarks) {
      list = list.filter((r) => this.hasUiRemarks(r));
    }
    if (f.search && f.search.trim()) {
      const q = f.search.trim().toLowerCase();
      list = list.filter((r) =>
        String(r.station_name || "").toLowerCase().includes(q) ||
        String(r.station_code || "").toLowerCase().includes(q) ||
        String(r.permit_no || "").toLowerCase().includes(q) ||
        String(r.prev_permit_no || "").toLowerCase().includes(q) ||
        String(r.permit_agency || "").toLowerCase().includes(q) ||
        String(r.applicant_agency || "").toLowerCase().includes(q) ||
        String(r.river_grade || "").toLowerCase().includes(q) ||
        String(this.getUiRemarks(r.remarks) || "").toLowerCase().includes(q) ||
        String(r.purpose || "").toLowerCase().includes(q)
      );
    }

    const dir = this.sortDir === "desc" ? -1 : 1;
    const field = this.sortField || "expiry";
    const renewalRank = { "연장신청중": 1, "변경신청중": 2, "연장준비": 3, "갱신완료": 4, "해당없음": 5 };

    list.sort((a, b) => {
      if (field === "expiry") {
        const aHasDate = a.expiry_type === "DATE" && a.daysLeft !== null && a.daysLeft !== undefined;
        const bHasDate = b.expiry_type === "DATE" && b.daysLeft !== null && b.daysLeft !== undefined;
        // Keep 영구 / 협의·기타 always at the bottom so real expiry dates are immediately visible
        if (aHasDate && !bHasDate) return -1;
        if (!aHasDate && bHasDate) return 1;
        if (!aHasDate && !bHasDate) return a.sortOrder - b.sortOrder || String(a.station_name).localeCompare(String(b.station_name), "ko");
        return (a.daysLeft - b.daysLeft) * dir || String(a.station_name).localeCompare(String(b.station_name), "ko");
      }

      if (field === "upcoming") {
        // Upcoming (daysLeft >= 0) first in ascending order, then expired (most recently expired first), then 영구/협의
        const rank = (x) => {
          if (x.expiry_type === "DATE" && x.daysLeft !== null && x.daysLeft !== undefined) {
            return x.daysLeft >= 0 ? [0, x.daysLeft] : [1, Math.abs(x.daysLeft)];
          }
          return [2, x.sortOrder];
        };
        const [ag, av] = rank(a);
        const [bg, bv] = rank(b);
        if (ag !== bg) return ag - bg;
        return (av - bv) * dir || String(a.station_name).localeCompare(String(b.station_name), "ko");
      }

      if (field === "area_sqm") {
        const av = a.area_sqm !== null && a.area_sqm !== undefined && a.area_sqm !== "" ? Number(a.area_sqm) : -1;
        const bv = b.area_sqm !== null && b.area_sqm !== undefined && b.area_sqm !== "" ? Number(b.area_sqm) : -1;
        if (av === -1 && bv !== -1) return 1;
        if (av !== -1 && bv === -1) return -1;
        return (av - bv) * dir || String(a.station_name).localeCompare(String(b.station_name), "ko");
      }

      if (field === "historyCount") {
        return ((a.stationHistoryTotal || 0) - (b.stationHistoryTotal || 0)) * dir || String(a.station_name).localeCompare(String(b.station_name), "ko");
      }

      if (field === "renewal_status") {
        const ar = renewalRank[a.renewal_status || "해당없음"] || 9;
        const br = renewalRank[b.renewal_status || "해당없음"] || 9;
        return (ar - br) * dir || (a.sortOrder - b.sortOrder);
      }

      if (field === "seq_no") {
        if (a.permit_type !== b.permit_type) return (a.permit_type === "하천점용" ? -1 : 1) * dir;
        return ((a.seq_no || 0) - (b.seq_no || 0)) * dir || (a.id - b.id) * dir;
      }

      // String fields: station_name, region, permit_type, permit_no, permit_agency, applicant_agency
      const as = String(a[field] || "");
      const bs = String(b[field] || "");
      const cmp = as.localeCompare(bs, "ko", { numeric: true });
      return cmp !== 0 ? cmp * dir : (a.sortOrder - b.sortOrder);
    });

    return list;
  }

  renderKPIs() {
    const k = (this.summary && this.summary.kpi) || {};
    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    set("occ-kpi-expired", `${k.expiredCount || 0}건`);
    set("occ-kpi-u90", `${k.urgent90Count || 0}건`);
    set("occ-kpi-s180", `${k.soon180Count || 0}건`);
    set("occ-kpi-y365", `${k.year365Count || 0}건`);
    set("occ-kpi-total", `${k.totalPermits || 0}건`);
    set("occ-kpi-total-sub", `하천 ${k.riverCount || 0} · 도로 ${k.roadCount || 0} (${k.totalStations || 0}개소)`);
    set("occ-header-meta", `총 ${k.totalPermits || 0}건 (운영 ${k.totalStations || 0}개소 · 과거이력 ${k.totalHistory || 0}건)`);
  }

  renderExpiryChart() {
    const canvas = document.getElementById("occ-expiry-year-chart");
    if (!canvas || !window.Chart || !this.summary) return;

    const byYear = this.summary.byExpiryYear || [];
    const labels = byYear.map((x) => `${x.year}년`);
    const riverVals = byYear.map((x) => x.river);
    const roadVals = byYear.map((x) => x.road);

    if (this.expiryChart) {
      this.expiryChart.destroy();
      this.expiryChart = null;
    }

    const self = this;
    this.expiryChart = new Chart(canvas.getContext("2d"), {
      type: "bar",
      data: {
        labels,
        datasets: [
          { label: "하천점용", data: riverVals, backgroundColor: "#2563eb", borderRadius: 4 },
          { label: "도로점용", data: roadVals, backgroundColor: "#f59e0b", borderRadius: 4 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        onClick: (evt, elements) => {
          if (elements && elements.length > 0) {
            const idx = elements[0].index;
            const yr = byYear[idx]?.year;
            if (yr) {
              self.selectedExpiryYear = self.selectedExpiryYear === yr ? "ALL" : yr;
              self.updateYearFilterBadge();
              self.renderActiveList();
            }
          }
        },
        plugins: {
          legend: { position: "top", labels: { font: { size: 11, weight: "700" } } },
          tooltip: {
            callbacks: {
              footer: (items) => {
                const total = items.reduce((s, it) => s + (it.parsed.y || 0), 0);
                return `합계: ${total}건 (클릭하여 해당 연도 필터링)`;
              }
            }
          },
          datalabels: {
            color: "#ffffff",
            font: { size: 10, weight: "700" },
            formatter: (v) => (v > 0 ? v : "")
          }
        },
        scales: {
          x: { stacked: true, grid: { display: false } },
          y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } }
        }
      }
    });
  }

  renderSummaryTables() {
    if (!this.summary) return;
    const typeEl = document.getElementById("occ-summary-by-type");
    if (typeEl) {
      const rows = this.summary.byType || [];
      const sumTotal = rows.reduce((s, r) => s + r.total, 0);
      const sumPerm = rows.reduce((s, r) => s + r.permanent, 0);
      const sumDated = rows.reduce((s, r) => s + r.dated, 0);
      const sumCons = rows.reduce((s, r) => s + r.consultation, 0);
      typeEl.innerHTML = rows.map((r) => `
        <tr>
          <td style="font-weight:700; text-align:center;">
            <span class="badge ${r.permitType === "하천점용" ? "badge-blue" : "badge-amber"}">${r.permitType}</span>
          </td>
          <td style="text-align:center; font-weight:700;">${r.total}건</td>
          <td style="text-align:center;">${r.stationCount}개소</td>
          <td style="text-align:center; color:#059669; font-weight:600;">${r.permanent}건</td>
          <td style="text-align:center; color:#1d4ed8; font-weight:600;">${r.dated}건</td>
          <td style="text-align:center; color:#64748b;">${r.consultation}건</td>
        </tr>
      `).join("") + `
        <tr style="background:#f8fafc; font-weight:800;">
          <td style="text-align:center;">합계</td>
          <td style="text-align:center;">${sumTotal}건</td>
          <td style="text-align:center;">${this.summary.kpi?.totalStations || 0}개소</td>
          <td style="text-align:center; color:#059669;">${sumPerm}건</td>
          <td style="text-align:center; color:#1d4ed8;">${sumDated}건</td>
          <td style="text-align:center;">${sumCons}건</td>
        </tr>
      `;
    }

    const regEl = document.getElementById("occ-summary-by-region");
    if (regEl) {
      const rows = this.summary.byRegion || [];
      regEl.innerHTML = rows.map((r) => `
        <tr style="cursor:pointer;" onclick="window.occupancyManager.filterByRegionQuick('${r.region}')">
          <td style="font-weight:700; text-align:center;">${r.region}</td>
          <td style="text-align:center;">${r.stationCount}개소</td>
          <td style="text-align:center; color:#1d4ed8; font-weight:600;">${r.river}건</td>
          <td style="text-align:center; color:#b45309; font-weight:600;">${r.road}건</td>
          <td style="text-align:center; font-weight:700;">${r.total}건</td>
          <td style="text-align:center;">
            ${r.expiredOrSoon > 0 ? `<span style="background:#fee2e2;color:#b91c1c;padding:2px 7px;border-radius:10px;font-weight:700;font-size:0.74rem;">${r.expiredOrSoon}건</span>` : `<span style="color:#94a3b8;">0건</span>`}
          </td>
        </tr>
      `).join("");
    }
  }

  filterByRegionQuick(region) {
    this.filters.region = this.filters.region === region ? "ALL" : region;
    this.syncFilterInputs();
    this.renderActiveList();
  }

  renderDDayBadge(p) {
    const styles = {
      expired: "background:#fef2f2; color:#b91c1c; border:1px solid #fca5a5;",
      urgent_90: "background:#fff7ed; color:#c2410c; border:1px solid #fdba74;",
      soon_180: "background:#fefce8; color:#a16207; border:1px solid #fde047;",
      year_365: "background:#eff6ff; color:#1d4ed8; border:1px solid #93c5fd;",
      normal: "background:#f8fafc; color:#334155; border:1px solid #cbd5e1;",
      permanent: "background:#ecfdf5; color:#047857; border:1px solid #6ee7b7;",
      consultation: "background:#f1f5f9; color:#64748b; border:1px solid #cbd5e1;",
      temp_active: "background:#e0f2fe; color:#0369a1; border:1px solid #7dd3fc;",
      temp_ended: "background:#f1f5f9; color:#64748b; border:1px solid #cbd5e1;"
    };
    const st = styles[p.expiryBucket] || styles.normal;
    return `<span style="display:inline-block; padding:2px 8px; border-radius:999px; font-size:0.73rem; font-weight:800; white-space:nowrap; ${st}">${this.esc(p.dDayLabel)}</span>`;
  }

  renderRenewalBadge(status) {
    const s = status || "해당없음";
    if (s === "해당없음") return `<span style="color:#94a3b8; font-size:0.74rem;">-</span>`;
    const map = {
      "연장준비": "background:#fef3c7; color:#92400e;",
      "연장신청중": "background:#dbeafe; color:#1e40af;",
      "변경신청중": "background:#ede9fe; color:#5b21b6;",
      "갱신완료": "background:#dcfce7; color:#166534;"
    };
    return `<span style="display:inline-block; padding:2px 7px; border-radius:6px; font-size:0.72rem; font-weight:700; white-space:nowrap; ${map[s] || "background:#f1f5f9;color:#475569;"}">${this.esc(s)}</span>`;
  }

  /**
   * 시스템 UI 표시용 비고 정제
   * - DB 원본 및 엑셀 다운로드에는 전체 비고(허가번호차이·기관/기간변경 검증이력 등)를 보존
   * - 시스템 화면에서는 이미 검증·반영 완료된 단순 변천/차이 이력을 제외하고 명확한 특이사항만 표출
   */
  getUiRemarks(remarks) {
    const raw = String(remarks || "").trim();
    if (!raw || raw === "-") return "";

    const hiddenTags = new Set([
      "허가번호차이",
      "허가번호변경",
      "허가기관변경",
      "기간변경",
      "기간연장",
      "면적변경",
      "변경허가",
      "점용변경",
      "정식허가전환",
      "공문대체"
    ]);

    const segments = raw.split(/\s+\/\s+(?=\[|과거\s+)/);
    const kept = [];

    for (const seg of segments) {
      const s = seg.trim();
      if (!s) continue;
      if (/^과거\s+.*(종료이력|취득)/.test(s)) continue;

      const tags = [];
      const body = s.replace(/\[([^\]]+)\]/g, (_, t) => {
        tags.push(t.trim());
        return "";
      }).trim();

      if (tags.length > 0 && tags.every((t) => hiddenTags.has(t))) continue;

      const keptTags = tags.filter((t) => !hiddenTags.has(t)).map((t) => `[${t}]`).join("");
      const cleanBody = body
        .replace(/\s*\((?:기존\s*시작일|당초\s*최초허가일)[^)]*\)/g, "")
        .replace(/\s{2,}/g, " ")
        .trim();

      const combined = [keptTags, cleanBody].filter(Boolean).join(" ").trim();
      if (combined) kept.push(combined);
    }

    return kept.join(" / ");
  }

  hasUiRemarks(permit) {
    return Boolean(this.getUiRemarks(permit?.remarks));
  }

  renderRemarksHtml(remarks, compact = false) {
    const raw = this.getUiRemarks(remarks);
    if (!raw) return `<span style="color:#cbd5e1;">-</span>`;

    // Extract [태그] badges
    const tags = [];
    const rest = raw.replace(/\[([^\]]+)\]/g, (_, t) => {
      tags.push(t);
      return "";
    }).replace(/\s*\/\s*$/, "").replace(/^\s*\/\s*/, "").replace(/\s{2,}/g, " ").trim();

    const tagHtml = tags.map((t) => {
      let bg = "#e2e8f0", fg = "#334155";
      if (t.includes("연장진행") || t.includes("일시점용") || t.includes("확인필요") || t.includes("미실시")) { bg = "#fee2e2"; fg = "#b91c1c"; }
      else if (t.includes("통합허가")) { bg = "#e0e7ff"; fg = "#3730a3"; }
      else if (t.includes("특수조건") || t.includes("공유재산") || t.includes("군사지역") || t.includes("면적미기재") || t.includes("교량명")) { bg = "#fef3c7"; fg = "#92400e"; }
      else if (t.includes("개선") || t.includes("보수") || t.includes("이관비대상") || t.includes("협의처리")) { bg = "#f1f5f9"; fg = "#475569"; }
      return `<span style="display:inline-block; padding:1px 6px; margin:1px 3px 1px 0; border-radius:4px; font-size:0.7rem; font-weight:700; white-space:nowrap; background:${bg}; color:${fg};">[${this.esc(t)}]</span>`;
    }).join("");

    const textHtml = rest
      ? `<div style="font-size:0.75rem; color:#334155; margin-top:3px; line-height:1.45; word-break:keep-all; ${compact ? "max-width:280px; white-space:normal;" : ""}">${this.esc(rest)}</div>`
      : "";

    return `<div>${tagHtml}${textHtml}</div>`;
  }

  renderActiveList() {
    this.syncSortControls();
    this.renderExpiryTable();
    this.renderLedgerView();
  }

  switchLedgerViewMode(mode) {
    this.ledgerViewMode = mode === "table" ? "table" : "station";
    document.querySelectorAll(".occ-ledger-mode-btn").forEach((btn) => {
      const active = btn.dataset.mode === this.ledgerViewMode;
      btn.classList.toggle("active", active);
      btn.style.background = active ? "#1e40af" : "transparent";
      btn.style.color = active ? "#ffffff" : "#475569";
    });
    const stView = document.getElementById("occ-ledger-station-view");
    const tbView = document.getElementById("occ-ledger-table-view");
    if (stView) stView.style.display = this.ledgerViewMode === "station" ? "grid" : "none";
    if (tbView) tbView.style.display = this.ledgerViewMode === "table" ? "block" : "none";
    this.renderLedgerView();
  }

  renderLedgerView() {
    if (this.ledgerViewMode === "table") {
      this.renderLedgerTable();
    } else {
      this.renderStationSplitView();
    }
  }

  _groupPermitsByStation(list) {
    const groups = [];
    const map = new Map();
    for (const p of list) {
      const code = String(p.station_code || "").trim();
      if (!map.has(code)) {
        const g = {
          station_code: code,
          station_name: p.station_name || "",
          region: p.region || "",
          river_grade: p.river_grade || "",
          permits: [],
          riverPermits: [],
          roadPermits: [],
          stationHistoryTotal: p.stationHistoryTotal || 0,
          hasRemarks: false
        };
        map.set(code, g);
        groups.push(g);
      }
      const g = map.get(code);
      g.permits.push(p);
      if (p.permit_type === "하천점용") g.riverPermits.push(p);
      else g.roadPermits.push(p);
      if (this.hasUiRemarks(p)) g.hasRemarks = true;
      if ((p.stationHistoryTotal || 0) > g.stationHistoryTotal) g.stationHistoryTotal = p.stationHistoryTotal;
    }
    return groups;
  }

  renderStationSplitView() {
    const listContainer = document.getElementById("occ-station-list-container");
    const listCountEl = document.getElementById("occ-station-list-count");
    const headerCountEl = document.getElementById("occ-ledger-count");
    const detailPanel = document.getElementById("occ-station-detail-panel");
    if (!listContainer || !detailPanel) return;

    const filtered = this.getFilteredPermits();
    const groups = this._groupPermitsByStation(filtered);

    if (listCountEl) listCountEl.textContent = groups.length;
    if (headerCountEl) headerCountEl.textContent = `${groups.length}개소 · ${filtered.length}건`;

    if (groups.length === 0) {
      listContainer.innerHTML = `<div style="padding:2rem 1rem; text-align:center; color:#94a3b8; font-size:0.8rem;">조건에 해당하는 관측소가 없습니다.</div>`;
      detailPanel.innerHTML = `<div style="padding:4rem 1rem; text-align:center; color:#94a3b8;">조건에 해당하는 관측소가 없습니다.</div>`;
      return;
    }

    if (!this.selectedStationCode || !groups.some((g) => g.station_code === this.selectedStationCode)) {
      this.selectedStationCode = groups[0].station_code;
    }

    listContainer.innerHTML = groups.map((g) => {
      const selected = g.station_code === this.selectedStationCode;
      const urgentPermit = [...g.permits].sort((a, b) => a.sortOrder - b.sortOrder)[0];
      const renderMiniChip = (label, arr, isRiver) => {
        if (!arr || arr.length === 0) {
          return `<span style="font-size:0.69rem; color:#94a3b8; background:#f1f5f9; padding:1px 6px; border-radius:4px;">${label}: 없음</span>`;
        }
        const first = arr[0];
        const extra = arr.length > 1 ? ` +${arr.length - 1}` : "";
        const bg = isRiver ? "#eff6ff" : "#fffbeb";
        const fg = isRiver ? "#1d4ed8" : "#b45309";
        const bd = isRiver ? "#bfdbfe" : "#fde68a";
        return `<span style="font-size:0.69rem; font-weight:700; background:${bg}; color:${fg}; border:1px solid ${bd}; padding:1px 6px; border-radius:4px; max-width:155px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${this.esc(first.permit_no || "-")}">${label}: ${this.esc(first.permit_no || "-")}${extra}</span>`;
      };

      return `
        <div onclick="window.occupancyManager.selectLedgerStation('${this.esc(g.station_code)}')"
             style="cursor:pointer; padding:9px 11px; margin-bottom:5px; border-radius:8px; border:1px solid ${selected ? "#2563eb" : "#e2e8f0"}; background:${selected ? "#eff6ff" : "#ffffff"}; box-shadow:${selected ? "0 0 0 2px rgba(37,99,235,0.12)" : "none"}; transition:all 0.12s;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
            <div style="display:flex; align-items:center; gap:5px; min-width:0;">
              <span style="font-size:0.7rem; font-weight:700; color:#475569; background:#f1f5f9; padding:1px 5px; border-radius:4px; white-space:nowrap; flex-shrink:0;">${this.esc(g.region)}</span>
              <span style="font-weight:800; color:${selected ? "#1e3a8a" : "#0f172a"}; font-size:0.84rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${this.esc(g.station_name)}</span>
              ${g.hasRemarks ? `<span title="특이사항(비고) 있음" style="font-size:0.72rem;">📌</span>` : ""}
            </div>
            ${urgentPermit ? this.renderDDayBadge(urgentPermit) : ""}
          </div>
          <div style="font-size:0.71rem; color:#64748b; margin-bottom:5px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <span style="min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${this.esc(g.station_code)} · ${this.esc(g.river_grade)}</span>
            <span style="color:#475569; font-weight:700; white-space:nowrap; flex-shrink:0;">이력 ${g.stationHistoryTotal}건</span>
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:4px;">
            ${renderMiniChip("하천", g.riverPermits, true)}
            ${renderMiniChip("도로", g.roadPermits, false)}
          </div>
        </div>
      `;
    }).join("");

    this.loadAndRenderSelectedStationDetail(this.selectedStationCode);
  }

  async selectLedgerStation(stationCode) {
    this.selectedStationCode = String(stationCode || "").trim();
    this.stationHistPermitFilter = "ALL";
    this.renderStationSplitView();
  }

  async loadAndRenderSelectedStationDetail(stationCode) {
    const panel = document.getElementById("occ-station-detail-panel");
    if (!panel || !stationCode) return;

    const stationPermits = this.permits
      .filter((p) => String(p.station_code).trim() === String(stationCode).trim())
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const first = stationPermits[0];
    if (!first) {
      panel.innerHTML = `<div style="padding:3rem; text-align:center; color:#94a3b8;">지점 데이터를 찾을 수 없습니다.</div>`;
      return;
    }

    try {
      const hData = await this._api(`/occupancy/history?stationCode=${encodeURIComponent(stationCode)}&permitType=ALL`);
      if (this.selectedStationCode !== stationCode) return;
      this.selectedStationHistory = hData.history || [];
    } catch (e) {
      this.selectedStationHistory = [];
    }

    const filteredHistory = this.stationHistPermitFilter === "ALL"
      ? this.selectedStationHistory
      : this.selectedStationHistory.filter((h) => h.permit_type === this.stationHistPermitFilter);
    const sortedHistory = this._sortHistoryRows(filteredHistory, this.historySortDir);

    const safeCode = this.esc(stationCode);
    const safeName = this.esc(first.station_name);

    const currentCardsHtml = stationPermits.map((p) => {
      const isRiver = p.permit_type === "하천점용";
      const hasRemarks = this.hasUiRemarks(p);
      const accentColor = isRiver ? "#2563eb" : "#d97706";
      const bgTint = isRiver ? "#f8fbff" : "#fffdf7";
      return `
        <div style="border:1.5px solid ${accentColor}; border-left:5px solid ${accentColor}; background:${bgTint}; border-radius:10px; padding:11px 14px; margin-bottom:9px;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:8px;">
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; flex:1; min-width:0;">
              <span style="background:${isRiver ? "#1d4ed8" : "#b45309"}; color:#ffffff; padding:2px 7px; border-radius:5px; font-size:0.7rem; font-weight:800; white-space:nowrap;">★ 최신 현행</span>
              <span class="badge ${isRiver ? "badge-blue" : "badge-amber"}" style="font-weight:700; white-space:nowrap;">${this.esc(p.permit_type)}</span>
              ${p.occupancy_kind === "일시점용(연장불필요)" ? `<span style="background:#e0f2fe; color:#0369a1; border:1px solid #7dd3fc; padding:2px 7px; border-radius:999px; font-size:0.7rem; font-weight:800; white-space:nowrap;">일시점용·연장불필요</span>` : ""}
              ${this.renderDDayBadge(p)}
              ${this.renderRenewalBadge(p.renewal_status)}
              <b style="color:#0f172a; font-size:0.9rem; word-break:keep-all;">${this.esc(p.permit_no || "-")}</b>
              ${p.prev_permit_no && p.prev_permit_no !== "-" ? `<span style="font-size:0.73rem; color:#64748b; background:#f1f5f9; padding:1px 6px; border-radius:4px; word-break:keep-all;">직전허가: ${this.esc(p.prev_permit_no)}</span>` : ""}
            </div>
            <div style="display:flex; gap:5px; flex-wrap:wrap; flex-shrink:0;">
              ${p.occupancy_kind === "일시점용(연장불필요)" ? `<button type="button" class="btn btn-outline btn-sm" style="font-size:0.72rem; padding:3px 8px; color:#0369a1; border-color:#7dd3fc; background:#f0f9ff; white-space:nowrap;" onclick="window.occupancyManager.archiveTemporaryPermit(${p.id})" title="공사·일시점용 종료 후 현행 목록에서 제외하고 과거이력으로 이관">📦 종료·이력이관</button>` : ""}
              <button type="button" class="btn btn-primary btn-sm" style="font-size:0.72rem; padding:3px 8px; white-space:nowrap;" onclick="window.occupancyManager.openRenewalModal(${p.id})">🔄 연장/변경</button>
              <button type="button" class="btn btn-outline btn-sm" style="font-size:0.72rem; padding:3px 8px; white-space:nowrap;" onclick="window.occupancyManager.openFormModal(${p.id})">✏️ 수정</button>
              ${p.expiry_type === "DATE" && p.expiry_date && p.occupancy_kind !== "일시점용(연장불필요)" ? `<button type="button" class="btn btn-outline btn-sm" style="font-size:0.72rem; padding:3px 8px; color:#047857; border-color:#a7f3d0; background:#ecfdf5; white-space:nowrap;" onclick="window.occupancyManager.registerRenewalSchedule(${p.id})">📅 일정등록</button>` : ""}
            </div>
          </div>
          <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(215px, 1fr)); gap:5px 16px; font-size:0.79rem; color:#334155; word-break:keep-all; line-height:1.45;">
            <div><span style="color:#64748b;">허가기관:</span> <b>${this.esc(p.permit_agency || "-")}</b></div>
            <div><span style="color:#64748b;">신청기관(명의):</span> <b style="color:#1e3a8a;">${this.esc(p.applicant_agency || "-")}</b></div>
            <div><span style="color:#64748b;">점용기간:</span> <b style="white-space:nowrap;">${this.esc(p.period_text || "-")}</b></div>
            <div><span style="color:#64748b;">점용면적:</span> <b style="white-space:nowrap;">${p.area_sqm !== null && p.area_sqm !== undefined && p.area_sqm !== "" ? `${p.area_sqm}㎡` : "-"}</b></div>
            <div><span style="color:#64748b;">점용년도:</span> ${this.esc(p.occupancy_year || "-")}년 (설치 ${this.esc(p.install_year || "-")}년)</div>
            <div style="grid-column: 1 / -1;"><span style="color:#64748b;">점용내용:</span> ${this.esc(p.purpose || "-")}</div>
          </div>
          ${hasRemarks ? `
            <div style="margin-top:7px; padding:6px 10px; background:#fffbeb; border:1px solid #fde68a; border-radius:6px; font-size:0.77rem;">
              <span style="font-weight:800; color:#92400e; margin-right:6px;">📌 특이사항(비고):</span>
              ${this.renderRemarksHtml(p.remarks, false)}
            </div>
          ` : ""}
        </div>
      `;
    }).join("");

    panel.innerHTML = `
      <!-- Station Header -->
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; padding-bottom:10px; margin-bottom:12px; border-bottom:2px solid #e2e8f0;">
        <div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span style="font-size:1.05rem; font-weight:800; color:#0f172a;">🌊 ${safeName}</span>
            <span class="badge badge-blue" style="white-space:nowrap;">${this.esc(first.region)}</span>
            <span style="font-size:0.8rem; color:#64748b; font-weight:600; word-break:keep-all;">${safeCode} · ${this.esc(first.river_grade)}</span>
          </div>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" onclick="window.occupancyManager.openStationDetailFromList('${safeCode}')" style="font-size:0.75rem; white-space:nowrap;">🔍 지점 제원 전체보기</button>
          <button type="button" class="btn btn-primary btn-sm" onclick="window.occupancyManager.openFormModal(null, '${safeCode}')" style="font-size:0.75rem; white-space:nowrap;">➕ 이 지점 점용 등록</button>
        </div>
      </div>

      <!-- SECTION A: LATEST / CURRENT PERMITS -->
      <div style="margin-bottom:16px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <div style="font-size:0.88rem; font-weight:800; color:#1e3a8a;">
            📌 현행 유효(최신) 점용허가 (${stationPermits.length}건)
          </div>
          <span style="font-size:0.74rem; color:#64748b;">현재 살아있는 허가 정보</span>
        </div>
        ${currentCardsHtml}
      </div>

      <!-- SECTION B: HISTORICAL TIMELINE -->
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
          <div style="font-size:0.88rem; font-weight:800; color:#334155;">
            🕘 과거 점용이력 (전체 ${this.selectedStationHistory.length}건)
          </div>
          <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap;">
            ${["ALL", "하천점용", "도로점용"].map((pt) => {
              const active = this.stationHistPermitFilter === pt;
              const label = pt === "ALL" ? "전체" : pt;
              return `<button type="button" class="btn btn-sm" onclick="window.occupancyManager.setInlineHistoryFilter('${pt}')" style="padding:2px 8px; font-size:0.72rem; font-weight:700; white-space:nowrap; background:${active ? "#1e40af" : "#ffffff"}; color:${active ? "#ffffff" : "#475569"}; border:1px solid ${active ? "#1e40af" : "#cbd5e1"};">${label}</button>`;
            }).join("")}
            <button type="button" class="btn btn-outline btn-sm" onclick="window.occupancyManager.toggleHistorySortDir()" style="padding:2px 8px; font-size:0.72rem; border-color:#93c5fd; color:#1e40af; background:#eff6ff; font-weight:700; white-space:nowrap;">
              ${this.historySortDir === "desc" ? "정렬: 최신순 ▼" : "정렬: 과거순 ▲"}
            </button>
            <button type="button" class="btn btn-primary btn-sm" onclick="window.occupancyManager.openInlineAddHistoryForm()" style="padding:2px 9px; font-size:0.72rem; white-space:nowrap;">➕ 이력 추가</button>
          </div>
        </div>
        ${this._renderHistoryCardsHtml(sortedHistory, stationPermits, "inline")}
      </div>
    `;
  }

  _sortHistoryRows(rows, dir = "desc") {
    const arr = [...(rows || [])];
    const isDesc = dir !== "asc";
    const parseIssueKey = (h) => {
      const s = String(h.issue_date || "").trim();
      if (!s || s === "-") return "";
      return s;
    };
    arr.sort((a, b) => {
      const da = parseIssueKey(a);
      const db = parseIssueKey(b);
      if (da && !db) return -1;
      if (!da && db) return 1;
      if (da !== db) {
        return isDesc ? db.localeCompare(da) : da.localeCompare(db);
      }
      const seqDiff = (Number(a.history_seq) || 0) - (Number(b.history_seq) || 0);
      if (seqDiff !== 0) return isDesc ? -seqDiff : seqDiff;
      return isDesc ? (b.id - a.id) : (a.id - b.id);
    });
    return arr;
  }

  _renderHistoryCardsHtml(sortedRows, stationPermits, mode = "inline") {
    if (!sortedRows || sortedRows.length === 0) {
      return `<div style="text-align:center; padding:2rem; color:#94a3b8; font-size:0.82rem;">등록된 과거 점용이력이 없습니다.</div>`;
    }

    const latestIdByBranch = new Map();
    const datedFirst = this._sortHistoryRows(sortedRows, "desc");
    for (const h of datedFirst) {
      const key = `${h.permit_type}__${h.permit_branch || "기본"}`;
      if (!latestIdByBranch.has(key)) latestIdByBranch.set(key, h.id);
    }
    const activePermitNos = new Set((stationPermits || []).map((p) => String(p.permit_no || "").replace(/\s+/g, "")).filter((x) => x && x !== "-"));

    return sortedRows.map((h, idx) => {
      const isRiver = h.permit_type === "하천점용";
      const branchKey = `${h.permit_type}__${h.permit_branch || "기본"}`;
      const isLatestInBranch = latestIdByBranch.get(branchKey) === h.id;
      const cleanPno = String(h.permit_no || "").replace(/\s+/g, "");
      const matchesCurrentPermit = cleanPno && activePermitNos.has(cleanPno) && isLatestInBranch;
      const isRecent = isLatestInBranch || matchesCurrentPermit;

      const editFn = mode === "inline"
        ? `window.occupancyManager.openInlineEditHistoryForm(${h.id})`
        : `window.occupancyManager.openEditHistoryForm(${h.id})`;

      const leftBorder = isRecent ? (isRiver ? "#2563eb" : "#d97706") : "#cbd5e1";
      const cardBg = isRecent ? "#ffffff" : "#f8fafc";
      const roleBadge = isRecent
        ? `<span style="background:#dbeafe; color:#1e40af; padding:1px 7px; border-radius:4px; font-size:0.69rem; font-weight:800;">최근 이력</span>`
        : `<span style="background:#e2e8f0; color:#475569; padding:1px 7px; border-radius:4px; font-size:0.69rem; font-weight:700;">과거 자료</span>`;

      return `
        <div style="border-left:4px solid ${leftBorder}; background:${cardBg}; border-top:1px solid ${isRecent ? "#bfdbfe" : "#e2e8f0"}; border-right:1px solid ${isRecent ? "#bfdbfe" : "#e2e8f0"}; border-bottom:1px solid ${isRecent ? "#bfdbfe" : "#e2e8f0"}; border-radius:0 8px 8px 0; padding:10px 13px; margin-bottom:9px;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:6px;">
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; flex:1; min-width:0;">
              <span style="font-size:0.71rem; font-weight:800; color:#64748b; white-space:nowrap;">#${idx + 1}</span>
              ${roleBadge}
              <span class="badge ${isRiver ? "badge-blue" : "badge-amber"}" style="font-size:0.7rem; white-space:nowrap;">${this.esc(h.permit_type)}</span>
              <span style="font-weight:800; color:${isRecent ? "#0f172a" : "#475569"}; font-size:0.83rem; white-space:nowrap;">${this.esc(h.issue_date || h.base_year || "-")}</span>
              <span style="background:#f1f5f9; color:#1e293b; padding:1px 7px; border-radius:5px; font-size:0.72rem; font-weight:700; white-space:nowrap;">${this.esc(h.history_type || "-")}</span>
              ${h.permit_branch && h.permit_branch !== "기본" ? `<span style="background:#fef3c7; color:#92400e; padding:1px 6px; border-radius:4px; font-size:0.7rem; font-weight:600; white-space:nowrap;">${this.esc(h.permit_branch)}</span>` : ""}
            </div>
            <div style="display:flex; gap:5px; flex-shrink:0; white-space:nowrap;">
              <button type="button" class="btn btn-outline btn-sm" style="padding:2px 8px; font-size:0.71rem; color:#1e40af; border-color:#93c5fd; background:#eff6ff; white-space:nowrap;" onclick="${editFn}">✏️ 수정</button>
              <button type="button" class="btn btn-outline btn-sm" style="padding:2px 8px; font-size:0.71rem; color:#dc2626; border-color:#fecaca; white-space:nowrap;" onclick="window.occupancyManager.deleteHistoryItem(${h.id})">삭제</button>
            </div>
          </div>
          <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap:4px 14px; font-size:0.77rem; color:${isRecent ? "#334155" : "#475569"}; word-break:keep-all; line-height:1.45;">
            <div><span style="color:#64748b;">허가번호:</span> <b>${this.esc(h.permit_no || "-")}</b></div>
            <div><span style="color:#64748b;">점용기간:</span> <b style="white-space:nowrap;">${this.esc(h.period_text || "-")}</b></div>
            <div><span style="color:#64748b;">허가기관:</span> ${this.esc(h.permit_agency || "-")}</div>
            <div><span style="color:#64748b;">피허가자:</span> ${this.esc(h.holder_name || "-")}</div>
            <div><span style="color:#64748b;">점용면적:</span> <b>${this.esc(h.area_text || "-")}</b></div>
          </div>
          ${h.content ? `<div style="margin-top:6px; font-size:0.76rem; color:#1e293b; background:${isRecent ? "#f8fafc" : "#ffffff"}; padding:5px 9px; border-radius:6px; word-break:keep-all; line-height:1.5;"><b>허가내용:</b> ${this.esc(h.content)}</div>` : ""}
        </div>
      `;
    }).join("");
  }

  setInlineHistoryFilter(permitType) {
    this.stationHistPermitFilter = permitType || "ALL";
    if (this.selectedStationCode) {
      this.loadAndRenderSelectedStationDetail(this.selectedStationCode);
    }
  }

  toggleHistorySortDir() {
    this.historySortDir = this.historySortDir === "desc" ? "asc" : "desc";
    const modalBtn = document.getElementById("occ-hist-sort-toggle-btn");
    if (modalBtn) modalBtn.textContent = this.historySortDir === "desc" ? "정렬: 최신순 ▼" : "정렬: 과거순 ▲";
    if (this.selectedStationCode && document.getElementById("occ-panel-ledger")?.style.display !== "none") {
      this.loadAndRenderSelectedStationDetail(this.selectedStationCode);
    }
    const modal = document.getElementById("occupancy-history-modal");
    if (modal && modal.classList.contains("active") && this.currentHistoryContext) {
      this.renderHistoryModalRows();
    }
  }

  openInlineAddHistoryForm() {
    this.openHistoryFormModal(null, "inline");
  }

  openInlineEditHistoryForm(histId) {
    this.openHistoryFormModal(histId, "inline");
  }

  renderExpiryTable() {
    const tbody = document.getElementById("occ-expiry-tbody");
    const countEl = document.getElementById("occ-expiry-count");
    if (!tbody) return;

    const list = this.getFilteredPermits(true);
    if (countEl) countEl.textContent = list.length;

    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:2.5rem; color:#94a3b8;">조건에 해당하는 점용현황이 없습니다.</td></tr>`;
      return;
    }

    tbody.innerHTML = list.map((p) => {
      const typeBadge = p.permit_type === "하천점용"
        ? `<span class="badge badge-blue" style="font-size:0.72rem;">하천</span>`
        : `<span class="badge badge-amber" style="font-size:0.72rem;">도로</span>`;
      const isTemp = p.occupancy_kind === "일시점용(연장불필요)";
      const tempBadge = isTemp
        ? `<div style="margin-top:3px;"><span style="background:#e0f2fe; color:#0369a1; border:1px solid #7dd3fc; padding:1px 5px; border-radius:4px; font-size:0.66rem; font-weight:700;">일시점용</span></div>`
        : "";
      const prevNo = p.prev_permit_no && p.prev_permit_no !== "-"
        ? `<div style="font-size:0.7rem; color:#64748b;">(전) ${this.esc(p.prev_permit_no)}</div>`
        : "";
      const expDisplay = p.expiry_type === "DATE" && p.expiry_date
        ? `<div style="font-weight:700; color:#0f172a; white-space:nowrap;">${this.esc(p.expiry_date)}</div><div style="font-size:0.7rem; color:#64748b; white-space:nowrap;">${this.esc(p.first_permit_date || "-")} ~</div>`
        : `<div style="font-weight:700; color:#475569; white-space:nowrap;">${this.esc(p.expiry_type || "-")}</div>`;

      return `
        <tr>
          <td style="text-align:center; white-space:nowrap;">${this.renderDDayBadge(p)}</td>
          <td style="text-align:center; white-space:nowrap;">${typeBadge}${tempBadge}</td>
          <td style="text-align:center; white-space:nowrap; font-weight:600; color:#334155;">${this.esc(p.region)}</td>
          <td style="word-break:keep-all;">
            <div style="font-weight:700; color:#0f172a; cursor:pointer; text-decoration:underline; text-decoration-color:#cbd5e1;" onclick="window.occupancyManager.openStationDetailFromList('${this.esc(p.station_code)}')">
              ${this.esc(p.station_name)}
            </div>
            <div style="font-size:0.72rem; color:#64748b; white-space:nowrap;">${this.esc(p.station_code)} · ${this.esc(p.river_grade)}</div>
          </td>
          <td style="word-break:keep-all;">
            <div style="font-weight:600; color:#1e293b;">${this.esc(p.permit_no || "-")}</div>
            ${prevNo}
          </td>
          <td style="word-break:keep-all; line-height:1.4;">
            <div style="font-size:0.78rem; font-weight:600; color:#1e293b;">${this.esc(p.permit_agency || "-")}</div>
            <div style="font-size:0.72rem; color:#475569;">신청: ${this.esc(p.applicant_agency || "-")}</div>
          </td>
          <td style="text-align:center; white-space:nowrap;">${expDisplay}</td>
          <td style="text-align:center; white-space:nowrap;">
            ${this.renderRenewalBadge(p.renewal_status)}
            ${p.renewal_memo ? `<div style="font-size:0.69rem; color:#475569; margin-top:2px; max-width:130px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${this.esc(p.renewal_memo)}">${this.esc(p.renewal_memo)}</div>` : ""}
          </td>
          <td>${this.renderRemarksHtml(p.remarks, true)}</td>
          <td style="text-align:center; white-space:nowrap;">
            <div style="display:inline-flex; gap:4px; justify-content:center; flex-wrap:nowrap;">
              ${isTemp ? `<button class="btn btn-outline btn-sm" style="padding:3px 7px; font-size:0.71rem; color:#0369a1; border-color:#7dd3fc; background:#f0f9ff; white-space:nowrap;" onclick="window.occupancyManager.archiveTemporaryPermit(${p.id})" title="공사·일시점용 종료 후 현행 목록에서 제외하고 과거이력으로 이관">📦 이관</button>` : ""}
              <button class="btn btn-primary btn-sm" style="padding:3px 7px; font-size:0.71rem; white-space:nowrap;" onclick="window.occupancyManager.openRenewalModal(${p.id})" title="연장·변경 신청상태 기록 또는 갱신 완료 처리">🔄 연장/변경</button>
              <button class="btn btn-outline btn-sm" style="padding:3px 7px; font-size:0.71rem; color:#1e40af; border-color:#93c5fd; background:#eff6ff; white-space:nowrap;" onclick="window.occupancyManager.openHistoryModal('${this.esc(p.station_code)}', '${this.esc(p.station_name)}', '${this.esc(p.permit_type)}')" title="해당 지점의 과거 점용이력 전체 보기">📜 이력(${p.historyCount})</button>
              <button class="btn btn-outline btn-sm" style="padding:3px 7px; font-size:0.71rem; white-space:nowrap;" onclick="window.occupancyManager.openFormModal(${p.id})" title="점용 내용 직접 수정">✏️</button>
              ${p.expiry_type === "DATE" && p.expiry_date && !isTemp ? `<button class="btn btn-outline btn-sm" style="padding:3px 7px; font-size:0.71rem; color:#047857; border-color:#a7f3d0; background:#ecfdf5; white-space:nowrap;" onclick="window.occupancyManager.registerRenewalSchedule(${p.id})" title="업무·점검 일정에 만료 60일 전 연장신청 일정 등록">📅</button>` : ""}
            </div>
          </td>
        </tr>
      `;
    }).join("");
  }

  renderLedgerTable() {
    const tbody = document.getElementById("occ-ledger-tbody");
    const countEl = document.getElementById("occ-ledger-count");
    if (!tbody) return;

    const list = this.getFilteredPermits();
    if (countEl) countEl.textContent = `${list.length}건`;

    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="12" style="text-align:center; padding:2.5rem; color:#94a3b8;">조건에 해당하는 점용관리대장 데이터가 없습니다.</td></tr>`;
      return;
    }

    tbody.innerHTML = list.map((p, idx) => {
      const typeBadge = p.permit_type === "하천점용"
        ? `<span class="badge badge-blue" style="font-size:0.71rem;">하천점용</span>`
        : `<span class="badge badge-amber" style="font-size:0.71rem;">도로점용</span>`;
      const isTemp = p.occupancy_kind === "일시점용(연장불필요)";
      const tempBadge = isTemp
        ? `<div style="margin-top:3px;"><span style="background:#e0f2fe; color:#0369a1; border:1px solid #7dd3fc; padding:1px 5px; border-radius:4px; font-size:0.66rem; font-weight:700;">일시점용</span></div>`
        : "";
      const areaStr = p.area_sqm !== null && p.area_sqm !== undefined && p.area_sqm !== "" ? `${Number(p.area_sqm).toLocaleString()}㎡` : "-";
      return `
        <tr>
          <td style="text-align:center; color:#64748b; white-space:nowrap;">${idx + 1}</td>
          <td style="text-align:center; white-space:nowrap;">${typeBadge}${tempBadge}</td>
          <td style="text-align:center; white-space:nowrap;">${this.esc(p.region)}</td>
          <td style="word-break:keep-all;">
            <div style="font-weight:700; color:#0f172a; cursor:pointer; text-decoration:underline; text-decoration-color:#cbd5e1;" onclick="window.occupancyManager.openStationDetailFromList('${this.esc(p.station_code)}')">
              ${this.esc(p.station_name)}
            </div>
            <div style="font-size:0.71rem; color:#64748b; white-space:nowrap;">${this.esc(p.station_code)} · ${this.esc(p.river_grade)}</div>
          </td>
          <td style="word-break:keep-all;">
            <div style="font-weight:600;">${this.esc(p.permit_no || "-")}</div>
            ${p.prev_permit_no && p.prev_permit_no !== "-" ? `<div style="font-size:0.7rem; color:#64748b;">전) ${this.esc(p.prev_permit_no)}</div>` : ""}
          </td>
          <td style="font-size:0.78rem; word-break:keep-all; line-height:1.4;">${this.esc(p.permit_agency || "-")}</td>
          <td style="font-size:0.78rem; font-weight:600; color:#1e3a8a; word-break:keep-all;">${this.esc(p.applicant_agency || "-")}</td>
          <td style="text-align:center; white-space:nowrap;">
            <div style="font-size:0.76rem; font-weight:600; white-space:nowrap;">${this.esc(p.period_text || "-")}</div>
            <div style="margin-top:3px;">${this.renderDDayBadge(p)}</div>
          </td>
          <td style="text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap;">${areaStr}</td>
          <td style="font-size:0.76rem; word-break:keep-all; line-height:1.45;">${this.esc(p.purpose || "-")}</td>
          <td>${this.renderRemarksHtml(p.remarks, true)}</td>
          <td style="text-align:center; white-space:nowrap;">
            <div style="display:inline-flex; gap:4px; justify-content:center; flex-wrap:nowrap;">
              ${isTemp ? `<button class="btn btn-outline btn-sm" style="padding:3px 7px; font-size:0.71rem; color:#0369a1; border-color:#7dd3fc; background:#f0f9ff; white-space:nowrap;" onclick="window.occupancyManager.archiveTemporaryPermit(${p.id})" title="공사·일시점용 종료 후 현행 목록에서 제외하고 과거이력으로 이관">📦</button>` : ""}
              <button class="btn btn-outline btn-sm" style="padding:3px 7px; font-size:0.71rem; color:#1e40af; border-color:#93c5fd; background:#eff6ff; white-space:nowrap;" onclick="window.occupancyManager.openHistoryModal('${this.esc(p.station_code)}', '${this.esc(p.station_name)}', 'ALL')">📜 이력(${p.stationHistoryTotal})</button>
              <button class="btn btn-outline btn-sm" style="padding:3px 7px; font-size:0.71rem; white-space:nowrap;" onclick="window.occupancyManager.openFormModal(${p.id})">✏️ 수정</button>
              <button class="btn btn-primary btn-sm" style="padding:3px 7px; font-size:0.71rem; white-space:nowrap;" onclick="window.occupancyManager.openRenewalModal(${p.id})">🔄</button>
            </div>
          </td>
        </tr>
      `;
    }).join("");
  }

  openStationDetailFromList(stationCode) {
    if (!window.dataManager || !window.modalManager) return;
    const all = window.dataManager.getAll ? window.dataManager.getAll() : (window.dataManager.stations || []);
    const st = all.find((s) => String(s.code) === String(stationCode));
    if (st) {
      window.modalManager.openDetail(st.id);
    } else if (window.app?.showToast) {
      window.app.showToast(`관측소(${stationCode}) 제원 정보를 찾을 수 없습니다.`, "warning");
    }
  }

  // =========================================================================
  // 1. 관측지점 제원 모달 내 점용현황 섹션 렌더링
  // =========================================================================
  async loadStationDetailOccupancy(st) {
    const container = document.getElementById(`station-occupancy-container-${st.id}`);
    if (!container) return;

    try {
      const data = await this._api(`/occupancy/station/${encodeURIComponent(st.code || st.id)}`);
      const permits = data.permits || [];
      const history = data.history || [];

      const safeName = this.esc(st.name || "");
      const safeCode = this.esc(st.code || "");

      let html = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; flex-wrap:wrap; gap:6px;">
          <div style="font-size:0.8rem; color:#475569;">
            현행 점용허가 <b>${permits.length}건</b> · 과거 점용이력 <b>${history.length}건</b>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" class="btn btn-outline btn-sm" style="font-size:0.74rem; padding:3px 10px; color:#1e40af; border-color:#93c5fd; background:#eff6ff; font-weight:700;"
              onclick="window.occupancyManager.openHistoryModal('${safeCode}', '${safeName}', 'ALL')">
              📜 과거 점용이력 보기 (${history.length}건)
            </button>
            <button type="button" class="btn btn-primary btn-sm" style="font-size:0.74rem; padding:3px 10px;"
              onclick="window.occupancyManager.openFormModal(null, '${safeCode}')">
              ➕ 점용 등록
            </button>
          </div>
        </div>
      `;

      if (permits.length === 0) {
        html += `<div style="padding:0.9rem; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:8px; text-align:center; color:#64748b; font-size:0.82rem;">등록된 하천·도로 점용허가가 없습니다.</div>`;
      } else {
        html += permits.map((p) => {
          const isRiver = p.permit_type === "하천점용";
          const borderCol = p.expiryBucket === "expired" ? "#fca5a5" : (p.expiryBucket === "urgent_90" ? "#fdba74" : "#e2e8f0");
          const hasRemarks = this.hasUiRemarks(p);
          return `
            <div style="border:1px solid ${borderCol}; border-radius:10px; padding:10px 12px; margin-bottom:8px; background:#ffffff;">
              <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:7px;">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; flex:1; min-width:0;">
                  <span class="badge ${isRiver ? "badge-blue" : "badge-amber"}" style="font-weight:700; white-space:nowrap;">${this.esc(p.permit_type)}</span>
                  ${p.occupancy_kind === "일시점용(연장불필요)" ? `<span style="background:#e0f2fe; color:#0369a1; border:1px solid #7dd3fc; padding:1px 7px; border-radius:999px; font-size:0.69rem; font-weight:800; white-space:nowrap;">일시점용·연장불필요</span>` : ""}
                  ${this.renderDDayBadge(p)}
                  ${this.renderRenewalBadge(p.renewal_status)}
                  <b style="color:#0f172a; font-size:0.86rem; word-break:keep-all;">${this.esc(p.permit_no || "-")}</b>
                  ${p.prev_permit_no && p.prev_permit_no !== "-" ? `<span style="font-size:0.73rem; color:#64748b; word-break:keep-all;">(변경전: ${this.esc(p.prev_permit_no)})</span>` : ""}
                </div>
                <div style="display:flex; gap:5px; flex-shrink:0; white-space:nowrap;">
                  ${p.occupancy_kind === "일시점용(연장불필요)" ? `<button type="button" class="btn btn-outline btn-sm" style="font-size:0.72rem; padding:2px 8px; color:#0369a1; border-color:#7dd3fc; background:#f0f9ff; white-space:nowrap;" onclick="window.occupancyManager.archiveTemporaryPermit(${p.id})">📦 종료·이력이관</button>` : ""}
                  <button type="button" class="btn btn-primary btn-sm" style="font-size:0.72rem; padding:2px 8px; white-space:nowrap;" onclick="window.occupancyManager.openRenewalModal(${p.id})">🔄 연장/변경</button>
                  <button type="button" class="btn btn-outline btn-sm" style="font-size:0.72rem; padding:2px 8px; white-space:nowrap;" onclick="window.occupancyManager.openFormModal(${p.id})">✏️ 수정</button>
                </div>
              </div>
              <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:4px 14px; font-size:0.78rem; color:#334155; word-break:keep-all; line-height:1.45;">
                <div><span style="color:#64748b;">허가기관:</span> <b>${this.esc(p.permit_agency || "-")}</b></div>
                <div><span style="color:#64748b;">신청기관:</span> <b>${this.esc(p.applicant_agency || "-")}</b></div>
                <div><span style="color:#64748b;">점용기간:</span> <b style="white-space:nowrap;">${this.esc(p.period_text || "-")}</b></div>
                <div><span style="color:#64748b;">점용면적:</span> <b style="white-space:nowrap;">${p.area_sqm !== null && p.area_sqm !== undefined ? `${p.area_sqm}㎡` : "-"}</b></div>
                <div><span style="color:#64748b;">승계여부:</span> ${this.esc(p.succession_status || "-")}${p.succession_date ? ` (${this.esc(p.succession_date)})` : ""}</div>
                <div style="grid-column: 1 / -1;"><span style="color:#64748b;">점용내용:</span> ${this.esc(p.purpose || "-")}</div>
              </div>
              ${hasRemarks ? `
                <div style="margin-top:6px; padding:6px 9px; background:#fffbeb; border:1px solid #fde68a; border-radius:6px; font-size:0.76rem;">
                  <span style="font-weight:700; color:#92400e; margin-right:6px;">📌 특이사항(비고):</span>
                  ${this.renderRemarksHtml(p.remarks, false)}
                </div>
              ` : ""}
            </div>
          `;
        }).join("");
      }

      container.innerHTML = html;
    } catch (err) {
      container.innerHTML = `<div style="padding:0.75rem; color:#dc2626; font-size:0.8rem;">점용현황을 불러오지 못했습니다: ${this.esc(err.message)}</div>`;
    }
  }

  // =========================================================================
  // 2. 점용허가 신규 등록 / 직접 수정 모달
  // =========================================================================
  _populateStationSelect(selectedCode = "") {
    const sel = document.getElementById("occ-form-station-select");
    if (!sel) return;
    const all = window.dataManager ? (window.dataManager.getAll ? window.dataManager.getAll() : (window.dataManager.stations || [])) : [];
    const sorted = [...all].sort((a, b) => String(a.region || "").localeCompare(String(b.region || ""), "ko") || String(a.name || "").localeCompare(String(b.name || ""), "ko"));
    sel.innerHTML = `<option value="">-- 관측소 선택 (선택 시 코드/권역 자동 입력) --</option>` +
      sorted.map((s) => `<option value="${this.esc(s.code)}" data-name="${this.esc(s.name)}" data-region="${this.esc(s.region)}" data-river="${this.esc(s.river)}" data-year="${this.esc(s.installYear || "")}">[${this.esc(s.region)}] ${this.esc(s.name)} (${this.esc(s.code)})</option>`).join("");
    if (selectedCode) sel.value = String(selectedCode);
  }

  onStationSelectChange() {
    const sel = document.getElementById("occ-form-station-select");
    if (!sel || !sel.value) return;
    const opt = sel.options[sel.selectedIndex];
    document.getElementById("occ-form-station-code").value = sel.value;
    document.getElementById("occ-form-station-name").value = opt.dataset.name || "";
    document.getElementById("occ-form-region").value = opt.dataset.region || "";
    if (!document.getElementById("occ-form-basin").value) {
      document.getElementById("occ-form-basin").value = opt.dataset.region || "";
    }
    if (!document.getElementById("occ-form-river-grade").value && opt.dataset.river) {
      document.getElementById("occ-form-river-grade").value = opt.dataset.river;
    }
    if (!document.getElementById("occ-form-install-year").value && opt.dataset.year) {
      document.getElementById("occ-form-install-year").value = opt.dataset.year;
    }
  }

  onExpiryTypeChange() {
    const type = document.getElementById("occ-form-expiry-type")?.value || "DATE";
    const dateInput = document.getElementById("occ-form-expiry-date");
    if (dateInput) {
      dateInput.disabled = type !== "DATE";
      if (type !== "DATE") dateInput.value = "";
    }
  }

  async openFormModal(id = null, presetStationCode = "") {
    const modal = document.getElementById("occupancy-form-modal");
    if (!modal) return;

    if (id && this.permits.length === 0) {
      await this.loadData();
    }
    const existing = id ? this.permits.find((p) => Number(p.id) === Number(id)) : null;

    this._populateStationSelect(existing ? existing.station_code : presetStationCode);
    document.getElementById("occ-form-id").value = existing ? existing.id : "";
    document.getElementById("occ-form-title").textContent = existing
      ? `✏️ 점용허가 수정 — ${existing.station_name} (${existing.permit_type})`
      : "➕ 신규 점용허가 등록";

    const setVal = (elId, v) => {
      const el = document.getElementById(elId);
      if (el) el.value = v ?? "";
    };

    if (existing) {
      setVal("occ-form-permit-type", existing.permit_type || "하천점용");
      setVal("occ-form-station-code", existing.station_code || "");
      setVal("occ-form-station-name", existing.station_name || "");
      setVal("occ-form-region", existing.region || "");
      setVal("occ-form-basin", existing.basin || "");
      setVal("occ-form-river-grade", existing.river_grade || "");
      setVal("occ-form-install-year", existing.install_year || "");
      setVal("occ-form-occupancy-year", existing.occupancy_year || "");
      setVal("occ-form-permit-no", existing.permit_no || "");
      setVal("occ-form-prev-permit-no", existing.prev_permit_no || "-");
      setVal("occ-form-permit-agency", existing.permit_agency || "");
      setVal("occ-form-applicant-agency", existing.applicant_agency || "");
      setVal("occ-form-first-date", existing.first_permit_date && existing.first_permit_date !== "-" ? existing.first_permit_date : "");
      setVal("occ-form-expiry-type", existing.expiry_type || "DATE");
      setVal("occ-form-expiry-date", existing.expiry_date || "");
      setVal("occ-form-area", existing.area_sqm ?? "");
      setVal("occ-form-purpose", existing.purpose || "");
      setVal("occ-form-succession-status", existing.succession_status || "");
      setVal("occ-form-succession-date", existing.succession_date || "");
      setVal("occ-form-occupancy-kind", existing.occupancy_kind || "정기(연장대상)");
      setVal("occ-form-renewal-status", existing.renewal_status || "해당없음");
      setVal("occ-form-renewal-memo", existing.renewal_memo || "");
      setVal("occ-form-remarks", existing.remarks && existing.remarks !== "-" ? existing.remarks : "");
      setVal("occ-form-verify-memo", existing.verify_memo && existing.verify_memo !== "-" ? existing.verify_memo : "");
      document.getElementById("occ-form-delete-btn").style.display = "inline-flex";
      document.getElementById("occ-form-init-hist-wrap").style.display = "none";
    } else {
      setVal("occ-form-permit-type", "하천점용");
      setVal("occ-form-station-code", "");
      setVal("occ-form-station-name", "");
      setVal("occ-form-region", "");
      setVal("occ-form-basin", "");
      setVal("occ-form-river-grade", "");
      setVal("occ-form-install-year", "");
      setVal("occ-form-occupancy-year", String(new Date().getFullYear()));
      setVal("occ-form-permit-no", "");
      setVal("occ-form-prev-permit-no", "-");
      setVal("occ-form-permit-agency", "");
      setVal("occ-form-applicant-agency", "한강홍수통제소");
      setVal("occ-form-first-date", "");
      setVal("occ-form-expiry-type", "DATE");
      setVal("occ-form-expiry-date", "");
      setVal("occ-form-area", "");
      setVal("occ-form-purpose", "자동유량측정시설 설치");
      setVal("occ-form-succession-status", "당초 통제소명의");
      setVal("occ-form-succession-date", "");
      setVal("occ-form-occupancy-kind", "정기(연장대상)");
      setVal("occ-form-renewal-status", "해당없음");
      setVal("occ-form-renewal-memo", "");
      setVal("occ-form-remarks", "");
      setVal("occ-form-verify-memo", "");
      document.getElementById("occ-form-delete-btn").style.display = "none";
      document.getElementById("occ-form-init-hist-wrap").style.display = "flex";
      const chk = document.getElementById("occ-form-add-init-hist");
      if (chk) chk.checked = true;
      if (presetStationCode) this.onStationSelectChange();
    }

    this.onExpiryTypeChange();
    modal.classList.add("active");
  }

  closeFormModal() {
    document.getElementById("occupancy-form-modal")?.classList.remove("active");
  }

  async saveFormModal(event) {
    if (event) event.preventDefault();
    const id = document.getElementById("occ-form-id").value;
    const payload = {
      permit_type: document.getElementById("occ-form-permit-type").value,
      station_code: document.getElementById("occ-form-station-code").value.trim(),
      station_name: document.getElementById("occ-form-station-name").value.trim(),
      region: document.getElementById("occ-form-region").value.trim(),
      basin: document.getElementById("occ-form-basin").value.trim(),
      river_grade: document.getElementById("occ-form-river-grade").value.trim(),
      install_year: document.getElementById("occ-form-install-year").value,
      occupancy_year: document.getElementById("occ-form-occupancy-year").value.trim(),
      permit_no: document.getElementById("occ-form-permit-no").value.trim(),
      prev_permit_no: document.getElementById("occ-form-prev-permit-no").value.trim() || "-",
      permit_agency: document.getElementById("occ-form-permit-agency").value.trim(),
      applicant_agency: document.getElementById("occ-form-applicant-agency").value.trim(),
      first_permit_date: document.getElementById("occ-form-first-date").value,
      expiry_type: document.getElementById("occ-form-expiry-type").value,
      expiry_date: document.getElementById("occ-form-expiry-date").value,
      area_sqm: document.getElementById("occ-form-area").value,
      purpose: document.getElementById("occ-form-purpose").value.trim(),
      succession_status: document.getElementById("occ-form-succession-status").value.trim(),
      succession_date: document.getElementById("occ-form-succession-date").value,
      occupancy_kind: document.getElementById("occ-form-occupancy-kind")?.value || "정기(연장대상)",
      renewal_status: document.getElementById("occ-form-renewal-status").value,
      renewal_memo: document.getElementById("occ-form-renewal-memo").value.trim(),
      remarks: document.getElementById("occ-form-remarks").value.trim() || "-",
      verify_memo: document.getElementById("occ-form-verify-memo").value.trim() || "-",
      addInitialHistory: !id && Boolean(document.getElementById("occ-form-add-init-hist")?.checked)
    };

    if (!payload.station_code || !payload.station_name) {
      alert("관측소명과 관측소코드를 입력해주세요.");
      return;
    }

    try {
      if (id) {
        await this._api(`/occupancy/permits/${id}`, { method: "PUT", body: JSON.stringify(payload) });
        if (window.app?.showToast) window.app.showToast("점용허가 정보가 수정되었습니다.", "success");
      } else {
        await this._api("/occupancy/permits", { method: "POST", body: JSON.stringify(payload) });
        if (window.app?.showToast) window.app.showToast("신규 점용허가가 등록되었습니다.", "success");
      }
      this.closeFormModal();
      await this.loadData();
      this._refreshOpenStationDetailModal();
    } catch (err) {
      alert(`저장 중 오류가 발생했습니다: ${err.message}`);
    }
  }

  async deleteCurrentPermit() {
    const id = document.getElementById("occ-form-id").value;
    if (!id) return;
    if (!confirm("정말로 이 점용허가 항목을 삭제하시겠습니까?")) return;
    try {
      await this._api(`/occupancy/permits/${id}`, { method: "DELETE" });
      if (window.app?.showToast) window.app.showToast("점용허가가 삭제되었습니다.", "success");
      this.closeFormModal();
      await this.loadData();
      this._refreshOpenStationDetailModal();
    } catch (err) {
      alert(`삭제 실패: ${err.message}`);
    }
  }

  async archiveTemporaryPermit(id) {
    const p = this.permits.find((x) => Number(x.id) === Number(id));
    if (!p) return;
    const msg = `[${p.station_name} / ${p.permit_type} (${p.permit_no || "-"})]\n일시점용 기간 종료에 따라 현행 연장관리 목록에서 제외하고 과거 점용이력으로 이관하시겠습니까?`;
    if (!confirm(msg)) return;
    try {
      await this._api(`/occupancy/permits/${id}/archive-temp`, { method: "POST" });
      if (window.app?.showToast) window.app.showToast("일시점용 건을 과거이력으로 이관했습니다.", "success");
      await this.loadData();
      if (this.selectedStationCode) this.loadAndRenderSelectedStationDetail(this.selectedStationCode);
      this._refreshOpenStationDetailModal();
    } catch (err) {
      alert(`이력 이관 실패: ${err.message}`);
    }
  }

  // =========================================================================
  // 3. 연장 / 변경 처리 모달 (자동 변경전 허가번호 이동 + 과거이력 기록)
  // =========================================================================
  async openRenewalModal(id) {
    const modal = document.getElementById("occupancy-renewal-modal");
    if (!modal) return;
    if (this.permits.length === 0) await this.loadData();
    const p = this.permits.find((x) => Number(x.id) === Number(id));
    if (!p) return;

    this._currentRenewalOriginalRemarks = p.remarks && p.remarks !== "-" ? p.remarks : "";
    this._currentRenewalSource = p;

    document.getElementById("occ-ren-id").value = p.id;
    document.getElementById("occ-ren-summary").innerHTML = `
      <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
        <span class="badge ${p.permit_type === "하천점용" ? "badge-blue" : "badge-amber"}">${this.esc(p.permit_type)}</span>
        <b>${this.esc(p.station_name)}</b> (${this.esc(p.station_code)})
        ${this.renderDDayBadge(p)}
        ${this.renderRenewalBadge(p.renewal_status)}
      </div>
      <div style="font-size:0.78rem; color:#475569; margin-top:5px; line-height:1.45;">
        직전 허가번호: <b>${this.esc(p.permit_no || "-")}</b> · 허가기관: <b>${this.esc(p.permit_agency || "-")}</b><br>
        현행 점용기간: <b>${this.esc(p.period_text || "-")}</b> · 만료: <b>${this.esc(p.expiry_date || p.expiry_type)}</b>
      </div>
    `;

    // 이미 연장준비·연장신청중·변경신청중이면 바로 '② 새 허가증 등록(완료)' 탭으로 오픈
    const inProgress = ["연장준비", "연장신청중", "변경신청중"].includes(p.renewal_status);
    const defaultMode = inProgress ? "complete" : "status_only";

    document.getElementById("occ-ren-status").value = inProgress ? p.renewal_status : "연장신청중";
    document.getElementById("occ-ren-memo").value = inProgress ? "" : (p.renewal_memo || "");
    document.getElementById("occ-ren-new-permit-no").value = p.permit_no || "";
    document.getElementById("occ-ren-new-agency").value = p.permit_agency || "";
    document.getElementById("occ-ren-new-applicant").value = p.applicant_agency || "";
    document.getElementById("occ-ren-new-start").value = p.first_permit_date && p.first_permit_date !== "-" ? p.first_permit_date : "";
    document.getElementById("occ-ren-new-expiry-type").value = p.expiry_type || "DATE";
    document.getElementById("occ-ren-new-expiry-date").value = p.expiry_date || "";
    document.getElementById("occ-ren-new-area").value = p.area_sqm ?? "";
    document.getElementById("occ-ren-new-purpose").value = p.purpose || "";
    document.getElementById("occ-ren-issue-date").value = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    document.getElementById("occ-ren-hist-type").value = "기간연장 허가(시스템갱신)";

    const hasInProgressTag = this._currentRenewalOriginalRemarks.includes("[연장진행]");
    const cleanWrap = document.getElementById("occ-ren-tag-clean-wrap");
    const cleanChk = document.getElementById("occ-ren-clean-tag");
    if (cleanWrap) cleanWrap.style.display = hasInProgressTag ? "inline-flex" : "none";
    if (cleanChk) cleanChk.checked = true;

    this.setRenewalMode(defaultMode);
    this.onRenewalExpiryTypeChange();
    modal.classList.add("active");
  }

  setRenewalMode(mode) {
    const val = mode === "complete" ? "complete" : "status_only";
    const modeInput = document.getElementById("occ-ren-mode");
    if (modeInput) modeInput.value = val;

    const btnStatus = document.getElementById("occ-ren-tab-status");
    const btnComp = document.getElementById("occ-ren-tab-complete");
    if (btnStatus) {
      const active = val === "status_only";
      btnStatus.style.borderColor = active ? "#1e40af" : "#cbd5e1";
      btnStatus.style.background = active ? "#eff6ff" : "#ffffff";
      btnStatus.style.color = active ? "#1e3a8a" : "#475569";
    }
    if (btnComp) {
      const active = val === "complete";
      btnComp.style.borderColor = active ? "#1e40af" : "#cbd5e1";
      btnComp.style.background = active ? "#eff6ff" : "#ffffff";
      btnComp.style.color = active ? "#1e3a8a" : "#475569";
    }

    const completeBox = document.getElementById("occ-ren-complete-fields");
    const statusBox = document.getElementById("occ-ren-status-fields");
    if (completeBox) completeBox.style.display = val === "complete" ? "block" : "none";
    if (statusBox) statusBox.style.display = val === "status_only" ? "block" : "none";

    const submitBtn = document.getElementById("occ-ren-submit-btn");
    if (submitBtn) {
      submitBtn.textContent = val === "complete" ? "✅ 새 허가증 반영 (갱신완료)" : "✅ 진행상태 저장";
    }
    this.previewCleanedRemarks();
  }

  previewCleanedRemarks() {
    const mode = document.getElementById("occ-ren-mode")?.value || "status_only";
    const area = document.getElementById("occ-ren-new-remarks");
    const cleanChk = document.getElementById("occ-ren-clean-tag");
    if (!area) return;
    const orig = this._currentRenewalOriginalRemarks || "";
    if (mode === "complete" && cleanChk && cleanChk.checked && orig.includes("[연장진행]")) {
      area.value = orig.replace(/\[연장진행\]/g, "[연장완료]");
    } else if (!area.value || area.value === orig.replace(/\[연장진행\]/g, "[연장완료]")) {
      area.value = orig;
    }
  }

  onRenewalExpiryTypeChange() {
    const type = document.getElementById("occ-ren-new-expiry-type")?.value || "DATE";
    const dateInput = document.getElementById("occ-ren-new-expiry-date");
    if (dateInput) {
      dateInput.disabled = type !== "DATE";
      if (type !== "DATE") dateInput.value = "";
    }
  }

  extendRenewalExpiry(years, yearEnd = false) {
    document.getElementById("occ-ren-new-expiry-type").value = "DATE";
    this.onRenewalExpiryTypeChange();
    const curVal = document.getElementById("occ-ren-new-expiry-date").value ||
      document.getElementById("occ-ren-new-start").value ||
      new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    const parts = curVal.split("-").map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return;
    const targetYear = parts[0] + years;
    const nextDate = yearEnd
      ? `${targetYear}-12-31`
      : `${targetYear}-${String(parts[1]).padStart(2, "0")}-${String(parts[2]).padStart(2, "0")}`;
    document.getElementById("occ-ren-new-expiry-date").value = nextDate;
  }

  onRenewalModeChange() {
    this.setRenewalMode(document.getElementById("occ-ren-mode")?.value || "status_only");
  }

  closeRenewalModal() {
    document.getElementById("occupancy-renewal-modal")?.classList.remove("active");
  }

  async submitRenewalModal(event) {
    if (event) event.preventDefault();
    const id = document.getElementById("occ-ren-id").value;
    const mode = document.getElementById("occ-ren-mode").value;
    const payload = {
      action_mode: mode,
      renewal_status: mode === "complete" ? "갱신완료" : document.getElementById("occ-ren-status").value,
      renewal_memo: document.getElementById("occ-ren-memo").value.trim(),
      issue_date: document.getElementById("occ-ren-issue-date").value,
      record_history: Boolean(document.getElementById("occ-ren-record-hist")?.checked),
      new_permit_no: document.getElementById("occ-ren-new-permit-no").value.trim(),
      new_permit_agency: document.getElementById("occ-ren-new-agency").value.trim(),
      new_start_date: document.getElementById("occ-ren-new-start").value,
      new_expiry_type: document.getElementById("occ-ren-new-expiry-type").value,
      new_expiry_date: document.getElementById("occ-ren-new-expiry-date").value,
      new_area_sqm: document.getElementById("occ-ren-new-area").value,
      new_applicant_agency: document.getElementById("occ-ren-new-applicant").value.trim(),
      new_purpose: document.getElementById("occ-ren-new-purpose").value.trim(),
      new_remarks: document.getElementById("occ-ren-new-remarks").value.trim() || "-",
      history_type: document.getElementById("occ-ren-hist-type").value
    };

    try {
      await this._api(`/occupancy/permits/${id}/renewal`, { method: "POST", body: JSON.stringify(payload) });
      if (window.app?.showToast) {
        window.app.showToast(
          mode === "complete"
            ? "새 허가증이 반영되었으며 직전·갱신 이력이 과거이력에 모두 기록되었습니다."
            : "연장·변경 진행상태가 업데이트되었습니다.",
          "success"
        );
      }
      this.closeRenewalModal();
      await this.loadData();
      this._refreshOpenStationDetailModal();
    } catch (err) {
      alert(`처리 중 오류: ${err.message}`);
    }
  }

  // =========================================================================
  // 4. 지점별 과거 점용이력 모달
  // =========================================================================
  async openHistoryModal(stationCode, stationName, permitType = "ALL") {
    const modal = document.getElementById("occupancy-history-modal");
    if (!modal) return;
    this.currentHistoryContext = { stationCode, stationName, permitType };

    document.getElementById("occ-hist-modal-title").textContent = `📜 과거 점용이력 — ${stationName} (${stationCode})`;
    this.closeHistoryForm();

    modal.classList.add("active");
    await this.loadHistoryModalList(permitType);
  }

  async loadHistoryModalList(permitType = "ALL") {
    if (!this.currentHistoryContext) return;
    this.currentHistoryContext.permitType = permitType;

    document.querySelectorAll(".occ-hist-filter-btn").forEach((btn) => {
      const active = btn.dataset.ptype === permitType;
      btn.style.background = active ? "#1e40af" : "#ffffff";
      btn.style.color = active ? "#ffffff" : "#475569";
      btn.style.borderColor = active ? "#1e40af" : "#cbd5e1";
    });

    const container = document.getElementById("occ-hist-list-container");
    container.innerHTML = `<div style="text-align:center; padding:2rem; color:#64748b;">⏳ 과거 점용이력을 불러오는 중...</div>`;

    try {
      const { stationCode } = this.currentHistoryContext;
      const data = await this._api(`/occupancy/history?stationCode=${encodeURIComponent(stationCode)}&permitType=${encodeURIComponent(permitType)}`);
      this.currentHistoryRows = data.history || [];
      this.renderHistoryModalRows();
    } catch (err) {
      container.innerHTML = `<div style="text-align:center; padding:2rem; color:#dc2626;">조회 실패: ${this.esc(err.message)}</div>`;
    }
  }

  renderHistoryModalRows() {
    const container = document.getElementById("occ-hist-list-container");
    if (!container) return;
    const modalBtn = document.getElementById("occ-hist-sort-toggle-btn");
    if (modalBtn) modalBtn.textContent = this.historySortDir === "desc" ? "정렬: 최신순 ▼" : "정렬: 과거순 ▲";

    const rows = this._sortHistoryRows(this.currentHistoryRows || [], this.historySortDir);
    document.getElementById("occ-hist-total-badge").textContent = `총 ${rows.length}건`;

    const stationPermits = this.currentHistoryContext
      ? this.permits.filter((p) => String(p.station_code) === String(this.currentHistoryContext.stationCode))
      : [];
    container.innerHTML = this._renderHistoryCardsHtml(rows, stationPermits, "modal");
  }

  openHistoryFormModal(histId = null, source = "modal") {
    const formModal = document.getElementById("occupancy-history-form-modal");
    const fieldsEl = document.getElementById("occ-hist-form-fields");
    const bannerEl = document.getElementById("occ-hist-form-station-banner");
    if (!formModal || !fieldsEl) return;

    let stationCode = "", stationName = "", permitType = "하천점용";
    let item = null;

    if (source === "inline") {
      stationCode = String(this.selectedStationCode || "").trim();
      const stPermit = this.permits.find((p) => String(p.station_code).trim() === stationCode);
      stationName = stPermit ? stPermit.station_name : "";
      permitType = this.stationHistPermitFilter === "도로점용" ? "도로점용" : "하천점용";
      if (histId) {
        item = (this.selectedStationHistory || []).find((r) => Number(r.id) === Number(histId)) || null;
      }
    } else {
      stationCode = String(this.currentHistoryContext?.stationCode || "").trim();
      stationName = this.currentHistoryContext?.stationName || "";
      permitType = this.currentHistoryContext?.permitType === "도로점용" ? "도로점용" : "하천점용";
      if (histId) {
        item = (this.currentHistoryRows || []).find((r) => Number(r.id) === Number(histId)) || null;
      }
    }
    if (histId && !item) return;

    this.historyFormContext = {
      source,
      stationCode,
      stationName,
      permitType: item ? item.permit_type : permitType,
      editId: item ? item.id : null,
      existingNotePath: item ? (item.note_path || "") : ""
    };

    document.getElementById("occ-hist-edit-id").value = item ? item.id : "";
    document.getElementById("occ-hist-form-title").textContent = item
      ? `✏️ 과거 점용이력 수정 (#${item.id})`
      : "➕ 신규 점용이력 추가";
    document.getElementById("occ-hist-submit-btn").textContent = item ? "수정 저장" : "저장";
    if (bannerEl) {
      bannerEl.textContent = `📍 대상 관측소: ${stationName || "-"} (${stationCode || "-"})`;
    }

    fieldsEl.innerHTML = this._buildStructuredHistoryFieldsHtml("occ-hist", item, this.historyFormContext.permitType);
    formModal.classList.add("active");
  }

  closeHistoryFormModal() {
    document.getElementById("occupancy-history-form-modal")?.classList.remove("active");
    const idEl = document.getElementById("occ-hist-edit-id");
    if (idEl) idEl.value = "";
    this.historyFormContext = null;
  }

  toggleAddHistoryForm() {
    this.openHistoryFormModal(null, "modal");
  }

  openEditHistoryForm(histId) {
    this.openHistoryFormModal(histId, "modal");
  }

  closeHistoryForm() {
    this.closeHistoryFormModal();
  }

  async submitHistoryForm(event) {
    if (event) event.preventDefault();
    const ctx = this.historyFormContext || (this.currentHistoryContext ? { ...this.currentHistoryContext, source: "modal" } : null);
    if (!ctx || !ctx.stationCode) return;

    const editId = document.getElementById("occ-hist-edit-id")?.value;
    const payload = this._collectStructuredHistoryPayload(
      "occ-hist",
      ctx.stationCode,
      ctx.stationName
    );
    if (!payload) return;
    try {
      if (editId) {
        await this._api(`/occupancy/history/${editId}`, { method: "PUT", body: JSON.stringify(payload) });
        if (window.app?.showToast) window.app.showToast("과거 점용이력이 수정되었습니다.", "success");
      } else {
        await this._api("/occupancy/history", { method: "POST", body: JSON.stringify(payload) });
        if (window.app?.showToast) window.app.showToast("과거 점용이력이 추가되었습니다.", "success");
      }
      this.closeHistoryFormModal();
      const histModal = document.getElementById("occupancy-history-modal");
      if (histModal && histModal.classList.contains("active") && this.currentHistoryContext) {
        await this.loadHistoryModalList(this.currentHistoryContext.permitType);
      }
      await this.loadData();
      this._refreshOpenStationDetailModal();
    } catch (err) {
      alert(`이력 저장 실패: ${err.message}`);
    }
  }

  async deleteHistoryItem(histId) {
    if (!confirm("이 과거 이력 항목을 삭제하시겠습니까?")) return;
    try {
      await this._api(`/occupancy/history/${histId}`, { method: "DELETE" });
      if (window.app?.showToast) window.app.showToast("과거 점용이력이 삭제되었습니다.", "success");
      const histModal = document.getElementById("occupancy-history-modal");
      if (histModal && histModal.classList.contains("active") && this.currentHistoryContext) {
        await this.loadHistoryModalList(this.currentHistoryContext.permitType);
      }
      await this.loadData();
      this._refreshOpenStationDetailModal();
    } catch (err) {
      alert(`삭제 실패: ${err.message}`);
    }
  }

  closeHistoryModal() {
    document.getElementById("occupancy-history-modal")?.classList.remove("active");
  }

  // =========================================================================
  // 5. 업무·점검 일정 1클릭 등록 연계
  // =========================================================================
  async registerRenewalSchedule(permitId) {
    const p = this.permits.find((x) => Number(x.id) === Number(permitId));
    if (!p || !p.expiry_date) return;

    // 만료 60일 전 계산 (이미 지났으면 오늘 날짜)
    const expMs = new Date(`${p.expiry_date}T00:00:00+09:00`).getTime();
    const targetMs = Math.max(Date.now(), expMs - 60 * 86400000);
    const targetDate = new Date(targetMs + 9 * 3600000).toISOString().slice(0, 10);

    const title = `[${p.permit_type} 연장신청] ${p.station_name} (${p.permit_no || "-"})`;
    if (!confirm(`업무·점검 일정에 아래 일정을 등록하시겠습니까?\n\n• 제목: ${title}\n• 예정일: ${targetDate} (만료일: ${p.expiry_date})\n• 허가기관: ${p.permit_agency || "-"}`)) {
      return;
    }

    try {
      await this._api("/schedules", {
        method: "POST",
        body: JSON.stringify({
          title,
          category: "행정/점용연장",
          startDate: targetDate,
          endDate: targetDate,
          region: p.region || "전국",
          stationName: p.station_name,
          assignee: window.apiClient?.user?.name || "담당자",
          description: `허가기관: ${p.permit_agency || "-"} / 신청기관: ${p.applicant_agency || "-"} / 만료일: ${p.expiry_date} / 비고: ${this.getUiRemarks(p.remarks) || "-"}`
        })
      });
      if (window.app?.showToast) window.app.showToast(`업무 일정(${targetDate})에 연장 신청 일정이 등록되었습니다.`, "success");
    } catch (err) {
      alert(`일정 등록 실패: ${err.message}`);
    }
  }

  _refreshOpenStationDetailModal() {
    const modal = document.getElementById("detail-modal");
    if (modal && modal.classList.contains("active") && window.modalManager?.currentStationId) {
      const st = window.dataManager?.getById(window.modalManager.currentStationId);
      if (st) this.loadStationDetailOccupancy(st);
    }
  }

  // =========================================================================
  // 6. 엑셀 다운로드 & 업로드 (KIHS 서식 기반 3시트: 하천점용 · 도로점용 · 과거이력포함 점용현황)
  // =========================================================================
  async exportExcel() {
    if (typeof XLSX === "undefined") {
      alert("엑셀 라이브러리(XLSX)가 로드되지 않았습니다.");
      return;
    }
    try {
      const data = await this._api("/occupancy/export-data");
      const { permits, history } = data;
      const wb = XLSX.utils.book_new();

      const headerStyle = {
        font: { name: "맑은 고딕", sz: 12, bold: true, color: { rgb: "000000" } },
        fill: { patternType: "solid", fgColor: { rgb: "BFBFBF" } },
        alignment: { horizontal: "center", vertical: "center", wrapText: true },
        border: {
          top: { style: "thick", color: { rgb: "000000" } },
          bottom: { style: "double", color: { rgb: "000000" } },
          left: { style: "thin", color: { rgb: "000000" } },
          right: { style: "thin", color: { rgb: "000000" } }
        }
      };

      const makeBodyStyle = (fillRgb = null, bold = false, fontRgb = "000000", horiz = "center") => {
        const s = {
          font: { name: "맑은 고딕", sz: 11, bold, color: { rgb: fontRgb } },
          alignment: { horizontal: horiz, vertical: "center", wrapText: true },
          border: {
            top: { style: "thin", color: { rgb: "000000" } },
            bottom: { style: "thin", color: { rgb: "000000" } },
            left: { style: "thin", color: { rgb: "000000" } },
            right: { style: "thin", color: { rgb: "000000" } }
          }
        };
        if (fillRgb) {
          s.fill = { patternType: "solid", fgColor: { rgb: fillRgb } };
        }
        return s;
      };

      const applyKihsSheetStyle = (ws, colWidths, aoa, rowStyleFn = null) => {
        ws["!cols"] = colWidths.map((wch) => ({ wch }));
        ws["!rows"] = aoa.map((row, rIdx) => {
          if (rIdx === 0) return { hpt: 24 };
          // Estimate wrapped line height gently
          let maxLines = 1;
          row.forEach((cellVal, cIdx) => {
            const text = String(cellVal ?? "");
            if (!text) return;
            const w = Math.max(8, (colWidths[cIdx] || 15) - 2);
            const lines = text.split("\n").reduce((acc, part) => acc + Math.max(1, Math.ceil(part.length / w)), 0);
            if (lines > maxLines) maxLines = lines;
          });
          return { hpt: Math.max(24, Math.min(120, maxLines * 16 + 8)) };
        });

        const range = XLSX.utils.decode_range(ws["!ref"] || "A1:A1");
        for (let R = range.s.r; R <= range.e.r; R++) {
          for (let C = range.s.c; C <= range.e.c; C++) {
            const addr = XLSX.utils.encode_cell({ r: R, c: C });
            if (!ws[addr]) ws[addr] = { t: "s", v: "" };
            ws[addr].s = R === 0 ? headerStyle : (rowStyleFn ? rowStyleFn(R, C, aoa[R]) : makeBodyStyle());
          }
        }
      };

      // 1 & 2. 하천점용, 도로점용 (KIHS 서식 + 점용ID 기반 Round-Trip 업로드 지원)
      const permitHeaders = [
        "순번", "권역명", "관측소코드", "점용허가번호", "하천명", "지점명",
        "허가기관", "점용기간", "최초허가일", "허가만료일", "신청기관",
        "점용면적(㎡)", "점용내용", "연장진행상태", "점용성격", "비고", "허가번호 변경", "점용ID"
      ];
      const permitColWidths = [6, 9, 12, 24, 17, 20, 32, 25, 13, 13, 19, 13, 24, 14, 18, 40, 20, 10];

      ["하천점용", "도로점용"].forEach((pType) => {
        const list = permits.filter((p) => p.permit_type === pType);
        const aoa = [
          permitHeaders,
          ...list.map((p, i) => [
            i + 1,
            p.region || "",
            Number(p.station_code) || p.station_code || "",
            p.permit_no || "-",
            p.river_grade || "",
            p.station_name || "",
            p.permit_agency || "",
            p.period_text || "-",
            p.first_permit_date || "-",
            p.expiry_type === "DATE" ? (p.expiry_date || "-") : (p.expiry_type === "영구" ? "영구" : "-"),
            p.applicant_agency || "-",
            p.area_sqm !== null && p.area_sqm !== undefined ? p.area_sqm : "",
            p.purpose || "",
            p.renewal_status || "해당없음",
            p.occupancy_kind || "정기(연장대상)",
            p.remarks || "-",
            p.prev_permit_no || "-",
            p.id
          ])
        ];
        const ws = XLSX.utils.aoa_to_sheet(aoa);
        applyKihsSheetStyle(ws, permitColWidths, aoa);
        XLSX.utils.book_append_sheet(wb, ws, pType);
      });

      // 3. 과거이력포함 점용현황 (지점별 현행 최신 + 과거 점용이력 통합 시트)
      const histByStation = new Map();
      for (const h of history) {
        const key = String(h.station_code || "").trim();
        if (!histByStation.has(key)) histByStation.set(key, []);
        histByStation.get(key).push(h);
      }

      const permitsByStation = new Map();
      const stationOrder = [];
      for (const p of permits) {
        const key = String(p.station_code || "").trim();
        if (!permitsByStation.has(key)) {
          permitsByStation.set(key, []);
          stationOrder.push(key);
        }
        permitsByStation.get(key).push(p);
      }
      // Also include any history-only station codes if present
      for (const key of histByStation.keys()) {
        if (!permitsByStation.has(key)) {
          permitsByStation.set(key, []);
          stationOrder.push(key);
        }
      }

      const combinedHeaders = [
        "순번", "자료구분", "점용구분", "권역명", "관측소코드", "지점명", "하천명",
        "기준/발급일자", "이력유형", "점용허가번호", "점용기간", "허가만료일",
        "허가기관", "신청기관(명의)", "점용면적(㎡)", "점용내용", "비고"
      ];
      const combinedWidths = [6, 14, 10, 9, 12, 20, 16, 14, 20, 22, 25, 13, 30, 19, 13, 28, 42];
      const combinedRows = [combinedHeaders];
      let seqIdx = 1;

      for (const stCode of stationOrder) {
        const stPermits = [...(permitsByStation.get(stCode) || [])].sort((a, b) =>
          a.permit_type === b.permit_type ? (a.id - b.id) : (a.permit_type === "하천점용" ? -1 : 1)
        );
        const stHist = this._sortHistoryRows(histByStation.get(stCode) || [], "desc");
        const refPermit = stPermits[0];
        const region = refPermit ? (refPermit.region || "") : "";
        const riverGrade = refPermit ? (refPermit.river_grade || "") : "";
        const stName = refPermit ? (refPermit.station_name || "") : (stHist[0]?.station_name || "");

        // 1) 현행 유효(최신) 허가 행들 먼저 배치
        for (const p of stPermits) {
          combinedRows.push([
            seqIdx++,
            "★ 최신 현행",
            p.permit_type,
            p.region || region,
            Number(stCode) || stCode,
            p.station_name || stName,
            p.river_grade || riverGrade,
            p.first_permit_date || "-",
            p.renewal_status && p.renewal_status !== "해당없음" ? `현행유효 (${p.renewal_status})` : "현행 유효허가",
            p.permit_no || "-",
            p.period_text || "-",
            p.expiry_type === "DATE" ? (p.expiry_date || "-") : (p.expiry_type === "영구" ? "영구" : "-"),
            p.permit_agency || "-",
            p.applicant_agency || "-",
            p.area_sqm !== null && p.area_sqm !== undefined ? p.area_sqm : "-",
            p.purpose || "-",
            p.remarks || "-"
          ]);
        }

        // 2) 해당 지점의 과거 점용이력 행들 연이어 배치 (하천점용 → 도로점용, 최신순)
        const sortedHistGrouped = [...stHist].sort((a, b) => {
          if (a.permit_type !== b.permit_type) return a.permit_type === "하천점용" ? -1 : 1;
          return 0; // already sorted newest-first by _sortHistoryRows
        });
        for (const h of sortedHistGrouped) {
          combinedRows.push([
            seqIdx++,
            "과거 이력",
            h.permit_type || "하천점용",
            region,
            Number(stCode) || stCode,
            h.station_name || stName,
            riverGrade,
            h.issue_date || h.base_year || "-",
            h.history_type || "-",
            h.permit_no || "-",
            h.period_text || "-",
            "-",
            h.permit_agency || "-",
            h.holder_name || "-",
            h.area_text || "-",
            h.content || "-",
            h.note_path || "-"
          ]);
        }
      }

      const wsCombined = XLSX.utils.aoa_to_sheet(combinedRows);
      applyKihsSheetStyle(wsCombined, combinedWidths, combinedRows, (R, C, rowArr) => {
        const isCurrent = rowArr && rowArr[1] === "★ 최신 현행";
        if (isCurrent) {
          return makeBodyStyle(null, C === 1 || C === 5, C === 1 ? "1E40AF" : "000000");
        }
        return makeBodyStyle(null, false, "000000");
      });
      XLSX.utils.book_append_sheet(wb, wsCombined, "과거이력포함 점용현황");

      const todayStr = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10).replace(/-/g, ".");
      XLSX.writeFile(wb, `유량관측소_점용현황_관리대장(${todayStr}).xlsx`);
      if (window.app?.showToast) window.app.showToast("KIHS 서식 기반 3시트 점용현황 엑셀이 다운로드되었습니다.", "success");
    } catch (err) {
      alert(`엑셀 다운로드 오류: ${err.message}`);
    }
  }

  _excelDateToIso(val) {
    if (val === null || val === undefined || val === "") return "";
    if (typeof val === "number" && val > 20000 && val < 80000) {
      const utcDays = Math.floor(val - 25569);
      const d = new Date(utcDays * 86400 * 1000);
      return d.toISOString().slice(0, 10);
    }
    const s = String(val).trim();
    if (s === "영구" || s === "-") return s;
    const m = s.match(/(\d{4})[.\-/년\s]+(\d{1,2})[.\-/월\s]+(\d{1,2})/);
    if (m) return `${m[1]}-${String(m[2]).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}`;
    return s;
  }

  async handleExcelUploadFile(file) {
    if (!file || typeof XLSX === "undefined") return;
    const previewEl = document.getElementById("occ-excel-preview");
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });

      const permits = [];
      const history = [];

      ["하천점용", "도로점용"].forEach((sName) => {
        const ws = wb.Sheets[sName];
        if (!ws) return;
        const rows = XLSX.utils.sheet_to_json(ws, { defval: "" });
        rows.forEach((r, idx) => {
          const code = String(r["관측소코드"] || "").trim().replace(/\.0$/, "");
          const name = String(r["지점명"] || r["관측소명"] || "").trim();
          if (!code && !name) return;

          const expRaw = this._excelDateToIso(r["허가만료일"]);
          let expiry_type = "협의·기타";
          let expiry_date = "";
          if (expRaw === "영구") expiry_type = "영구";
          else if (/^\d{4}-\d{2}-\d{2}$/.test(expRaw)) {
            expiry_type = "DATE";
            expiry_date = expRaw;
          }

          permits.push({
            id: r["점용ID"] !== undefined && r["점용ID"] !== "" ? r["점용ID"] : "",
            seq_no: Number(r["순번"]) || (idx + 1),
            permit_type: sName,
            region: String(r["권역명"] || "").trim(),
            basin: String(r["수계명"] || "").trim(),
            river_grade: String(r["하천명"] || r["하천명(등급)"] || "").trim(),
            station_code: code,
            station_name: name,
            install_year: r["설치년도"] || "",
            occupancy_year: String(r["점용년도"] || "").trim(),
            permit_no: String(r["점용허가번호"] || "-").trim(),
            prev_permit_no: String(r["허가번호 변경"] || r["변경전 허가번호"] || "-").trim(),
            permit_agency: String(r["허가기관"] || "").trim(),
            applicant_agency: String(r["신청기관"] || "-").trim(),
            period_text: String(r["점용기간"] || "-").trim(),
            first_permit_date: this._excelDateToIso(r["최초허가일"]),
            expiry_type,
            expiry_date,
            area_sqm: r["점용면적(㎡)"],
            purpose: String(r["점용내용"] || "").trim(),
            succession_status: String(r["명의변경(승계)여부"] || "").trim(),
            succession_date: this._excelDateToIso(r["승계완료일"]),
            remarks: String(r["비고"] || "-").trim(),
            verify_memo: String(r["검증메모(내부확인용)"] || "-").trim(),
            occupancy_kind: String(r["점용성격"] || "").trim() || "정기(연장대상)",
            renewal_status: String(r["연장진행상태"] || "").trim(),
            history_summary: String(r["과거이력_요약"] || "").trim()
          });
        });
      });

      const wsHist = wb.Sheets["과거이력_상세"];
      if (wsHist) {
        const hRows = XLSX.utils.sheet_to_json(wsHist, { defval: "" });
        hRows.forEach((h, idx) => {
          const code = String(h["관측소코드"] || "").trim().replace(/\.0$/, "");
          const name = String(h["관측소명"] || h["지점명"] || "").trim();
          if (!code && !name) return;
          history.push({
            history_no: Number(h["이력연번"]) || (idx + 1),
            permit_type: String(h["구분"] || "하천점용").trim(),
            station_code: code,
            station_name: name,
            permit_branch: String(h["허가브랜치"] || "기본").trim(),
            history_seq: Number(h["이력순번"]) || 1,
            history_type: String(h["이력유형"] || "").trim(),
            source_ref: String(h["자료출처"] || "").trim(),
            base_year: String(h["기준년도"] || "").trim(),
            issue_date: this._excelDateToIso(h["발급·승계일자"]),
            permit_no: String(h["점용허가번호"] || "-").trim(),
            period_text: String(h["점용기간"] || "-").trim(),
            permit_agency: String(h["허가기관"] || "-").trim(),
            holder_name: String(h["피허가자(명의)"] || "-").trim(),
            area_text: String(h["점용면적"] || "-").trim(),
            content: String(h["허가내용(점용목적)"] || "").trim(),
            note_path: String(h["비고(원본경로/참고)"] || "").trim()
          });
        });
      }

      if (permits.length === 0 && history.length === 0) {
        alert("엑셀에서 '하천점용' 또는 '도로점용' 시트 데이터를 찾지 못했습니다.");
        return;
      }

      // Path A: 원본 통합마스터(과거이력_상세 포함) 업로드
      if (wsHist) {
        this.pendingImportData = { kind: "master", fileName: file.name, permits, history };
        const riverCnt = permits.filter((p) => p.permit_type === "하천점용").length;
        const roadCnt = permits.filter((p) => p.permit_type === "도로점용").length;
        if (previewEl) {
          previewEl.style.display = "block";
          previewEl.innerHTML = `
            <div style="background:#eff6ff; border:1px solid #93c5fd; border-radius:10px; padding:14px;">
              <div style="font-weight:800; color:#1e3a8a; margin-bottom:8px;">📄 통합 마스터 엑셀 검증 완료: ${this.esc(file.name)}</div>
              <div style="display:flex; gap:14px; flex-wrap:wrap; font-size:0.84rem; margin-bottom:12px;">
                <span>🌊 하천점용: <b>${riverCnt}건</b></span>
                <span>🛣️ 도로점용: <b>${roadCnt}건</b></span>
                <span>📜 과거이력_상세: <b>${history.length}건</b></span>
              </div>
              <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
                <select id="occ-import-mode" class="form-select" style="width:auto; font-size:0.82rem;">
                  <option value="replace">전체 교체 동기화 (대장 기준 최신화)</option>
                  <option value="upsert">기존 데이터 유지 + 신규/변경 병합</option>
                </select>
                <button type="button" class="btn btn-primary btn-sm" onclick="window.occupancyManager.applyExcelImport()">✅ DB에 일괄 반영 실행</button>
                <button type="button" class="btn btn-outline btn-sm" onclick="window.occupancyManager.cancelExcelImport()">취소</button>
              </div>
            </div>
          `;
        }
        return;
      }

      // Path B (추천 Round-Trip): 1·2번 시트(하천점용·도로점용)만 변경·신규 Diff 검증 (3번 시트는 조회·보존용)
      const valRes = await this._api("/occupancy/upload/validate", {
        method: "POST",
        body: JSON.stringify({ permits })
      });
      this.pendingImportData = {
        kind: "roundtrip",
        fileName: file.name,
        createItems: valRes.createItems || [],
        updateItems: valRes.updateItems || [],
        unchangedCount: valRes.unchangedCount || 0,
        warnings: valRes.warnings || []
      };

      const { createItems, updateItems, unchangedCount, warnings } = this.pendingImportData;
      const diffRowsHtml = [
        ...updateItems.map((u) => `
          <tr>
            <td style="text-align:center;"><span class="badge badge-blue" style="font-size:0.7rem;">수정</span></td>
            <td style="text-align:center;">${this.esc(u.permit_type)}</td>
            <td><b>${this.esc(u.station_name)}</b> (${this.esc(u.station_code)})</td>
            <td style="font-size:0.75rem;">
              ${u.isRenewalChange ? `<span style="display:inline-block; background:#fef3c7; color:#92400e; padding:1px 6px; border-radius:4px; font-weight:700; margin-bottom:3px;">📜 이전허가 과거이력 자동백업 대상</span><br>` : ""}
              ${u.diffs.map((d) => `<span style="color:#64748b;">[${this.esc(d.field)}]</span> ${this.esc(d.before)} → <b style="color:#1e40af;">${this.esc(d.after)}</b>`).join("<br>")}
            </td>
          </tr>
        `),
        ...createItems.map((c) => `
          <tr>
            <td style="text-align:center;"><span class="badge" style="background:#dcfce7; color:#166534; font-size:0.7rem;">신규</span></td>
            <td style="text-align:center;">${this.esc(c.permit_type)}</td>
            <td><b>${this.esc(c.station_name)}</b> (${this.esc(c.station_code)})</td>
            <td style="font-size:0.75rem;">허가번호: <b>${this.esc(c.permit_no)}</b> · 기간: ${this.esc(c.period_text)} · 기관: ${this.esc(c.permit_agency)}</td>
          </tr>
        `)
      ].join("");

      if (previewEl) {
        previewEl.style.display = "block";
        previewEl.innerHTML = `
          <div style="background:#f8fafc; border:1px solid #93c5fd; border-radius:10px; padding:14px;">
            <div style="font-weight:800; color:#1e3a8a; margin-bottom:8px;">📄 Round-Trip 변경내역 검증 완료: ${this.esc(file.name)}</div>
            <div style="display:flex; gap:12px; flex-wrap:wrap; font-size:0.83rem; margin-bottom:10px;">
              <span style="background:#dbeafe; color:#1e40af; padding:3px 10px; border-radius:999px; font-weight:700;">✏️ 수정 ${updateItems.length}건</span>
              <span style="background:#dcfce7; color:#166534; padding:3px 10px; border-radius:999px; font-weight:700;">➕ 신규 ${createItems.length}건</span>
              <span style="background:#e2e8f0; color:#475569; padding:3px 10px; border-radius:999px; font-weight:600;">⏸️ 변경없음 ${unchangedCount}건</span>
            </div>
            ${warnings.length > 0 ? `
              <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:6px; padding:8px 10px; margin-bottom:10px; font-size:0.76rem; color:#92400e;">
                <b>⚠️ 확인 사항 (${warnings.length}건):</b><br>${warnings.map((w) => `• ${this.esc(w)}`).join("<br>")}
              </div>
            ` : ""}
            ${(updateItems.length + createItems.length) > 0 ? `
              <div class="table-responsive" style="max-height:240px; overflow-y:auto; border:1px solid #e2e8f0; border-radius:6px; background:#ffffff; margin-bottom:10px;">
                <table class="custom-table" style="width:100%; font-size:0.76rem;">
                  <thead style="position:sticky; top:0; background:#f1f5f9;">
                    <tr>
                      <th style="width:55px; text-align:center;">유형</th>
                      <th style="width:72px; text-align:center;">구분</th>
                      <th style="width:155px;">지점명 (코드)</th>
                      <th>변경 및 신규 내역</th>
                    </tr>
                  </thead>
                  <tbody>${diffRowsHtml}</tbody>
                </table>
              </div>
              <div style="display:flex; flex-direction:column; gap:5px; font-size:0.79rem; color:#1e293b; margin-bottom:10px;">
                <label style="display:flex; align-items:center; gap:6px; cursor:pointer; font-weight:600;">
                  <input type="checkbox" id="occ-rt-auto-backup" checked> 허가번호·만료일 변경 건은 기존 허가를 과거이력에 자동 백업 (권장)
                </label>
                <label style="display:flex; align-items:center; gap:6px; cursor:pointer; font-weight:600;">
                  <input type="checkbox" id="occ-rt-init-hist" checked> 신규 등록 행은 과거이력에도 최초 허가 이력 자동 생성
                </label>
              </div>
              <div style="display:flex; gap:8px;">
                <button type="button" class="btn btn-primary btn-sm" onclick="window.occupancyManager.applyExcelImport()">✅ 변경·신규 반영 실행 (${updateItems.length + createItems.length}건)</button>
                <button type="button" class="btn btn-outline btn-sm" onclick="window.occupancyManager.cancelExcelImport()">취소</button>
              </div>
            ` : `
              <div style="padding:10px; background:#ffffff; border:1px solid #e2e8f0; border-radius:6px; font-size:0.82rem; color:#475569; margin-bottom:8px;">
                기존 DB와 다른 변경사항이나 신규 행이 없습니다. (과거이력은 그대로 안전하게 보존됩니다.)
              </div>
              <button type="button" class="btn btn-outline btn-sm" onclick="window.occupancyManager.cancelExcelImport()">닫기</button>
            `}
          </div>
        `;
      }
    } catch (err) {
      alert(`엑셀 파일 분석 오류: ${err.message}`);
    }
  }

  cancelExcelImport() {
    this.pendingImportData = null;
    const previewEl = document.getElementById("occ-excel-preview");
    if (previewEl) previewEl.style.display = "none";
    const input = document.getElementById("occ-excel-file-input");
    if (input) input.value = "";
  }

  async applyExcelImport() {
    if (!this.pendingImportData) return;

    if (this.pendingImportData.kind === "roundtrip") {
      const { createItems, updateItems } = this.pendingImportData;
      const autoBackupHistory = Boolean(document.getElementById("occ-rt-auto-backup")?.checked);
      const addInitialHistoryForNew = Boolean(document.getElementById("occ-rt-init-hist")?.checked);
      if (!confirm(`수정 ${updateItems.length}건, 신규 ${createItems.length}건을 DB에 반영하시겠습니까?\n(기존 과거 점용이력은 안전하게 보존됩니다.)`)) {
        return;
      }
      try {
        const res = await this._api("/occupancy/upload/apply", {
          method: "POST",
          body: JSON.stringify({ createItems, updateItems, autoBackupHistory, addInitialHistoryForNew })
        });
        if (window.app?.showToast) {
          window.app.showToast(`엑셀 반영 완료 (수정 ${res.updatedCount}건, 신규 ${res.createdCount}건, 이력 자동백업 ${res.historyBackedUpCount}건)`, "success");
        }
        this.cancelExcelImport();
        await this.loadData();
        this.switchSubTab("ledger");
      } catch (err) {
        alert(`DB 반영 실패: ${err.message}`);
      }
      return;
    }

    const mode = document.getElementById("occ-import-mode")?.value || "replace";
    const msg = mode === "replace"
      ? `기존 점용현황을 업로드한 파일(${this.pendingImportData.permits.length}건, 이력 ${this.pendingImportData.history.length}건)로 전체 동기화하시겠습니까?`
      : `기존 데이터에 업로드한 파일(${this.pendingImportData.permits.length}건)을 병합 반영하시겠습니까?`;
    if (!confirm(msg)) return;

    try {
      const res = await this._api("/occupancy/bulk-import", {
        method: "POST",
        body: JSON.stringify({
          permits: this.pendingImportData.permits,
          history: this.pendingImportData.history,
          mode
        })
      });
      if (window.app?.showToast) {
        window.app.showToast(`엑셀 반영 완료 (허가 ${res.permitInserted + res.permitUpdated}건, 이력 ${res.historyInserted}건)`, "success");
      }
      this.cancelExcelImport();
      await this.loadData();
      this.switchSubTab("expiry");
    } catch (err) {
      alert(`DB 반영 실패: ${err.message}`);
    }
  }
}

window.occupancyManager = new OccupancyManager();
