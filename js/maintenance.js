/**
 * MaintenanceManager
 * Handles Multi-Year Generic Maintenance Task Plans (2026, 2027, ...),
 * Dynamic Task Item Configuration per Year, Carryover of Unfinished Tasks,
 * and Station-level Direct Input/Editing.
 */
class MaintenanceManager {
  constructor() {
    this.selectedYear = 2026;
    this.yearConfigs = [];
    this.selectedTaskKey = "all";
    this.selectedRegion = "all";
    this.selectedStatus = "all"; // all, pending, done
    this.searchTerm = "";
    this.editingStationId = null;
    this.tempMaintenanceState = null;
    this.tempYearConfigTasks = [];

    // Default 2026 seed (used immediately before async API loads)
    this.default2026Tasks = [
      { key: "breaker", name: "자동복구 누전차단기", category: "⚡ 전원 · 안전", owner: "공통", icon: "⚡", desc: "원격 자동 복구 차단기 설치" },
      { key: "battery", name: "노후 배터리 교체", category: "⚡ 전원 · 안전", owner: "공통", icon: "🔋", desc: "수명 만료 백업 배터리 교체" },
      { key: "solar", name: "태양광 설비 정비", category: "⚡ 전원 · 안전", owner: "공통", icon: "☀️", desc: "독립전원 패널 및 컨트롤러 정비" },
      { key: "extinguisherRNS", name: "소화기 비치 (용역사)", category: "⚡ 전원 · 안전", owner: "용역사(RNS)", icon: "🧯", desc: "리버앤씨(RNS) 소화기 비치" },
      { key: "extinguisherKIHS", name: "소화기 비치 (기술원)", category: "⚡ 전원 · 안전", owner: "기술원(자체)", icon: "🧯", desc: "한국수자원조사기술원 자체 비치" },
      { key: "dpConverter", name: "DP컨버터 교체/설치", category: "🔌 통신 · 데이터", owner: "공통", icon: "🔌", desc: "전 지점 신규 DP컨버터 적용" },
      { key: "osUpgrade", name: "OS 업그레이드", category: "🔌 통신 · 데이터", owner: "공통", icon: "💻", desc: "로거/센더 펌웨어 및 OS 현행화" },
      { key: "logger", name: "Logger(로거) 교체", category: "🔌 통신 · 데이터", owner: "공통", icon: "📟", desc: "노후 수집 로거 신규 교체" },
      { key: "sender", name: "Sender(센더) 교체", category: "🔌 통신 · 데이터", owner: "공통", icon: "📡", desc: "데이터 전송 센더 교체" },
      { key: "rvBox", name: "RV박스 정비/교체", category: "🔌 통신 · 데이터", owner: "공통", icon: "📦", desc: "외함 내 RV박스 정비" },
      { key: "dualGaugeUpdate", name: "유속계(2대) 현행화", category: "🌊 센서 · 계측", owner: "공통", icon: "🌊", desc: "CM600/CM1200 복합 운영 현행화" },
      { key: "waterLevelGauge", name: "수위계 신설/정비", category: "🌊 센서 · 계측", owner: "공통", icon: "📏", desc: "수위계 신규 설치 및 위치 정비" },
      { key: "anemometer", name: "풍향풍속계 설치", category: "🌊 센서 · 계측", owner: "공통", icon: "💨", desc: "기상 풍황 관측 센서 설치" },
      { key: "infoBoard", name: "관측소 현황판 설치", category: "🪧 현장표지", owner: "공통", icon: "🪧", desc: "시설 안내 현황판 제작 및 부착" },
      { key: "signNakdong", name: "점용표지판 (낙동강)", category: "🪧 현장표지", owner: "낙동강", icon: "🚩", desc: "낙동강 하천점용허가 표지판" },
      { key: "signYeongsan", name: "점용표지판 (영산강)", category: "🪧 현장표지", owner: "영산강", icon: "🚩", desc: "영산강 하천점용허가 표지판" },
      { key: "cctvWired", name: "CCTV 유선 연결", category: "📹 영상 · 감시", owner: "공통", icon: "📹", desc: "안정적 영상 전송 유선망 결선" },
      { key: "cctvNew", name: "CCTV 신규 설치", category: "📹 영상 · 감시", owner: "공통", icon: "🎥", desc: "신규 모니터링 카메라 설치" },
      { key: "nvr", name: "NVR(녹화기) 설치", category: "📹 영상 · 감시", owner: "공통", icon: "📼", desc: "현장 영상 녹화 저장장치 구축" }
    ];

    this.yearConfigs = [{
      year: 2026,
      title: "2026년 자동유량관측시설 유지관리 과업",
      contractor: "RNS(용역사) + 기술원",
      memo: "기존 2026년 유지관리 과업 기본 이관",
      taskDefinitions: this.default2026Tasks
    }];

    this.rebuildTaskGroups();
  }

  getCurrentYearConfig() {
    return this.yearConfigs.find(y => Number(y.year) === Number(this.selectedYear)) || this.yearConfigs[0];
  }

  getYearConfig(year) {
    return this.yearConfigs.find(y => Number(y.year) === Number(year)) || this.getCurrentYearConfig();
  }

  rebuildTaskGroups() {
    const cfg = this.getCurrentYearConfig();
    this.taskDefinitions = Array.isArray(cfg?.taskDefinitions) ? cfg.taskDefinitions : [];
    const groupMap = new Map();
    this.taskDefinitions.forEach(t => {
      const cat = t.category || "📌 기타 과업";
      if (!groupMap.has(cat)) groupMap.set(cat, []);
      groupMap.get(cat).push(t);
    });
    this.taskGroups = Array.from(groupMap.entries()).map(([category, tasks]) => ({ category, tasks }));
  }

  // Canonical accessor for a station's maintenance data in a specific year
  // (Auto-falls back to legacy top-level tasks/completedTasks for 2026!)
  getStationYearMaint(station, year = this.selectedYear) {
    const m = station?.maintenance || {};
    const yrKey = String(year);
    if (m.yearly && m.yearly[yrKey]) {
      return {
        tasks: m.yearly[yrKey].tasks || {},
        completedTasks: m.yearly[yrKey].completedTasks || {},
        customTasks: Array.isArray(m.yearly[yrKey].customTasks) ? m.yearly[yrKey].customTasks : []
      };
    }
    if (yrKey === "2026") {
      return {
        tasks: m.tasks || {},
        completedTasks: m.completedTasks || {},
        customTasks: Array.isArray(m.customTasks) ? m.customTasks : []
      };
    }
    return { tasks: {}, completedTasks: {}, customTasks: [] };
  }

