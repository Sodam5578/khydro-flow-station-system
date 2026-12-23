/**
 * ModalManager
 * Handles Detail View, Edit Form, Add Station, and Delete Confirm modals with Interactive Completion Toggle
 * and Real-Time Bidirectional DMS <-> Decimal Coordinate Synchronization.
 */
class ModalManager {
  constructor() {
    this.currentStationId = null;
    this.isSyncingCoords = false;
  }

  init() {
    this.bindCoordSyncEvents();
  }

  // --- Coordinate Conversion Utilities ---
  dmsToDecimal(dmsStr) {
    if (!dmsStr) return null;
    const clean = String(dmsStr).replace(/[^0-9.\-+]/g, " ").trim();
    const parts = clean.split(/\s+/).filter(Boolean).map(Number);
    if (parts.length >= 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      const deg = Math.abs(parts[0]);
      const min = parts[1];
      const sec = parts[2] || 0;
      let dd = deg + (min / 60) + (sec / 3600);
      if (parts[0] < 0 || String(dmsStr).includes("S") || String(dmsStr).includes("W")) dd = -dd;
      return parseFloat(dd.toFixed(6));
    }
    return null;
  }

  decimalToDms(dd) {
    if (isNaN(dd) || dd === null || dd === "") return "";
    const val = Math.abs(parseFloat(dd));
    const d = Math.floor(val);
    const mFloat = (val - d) * 60;
    const m = Math.floor(mFloat);
    const s = ((mFloat - m) * 60).toFixed(1);
    const sign = parseFloat(dd) < 0 ? "-" : "";
    return sign + d + "-" + String(m).padStart(2, "0") + "-" + String(parseFloat(s) < 10 ? "0" + s : s);
  }

  bindCoordSyncEvents() {
    // 1. Latitude DMS -> Decimal
    const latDmsInput = document.getElementById("form-lat-dms");
    const latDecInput = document.getElementById("form-lat");
    if (latDmsInput && latDecInput) {
      latDmsInput.addEventListener("input", () => {
        if (this.isSyncingCoords) return;
        this.isSyncingCoords = true;
        const dd = this.dmsToDecimal(latDmsInput.value);
        if (dd !== null) latDecInput.value = dd;
        this.isSyncingCoords = false;
      });

      latDecInput.addEventListener("input", () => {
        if (this.isSyncingCoords) return;
        this.isSyncingCoords = true;
        const dms = this.decimalToDms(latDecInput.value);
        if (dms) latDmsInput.value = dms;
        this.isSyncingCoords = false;
      });
    }

    // 2. Longitude DMS -> Decimal
    const lonDmsInput = document.getElementById("form-lon-dms");
    const lonDecInput = document.getElementById("form-lon");
    if (lonDmsInput && lonDecInput) {
      lonDmsInput.addEventListener("input", () => {
        if (this.isSyncingCoords) return;
        this.isSyncingCoords = true;
        const dd = this.dmsToDecimal(lonDmsInput.value);
        if (dd !== null) lonDecInput.value = dd;
        this.isSyncingCoords = false;
      });

      lonDecInput.addEventListener("input", () => {
        if (this.isSyncingCoords) return;
        this.isSyncingCoords = true;
        const dms = this.decimalToDms(lonDecInput.value);
        if (dms) lonDmsInput.value = dms;
        this.isSyncingCoords = false;
      });
    }

    // 3. Auto Update RemoteView Agent Name Preview on Code/Name Input
    const codeInput = document.getElementById("form-code");
    const nameInput = document.getElementById("form-name");
    if (codeInput) codeInput.addEventListener("input", () => this.updateRvPreview());
    if (nameInput) nameInput.addEventListener("input", () => this.updateRvPreview());
  }