  async init() {
    this.bindEvents();
    await this.loadYearsFromServer();
    this.renderYearBar();
    this.renderTaskOverview();
    this.renderMaintenanceTable();
  }

  async loadYearsFromServer() {
    if (!window.apiClient || typeof window.apiClient.getMaintenanceYears !== "function") return;
    try {
      const res = await window.apiClient.getMaintenanceYears();
      if (res && res.success && Array.isArray(res.data) && res.data.length > 0) {
        this.yearConfigs = res.data;
        if (!this.yearConfigs.some(y => Number(y.year) === Number(this.selectedYear))) {
          this.selectedYear = this.yearConfigs[this.yearConfigs.length - 1].year;
        }
        this.rebuildTaskGroups();
      }
    } catch (e) {
      console.warn("Failed to load maintenance year configs:", e);
    }
  }

  bindEvents() {
    const searchInput = document.getElementById("maint-search-input");
    if (searchInput && !searchInput._maintBound) {
      searchInput._maintBound = true;
      searchInput.addEventListener("input", (e) => {
        this.searchTerm = e.target.value.trim().toLowerCase();
        this.renderMaintenanceTable();
      });
    }

    const regionSelect = document.getElementById("maint-filter-region");
    if (regionSelect && !regionSelect._maintBound) {
      regionSelect._maintBound = true;
      regionSelect.addEventListener("change", (e) => {
        this.selectedRegion = e.target.value;
        this.renderMaintenanceTable();
      });
    }

    const statusSelect = document.getElementById("maint-filter-status");
    if (statusSelect && !statusSelect._maintBound) {
      statusSelect._maintBound = true;
      statusSelect.addEventListener("change", (e) => {
        this.selectedStatus = e.target.value;
        this.renderMaintenanceTable();
      });
    }
  }

  selectYear(year) {
    this.selectedYear = Number(year);
    this.selectedTaskKey = "all";
    this.rebuildTaskGroups();
    this.renderYearBar();
    this.renderTaskOverview();
    this.renderMaintenanceTable();
  }

  renderYearBar() {
    const pillsEl = document.getElementById("maint-year-pills");
    if (!pillsEl) return;

    const cfg = this.getCurrentYearConfig();
    pillsEl.innerHTML = this.yearConfigs.map(yc => {
      const isActive = Number(yc.year) === Number(this.selectedYear);
      const count = Array.isArray(yc.taskDefinitions) ? yc.taskDefinitions.length : 0;
      return `
        <button type="button" class="btn btn-sm" onclick="window.maintenanceManager.selectYear(${yc.year})"
          style="padding:6px 14px; font-weight:800; border-radius:8px; ${isActive
            ? "background:#1e3a8a; color:#ffffff; border:1px solid #1e3a8a; box-shadow:0 2px 5px rgba(30,58,138,0.25);"
            : "background:#ffffff; color:#334155; border:1px solid #cbd5e1;"}">
          📅 ${yc.year}년 <span style="font-size:0.72rem; opacity:${isActive ? "0.9" : "0.7"};">(${count}종)</span>
        </button>
      `;
    }).join("");

    // Sync dynamic year labels across the page
    const lblYear = document.getElementById("kpi-maint-year-label");
    if (lblYear) lblYear.textContent = `${this.selectedYear}년 총 조치 필요 과업`;

    const subTaskCount = document.getElementById("kpi-maint-task-count-sub");
    if (subTaskCount) subTaskCount.textContent = `${this.taskDefinitions.length}종 유지관리 과업 총합`;

    const contractorEl = document.getElementById("kpi-maint-contractor");
    if (contractorEl && cfg) contractorEl.textContent = cfg.contractor || "RNS(용역사) + 기술원";

    const overviewTitleEl = document.getElementById("maint-overview-year-title");
    if (overviewTitleEl) {
      overviewTitleEl.innerHTML = `<span>🛠️</span> ${this.selectedYear}년 유지관리 과업별 조치 현황 (${this.taskDefinitions.length}종 · 카드 클릭 시 대상 지점 필터링)`;
    }

    const subtabBtn = document.getElementById("btn-subtab-checklist");
    if (subtabBtn) {
      subtabBtn.textContent = `📋 연도별 유지관리 과업 (${this.selectedYear}년)`;
    }
  }

  getTaskProgress(taskKey, year = this.selectedYear) {
    const stations = window.dataManager.getAll();
    let needed = 0;
    let completed = 0;

    stations.forEach(s => {
      const ym = this.getStationYearMaint(s, year);
      const val = ym.tasks[taskKey];
      const isNeeded = (typeof val === "boolean" && val) || (typeof val === "string" && val !== "");
      if (isNeeded) {
        needed++;
        if (ym.completedTasks[taskKey]?.completed) {
          completed++;
        }
      }
    });

    return { needed, completed, pct: needed > 0 ? Math.round((completed / needed) * 100) : 0 };
  }

  renderTaskOverview() {
    this.renderYearBar();
    const container = document.getElementById("maint-task-grid");
    if (!container) return;

    const stations = window.dataManager.getAll();
    let grandNeeded = 0;
    let grandCompleted = 0;
    let activeStationCount = 0;

    // Count stations with at least 1 task in selectedYear
    stations.forEach(s => {
      const ym = this.getStationYearMaint(s, this.selectedYear);
      const hasAny = this.taskDefinitions.some(t => {
        const v = ym.tasks[t.key];
        return (typeof v === "boolean" && v) || (typeof v === "string" && v !== "");
      }) || (ym.customTasks && ym.customTasks.length > 0);
      if (hasAny) activeStationCount++;
    });

    if (this.taskDefinitions.length === 0) {
      container.innerHTML = `
        <div style="grid-column:1 / -1; text-align:center; padding:2rem; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:10px; color:#64748b;">
          <div style="font-size:1.5rem; margin-bottom:0.5rem;">📭</div>
          <div style="font-weight:700; color:#334155; margin-bottom:0.35rem;">${this.selectedYear}년에 등록된 과업 항목이 아직 없습니다.</div>
          <div style="font-size:0.82rem; margin-bottom:0.85rem;">상단의 <b>[⚙️ 이 연도 과업 항목 관리]</b> 버튼으로 ${this.selectedYear}년 과업 항목을 자유롭게 추가해 주세요.</div>
          <button class="btn btn-primary btn-sm" onclick="window.maintenanceManager.openYearTasksConfigModal()">⚙️ ${this.selectedYear}년 과업 항목 구성하기</button>
        </div>
      `;
    } else {
      container.innerHTML = this.taskDefinitions.map(t => {
        const isSelected = this.selectedTaskKey === t.key;
        const prog = this.getTaskProgress(t.key, this.selectedYear);
        grandNeeded += prog.needed;
        grandCompleted += prog.completed;

        const ownerStr = t.owner || "공통";
        const ownerBadge = ownerStr.includes("RNS") || ownerStr.includes("용역")
          ? `<span class="badge" style="background:#fef3c7; color:#92400e; font-weight:700;">${ownerStr}</span>`
          : (ownerStr.includes("기술원") || ownerStr.includes("자체")
            ? `<span class="badge" style="background:#eff6ff; color:#1e40af; font-weight:700;">${ownerStr}</span>`
            : `<span class="badge badge-gray">${ownerStr}</span>`);

        return `
          <div class="maint-task-card ${isSelected ? "active" : ""}" onclick="window.maintenanceManager.filterByTask('${t.key}')">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:0.35rem;">
              <div style="font-size:1.3rem;">${t.icon || "🔧"}</div>
              <div>${ownerBadge}</div>
            </div>
            <div style="font-size:0.9rem; font-weight:700; color:#1e293b; line-height:1.25;">${t.name}</div>
            <div style="font-size:0.75rem; color:#64748b; margin-top:2px;">${t.desc || t.category || ""}</div>
            
            <div class="maint-progress-bar-bg" style="margin-top:0.6rem;">
              <div class="maint-progress-bar-fill" style="width:${prog.pct}%;"></div>
            </div>

            <div style="display:flex; justify-content:space-between; align-items:baseline; margin-top:0.45rem; font-size:0.75rem; color:#64748b;">
              <span>진행률: <b style="color:${prog.pct === 100 && prog.needed > 0 ? "#059669" : "#1e40af"};">${prog.pct}%</b></span>
              <span><b>${prog.completed}</b> / ${prog.needed}개소</span>
            </div>
          </div>
        `;
      }).join("");
    }

    // Update overall top KPIs
    const totalStEl = document.getElementById("kpi-maint-total-stations");
    if (totalStEl) totalStEl.textContent = `${activeStationCount}개소`;

    const totalTasksEl = document.getElementById("kpi-maint-total-tasks");
    if (totalTasksEl) totalTasksEl.textContent = `${grandNeeded}건`;

    const totalProgEl = document.getElementById("kpi-maint-overall-prog");
    if (totalProgEl) {
      const overallPct = grandNeeded > 0 ? Math.round((grandCompleted / grandNeeded) * 100) : 0;
      totalProgEl.textContent = `${overallPct}% (${grandCompleted}/${grandNeeded}건 완료)`;
    }
  }

  filterByTask(taskKey) {
    if (this.selectedTaskKey === taskKey) {
      this.selectedTaskKey = "all";
    } else {
      this.selectedTaskKey = taskKey;
    }
    this.renderTaskOverview();
    this.renderMaintenanceTable();
  }