  getCleanStationName(name) {
    if (!name) return "";
    const match = String(name).match(/\(([^)]+)\)/);
    if (match && match[1]) {
      return match[1].trim();
    }
    return String(name).trim();
  }

  toggleRvTarget(isTarget) {
    const subOpts = document.getElementById("form-rv-sub-options");
    const loggerChk = document.getElementById("form-rv-logger-installed");
    const senderChk = document.getElementById("form-rv-sender-installed");
    if (subOpts) {
      subOpts.style.opacity = isTarget ? "1" : "0.45";
      subOpts.style.pointerEvents = isTarget ? "auto" : "none";
    }
    if (!isTarget) {
      if (loggerChk) loggerChk.checked = false;
      if (senderChk) senderChk.checked = false;
    }
    this.updateRvPreview();
  }

  updateRvPreview() {
    const code = document.getElementById("form-code")?.value.trim() || "지점코드";
    const name = document.getElementById("form-name")?.value.trim() || "지점명";
    const cleanName = this.getCleanStationName(name);

    const loggerPreview = document.getElementById("form-rv-logger-preview");
    const senderPreview = document.getElementById("form-rv-sender-preview");

    if (loggerPreview) loggerPreview.textContent = `${code}_${cleanName}_L`;
    if (senderPreview) senderPreview.textContent = `${code}_${cleanName}_S`;
  }

  openDetail(id) {
    const st = window.dataManager.getById(id);
    if (!st) return;

    this.currentStationId = id;
    const isDual = st.isDualGauge || st.gaugeCategory === "DUAL";

    const modalBody = document.getElementById("detail-modal-body");
    const modalTitle = document.getElementById("detail-modal-title");

    if (modalTitle) {
      modalTitle.innerHTML = `
        <div style="display:flex; align-items:center; justify-content:space-between; width:100%; gap:0.5rem 0.75rem; flex-wrap:wrap;">
          <div style="display:flex; align-items:center; gap:0.45rem; flex-wrap:wrap; min-width:0;">
            <span style="word-break:keep-all;">🌊 ${st.name || "-"}</span> 
            <span class="badge badge-blue">${st.region || "-"}권역</span>
            ${isDual ? `<span class="badge badge-purple" style="font-weight:700;">⚡ EWSV+ADVM 이중화</span>` : ""}
          </div>
          <div style="display:flex; align-items:center; gap:0.4rem; flex-wrap:wrap;">
            <button class="btn btn-outline btn-sm" style="font-size:0.75rem; padding:4px 10px; background:#eff6ff; color:#1e40af; border-color:#93c5fd; font-weight:700; white-space:nowrap;" onclick="window.equipmentManager.navigateToStation(${st.id}, '${(st.name || '').replace(/'/g, "\\'")}', 'devices');" title="장비 관리 지점별 현황(실물 장비 목록 및 조치·수리이력)으로 이동">
              🛠️ 장비 목록·이력
            </button>
            <button class="btn btn-primary btn-sm" style="font-size:0.75rem; padding:4px 10px; background:#0284c7; border-color:#0284c7; white-space:nowrap;" onclick="window.modalManager.closeDetail(); window.timeSeriesMenuManager.openForStation('${st.code || st.id}');">
              📈 실시간 관측자료 분석
            </button>
            <button class="btn btn-outline btn-sm" style="font-size:0.75rem; padding:4px 10px; background:#ffffff; white-space:nowrap;" onclick="window.waterLevelManager.openModal('${st.code || st.id}')">
              📊 수위비교
            </button>
          </div>
        </div>
      `;
    }

    if (modalBody) {
      try {
        this.renderDetailBody(st);
      } catch (err) {
        console.error("renderDetailBody error:", err);
        modalBody.innerHTML = `<div style="padding:1.5rem; color:#dc2626; font-weight:700;">제원 화면을 표시하는 중 오류가 발생했습니다: ${err.message}</div>`;
      }
    }

    const detailDeleteBtn = document.getElementById("detail-btn-delete");
    if (detailDeleteBtn) {
      const isAdmin = window.apiClient?.user?.role === "admin";
      detailDeleteBtn.style.display = isAdmin ? "inline-flex" : "none";
    }

    const modal = document.getElementById("detail-modal");
    if (modal) {
      modal.classList.add("active");
    }

    if (window.maintenanceHistoryManager) {
      window.maintenanceHistoryManager.loadStationHistory(st.id);
    }
    if (window.occupancyManager) {
      window.occupancyManager.loadStationDetailOccupancy(st);
    }
  }

  renderChecklistHtml(st) {
    if (!st) return "";
    const m = st.maintenance || {};
    const tasks = m.tasks || {};
    const completedTasks = m.completedTasks || {};

    const standardTaskDefs = [
      { key: "breaker", legacyKeys: ["circuitBreaker"], name: "자동복구 누전차단기", owner: "공통", cat: "전원·안전", icon: "⚡" },
      { key: "battery", legacyKeys: [], name: "노후 배터리 교체", owner: "공통", cat: "전원·안전", icon: "🔋" },
      { key: "solar", legacyKeys: ["solarPanel"], name: "태양광 설비 정비", owner: "공통", cat: "전원·안전", icon: "☀️" },
      { key: "extinguisherRNS", legacyKeys: ["extinguisherRns"], name: "소화기 비치 (RNS)", owner: "용역사 (RNS)", cat: "전원·안전", icon: "🧯" },
      { key: "extinguisherKIHS", legacyKeys: ["extinguisherKihs"], name: "소화기 비치 (기술원)", owner: "기술원 (자체)", cat: "전원·안전", icon: "🏢" },
      { key: "dpConverter", legacyKeys: [], name: "DP 컨버터(단자대)", owner: "공통", cat: "통신·데이터", icon: "🔌" },
      { key: "osUpgrade", legacyKeys: [], name: "Windows 11 OS 업그레이드", owner: "공통", cat: "통신·데이터", icon: "💻" },
      { key: "logger", legacyKeys: [], name: "자료수집장치(Logger) 정비", owner: "공통", cat: "통신·데이터", icon: "📟" },
      { key: "sender", legacyKeys: [], name: "자료전송장치(Sender) 정비", owner: "공통", cat: "통신·데이터", icon: "📡" },
      { key: "rvBox", legacyKeys: [], name: "리모트뷰(RV) 박스 정비/설치", owner: "공통", cat: "통신·데이터", icon: "📦" },
      { key: "dualGaugeUpdate", legacyKeys: ["dualGaugeSync"], name: "유속계(2대) 현행화", owner: "공통", cat: "센서·계측", icon: "🌊" },
      { key: "waterLevelGauge", legacyKeys: ["waterLevel"], name: "수위계 점검/현행화", owner: "공통", cat: "센서·계측", icon: "📏" },
      { key: "anemometer", legacyKeys: [], name: "풍향풍속계 정비", owner: "공통", cat: "센서·계측", icon: "💨" },
      { key: "infoBoard", legacyKeys: ["statusBoard"], name: "관측시설 현황판 정비", owner: "공통", cat: "현장표지", icon: "📋" },
      { key: "signNakdong", legacyKeys: [], name: "하천점용표지판 (낙동강)", owner: "낙동강", cat: "현장표지", icon: "🚩" },
      { key: "signYeongsan", legacyKeys: [], name: "하천점용표지판 (영산강)", owner: "영산강", cat: "현장표지", icon: "🚩" },
      { key: "cctvWired", legacyKeys: [], name: "CCTV 유선연결 정비", owner: "공통", cat: "영상·감시", icon: "📹" },
      { key: "cctvNew", legacyKeys: [], name: "CCTV 신규 설치", owner: "공통", cat: "영상·감시", icon: "🎥" },
      { key: "nvr", legacyKeys: [], name: "NVR(녹화기) 설치", owner: "공통", cat: "영상·감시", icon: "📼" }
    ];

    const taskItems = [];
    standardTaskDefs.forEach(t => {
      let val = tasks[t.key];
      if (val === undefined && t.legacyKeys && t.legacyKeys.length > 0) {
        for (const lk of t.legacyKeys) {
          if (tasks[lk] !== undefined) {
            val = tasks[lk];
            break;
          }
        }
      }

      const isNeeded = (typeof val === "boolean" && val) || (typeof val === "string" && val !== "");
      if (isNeeded) {
        let comp = completedTasks[t.key];
        if (!comp && t.legacyKeys && t.legacyKeys.length > 0) {
          for (const lk of t.legacyKeys) {
            if (completedTasks[lk]) {
              comp = completedTasks[lk];
              break;
            }
          }
        }

        const isDone = !!(comp && comp.completed);
        const doneDate = isDone ? (comp.completedDate || "") : "";
        const detailStr = (typeof val === "string" && val !== "O" && val !== "true") ? ` (${val})` : "";

        taskItems.push({
          key: t.key,
          name: t.name + detailStr,
          rawName: t.name,
          owner: (comp && comp.user) || t.owner,
          cat: t.cat,
          icon: t.icon,
          isDone,
          doneDate
        });
      }
    });

    // Custom tasks
    if (Array.isArray(m.customTasks)) {
      m.customTasks.forEach(ct => {
        if (ct.name) {
          const isDone = ct.status === "completed";
          taskItems.push({
            key: `custom_${ct.id || ct.name}`,
            name: ct.name,
            rawName: ct.name,
            owner: ct.owner || "기타",
            cat: "사용자정의",
            icon: "📌",
            isDone,
            doneDate: ct.completedDate || "",
            isCustom: true
          });
        }
      });
    }

    const totalTasks = taskItems.length;
    const completedCount = taskItems.filter(t => t.isDone).length;
    const progressPct = totalTasks > 0 ? Math.round((completedCount / totalTasks) * 100) : 100;

    if (totalTasks === 0) {
      return `
        <div style="padding:0.75rem 1rem; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:6px; color:#64748b; font-size:0.85rem; display:flex; justify-content:space-between; align-items:center;">
          <span>현재 등록된 유지관리 조치 필요사항이 없습니다.</span>
          <button class="btn btn-primary btn-sm" onclick="window.maintenanceManager.openMaintEditModal(${st.id})" style="font-size:0.75rem; padding:2px 8px;">+ 과업 신규 지정</button>
        </div>
      `;
    }

    return `
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:0.85rem; margin-bottom:1rem;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.5rem; flex-wrap:wrap; gap:4px;">
          <div style="display:flex; align-items:center; gap:6px;">
            <span style="font-size:0.85rem; font-weight:700; color:#1e293b;">🛠️ 2026년 유지관리 과업 조치 현황</span>
            <span style="font-size:0.75rem; color:#64748b;">(총 ${totalTasks}건 중 <b>${completedCount}건 완료</b>)</span>
            <button class="btn btn-outline btn-sm" onclick="window.maintenanceManager.openMaintEditModal(${st.id})" style="font-size:0.72rem; padding:1px 7px; margin-left:4px;">✏️ 과업 편집</button>
          </div>
          <span class="badge ${progressPct === 100 ? "badge-green" : "badge-amber"}" style="font-size:0.8rem; font-weight:700;">추진율 ${progressPct}%</span>
        </div>

        <div class="maint-progress-bar-bg" style="margin-bottom:0.85rem;">
          <div class="maint-progress-bar-fill" style="width:${progressPct}%;"></div>
        </div>

        <div style="display:flex; flex-direction:column; gap:0.35rem; max-height:240px; overflow-y:auto; padding-right:4px;">
          ${taskItems.map(t => {
            const ownerBadge = t.owner.includes("RNS") || t.owner.includes("용역사")
              ? `<span class="badge" style="background:#fef3c7; color:#92400e; font-size:0.7rem; font-weight:700;">용역사 (RNS)</span>`
              : (t.owner.includes("기술원") 
                ? `<span class="badge" style="background:#eff6ff; color:#1e40af; font-size:0.7rem; font-weight:700;">기술원 (자체)</span>`
                : `<span class="badge badge-gray" style="font-size:0.7rem;">${t.owner}</span>`);

            const safeName = (t.rawName || t.name).replace(/'/g, "\\'");

            return `
              <div class="task-item-row ${t.isDone ? "done" : ""}" style="flex-wrap:wrap; gap:6px;">
                <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap; min-width:0; flex:1 1 200px;">
                  <input type="checkbox" id="chk-${st.id}-${t.key}" ${t.isDone ? "checked" : ""} 
                         onchange="window.modalManager.toggleTask(${st.id}, '${t.key}', this.checked, '${safeName}')" 
                         style="width:16px; height:16px; flex-shrink:0; cursor:pointer; accent-color:#059669;">
                  <label for="chk-${st.id}-${t.key}" class="task-name" style="font-size:0.85rem; font-weight:600; cursor:pointer; user-select:none; word-break:keep-all;">
                    <span>${t.icon}</span> <span>${t.name}</span>
                  </label>
                  ${ownerBadge}
                </div>
                <div style="flex-shrink:0;">
                  ${t.isDone ? `<span class="badge badge-green" style="font-size:0.7rem;">완료 (${t.doneDate})</span>` : `<span class="badge badge-amber" style="font-size:0.7rem;">조치대기</span>`}
                </div>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }

  renderDetailBody(st) {
    const modalBody = document.getElementById("detail-modal-body");
    if (!modalBody) return;

    const safeName = (st.name || "").replace(/'/g, "\\'");
    const isDual = st.isDualGauge || st.gaugeCategory === "DUAL";
    const operatingHtml = st.isOperating2026 
      ? `<span class="badge badge-green">2026년 정상 운영</span>` 
      : `<span class="badge badge-gray">미운영 / 구축예정</span>`;

    const m = st.maintenance || {};
    const checklistHtml = this.renderChecklistHtml(st);

    const rv = st.rvBox || {};
    let rvStatusBadge = "";
    if (st.rvBoxInstalled === true) {
      rvStatusBadge = `<span class="badge badge-green" style="font-weight:700;">✅ 설치완료</span>`;
    } else if (st.rvBoxInstalled === false) {
      rvStatusBadge = `<span class="badge badge-amber" style="font-weight:700;">⏳ 미설치 (과업대상)</span>`;
    } else {
      rvStatusBadge = `<span class="badge badge-gray">➖ 대상외 / 미운영</span>`;
    }

    let rvDetailsHtml = "";
    if (rv.isTarget || st.rvBoxInstalled !== null || (st.rvBoxAgents && st.rvBoxAgents.length > 0)) {
      const loggerInfo = rv.logger || (st.rvBoxAgents && st.rvBoxAgents.find(a => a.endsWith("_L") || a.includes("양수장")) ? { agentName: st.rvBoxAgents.find(a => a.endsWith("_L") || a.includes("양수장")), installed: st.rvBoxInstalled } : null);
      const senderInfo = rv.sender || (st.rvBoxAgents && st.rvBoxAgents.find(a => a.endsWith("_S")) ? { agentName: st.rvBoxAgents.find(a => a.endsWith("_S")), installed: st.rvBoxInstalled } : null);

      const loggerBadge = loggerInfo 
        ? (loggerInfo.installed ? `<span class="badge badge-green" style="font-size:0.7rem; font-weight:700;">✅ 설치완료</span>` : `<span class="badge badge-amber" style="font-size:0.7rem;">⏳ 미설치</span>`)
        : `<span class="badge badge-gray" style="font-size:0.7rem;">-</span>`;
        
      const senderBadge = senderInfo 
        ? (senderInfo.installed ? `<span class="badge badge-green" style="font-size:0.7rem; font-weight:700;">✅ 설치완료</span>` : `<span class="badge badge-amber" style="font-size:0.7rem;">⏳ 미설치</span>`)
        : `<span class="badge badge-gray" style="font-size:0.7rem;">-</span>`;

      rvDetailsHtml = `
        <div style="margin-top:6px; display:flex; flex-direction:column; gap:4px;">
          ${loggerInfo ? `
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px; background:#ffffff; padding:5px 9px; border-radius:4px; border:1px solid #e2e8f0; font-size:0.8rem;">
              <span style="word-break:keep-all;">📟 <b>로거(Logger) PC</b>: <code style="font-size:0.75rem; color:#1e40af; font-weight:700;">${loggerInfo.agentName || "-"}</code></span>
              ${loggerBadge}
            </div>
          ` : ""}
          ${senderInfo ? `
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px; background:#ffffff; padding:5px 9px; border-radius:4px; border:1px solid #e2e8f0; font-size:0.8rem;">
              <span style="word-break:keep-all;">📡 <b>샌더(Sender) PC</b>: <code style="font-size:0.75rem; color:#1e40af; font-weight:700;">${senderInfo.agentName || "-"}</code></span>
              ${senderBadge}
            </div>
          ` : ""}
        </div>
      `;
    }

    modalBody.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:0.75rem; padding:0.75rem 1rem; background:${isDual ? "#fdf4ff; border:1px solid #f0abfc;" : "#eff6ff; border:1px solid #bfdbfe;"} border-radius:8px;">
        <div>
          <div style="font-size:0.8rem; color:${isDual ? "#86198f" : "#1e40af"}; font-weight:600;">지점 관리코드</div>
          <div style="font-size:1.2rem; font-weight:800; color:${isDual ? "#701a75" : "#1e3a8a"};">${st.code || "미부여"}</div>
        </div>
        <div style="flex-shrink:0;">${operatingHtml}</div>
      </div>

      <div class="detail-section-title">📍 시설 기본 제원 및 위치 정보</div>
      <table class="detail-table">
        <tr>
          <th>관할 권역</th><td>${st.region || "-"}</td>
          <th>하천명</th><td><b>${st.river || "-"}</b></td>
        </tr>
        <tr>
          <th>지점명</th><td><b>${st.name || "-"}</b></td>
          <th>위치(주소)</th><td>${st.address || "-"}</td>
        </tr>
        <tr>
          <th>경위도 (도분초)</th><td><b style="word-break:keep-all;">${st.coords?.latDMS || "-"} / ${st.coords?.lonDMS || "-"}</b></td>
          <th>경위도 (십진수)</th><td><span style="word-break:keep-all;">${st.coords?.lat || "-"}, ${st.coords?.lon || "-"}</span></td>
        </tr>
        <tr>
          <th>설치년도 / 개시년도</th>
          <td><span style="white-space:nowrap;">${st.installYear || "-"}년 / ${st.obsStartYear || "-"}년</span></td>
          <th>유속계 형식</th>
          <td>
            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:4px 6px;">
              <b>${st.gaugeType || "-"}</b> <span style="white-space:nowrap;">(EWSV:${st.ewsvCount||"-"}, ADVM:${st.advmCount||"-"})</span>
              ${(st.ewsvWireless || st.maintenance?.ewsvWireless) ? '<span class="badge badge-cyan" style="font-weight:700;">📶 EWSV 무선지점</span>' : ""}
            </div>
          </td>
        </tr>
        <tr>
          <th>설치방식</th>
          <td><b>${st.mountType || "-"}</b></td>
          <th>국사형태</th>
          <td><b>${st.shelterType || "-"}</b></td>
        </tr>
        <tr>
          <th>태양광 발전 설비</th>
          <td>${st.solarInstall ? '<span class="badge badge-amber" style="font-weight:700;">☀️ 태양광 설치 지점</span>' : '<span style="color:#64748b;">일반 상용전원 (미설치)</span>'}</td>
          <th>수위계 설치 여부</th>
          <td>${m.waterLevelInstalled ? "설치됨 (" + (m.waterLevelPos||"") + ")" : "미설치"} (${st.waterLevelType || "-"})</td>
        </tr>
        <tr>
          <th>RV박스 (리모트뷰)</th>
          <td colspan="3">
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:0.5rem;">
              <div style="display:flex; align-items:center; gap:0.5rem;">
                <b>전체 현황:</b> <span id="station-rv-badge-${st.id}">${rvStatusBadge}</span>
              </div>
              <a href="https://www.rview.com/ko/" target="_blank" class="btn btn-outline btn-sm" style="font-size:0.72rem; padding:2px 8px; text-decoration:none; background:#f8fafc;">
                🌐 RemoteView 원격접속 바로가기
              </a>
            </div>
            ${rvDetailsHtml}
          </td>
        </tr>
        <tr>
          <th>특이사항 및 비고</th>
          <td colspan="3" style="color:#b91c1c; font-weight:600;">${st.memo || "특이사항 없음"}</td>
        </tr>
      </table>

      <div class="detail-section-title" style="margin-top:1.25rem;">📜 하천·도로 점용현황 (만료·특이사항·과거이력)</div>
      <div id="station-occupancy-container-${st.id}" style="margin-bottom:1.25rem;">
        <div style="text-align:center; padding:0.9rem; color:#64748b;">⏳ 점용현황을 불러오는 중...</div>
      </div>

      <div class="detail-section-title" style="margin-top:1.25rem;">🛠️ 2026년 유지관리 과업 체크리스트 (관리자 상태 변경)</div>
      <div id="station-checklist-container-${st.id}">
        ${checklistHtml}
      </div>

      <div class="detail-section-title" style="display:flex; justify-content:space-between; align-items:center; margin-top:1.25rem; flex-wrap:wrap; gap:6px;">
        <span>📜 모니터링 조치 & 현장 유지관리 통합 이력</span>
        <div style="display:flex; gap:6px;">
          <button class="btn btn-outline btn-sm" onclick="window.monitorManager ? window.monitorManager.openStationActionHistoryModal(${st.id}, '${safeName}', '${st.code || ""}') : null" style="font-size:0.75rem; padding:3px 10px; color:#1e40af; border-color:#93c5fd; background:#eff6ff; font-weight:700;">
            📜 통합 타임라인 창 열기
          </button>
          <button class="btn btn-primary btn-sm" onclick="window.maintenanceHistoryManager.openCreateModal(${st.id})" style="font-size:0.75rem; padding:3px 10px;">
            ➕ 새 조치 등록
          </button>
        </div>
      </div>
      <div id="station-history-container-${st.id}" style="margin-bottom:1.25rem;">
        <div style="text-align:center; padding:1rem; color:#64748b;">⏳ 모니터링 조치 및 현장 유지관리 이력을 불러오는 중...</div>
      </div>
    `;
  }

  switchDetailTab(tabKey) {
    const btnInfo = document.getElementById("detail-tab-btn-info");
    const btnGraph = document.getElementById("detail-tab-btn-graph");
    const panelInfo = document.getElementById("detail-panel-info");
    const panelGraph = document.getElementById("detail-panel-graph");

    if (tabKey === "info") {
      if (btnInfo) { btnInfo.className = "btn btn-sm btn-primary"; btnInfo.style.background = "#1e40af"; btnInfo.style.color = "#ffffff"; }
      if (btnGraph) { btnGraph.className = "btn btn-sm btn-outline"; btnGraph.style.background = "#ffffff"; btnGraph.style.color = "#334155"; }
      if (panelInfo) panelInfo.style.display = "block";
      if (panelGraph) panelGraph.style.display = "none";
    } else {
      if (btnInfo) { btnInfo.className = "btn btn-sm btn-outline"; btnInfo.style.background = "#ffffff"; btnInfo.style.color = "#334155"; }
      if (btnGraph) { btnGraph.className = "btn btn-sm btn-primary"; btnGraph.style.background = "#1e40af"; btnGraph.style.color = "#ffffff"; }
      if (panelInfo) panelInfo.style.display = "none";
      if (panelGraph) panelGraph.style.display = "block";

      if (window.timeSeriesChartManager && this.currentStationId) {
        const st = window.dataManager.getById(this.currentStationId);
        if (st) {
          window.timeSeriesChartManager.loadAndRender(st.code || st.id, 'waterLevel');
        }
      }
    }
  }

  async toggleTask(stationId, taskKey, isChecked, taskLabel = "") {
    try {
      // 1. DataManager handles local and server sync asynchronously
      const updated = await window.dataManager.toggleTaskCompletion(stationId, taskKey, isChecked, "", taskLabel);
      if (!updated) return;

      // 2. If rvBox task, sync RV box installed status
      if (taskKey === "rvBox") {
        updated.rvBoxInstalled = isChecked ? true : false;
        updated.rvBoxStatus = isChecked ? "설치완료" : "미설치";
        if (updated.rvBox) {
          updated.rvBox.installed = isChecked ? true : false;
          updated.rvBox.status = isChecked ? "설치완료" : "미설치";
          if (updated.rvBox.logger) updated.rvBox.logger.installed = isChecked;
          if (updated.rvBox.sender) updated.rvBox.sender.installed = isChecked;
        }
        await window.dataManager.update(stationId, updated);
      }

      // 3. Update Checklist section in-place without touching history logs or causing scroll jump
      const chkContainer = document.getElementById(`station-checklist-container-${stationId}`);
      if (chkContainer) {
        chkContainer.innerHTML = this.renderChecklistHtml(updated);
      } else {
        // Fallback: full render and re-load history
        this.renderDetailBody(updated);
        if (window.maintenanceHistoryManager) {
          window.maintenanceHistoryManager.loadStationHistory(stationId);
        }
      }

      // 4. Update RV Box status badge in detail modal if rvBox changed
      if (taskKey === "rvBox") {
        const rvBadge = document.getElementById(`station-rv-badge-${stationId}`);
        if (rvBadge) {
          rvBadge.innerHTML = isChecked 
            ? `<span class="badge badge-green" style="font-weight:700;">✅ 설치완료</span>` 
            : `<span class="badge badge-amber" style="font-weight:700;">⏳ 미설치 (과업대상)</span>`;
        }
      }

      // 5. Refresh background tables & overview cards
      if (window.app && typeof window.app.refreshAll === "function") {
        window.app.refreshAll();
      }
      if (window.maintenanceManager) {
        if (typeof window.maintenanceManager.renderTaskOverview === "function") {
          window.maintenanceManager.renderTaskOverview();
        }
        if (typeof window.maintenanceManager.renderMaintenanceTable === "function") {
          window.maintenanceManager.renderMaintenanceTable();
        }
      }

      // 6. User feedback toast
      const labelText = taskLabel ? `[${taskLabel}] ` : "";
      window.app.showToast(isChecked ? `${labelText}과업이 [조치완료]로 기록되었습니다.` : `${labelText}과업 상태가 [조치대기]로 변경되었습니다.`, isChecked ? "success" : "info");
    } catch (e) {
      console.error("toggleTask error:", e);
      window.app.showToast("유지관리 상태 변경 중 오류가 발생했습니다.", "error");
    }
  }

  closeDetail() {
    const modal = document.getElementById("detail-modal");
    if (modal) modal.classList.remove("active");
    if (window.timeSeriesChartManager) {
      window.timeSeriesChartManager.destroy();
    }
  }

  openEdit(id) {
    this.closeDetail();
    const st = window.dataManager.getById(id);
    if (!st) return;

    this.currentStationId = id;

    const titleEl = document.getElementById("edit-modal-title");
    if (titleEl) titleEl.textContent = `관측시설 정보 수정 - ${st.name}`;

    document.getElementById("form-id").value = st.id;
    if (document.getElementById("form-seq")) document.getElementById("form-seq").value = st.seq || "";
    document.getElementById("form-region").value = st.region || "한강";
    document.getElementById("form-river").value = st.river || "";
    document.getElementById("form-name").value = st.name || "";
    document.getElementById("form-code").value = st.code || "";
    document.getElementById("form-address").value = st.address || "";
    document.getElementById("form-lat").value = st.coords?.lat || "";
    document.getElementById("form-lon").value = st.coords?.lon || "";
    document.getElementById("form-lat-dms").value = st.coords?.latDMS || "";
    document.getElementById("form-lon-dms").value = st.coords?.lonDMS || "";
    document.getElementById("form-gauge-type").value = st.gaugeType || "EWSV";
    document.getElementById("form-install-direction").value = st.installDirection || "상류";
    if (document.getElementById("form-mount-type")) document.getElementById("form-mount-type").value = st.mountType || "-";
    if (document.getElementById("form-shelter-type")) document.getElementById("form-shelter-type").value = st.shelterType || "-";
    document.getElementById("form-install-year").value = st.installYear || "";
    document.getElementById("form-obs-year").value = st.obsStartYear || "";
    document.getElementById("form-advm-count").value = st.advmCount || "";
    document.getElementById("form-ewsv-count").value = st.ewsvCount || "";
    document.getElementById("form-waterlevel-type").value = st.waterLevelType || "";
    document.getElementById("form-ref-waterlevel").value = st.refWaterLevel || "";
    document.getElementById("form-memo").value = st.memo || "";

    // RemoteView Box Fields
    const rv = st.rvBox || {};
    const isTarget = st.rvBoxInstalled !== null || (rv.isTarget !== undefined ? rv.isTarget : (st.rvBoxStatus !== "미운영/대상외"));
    const isLoggerInstalled = !!(rv.logger?.installed || (st.rvBoxInstalled === true));
    const isSenderInstalled = !!(rv.sender?.installed || (st.rvBoxInstalled === true));

    const targetChk = document.getElementById("form-rv-is-target");
    const loggerChk = document.getElementById("form-rv-logger-installed");
    const senderChk = document.getElementById("form-rv-sender-installed");

    if (targetChk) targetChk.checked = isTarget;
    if (loggerChk) loggerChk.checked = isLoggerInstalled;
    if (senderChk) senderChk.checked = isSenderInstalled;

    this.toggleRvTarget(isTarget);

    // Checkboxes
    document.getElementById("form-is-operating").checked = !!st.isOperating2026;
    document.getElementById("form-flood-alert").checked = !!st.floodAlert;
    document.getElementById("form-drought-alert").checked = !!st.droughtAlert;
    document.getElementById("form-calib-2026").checked = !!st.calib2026;
    document.getElementById("form-calib-count").value = st.calibCount2026 || "";
    document.getElementById("form-solar-install").checked = !!st.solarInstall;
    const wirelessChk = document.getElementById("form-ewsv-wireless");
    if (wirelessChk) wirelessChk.checked = !!(st.ewsvWireless || st.maintenance?.ewsvWireless);
    document.getElementById("form-pollution-total").checked = !!st.pollutionTotal;

    // Auto calculate decimal if only DMS is provided or vice versa
    if (st.coords?.latDMS && !st.coords?.lat) {
      document.getElementById("form-lat").value = this.dmsToDecimal(st.coords.latDMS) || "";
    }
    if (st.coords?.lonDMS && !st.coords?.lon) {
      document.getElementById("form-lon").value = this.dmsToDecimal(st.coords.lonDMS) || "";
    }

    const modal = document.getElementById("edit-modal");
    if (modal) modal.classList.add("active");
  }

  openAdd() {
    this.currentStationId = null;
    const titleEl = document.getElementById("edit-modal-title");
    if (titleEl) titleEl.textContent = "신규 관측시설 추가";

    document.getElementById("station-form").reset();
    document.getElementById("form-id").value = "";
    if (document.getElementById("form-rv-is-target")) document.getElementById("form-rv-is-target").checked = false;
    if (document.getElementById("form-rv-logger-installed")) document.getElementById("form-rv-logger-installed").checked = false;
    if (document.getElementById("form-rv-sender-installed")) document.getElementById("form-rv-sender-installed").checked = false;
    this.toggleRvTarget(false);

    const modal = document.getElementById("edit-modal");
    if (modal) modal.classList.add("active");
  }

  closeEdit() {
    const modal = document.getElementById("edit-modal");
    if (modal) modal.classList.remove("active");
  }

  async saveStation() {
    const id = document.getElementById("form-id").value;
    const name = document.getElementById("form-name").value.trim();
    if (!name) {
      alert("지점명을 입력해주세요.");
      return;
    }

    const latDMS = document.getElementById("form-lat-dms").value.trim();
    const lonDMS = document.getElementById("form-lon-dms").value.trim();
    let lat = parseFloat(document.getElementById("form-lat").value);
    let lon = parseFloat(document.getElementById("form-lon").value);

    // If DMS is provided, prioritize calculating accurate decimal
    if (latDMS) {
      const calcLat = this.dmsToDecimal(latDMS);
      if (calcLat !== null) lat = calcLat;
    }
    if (lonDMS) {
      const calcLon = this.dmsToDecimal(lonDMS);
      if (calcLon !== null) lon = calcLon;
    }

    const gaugeType = document.getElementById("form-gauge-type").value.trim();
    const advmCount = document.getElementById("form-advm-count").value.trim();
    const ewsvCount = document.getElementById("form-ewsv-count").value.trim();
    
    const isDualGauge = (gaugeType.includes("EWSV") && gaugeType.includes("ADVM")) || 
                        (gaugeType === "EWSV, ADVM") ||
                        (gaugeType.includes(","));

    // Preserve existing metadata
    const existingSt = id ? window.dataManager.getById(id) : null;

    // RemoteView Box State Automatic Calculation
    const isTarget = !!document.getElementById("form-rv-is-target")?.checked;
    const isLoggerInstalled = isTarget && !!document.getElementById("form-rv-logger-installed")?.checked;
    const isSenderInstalled = isTarget && !!document.getElementById("form-rv-sender-installed")?.checked;

    const code = document.getElementById("form-code").value.trim();
    const cleanName = this.getCleanStationName(name);
    const loggerAgentCode = `${code || "CODE"}_${cleanName}_L`;
    const senderAgentCode = `${code || "CODE"}_${cleanName}_S`;

    let rvStatus = "미운영/대상외";
    let rvInstalled = null;
    let rvAgents = [];
    let rvBoxObj = null;

    if (isTarget) {
      const allInstalled = isLoggerInstalled && isSenderInstalled;
      rvInstalled = allInstalled;
      rvStatus = allInstalled ? "설치완료" : "미설치";
      rvAgents = [loggerAgentCode, senderAgentCode];
      rvBoxObj = {
        isTarget: true,
        installed: allInstalled,
        status: rvStatus,
        logger: {
          agentName: loggerAgentCode,
          installed: isLoggerInstalled
        },
        sender: {
          agentName: senderAgentCode,
          installed: isSenderInstalled
        },
        agents: rvAgents
      };
    } else {
      rvBoxObj = {
        isTarget: false,
        installed: null,
        status: "미운영/대상외",
        logger: null,
        sender: null,
        agents: []
      };
    }

    // Maintenance tasks sync
    const maint = existingSt ? JSON.parse(JSON.stringify(existingSt.maintenance || {})) : {};
    if (!maint.completedTasks) maint.completedTasks = {};
    if (rvInstalled === true) {
      maint.completedTasks["rvBox"] = {
        completed: true,
        completedDate: new Date().toISOString().slice(0, 10),
        user: (window.apiClient?.user?.name || "관리자"),
        note: "로거 및 샌더 RV 박스 설치완료"
      };
    } else if (rvInstalled === false && maint.completedTasks["rvBox"]) {
      delete maint.completedTasks["rvBox"];
    }
    maint.rvBox = rvBoxObj;
    maint.rvBoxInstalled = rvInstalled;
    maint.rvBoxAgents = rvAgents;

    const stationData = {
      seq: existingSt ? (existingSt.seq || 1) : (parseInt(document.getElementById("form-seq")?.value, 10) || 999),
      region: document.getElementById("form-region").value,
      river: document.getElementById("form-river").value.trim(),
      name: name,
      code: document.getElementById("form-code").value.trim(),
      address: document.getElementById("form-address").value.trim(),
      installYear: document.getElementById("form-install-year").value.trim(),
      obsStartYear: document.getElementById("form-obs-year").value.trim(),
      gaugeType: gaugeType,
      gaugeCategory: isDualGauge ? "DUAL" : (gaugeType.includes("EWSV") ? "EWSV" : "ADVM"),
      isDualGauge: isDualGauge,
      installDirection: document.getElementById("form-install-direction").value,
      mountType: document.getElementById("form-mount-type") ? document.getElementById("form-mount-type").value.trim() || "-" : "-",
      shelterType: document.getElementById("form-shelter-type") ? document.getElementById("form-shelter-type").value.trim() || "-" : "-",
      advmCount: advmCount,
      ewsvCount: ewsvCount,
      waterLevelType: document.getElementById("form-waterlevel-type").value.trim(),
      refWaterLevel: document.getElementById("form-ref-waterlevel").value.trim(),
      memo: document.getElementById("form-memo").value.trim(),
      isOperating2026: document.getElementById("form-is-operating").checked,
      floodAlert: document.getElementById("form-flood-alert").checked,
      droughtAlert: document.getElementById("form-drought-alert").checked,
      calib2026: document.getElementById("form-calib-2026").checked,
      calibCount2026: document.getElementById("form-calib-count").value.trim(),
      solarInstall: document.getElementById("form-solar-install").checked,
      ewsvWireless: document.getElementById("form-ewsv-wireless") ? document.getElementById("form-ewsv-wireless").checked : false,
      pollutionTotal: document.getElementById("form-pollution-total").checked,
      rvBoxInstalled: rvInstalled,
      rvBoxStatus: rvStatus,
      rvBoxAgents: rvAgents,
      rvBox: rvBoxObj,
      maintenance: maint,
      coords: {
        lat: isNaN(lat) ? null : lat,
        lon: isNaN(lon) ? null : lon,
        latDMS: latDMS || (lat ? this.decimalToDms(lat) : ""),
        lonDMS: lonDMS || (lon ? this.decimalToDms(lon) : "")
      }
    };

    if (id) {
      await window.dataManager.update(id, stationData);
      window.app.showToast("관측시설 정보가 성공적으로 수정되었습니다.", "success");
    } else {
      await window.dataManager.add(stationData);
      window.app.showToast("신규 관측시설이 등록되었습니다.", "success");
    }

    this.closeEdit();
    window.app.refreshAll();
  }

  async deleteCurrentStation() {
    if (window.apiClient && window.apiClient.user?.role !== "admin") {
      alert("관측소 정보 삭제는 최고 관리자(admin)만 가능합니다.");
      return;
    }
    if (!this.currentStationId) return;
    const st = window.dataManager.getById(this.currentStationId);
    if (!st) return;

    if (confirm(`정말로 [${st.name}] 관측시설을 삭제하시겠습니까?\n삭제된 지점 정보는 복구할 수 없습니다.`)) {
      try {
        await window.dataManager.delete(this.currentStationId);
        this.closeDetail();
        this.closeEdit();
        window.app.refreshAll();
        window.app.showToast("관측시설이 삭제되었습니다.", "info");
      } catch (err) {
        alert(err.message || "관측소 삭제에 실패했습니다.");
      }
    }
  }
}

window.modalManager = new ModalManager();