  renderMaintenanceTable() {
    const stations = window.dataManager.getAll();
    const tbody = document.getElementById("maint-table-body");
    const countEl = document.getElementById("maint-table-count");
    const selectedTaskTitleEl = document.getElementById("maint-selected-task-title");

    if (!tbody) return;

    // Show operating stations (or any station that has tasks in selectedYear)
    let filtered = stations.filter(s => {
      if (this.selectedYear === 2026) {
        return (s.maintenance && s.maintenance.hasMaintData) || s.isOperating2026;
      }
      const ym = this.getStationYearMaint(s, this.selectedYear);
      const hasYearTasks = Object.values(ym.tasks).some(v => (typeof v === "boolean" && v) || (typeof v === "string" && v !== "")) || (ym.customTasks && ym.customTasks.length > 0);
      return hasYearTasks || s.isOperating2026;
    });

    // 1. Filter by Region
    if (this.selectedRegion !== "all") {
      filtered = filtered.filter(s => s.region && s.region.includes(this.selectedRegion));
    }

    // 2. Filter by Selected Task
    if (this.selectedTaskKey !== "all") {
      const taskDef = this.taskDefinitions.find(t => t.key === this.selectedTaskKey);
      if (selectedTaskTitleEl && taskDef) {
        selectedTaskTitleEl.innerHTML = `<span style="color:#1e40af;">[${this.selectedYear}년 · ${taskDef.icon || "🔧"} ${taskDef.name}]</span> 조치 대상 지점 목록`;
      }

      filtered = filtered.filter(s => {
        const ym = this.getStationYearMaint(s, this.selectedYear);
        const tVal = ym.tasks[this.selectedTaskKey];
        return (typeof tVal === "boolean" && tVal) || (typeof tVal === "string" && tVal !== "");
      });
    } else {
      if (selectedTaskTitleEl) {
        selectedTaskTitleEl.innerHTML = `<span>📋</span> ${this.selectedYear}년 운영 지점 유지관리 과업 현황 (${filtered.length}개소)`;
      }
    }

    // 3. Filter by Search Term
    if (this.searchTerm) {
      filtered = filtered.filter(s => {
        const name = (s.name || "").toLowerCase();
        const river = (s.river || "").toLowerCase();
        const addr = (s.address || "").toLowerCase();
        const code = String(s.code || "").toLowerCase();
        return name.includes(this.searchTerm) || river.includes(this.searchTerm) || addr.includes(this.searchTerm) || code.includes(this.searchTerm);
      });
    }

    // 4. Filter by Completion Status
    if (this.selectedStatus === "pending") {
      filtered = filtered.filter(s => {
        const ym = this.getStationYearMaint(s, this.selectedYear);
        const stdPending = this.taskDefinitions.some(t => {
          const v = ym.tasks[t.key];
          const isNeeded = (typeof v === "boolean" && v) || (typeof v === "string" && v !== "");
          return isNeeded && !(ym.completedTasks[t.key] && ym.completedTasks[t.key].completed);
        });
        const customPending = (ym.customTasks || []).some(ct => ct.name && ct.status !== "completed");
        return stdPending || customPending;
      });
    } else if (this.selectedStatus === "done") {
      filtered = filtered.filter(s => {
        const ym = this.getStationYearMaint(s, this.selectedYear);
        const neededKeys = this.taskDefinitions.filter(t => {
          const v = ym.tasks[t.key];
          return (typeof v === "boolean" && v) || (typeof v === "string" && v !== "");
        });
        const validCustoms = (ym.customTasks || []).filter(ct => ct.name);
        const totalN = neededKeys.length + validCustoms.length;
        if (totalN === 0) return false;
        const stdAllDone = neededKeys.every(t => ym.completedTasks[t.key] && ym.completedTasks[t.key].completed);
        const customAllDone = validCustoms.every(ct => ct.status === "completed");
        return stdAllDone && customAllDone;
      });
    }

    if (countEl) countEl.textContent = filtered.length;

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:2.5rem; color:#94a3b8;">${this.selectedYear}년 검색 및 필터 조건에 해당하는 유지관리 대상 지점이 없습니다.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map((st, idx) => {
      const m = st.maintenance || {};
      const ym = this.getStationYearMaint(st, this.selectedYear);
      const tasks = ym.tasks || {};
      const completed = ym.completedTasks || {};

      const taskChips = [];
      let neededCount = 0;
      let doneCount = 0;

      // Dynamically render chips for ALL taskDefinitions of this year!
      this.taskDefinitions.forEach(t => {
        const val = tasks[t.key];
        const isNeeded = (typeof val === "boolean" && val) || (typeof val === "string" && val !== "");
        if (isNeeded) {
          neededCount++;
          const isDone = !!(completed[t.key] && completed[t.key].completed);
          if (isDone) doneCount++;
          const isRNS = (t.owner || "").includes("RNS") || (t.owner || "").includes("용역");
          const isKIHS = (t.owner || "").includes("기술원") || (t.owner || "").includes("자체");
          const styleClass = isDone ? "badge badge-green" : (isRNS ? "badge" : (isKIHS ? "badge badge-blue" : "badge badge-amber"));
          const inlineStyle = (!isDone && isRNS) ? 'style="background:#fef3c7; color:#92400e; font-weight:700;"' : "";
          const shortName = t.name.length > 10 ? t.name.slice(0, 10) : t.name;
          taskChips.push(`<span class="${styleClass}" ${inlineStyle} title="${t.name}: ${isDone ? "완료" : "미조치"}">${t.icon || "🔧"} ${shortName} ${isDone ? "✓" : ""}</span>`);
        }
      });

      // Custom tasks chips for this year
      if (Array.isArray(ym.customTasks)) {
        ym.customTasks.forEach(ct => {
          if (ct.name) {
            neededCount++;
            const isDone = ct.status === "completed";
            if (isDone) doneCount++;
            taskChips.push(`<span class="badge ${isDone ? "badge-green" : "badge-purple"}" title="${ct.name}: ${isDone ? "완료" : "미조치"}">📌 ${ct.name} ${isDone ? "✓" : ""}</span>`);
          }
        });
      }

      const regionBadgeClass = st.region?.includes("한강") ? "badge-blue" :
                              (st.region?.includes("낙동강") ? "badge-amber" :
                              (st.region?.includes("금강") ? "badge-green" : "badge-purple"));

      const isAllDone = neededCount > 0 && doneCount >= neededCount;

      return `
        <tr onclick="window.modalManager.openDetail(${st.id})" style="${isAllDone ? "background-color:#f0fdf4;" : ""}">
          <td><b>${idx + 1}</b></td>
          <td><span class="badge ${regionBadgeClass}">${st.region || "-"}</span></td>
          <td><b>${st.river || "-"}</b></td>
          <td><span style="font-weight:700; color:#1e40af;">${st.name || "-"}</span></td>
          <td><span style="font-size:0.8rem; color:#475569;">${m.stationType || st.shelterType || "-"} / ${m.mountType || st.mountType || "-"}</span></td>
          <td>
            <div style="font-size:0.85rem; font-weight:700;">
              <span style="color:${isAllDone ? "#059669" : (neededCount > 0 ? "#b91c1c" : "#64748b")};">${doneCount}/${neededCount}건</span>
              ${isAllDone ? `<span class="badge badge-green" style="font-size:0.68rem; margin-left:2px;">완료</span>` : ""}
            </div>
          </td>
          <td>
            <div style="display:flex; flex-wrap:wrap; gap:0.25rem; max-width:420px;">
              ${taskChips.length > 0 ? taskChips.join("") : `<span style="color:#94a3b8; font-size:0.75rem;">${this.selectedYear}년 배정 과업 없음</span>`}
            </div>
          </td>
          <td>
            <div style="display:flex; gap:4px;">
              <button class="btn btn-primary btn-sm" onclick="event.stopPropagation(); window.maintenanceManager.openMaintEditModal(${st.id})" style="font-size:0.75rem; padding:3px 8px;">✏️ 과업수정</button>
              <button class="btn btn-outline btn-sm" onclick="event.stopPropagation(); window.equipmentManager.navigateToStation(${st.id}, '${(st.name || "").replace(/'/g, "\\'")}', 'devices')" style="font-size:0.75rem; padding:3px 8px; color:#1e40af; border-color:#93c5fd; background:#eff6ff; font-weight:700;" title="이 지점의 장비 목록 및 교체이력 조회">🛠️ 장비</button>
              <button class="btn btn-outline btn-sm" onclick="event.stopPropagation(); window.modalManager.openDetail(${st.id})" style="font-size:0.75rem; padding:3px 8px;">상세</button>
            </div>
          </td>
        </tr>
      `;
    }).join("");
  }

  // ==========================================
  // MODAL 1: CREATE NEW ANNUAL MAINTENANCE PLAN
  // ==========================================
  openCreateYearModal() {
    const maxYear = this.yearConfigs.reduce((m, y) => Math.max(m, Number(y.year) || 2026), 2026);
    const nextYear = maxYear + 1;
    const yrInput = document.getElementById("maint-new-year-input");
    const contInput = document.getElementById("maint-new-year-contractor");
    const srcSelect = document.getElementById("maint-new-year-source");
    const modeSelect = document.getElementById("maint-new-year-mode");

    if (yrInput) yrInput.value = nextYear;
    if (contInput) contInput.value = this.getCurrentYearConfig()?.contractor || "RNS(용역사) + 기술원";
    if (srcSelect) {
      srcSelect.innerHTML = this.yearConfigs.map(y =>
        `<option value="${y.year}" ${Number(y.year) === Number(this.selectedYear) ? "selected" : ""}>${y.year}년 (${(y.taskDefinitions || []).length}종 과업)</option>`
      ).join("");
    }
    if (modeSelect) modeSelect.value = "carryover";

    const modal = document.getElementById("maint-create-year-modal");
    if (modal) modal.classList.add("active");
  }

  closeCreateYearModal() {
    const modal = document.getElementById("maint-create-year-modal");
    if (modal) modal.classList.remove("active");
  }

  async submitCreateYear() {
    const year = parseInt(document.getElementById("maint-new-year-input")?.value, 10);
    const contractor = (document.getElementById("maint-new-year-contractor")?.value || "").trim() || "RNS(용역사) + 기술원";
    const mode = document.getElementById("maint-new-year-mode")?.value || "carryover";
    const sourceYear = parseInt(document.getElementById("maint-new-year-source")?.value, 10) || this.selectedYear;

    if (isNaN(year) || year < 2020 || year > 2100) {
      alert("올바른 연도(2020~2100)를 입력해 주세요.");
      return;
    }

    try {
      const res = await window.apiClient.createMaintenanceYear({
        year,
        title: `${year}년 자동유량관측시설 유지관리 과업`,
        contractor,
        mode,
        sourceYear
      });
      if (!res || !res.success) {
        alert(res?.message || "새 연도 과업 생성 실패");
        return;
      }

      this.closeCreateYearModal();
      await window.dataManager.init();
      await this.loadYearsFromServer();
      this.selectYear(year);
      if (window.app) window.app.showToast(`✅ ${res.message}`, "success");
    } catch (e) {
      alert("새 연도 과업 생성 오류: " + e.message);
    }
  }

  // ==========================================
  // MODAL 2: CONFIGURE TASK ITEMS FOR SELECTED YEAR
  // ==========================================
  openYearTasksConfigModal() {
    const cfg = this.getCurrentYearConfig();
    if (!cfg) return;

    this.tempYearConfigTasks = JSON.parse(JSON.stringify(cfg.taskDefinitions || []));

    const titleEl = document.getElementById("maint-year-cfg-title");
    const contEl = document.getElementById("maint-year-cfg-contractor");
    const memoEl = document.getElementById("maint-year-cfg-memo");
    const delBtn = document.getElementById("maint-year-cfg-delete-btn");

    if (titleEl) titleEl.textContent = `⚙️ ${cfg.year}년 유지관리 과업 항목 관리 (${this.tempYearConfigTasks.length}종)`;
    if (contEl) contEl.value = cfg.contractor || "RNS(용역사) + 기술원";
    if (memoEl) memoEl.value = cfg.memo || "";
    if (delBtn) delBtn.style.display = Number(cfg.year) === 2026 ? "none" : "inline-flex";

    this.renderYearConfigTaskRows();
    const modal = document.getElementById("maint-year-config-modal");
    if (modal) modal.classList.add("active");
  }

  closeYearTasksConfigModal() {
    const modal = document.getElementById("maint-year-config-modal");
    if (modal) modal.classList.remove("active");
  }

  renderYearConfigTaskRows() {
    const listEl = document.getElementById("maint-year-cfg-task-list");
    if (!listEl) return;

    const categories = ["⚡ 전원 · 안전", "🔌 통신 · 데이터", "🌊 센서 · 계측", "🪧 현장표지", "📹 영상 · 감시", "📌 기타 과업"];

    if (this.tempYearConfigTasks.length === 0) {
      listEl.innerHTML = `<div style="text-align:center; padding:1.5rem; color:#94a3b8; font-size:0.85rem;">등록된 과업 항목이 없습니다. 아래 [+ 새 과업 항목 추가] 버튼으로 추가하세요.</div>`;
      return;
    }

    listEl.innerHTML = this.tempYearConfigTasks.map((t, idx) => `
      <div style="display:grid; grid-template-columns: 52px 135px 1.2fr 115px 1.5fr 36px; gap:6px; align-items:center; background:#ffffff; border:1px solid #e2e8f0; padding:6px 8px; border-radius:6px;">
        <input type="text" class="form-input" style="text-align:center; padding:4px; font-size:0.9rem;" value="${t.icon || "🔧"}" oninput="window.maintenanceManager.onYearConfigTaskEdit(${idx}, 'icon', this.value)" title="아이콘">
        <select class="form-select" style="padding:4px 6px; font-size:0.78rem;" onchange="window.maintenanceManager.onYearConfigTaskEdit(${idx}, 'category', this.value)">
          ${categories.map(c => `<option value="${c}" ${t.category === c ? "selected" : ""}>${c}</option>`).join("")}
        </select>
        <input type="text" class="form-input" style="padding:4px 8px; font-size:0.82rem; font-weight:700;" value="${(t.name || "").replace(/"/g, "&quot;")}" placeholder="과업명 (예: 배터리 교체)" oninput="window.maintenanceManager.onYearConfigTaskEdit(${idx}, 'name', this.value)">
        <input type="text" class="form-input" style="padding:4px 6px; font-size:0.78rem;" value="${(t.owner || "공통").replace(/"/g, "&quot;")}" placeholder="수행주체" oninput="window.maintenanceManager.onYearConfigTaskEdit(${idx}, 'owner', this.value)">
        <input type="text" class="form-input" style="padding:4px 8px; font-size:0.78rem;" value="${(t.desc || "").replace(/"/g, "&quot;")}" placeholder="간단 설명" oninput="window.maintenanceManager.onYearConfigTaskEdit(${idx}, 'desc', this.value)">
        <button type="button" class="btn btn-outline btn-sm" style="color:#dc2626; border-color:#fca5a5; padding:4px; justify-content:center;" onclick="window.maintenanceManager.removeYearConfigTask(${idx})" title="항목 삭제">✕</button>
      </div>
    `).join("");
  }

  onYearConfigTaskEdit(idx, field, val) {
    if (!this.tempYearConfigTasks[idx]) return;
    this.tempYearConfigTasks[idx][field] = val;
  }

  addYearConfigTaskRow() {
    this.tempYearConfigTasks.push({
      key: `task_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name: "",
      category: "📌 기타 과업",
      owner: "공통",
      icon: "🔧",
      desc: ""
    });
    this.renderYearConfigTaskRows();
  }

  removeYearConfigTask(idx) {
    this.tempYearConfigTasks.splice(idx, 1);
    this.renderYearConfigTaskRows();
  }

  async saveYearTasksConfig() {
    const cfg = this.getCurrentYearConfig();
    if (!cfg) return;

    const cleanTasks = this.tempYearConfigTasks
      .filter(t => t.name && t.name.trim().length > 0)
      .map(t => ({
        key: t.key || `task_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        name: t.name.trim(),
        category: t.category || "📌 기타 과업",
        owner: (t.owner || "공통").trim(),
        icon: (t.icon || "🔧").trim(),
        desc: (t.desc || "").trim()
      }));

    const contractor = (document.getElementById("maint-year-cfg-contractor")?.value || "").trim() || "RNS(용역사) + 기술원";
    const memo = (document.getElementById("maint-year-cfg-memo")?.value || "").trim();

    try {
      const res = await window.apiClient.updateMaintenanceYear(cfg.year, {
        title: `${cfg.year}년 자동유량관측시설 유지관리 과업`,
        contractor,
        memo,
        taskDefinitions: cleanTasks
      });
      if (!res || !res.success) {
        alert(res?.message || "연도별 과업 항목 저장 실패");
        return;
      }

      this.closeYearTasksConfigModal();
      await this.loadYearsFromServer();
      this.rebuildTaskGroups();
      this.renderYearBar();
      this.renderTaskOverview();
      this.renderMaintenanceTable();
      if (window.app) window.app.showToast(`✅ ${res.message}`, "success");
    } catch (e) {
      alert("과업 항목 저장 오류: " + e.message);
    }
  }

  async deleteSelectedYearConfig() {
    const cfg = this.getCurrentYearConfig();
    if (!cfg || Number(cfg.year) === 2026) return;
    if (!confirm(`정말 [${cfg.year}년] 유지관리 과업 계획을 삭제하시겠습니까?`)) return;

    try {
      const res = await window.apiClient.deleteMaintenanceYear(cfg.year);
      if (!res || !res.success) {
        alert(res?.message || "삭제 실패");
        return;
      }
      this.closeYearTasksConfigModal();
      await this.loadYearsFromServer();
      this.selectYear(2026);
      if (window.app) window.app.showToast(`🗑️ ${res.message}`, "info");
    } catch (e) {
      alert("삭제 오류: " + e.message);
    }
  }

  // ==========================================
  // DIRECT STATION MAINTENANCE TASK EDIT MODAL (Year-Aware)
  // ==========================================

  openMaintEditModal(stationId = null) {
    const allStations = window.dataManager.getAll();
    if (!allStations || allStations.length === 0) {
      alert("관측시설 목록을 불러올 수 없습니다.");
      return;
    }

    let targetId = stationId;
    if (!targetId) {
      const firstWithMaint = allStations.find(s => s.maintenance && s.maintenance.hasMaintData);
      targetId = firstWithMaint ? firstWithMaint.id : allStations[0].id;
    }
    this.editingStationId = targetId;

    const selectEl = document.getElementById("maint-edit-station-select");
    if (selectEl) {
      const regions = ["한강", "낙동강", "금강", "영산강·섬진강", "기타"];
      selectEl.innerHTML = regions.map(reg => {
        const list = allStations.filter(s => (s.region || "").includes(reg.slice(0, 2)));
        if (list.length === 0) return "";
        const options = list.map(s => {
          const isSel = String(s.id) === String(targetId) ? "selected" : "";
          const codeStr = s.code ? ` (${s.code})` : "";
          const riverStr = s.river ? ` - ${s.river}` : "";
          return `<option value="${s.id}" ${isSel}>${s.name}${riverStr}${codeStr}</option>`;
        }).join("");
        return `<optgroup label="🌊 ${reg}권역 (${list.length}개소)">${options}</optgroup>`;
      }).join("");
    }

    this.loadStationMaintenanceState(targetId);

    const modal = document.getElementById("maint-task-modal");
    if (modal) modal.classList.add("active");
  }

  closeMaintEditModal() {
    const modal = document.getElementById("maint-task-modal");
    if (modal) modal.classList.remove("active");
    this.editingStationId = null;
    this.tempMaintenanceState = null;
  }

  onStationSelectChange(stationId) {
    this.editingStationId = stationId;
    this.loadStationMaintenanceState(stationId);
  }

  loadStationMaintenanceState(stationId) {
    const st = window.dataManager.getById(stationId);
    if (!st) return;

    const ym = JSON.parse(JSON.stringify(this.getStationYearMaint(st, this.selectedYear)));
    this.tempMaintenanceState = {
      tasks: ym.tasks || {},
      completedTasks: ym.completedTasks || {},
      customTasks: Array.isArray(ym.customTasks) ? ym.customTasks : [],
      stationType: st.maintenance?.stationType || st.shelterType || "-",
      mountType: st.maintenance?.mountType || st.mountType || "-"
    };

    const titleEl = document.getElementById("maint-modal-title");
    const subEl = document.getElementById("maint-modal-sub");
    if (titleEl) titleEl.textContent = `🛠️ ${this.selectedYear}년 유지관리 과업 입력 및 편집 - ${st.name}`;
    if (subEl) subEl.textContent = `연도: ${this.selectedYear}년 | 관할: ${st.region || "-"} | 하천: ${st.river || "-"} | 코드: ${st.code || "미부여"}`;

    this.renderTaskEditGroups();
    this.renderCustomTasks();
    this.updateModalSummaryStats();
  }

  renderTaskEditGroups() {
    const container = document.getElementById("maint-task-form-container");
    if (!container || !this.tempMaintenanceState) return;

    const tasks = this.tempMaintenanceState.tasks || {};
    const completed = this.tempMaintenanceState.completedTasks || {};
    const today = new Date().toISOString().slice(0, 10);

    if (this.taskGroups.length === 0) {
      container.innerHTML = `<div style="text-align:center; padding:1.25rem; color:#64748b; font-size:0.85rem;">${this.selectedYear}년에 정의된 표준 과업 항목이 없습니다. 아래에서 개별 과업을 추가하거나 [이 연도 과업 항목 관리]에서 항목을 등록하세요.</div>`;
      return;
    }

    container.innerHTML = this.taskGroups.map(group => {
      const taskRowsHtml = group.tasks.map(t => {
        const isNeeded = (typeof tasks[t.key] === "boolean" && tasks[t.key]) || (typeof tasks[t.key] === "string" && tasks[t.key] !== "");
        const compInfo = completed[t.key] || {};
        const isDone = !!compInfo.completed;
        const doneDate = compInfo.completedDate || (isDone ? today : "");
        const owner = compInfo.user || t.owner || "공통";
        const note = compInfo.note || "";

        return `
          <div class="maint-task-edit-row ${isNeeded ? "selected" : ""} ${isDone ? "completed" : ""}" id="maint-row-${t.key}">
            <div class="maint-task-edit-top">
              <label style="display:flex; align-items:center; gap:0.5rem; font-weight:700; color:#1e293b; cursor:pointer; font-size:0.88rem;">
                <input type="checkbox" id="chk-task-${t.key}" ${isNeeded ? "checked" : ""} 
                       onchange="window.maintenanceManager.onTaskNeededToggle('${t.key}', this.checked)"
                       style="width:16px; height:16px; accent-color:#2563eb; cursor:pointer;">
                <span>${t.icon || "🔧"} ${t.name}</span>
                <span style="font-size:0.75rem; color:#64748b; font-weight:normal;">${t.desc ? `(${t.desc})` : ""}</span>
              </label>

              <div style="display:flex; align-items:center; gap:6px;">
                <span class="badge badge-gray" style="font-size:0.72rem;">주체: ${t.owner || "공통"}</span>
                <span id="badge-status-${t.key}" class="badge ${isDone ? "badge-green" : (isNeeded ? "badge-amber" : "badge-gray")}" style="font-size:0.75rem;">
                  ${isDone ? "✅ 조치완료" : (isNeeded ? "⏳ 조치대기" : "미대상")}
                </span>
              </div>
            </div>

            <div class="maint-task-edit-fields" id="fields-${t.key}" style="display:${isNeeded ? "grid" : "none"};">
              <div>
                <label style="font-size:0.72rem; color:#64748b; display:block; margin-bottom:2px;">조치 상태</label>
                <select id="status-task-${t.key}" class="form-select" style="font-size:0.78rem; padding:4px 6px;" onchange="window.maintenanceManager.onTaskStatusChange('${t.key}', this.value)">
                  <option value="pending" ${!isDone ? "selected" : ""}>⏳ 조치대기</option>
                  <option value="completed" ${isDone ? "selected" : ""}>✅ 조치완료</option>
                </select>
              </div>

              <div>
                <label style="font-size:0.72rem; color:#64748b; display:block; margin-bottom:2px;">완료 일자</label>
                <input type="date" id="date-task-${t.key}" class="form-input" style="font-size:0.78rem; padding:4px 6px;" value="${doneDate}">
              </div>

              <div>
                <label style="font-size:0.72rem; color:#64748b; display:block; margin-bottom:2px;">수행 주체 / 작업자</label>
                <input type="text" id="owner-task-${t.key}" class="form-input" style="font-size:0.78rem; padding:4px 6px;" value="${owner}" placeholder="예: 용역사(RNS), 자체">
              </div>

              <div>
                <label style="font-size:0.72rem; color:#64748b; display:block; margin-bottom:2px;">조치 내용 및 비고</label>
                <input type="text" id="note-task-${t.key}" class="form-input" style="font-size:0.78rem; padding:4px 6px;" value="${note}" placeholder="조치 세부내용, 교체 품목 등">
              </div>
            </div>
          </div>
        `;
      }).join("");

      return `
        <div class="maint-edit-category">
          <div class="maint-edit-category-header">
            <span>${group.category}</span>
            <span style="font-size:0.75rem; color:#64748b; font-weight:normal;">총 ${group.tasks.length}개 과업 항목</span>
          </div>
          <div>
            ${taskRowsHtml}
          </div>
        </div>
      `;
    }).join("");
  }

  onTaskNeededToggle(taskKey, isChecked) {
    if (!this.tempMaintenanceState) return;
    this.tempMaintenanceState.tasks[taskKey] = isChecked;

    const row = document.getElementById(`maint-row-${taskKey}`);
    const fields = document.getElementById(`fields-${taskKey}`);
    const badge = document.getElementById(`badge-status-${taskKey}`);

    if (isChecked) {
      if (row) row.classList.add("selected");
      if (fields) fields.style.display = "grid";
      if (badge) {
        const isDone = document.getElementById(`status-task-${taskKey}`)?.value === "completed";
        badge.className = isDone ? "badge badge-green" : "badge badge-amber";
        badge.textContent = isDone ? "✅ 조치완료" : "⏳ 조치대기";
      }
    } else {
      if (row) row.classList.remove("selected", "completed");
      if (fields) fields.style.display = "none";
      delete this.tempMaintenanceState.completedTasks[taskKey];
      if (badge) {
        badge.className = "badge badge-gray";
        badge.textContent = "미대상";
      }
    }

    this.updateModalSummaryStats();
  }

  onTaskStatusChange(taskKey, statusVal) {
    if (!this.tempMaintenanceState) return;
    const isDone = statusVal === "completed";
    const row = document.getElementById(`maint-row-${taskKey}`);
    const badge = document.getElementById(`badge-status-${taskKey}`);
    const dateInput = document.getElementById(`date-task-${taskKey}`);
    const ownerInput = document.getElementById(`owner-task-${taskKey}`);
    const noteInput = document.getElementById(`note-task-${taskKey}`);

    const today = new Date().toISOString().slice(0, 10);

    if (isDone) {
      if (dateInput && !dateInput.value) dateInput.value = today;
      this.tempMaintenanceState.completedTasks[taskKey] = {
        completed: true,
        completedDate: dateInput?.value || today,
        user: ownerInput?.value || "관리자",
        note: noteInput?.value || ""
      };
      if (row) row.classList.add("completed");
      if (badge) {
        badge.className = "badge badge-green";
        badge.textContent = "✅ 조치완료";
      }
    } else {
      delete this.tempMaintenanceState.completedTasks[taskKey];
      if (row) row.classList.remove("completed");
      if (badge) {
        badge.className = "badge badge-amber";
        badge.textContent = "⏳ 조치대기";
      }
    }

    this.updateModalSummaryStats();
  }

  renderCustomTasks() {
    const listEl = document.getElementById("maint-custom-tasks-list");
    if (!listEl || !this.tempMaintenanceState) return;

    const customTasks = this.tempMaintenanceState.customTasks || [];
    if (customTasks.length === 0) {
      listEl.innerHTML = `<div style="text-align:center; padding:1rem; color:#94a3b8; font-size:0.8rem;">등록된 지점별 개별 추가 과업이 없습니다. (+ 신규 과업 추가 버튼으로 추가 가능)</div>`;
      return;
    }

    listEl.innerHTML = customTasks.map((ct, idx) => {
      const isDone = ct.status === "completed";
      return `
        <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center; background:#ffffff; border:1px solid #e2e8f0; padding:6px 10px; border-radius:6px;">
          <input type="text" class="form-input" style="flex:2; min-width:140px; font-size:0.8rem;" value="${ct.name || ""}" placeholder="과업명 (예: 철탑 도색, 울타리 보수)" oninput="window.maintenanceManager.onCustomTaskChange(${idx}, 'name', this.value)">
          <select class="form-select" style="flex:1; min-width:110px; font-size:0.78rem;" onchange="window.maintenanceManager.onCustomTaskChange(${idx}, 'status', this.value)">
            <option value="pending" ${!isDone ? "selected" : ""}>⏳ 대기</option>
            <option value="completed" ${isDone ? "selected" : ""}>✅ 완료</option>
          </select>
          <input type="date" class="form-input" style="flex:1; min-width:120px; font-size:0.78rem;" value="${ct.date || ""}" onchange="window.maintenanceManager.onCustomTaskChange(${idx}, 'date', this.value)">
          <input type="text" class="form-input" style="flex:1; min-width:110px; font-size:0.78rem;" value="${ct.owner || ""}" placeholder="담당자" oninput="window.maintenanceManager.onCustomTaskChange(${idx}, 'owner', this.value)">
          <input type="text" class="form-input" style="flex:2; min-width:140px; font-size:0.8rem;" value="${ct.note || ""}" placeholder="비고 / 조치내용" oninput="window.maintenanceManager.onCustomTaskChange(${idx}, 'note', this.value)">
          <button type="button" class="btn btn-outline btn-sm" style="color:#dc2626; border-color:#fca5a5; padding:2px 6px;" onclick="window.maintenanceManager.removeCustomTask(${idx})">✕</button>
        </div>
      `;
    }).join("");
  }

  addCustomTaskRow() {
    if (!this.tempMaintenanceState) return;
    if (!Array.isArray(this.tempMaintenanceState.customTasks)) this.tempMaintenanceState.customTasks = [];
    this.tempMaintenanceState.customTasks.push({ name: "", status: "pending", date: "", owner: "관리자", note: "" });
    this.renderCustomTasks();
    this.updateModalSummaryStats();
  }

  onCustomTaskChange(idx, field, val) {
    if (!this.tempMaintenanceState || !this.tempMaintenanceState.customTasks[idx]) return;
    this.tempMaintenanceState.customTasks[idx][field] = val;
    this.updateModalSummaryStats();
  }

  removeCustomTask(idx) {
    if (!this.tempMaintenanceState || !this.tempMaintenanceState.customTasks) return;
    this.tempMaintenanceState.customTasks.splice(idx, 1);
    this.renderCustomTasks();
    this.updateModalSummaryStats();
  }

  clearAllTasks() {
    if (!confirm(`현재 지점의 [${this.selectedYear}년] 모든 과업 대상을 해제하시겠습니까?`)) return;
    if (!this.tempMaintenanceState) return;

    this.taskDefinitions.forEach(t => {
      this.tempMaintenanceState.tasks[t.key] = false;
      delete this.tempMaintenanceState.completedTasks[t.key];
    });

    this.renderTaskEditGroups();
    this.updateModalSummaryStats();
  }

  selectRecommendedTasks() {
    if (!this.tempMaintenanceState) return;
    const keysToSelect = this.taskDefinitions.slice(0, 6).map(t => t.key);
    keysToSelect.forEach(k => {
      this.tempMaintenanceState.tasks[k] = true;
    });
    this.renderTaskEditGroups();
    this.updateModalSummaryStats();
  }

  updateModalSummaryStats() {
    if (!this.tempMaintenanceState) return;

    let needed = 0;
    let done = 0;

    this.taskDefinitions.forEach(t => {
      const isNeeded = !!document.getElementById(`chk-task-${t.key}`)?.checked;
      if (isNeeded) {
        needed++;
        const statusVal = document.getElementById(`status-task-${t.key}`)?.value;
        if (statusVal === "completed") done++;
      }
    });

    if (Array.isArray(this.tempMaintenanceState.customTasks)) {
      this.tempMaintenanceState.customTasks.forEach(ct => {
        if (ct.name && ct.name.trim().length > 0) {
          needed++;
          if (ct.status === "completed") done++;
        }
      });
    }

    const pct = needed > 0 ? Math.round((done / needed) * 100) : 0;

    const countEl = document.getElementById("maint-edit-summary-count");
    const badgeEl = document.getElementById("maint-edit-summary-badge");
    const barEl = document.getElementById("maint-edit-prog-bar");

    if (countEl) countEl.innerHTML = `${this.selectedYear}년 조치 필요 과업: <b style="color:#1e40af;">총 ${needed}건</b> (${done}건 조치완료)`;
    if (barEl) barEl.style.width = `${pct}%`;
    if (badgeEl) {
      if (needed === 0) {
        badgeEl.className = "badge badge-gray";
        badgeEl.textContent = "과업 없음";
      } else if (done >= needed) {
        badgeEl.className = "badge badge-green";
        badgeEl.textContent = "✅ 전 과업 완료 (100%)";
      } else {
        badgeEl.className = "badge badge-amber";
        badgeEl.textContent = `진행률 ${pct}% (${done}/${needed}건)`;
      }
    }
  }

  async saveMaintEditModal() {
    if (!this.editingStationId || !this.tempMaintenanceState) return;

    const st = window.dataManager.getById(this.editingStationId);
    if (!st) return;

    const newTasks = {};
    const newCompleted = {};

    this.taskDefinitions.forEach(t => {
      const isNeeded = !!document.getElementById(`chk-task-${t.key}`)?.checked;
      newTasks[t.key] = isNeeded;

      if (isNeeded) {
        const statusVal = document.getElementById(`status-task-${t.key}`)?.value;
        if (statusVal === "completed") {
          const dateVal = document.getElementById(`date-task-${t.key}`)?.value || new Date().toISOString().slice(0, 10);
          const ownerVal = document.getElementById(`owner-task-${t.key}`)?.value.trim() || t.owner || "공통";
          const noteVal = document.getElementById(`note-task-${t.key}`)?.value.trim() || "";

          newCompleted[t.key] = {
            completed: true,
            completedDate: dateVal,
            user: ownerVal,
            note: noteVal
          };
        }
      }
    });

    const cleanCustom = (this.tempMaintenanceState.customTasks || []).filter(ct => ct.name && ct.name.trim().length > 0);
    const existingMaint = JSON.parse(JSON.stringify(st.maintenance || {}));
    const yrKey = String(this.selectedYear);
    const nextYearly = {
      ...(existingMaint.yearly || {}),
      [yrKey]: {
        tasks: newTasks,
        completedTasks: newCompleted,
        customTasks: cleanCustom
      }
    };

    const payload = {
      ...existingMaint,
      hasMaintData: true,
      yearly: nextYearly,
      stationType: this.tempMaintenanceState.stationType || existingMaint.stationType || st.shelterType || "-",
      mountType: this.tempMaintenanceState.mountType || existingMaint.mountType || st.mountType || "-"
    };

    // Keep top-level 2026 fields mirrored for 100% legacy compatibility
    if (yrKey === "2026") {
      payload.tasks = newTasks;
      payload.completedTasks = newCompleted;
      payload.customTasks = cleanCustom;
    }

    try {
      await window.dataManager.updateStationMaintenance(this.editingStationId, payload);
      window.app.showToast(`[${st.name}] ${this.selectedYear}년 유지관리 과업이 성공적으로 저장되었습니다.`, "success");
      this.closeMaintEditModal();
      window.app.refreshAll();
    } catch (e) {
      console.error("Save maintenance error:", e);
      alert("유지관리 과업 저장 중 오류가 발생했습니다: " + e.message);
    }
  }
}

window.maintenanceManager = new MaintenanceManager();
