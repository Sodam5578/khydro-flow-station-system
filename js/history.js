/**
 * MaintenanceHistoryManager
 * Manages chronological maintenance action history / inspection logs for all 223 stations.
 */
class MaintenanceHistoryManager {
  constructor() {
    this.historyList = [];
    this.currentStationHistory = [];
    this.editingHistoryId = null;
    this.currentStationId = null;
    this.activeTab = "checklist"; // "checklist" | "history"

    this.filters = {
      stationId: "all",
      region: "all",
      actionType: "all",
      category: "all",
      actorType: "all",
      resultStatus: "all",
      startDate: "",
      endDate: "",
      keyword: ""
    };
  }

  init() {
    this.bindEvents();
  }

  bindEvents() {
    const searchInput = document.getElementById("maint-hist-search-input");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        this.filters.keyword = e.target.value.trim();
        this.loadGlobalHistory();
      });
    }

    const typeSelect = document.getElementById("maint-hist-filter-type");
    if (typeSelect) {
      typeSelect.addEventListener("change", (e) => {
        this.filters.actionType = e.target.value;
        this.loadGlobalHistory();
      });
    }

    const actorSelect = document.getElementById("maint-hist-filter-actor");
    if (actorSelect) {
      actorSelect.addEventListener("change", (e) => {
        this.filters.actorType = e.target.value;
        this.loadGlobalHistory();
      });
    }

    const statusSelect = document.getElementById("maint-hist-filter-status");
    if (statusSelect) {
      statusSelect.addEventListener("change", (e) => {
        this.filters.resultStatus = e.target.value;
        this.loadGlobalHistory();
      });
    }

    const startInput = document.getElementById("maint-hist-start-date");
    if (startInput) {
      startInput.addEventListener("change", (e) => {
        this.filters.startDate = e.target.value;
        this.loadGlobalHistory();
      });
    }

    const endInput = document.getElementById("maint-hist-end-date");
    if (endInput) {
      endInput.addEventListener("change", (e) => {
        this.filters.endDate = e.target.value;
        this.loadGlobalHistory();
      });
    }
  }

  switchSubTab(tabKey) {
    this.activeTab = tabKey;
    const checklistSection = document.getElementById("maint-subtab-checklist");
    const historySection = document.getElementById("maint-subtab-history");
    const btnChecklist = document.getElementById("btn-subtab-checklist");
    const btnHistory = document.getElementById("btn-subtab-history");

    if (tabKey === "checklist") {
      if (checklistSection) checklistSection.style.display = "block";
      if (historySection) historySection.style.display = "none";
      if (btnChecklist) {
        btnChecklist.className = "btn btn-primary btn-sm";
      }
      if (btnHistory) {
        btnHistory.className = "btn btn-outline btn-sm";
      }
    } else {
      if (checklistSection) checklistSection.style.display = "none";
      if (historySection) historySection.style.display = "block";
      if (btnChecklist) {
        btnChecklist.className = "btn btn-outline btn-sm";
      }
      if (btnHistory) {
        btnHistory.className = "btn btn-primary btn-sm";
      }
      this.loadGlobalHistory();
    }
  }

  onActorTypeChange(val) {
    const customInput = document.getElementById("hist-form-actor-custom");
    if (!customInput) return;
    if (val === "custom") {
      customInput.style.display = "block";
      customInput.required = true;
      customInput.focus();
    } else {
      customInput.style.display = "none";
      customInput.required = false;
      customInput.value = "";
    }
  }

  onCauseChange(val) {
    const customInput = document.getElementById("hist-form-cause-custom");
    if (customInput) {
      if (val === "custom") {
        customInput.style.display = "block";
        customInput.required = true;
        customInput.focus();
      } else {
        customInput.style.display = "none";
        customInput.required = false;
        customInput.value = "";
      }
    }
    this.autoComposeDescription();
  }

  onEquipmentSelectChange(val) {
    const customInput = document.getElementById("hist-form-equipment-custom");
    if (customInput) {
      if (val === "custom") {
        customInput.style.display = "block";
        customInput.required = true;
        customInput.focus();
      } else {
        customInput.style.display = "none";
        customInput.required = false;
        customInput.value = "";
      }
    }
    this.autoComposeDescription();
  }

  onActionMethodChange(val) {
    const customInput = document.getElementById("hist-form-action-method-custom");
    if (customInput) {
      if (val === "custom") {
        customInput.style.display = "block";
        customInput.required = true;
        customInput.focus();
      } else {
        customInput.style.display = "none";
        customInput.required = false;
        customInput.value = "";
      }
    }
    this.autoComposeDescription();
  }

  applyPreset(presetKey) {
    const presets = {
      rtu_reboot: {
        type: "통신/전원조치",
        category: "통신·데이터",
        cause: "RTU/관측제어기 오동작 (락업)",
        equipment: "관측제어기 (RTU / Data Logger)",
        method: "단말기/RTU 원격 명령 재부팅",
        status: "완료",
        memo: "원격 통신 명령으로 RTU 재부팅 및 핑 응답 정상 확인"
      },
      battery_replace: {
        type: "부품교체",
        category: "전원·안전",
        cause: "배터리 저전압 / 방전",
        equipment: "주 전원 배터리 (DC 12V/24V)",
        method: "신품 배터리 교체",
        status: "완료",
        memo: "신품 산업용 배터리 교체 후 부동충전 전압 정상 복구 확인"
      },
      modem_reset: {
        type: "통신/전원조치",
        category: "통신·데이터",
        cause: "통신망 불안정 / 일시적 지연",
        equipment: "통신 모뎀 (LTE/CDMA Router)",
        method: "통신 모뎀 점검 및 재접속 확인",
        status: "완료",
        memo: "LTE 라우터 전원 리셋 및 IP 재할당, 무선 안테나 체결 상태 정비"
      },
      sensor_clean: {
        type: "긴급보수",
        category: "센서·계측",
        cause: "센서 수광부 오염 / 유송잡물 걸림",
        equipment: "유속계 센서 (ADVM/EWSV)",
        method: "센서 수광부 세척 및 유송잡물 제거",
        status: "완료",
        memo: "센서 헤드 유송잡물 및 침전물 세척 제거 후 반사강도 정상 회복"
      },
      breaker_reset: {
        type: "통신/전원조치",
        category: "전원·안전",
        cause: "차단기 트립 / 상시전원 단전",
        equipment: "누전차단기 / 분전반 (MCCB/ELB)",
        method: "현장 전원 리셋 및 차단기 복구",
        status: "완료",
        memo: "옥외 분전반 누전차단기 트립 원인 점검 및 재투입 정상 통전 확인"
      },
      sensor_calib: {
        type: "수위계정비",
        category: "센서·계측",
        cause: "센서 영점/옵셋 드리프트",
        equipment: "유속계 센서 (ADVM/EWSV)",
        method: "센서 영점 교정 및 파라미터 보정",
        status: "완료",
        memo: "현장 기준 수위/유속 측정값 대조 후 영점 파라미터 보정 입력"
      },
      routine_ok: {
        type: "정기점검",
        category: "시설일반",
        cause: "정기 순회 점검 (이상무)",
        equipment: "관측소 시설함체 (옥외함/폴대)",
        method: "현장 정밀점검 (특이사항 없음)",
        status: "완료",
        memo: "시설 외관, 전원 전압, 통신 상태, 센서 부착 상태 전반 양호"
      }
    };

    const p = presets[presetKey];
    if (!p) return;

    const typeEl = document.getElementById("hist-form-type");
    if (typeEl) typeEl.value = p.type;

    const catEl = document.getElementById("hist-form-category");
    if (catEl) catEl.value = p.category;

    const causeEl = document.getElementById("hist-form-cause");
    if (causeEl) {
      causeEl.value = p.cause;
      this.onCauseChange(p.cause);
    }

    const eqEl = document.getElementById("hist-form-equipment-select");
    if (eqEl) {
      eqEl.value = p.equipment;
      this.onEquipmentSelectChange(p.equipment);
    }

    const methodEl = document.getElementById("hist-form-action-method");
    if (methodEl) {
      methodEl.value = p.method;
      this.onActionMethodChange(p.method);
    }

    const statusEl = document.getElementById("hist-form-status");
    if (statusEl) statusEl.value = p.status;

    const memoEl = document.getElementById("hist-form-memo");
    if (memoEl && p.memo) memoEl.value = p.memo;

    this.autoComposeDescription();

    if (window.app) {
      window.app.showToast("표준 조치 템플릿이 양식에 자동 적용되었습니다.", "info");
    }
  }

  autoComposeDescription() {
    const descEl = document.getElementById("hist-form-desc");
    if (!descEl) return;

    const causeSelect = document.getElementById("hist-form-cause");
    let cause = causeSelect ? causeSelect.value : "";
    if (cause === "custom") {
      cause = (document.getElementById("hist-form-cause-custom")?.value || "").trim() || "현장 특이 원인";
    }

    const eqSelect = document.getElementById("hist-form-equipment-select");
    let equipment = eqSelect ? eqSelect.value : "";
    if (equipment === "custom") {
      equipment = (document.getElementById("hist-form-equipment-custom")?.value || "").trim() || "현장 장비";
    }

    const methodSelect = document.getElementById("hist-form-action-method");
    let method = methodSelect ? methodSelect.value : "";
    if (method === "custom") {
      method = (document.getElementById("hist-form-action-method-custom")?.value || "").trim() || "현장 정비";
    }

    const status = document.getElementById("hist-form-status")?.value || "완료";

    const composed = `[원인] ${cause} ➔ [조치] ${method} (${equipment}) 조치를 완료하였으며, 계측값 및 실시간 관측 데이터 정상 송수신 상태를 최종 복구·확인하였습니다. (판정: ${status})`;
    descEl.value = composed;
  }

  // ==========================================
  // 1. GLOBAL MAINTENANCE HISTORY LOGS
  // ==========================================
  async loadGlobalHistory() {
    const tbody = document.getElementById("maint-hist-table-body");
    const countEl = document.getElementById("maint-hist-table-count");
    if (!tbody) return;

    try {
      const res = await window.apiClient.getMaintenanceHistory(this.filters);
      if (!res.success) throw new Error(res.message);

      this.historyList = res.data || [];

      // Update KPI summaries
      this.updateHistoryKpis(this.historyList);

      if (countEl) countEl.textContent = this.historyList.length;

      if (this.historyList.length === 0) {
        tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:2.5rem; color:#94a3b8;">검색 및 필터 조건에 해당하는 유지관리 조치 이력이 없습니다.</td></tr>`;
        return;
      }

      tbody.innerHTML = this.historyList.map((item, idx) => {
        const typeBadge = this.getActionTypeBadge(item.action_type);
        const statusBadge = this.getResultStatusBadge(item.result_status);
        
        let actorBadge = "";
        if (item.actor_type?.includes("리버앤씨") || item.actor_type?.includes("RNS")) {
          actorBadge = `<span class="badge" style="background:#fef3c7; color:#92400e; font-size:0.75rem; font-weight:700;">용역사(리버앤씨)</span>`;
        } else if (item.actor_type?.includes("기술원")) {
          actorBadge = `<span class="badge" style="background:#eff6ff; color:#1e40af; font-size:0.75rem; font-weight:700;">기술원(자체)</span>`;
        } else {
          actorBadge = `<span class="badge" style="background:#f3e8ff; color:#6b21a8; font-size:0.75rem; font-weight:700;">${this.escapeHtml(item.actor_type || "기타")}</span>`;
        }

        let dateDisplay = "";
        if (item.issue_date && item.issue_date !== item.action_date) {
          dateDisplay = `
            <div style="font-size:0.75rem; color:#dc2626; font-weight:600; white-space:nowrap;" title="문제 발생(인지)일">🚨 ${item.issue_date}</div>
            <div style="font-size:0.82rem; font-weight:800; color:#1e293b; white-space:nowrap; margin-top:2px;" title="조치 완료(작업)일">🛠️ ${item.action_date}</div>
          `;
        } else {
          dateDisplay = `<div style="font-weight:700; font-size:0.85rem; color:#1e293b; white-space:nowrap;" title="조치일자">${item.action_date}</div>`;
        }

        return `
          <tr>
            <td><b>${idx + 1}</b></td>
            <td>${dateDisplay}</td>
            <td>
              <a href="javascript:void(0)" onclick="window.modalManager.openDetail(${item.station_id})" style="font-weight:700; color:#1e40af; text-decoration:none;">
                ${item.station_name}
              </a>
            </td>
            <td>${typeBadge}</td>
            <td><span style="font-size:0.8rem; font-weight:600; color:#334155;">${item.target_equipment || "-"}</span></td>
            <td style="max-width:320px; text-align:left;">
              <div style="font-size:0.85rem; color:#1e293b; line-height:1.4;">${this.escapeHtml(item.description)}</div>
              ${item.memo ? `<div style="font-size:0.75rem; color:#64748b; margin-top:2px;">💬 <i>${this.escapeHtml(item.memo)}</i></div>` : ""}
            </td>
            <td>
              <div>${actorBadge}</div>
              ${item.worker_name ? `<div style="font-size:0.75rem; color:#64748b; margin-top:2px;">${item.worker_name}</div>` : ""}
            </td>
            <td>${statusBadge}</td>
            <td>
              <div style="display:flex; gap:4px; justify-content:center;">
                <button class="btn btn-outline btn-sm" onclick="window.maintenanceHistoryManager.openEditModal(${item.id})" style="padding:2px 6px; font-size:0.72rem;">✏️ 수정</button>
                <button class="btn btn-outline btn-sm" onclick="window.maintenanceHistoryManager.deleteRecord(${item.id})" style="padding:2px 6px; font-size:0.72rem; color:#dc2626; border-color:#fca5a5;">🗑️</button>
              </div>
            </td>
          </tr>
        `;
      }).join("");
    } catch (e) {
      console.error("Load global maintenance history error:", e);
      tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:2rem; color:#dc2626;">이력 데이터를 불러오는 중 오류가 발생했습니다: ${e.message}</td></tr>`;
    }
  }

  updateHistoryKpis(list) {
    const totalCount = list.length;
    const currentYear = new Date().getFullYear().toString();
    const thisYearCount = list.filter(item => item.action_date && item.action_date.startsWith(currentYear)).length;
    const kihsCount = list.filter(item => item.actor_type?.includes("기술원")).length;
    const rnsCount = list.filter(item => item.actor_type?.includes("리버앤씨") || item.actor_type?.includes("RNS") || item.actor_type?.includes("용역사")).length;

    const elTotal = document.getElementById("kpi-hist-total");
    const elYear = document.getElementById("kpi-hist-this-year");
    const elKihs = document.getElementById("kpi-hist-kihs");
    const elRns = document.getElementById("kpi-hist-rns");

    if (elTotal) elTotal.textContent = `${totalCount}건`;
    if (elYear) elYear.textContent = `${thisYearCount}건`;
    if (elKihs) elKihs.textContent = `${kihsCount}건`;
    if (elRns) elRns.textContent = `${rnsCount}건`;
  }

  // ==========================================
  // 2. STATION-SPECIFIC MAINTENANCE HISTORY (Detail Modal)
  // ==========================================
  async loadStationHistory(stationId) {
    this.currentStationId = stationId;
    const container = document.getElementById(`station-history-container-${stationId}`) || document.getElementById("station-history-container");
    if (!container) return;

    container.innerHTML = `<div style="text-align:center; padding:1.5rem; color:#64748b;">⏳ 모니터링 조치 및 현장 유지관리 통합 이력을 불러오는 중...</div>`;

    try {
      const st = window.dataManager ? window.dataManager.getById(stationId) : null;
      const res = await window.apiClient.getUnifiedActionHistory({
        stationId: stationId || "",
        stationCode: st ? st.code : "",
        stationName: st ? st.name : ""
      });

      const rows = (res && res.rows) || [];
      this.currentStationHistory = rows;
      this.currentStationHistoryFilter = "ALL";
      this._currentStationMeta = {
        id: stationId,
        name: st ? st.name : "",
        code: st ? (st.code || "") : "",
        monitoringCount: res.monitoringCount || rows.filter(r => r.source === "MONITORING").length,
        maintenanceCount: res.maintenanceCount || rows.filter(r => r.source !== "MONITORING").length
      };

      if (rows.length === 0) {
        container.innerHTML = `
          <div style="padding:1.5rem; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:8px; text-align:center;">
            <div style="font-size:1.5rem; margin-bottom:4px;">📜</div>
            <div style="font-size:0.85rem; font-weight:700; color:#475569;">등록된 모니터링 조치 및 현장 유지관리 이력이 없습니다.</div>
            <div style="font-size:0.78rem; color:#94a3b8; margin-top:2px;">상단의 [➕ 새 조치 등록] 버튼으로 현장 점검, 부품 교체, 품질 이상 조치 내역을 기록할 수 있습니다.</div>
          </div>
        `;
        return;
      }

      this.renderStationUnifiedHistory(stationId);
    } catch (e) {
      console.error("Load station unified history error:", e);
      container.innerHTML = `<div style="padding:1rem; color:#dc2626; font-size:0.8rem;">이력 로딩 실패: ${e.message}</div>`;
    }
  }

  setStationHistoryFilter(stationId, filterMode) {
    this.currentStationHistoryFilter = filterMode || "ALL";
    this.renderStationUnifiedHistory(stationId);
  }

  renderStationUnifiedHistory(stationId) {
    const container = document.getElementById(`station-history-container-${stationId}`);
    if (!container) return;

    const allRows = this.currentStationHistory || [];
    const meta = this._currentStationMeta || { id: stationId, name: "", code: "", monitoringCount: 0, maintenanceCount: 0 };
    const filter = this.currentStationHistoryFilter || "ALL";

    const filteredRows = filter === "MONITORING"
      ? allRows.filter(r => r.source === "MONITORING")
      : filter === "MAINTENANCE"
        ? allRows.filter(r => r.source !== "MONITORING")
        : allRows;

    const stName = meta.name || "";
    const stCode = meta.code || "";
    const pillStyle = (active, activeBg, activeColor, activeBorder) => active
      ? `background:${activeBg}; color:${activeColor}; border:1.5px solid ${activeBorder}; font-weight:800;`
      : `background:#ffffff; color:#475569; border:1px solid #cbd5e1; font-weight:600;`;

    container.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; background:#eff6ff; border:1px solid #bfdbfe; border-radius:6px; padding:0.45rem 0.75rem; margin-bottom:0.6rem; flex-wrap:wrap; gap:6px;">
        <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
          <button class="btn btn-sm" onclick="window.maintenanceHistoryManager.setStationHistoryFilter(${stationId}, 'ALL')" style="font-size:0.74rem; padding:3px 9px; border-radius:999px; cursor:pointer; ${pillStyle(filter === 'ALL', '#1e40af', '#ffffff', '#1e40af')}">
            전체 (${allRows.length})
          </button>
          <button class="btn btn-sm" onclick="window.maintenanceHistoryManager.setStationHistoryFilter(${stationId}, 'MONITORING')" style="font-size:0.74rem; padding:3px 9px; border-radius:999px; cursor:pointer; ${pillStyle(filter === 'MONITORING', '#fee2e2', '#991b1b', '#f87171')}">
            🛰️ 모니터링 조치 (${meta.monitoringCount})
          </button>
          <button class="btn btn-sm" onclick="window.maintenanceHistoryManager.setStationHistoryFilter(${stationId}, 'MAINTENANCE')" style="font-size:0.74rem; padding:3px 9px; border-radius:999px; cursor:pointer; ${pillStyle(filter === 'MAINTENANCE', '#dcfce7', '#15803d', '#4ade80')}">
            🛠️ 현장 유지관리 (${meta.maintenanceCount})
          </button>
        </div>
        <div style="display:flex; gap:6px;">
          <button class="btn btn-outline btn-sm" onclick="window.monitorManager ? window.monitorManager.openStationActionHistoryModal(${stationId}, '${stName.replace(/'/g, "\\'")}', '${stCode}') : null" style="font-size:0.72rem; padding:2px 8px; color:#1e40af; border-color:#93c5fd; background:#ffffff; font-weight:700;">
            📜 타임라인 팝업
          </button>
        </div>
      </div>

      ${filteredRows.length === 0 ? `
        <div style="padding:1.25rem; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:8px; text-align:center; color:#64748b; font-size:0.8rem;">
          선택한 구분에 해당하는 이력이 없습니다.
        </div>
      ` : `
        <div style="display:flex; flex-direction:column; gap:0.6rem; max-height:340px; overflow-y:auto; padding-right:4px;">
          ${filteredRows.map(item => {
            const isMon = item.source === "MONITORING";
            const sourceBadge = isMon
              ? `<span class="badge" style="background:#fee2e2; color:#991b1b; font-weight:800; font-size:0.68rem;">🛰️ 모니터링</span>`
              : `<span class="badge" style="background:#dcfce7; color:#15803d; font-weight:800; font-size:0.68rem;">🛠️ 유지관리</span>`;
            
            const statusBadge = isMon
              ? (window.errorLedgerManager ? window.errorLedgerManager.getStatusBadgeHtml(item.status) : `<span class="badge badge-gray">${item.status}</span>`)
              : `<span class="badge" style="background:#e0f2fe; color:#0369a1; font-weight:700; font-size:0.68rem;">${this.escapeHtml(item.status || "조치완료")}</span>`;
            
            let actorBadge = "";
            if (item.actor_category?.includes("용역사") || item.actor_category?.includes("RNS")) {
              actorBadge = `<span class="badge" style="background:#fef3c7; color:#92400e; font-size:0.68rem; font-weight:700;">🚚 유지관리 용역사</span>`;
            } else if (item.actor_category?.includes("권역실") || item.actor_category?.includes("내부") || item.actor_category?.includes("담당팀")) {
              actorBadge = `<span class="badge" style="background:#dcfce7; color:#047857; font-size:0.68rem; font-weight:700;">🏃 권역실 현장 대응 (권역실)</span>`;
            } else if (item.actor_category?.includes("수자원기획실")) {
              actorBadge = `<span class="badge" style="background:#eff6ff; color:#1e40af; font-size:0.68rem; font-weight:700;">🏢 수자원기획실</span>`;
            }

            const borderStyle = isMon && item.is_unresolved
              ? "border:1.5px solid #fca5a5; background:#fffafa;"
              : "border:1px solid #e2e8f0; background:#ffffff;";

            return `
              <div style="${borderStyle} border-radius:6px; padding:0.65rem 0.85rem; transition:all 0.15s ease;" class="hover-shadow-sm">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.35rem; flex-wrap:wrap; gap:4px;">
                  <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                    ${sourceBadge}
                    <span style="font-size:0.8rem; font-weight:800; color:#1e293b;">📅 ${item.date || "-"}</span>
                    ${item.code ? `<span class="badge" style="font-family:monospace; font-weight:800; background:#f1f5f9; color:#334155; font-size:0.68rem;">${this.escapeHtml(item.code)}</span>` : ""}
                    <span style="font-weight:700; color:#0f172a; font-size:0.82rem;">${this.escapeHtml(item.title || "")}</span>
                  </div>
                  <div style="display:flex; align-items:center; gap:5px;">
                    ${actorBadge}
                    ${statusBadge}
                    ${isMon ? `
                      <button class="btn btn-outline btn-sm" onclick="window.errorLedgerManager.openEditModal(${item.id})" style="padding:1px 6px; font-size:0.7rem;">✏️ 수정</button>
                    ` : `
                      <button class="btn btn-outline btn-sm" onclick="window.maintenanceHistoryManager.openEditModal(${item.id})" style="padding:1px 6px; font-size:0.7rem;">✏️ 수정</button>
                    `}
                  </div>
                </div>

                <div style="font-size:0.8rem; color:#334155; line-height:1.45; background:#f8fafc; padding:0.35rem 0.6rem; border-radius:4px;">
                  <span><b>• ${isMon ? "추정원인" : "교체장비"}:</b> ${this.escapeHtml(item.cause_or_part || "-")}</span>
                  <span style="margin-left:8px;"><b>• 조치내용:</b> <b style="color:#1e40af;">${this.escapeHtml(item.action_summary || "-")}</b></span>
                  ${item.worker ? `<span style="margin-left:8px;"><b>• 조치자:</b> ${this.escapeHtml(item.worker)}</span>` : ""}
                </div>

                ${item.detail && item.detail !== item.action_summary && item.detail !== item.cause_or_part ? `
                  <div style="margin-top:0.3rem; font-size:0.76rem; color:#64748b;">
                    📝 ${this.escapeHtml(item.detail)}
                  </div>
                ` : ""}
              </div>
            `;
          }).join("")}
        </div>
      `}
    `;
  }

  // ==========================================
  // 3. MODAL CRUD HANDLERS
  // ==========================================
  openCreateModal(stationId = null, prefill = {}) {
    this.editingHistoryId = null;
    const allStations = window.dataManager.getAll();

    // If stationId was not provided, attempt fuzzy match by stationName or code
    if (!stationId && prefill && (prefill.stationName || prefill.stCode)) {
      const match = allStations.find(s => 
        (prefill.stCode && String(s.code) === String(prefill.stCode)) || 
        (prefill.stationName && (s.name === prefill.stationName || s.name.includes(prefill.stationName)))
      );
      if (match) stationId = match.id;
    }

    const titleEl = document.getElementById("maint-hist-form-modal-title");
    if (titleEl) {
      if (prefill.ruleId) {
        titleEl.textContent = `🚨 [${prefill.ruleId}] 실시간 이상 조치 등록`;
      } else {
        titleEl.textContent = "🛠️ 유지관리 조치 이력 신규 등록";
      }
    }

    // Populate Station Select
    const selectEl = document.getElementById("hist-form-station-id");
    if (selectEl) {
      selectEl.innerHTML = allStations.map(s => {
        const isSel = String(s.id) === String(stationId) ? "selected" : "";
        return `<option value="${s.id}" data-name="${s.name}" ${isSel}>${s.name} (${s.river || s.region}) [${s.code || "코드미부여"}]</option>`;
      }).join("");
      if (stationId) {
        selectEl.value = String(stationId);
      }
    }

    // Reset & apply prefill
    const today = new Date().toISOString().slice(0, 10);
    const issueDateEl = document.getElementById("hist-form-issue-date");
    if (issueDateEl) issueDateEl.value = prefill.issueDate || today;
    document.getElementById("hist-form-date").value = prefill.actionDate || today;
    document.getElementById("hist-form-type").value = prefill.actionType || "정기점검";
    document.getElementById("hist-form-category").value = prefill.category || "전원·안전";

    // Cause
    const causeSelect = document.getElementById("hist-form-cause");
    const causeCustom = document.getElementById("hist-form-cause-custom");
    const defaultCause = prefill.causeCategory || "통신망 불안정 / 일시적 지연";
    if (causeSelect) {
      const hasOpt = Array.from(causeSelect.options).some(o => o.value === defaultCause);
      if (hasOpt) {
        causeSelect.value = defaultCause;
        if (causeCustom) { causeCustom.style.display = "none"; causeCustom.value = ""; }
      } else {
        causeSelect.value = "custom";
        if (causeCustom) { causeCustom.style.display = "block"; causeCustom.value = defaultCause; }
      }
    }

    // Equipment
    const eqSelect = document.getElementById("hist-form-equipment-select");
    const eqCustom = document.getElementById("hist-form-equipment-custom");
    const defaultEq = prefill.targetEquipment || "통신 모뎀 (LTE/CDMA Router)";
    if (eqSelect) {
      const hasOpt = Array.from(eqSelect.options).some(o => o.value === defaultEq);
      if (hasOpt) {
        eqSelect.value = defaultEq;
        if (eqCustom) { eqCustom.style.display = "none"; eqCustom.value = ""; }
      } else {
        eqSelect.value = "custom";
        if (eqCustom) { eqCustom.style.display = "block"; eqCustom.value = defaultEq; }
      }
    }

    // Action Method
    const methodSelect = document.getElementById("hist-form-action-method");
    const methodCustom = document.getElementById("hist-form-action-method-custom");
    const defaultMethod = prefill.actionMethod || "단말기/RTU 원격 명령 재부팅";
    if (methodSelect) {
      const hasOpt = Array.from(methodSelect.options).some(o => o.value === defaultMethod);
      if (hasOpt) {
        methodSelect.value = defaultMethod;
        if (methodCustom) { methodCustom.style.display = "none"; methodCustom.value = ""; }
      } else {
        methodSelect.value = "custom";
        if (methodCustom) { methodCustom.style.display = "block"; methodCustom.value = defaultMethod; }
      }
    }

    const actor = prefill.actorType || "기술원(자체)";
    const actorSelect = document.getElementById("hist-form-actor-type");
    if (actorSelect) {
      if (actor === "기술원(자체)" || actor.includes("기술원")) {
        actorSelect.value = "기술원(자체)";
        this.onActorTypeChange("기술원(자체)");
      } else if (actor === "용역사(리버앤씨)" || actor.includes("리버앤씨")) {
        actorSelect.value = "용역사(리버앤씨)";
        this.onActorTypeChange("용역사(리버앤씨)");
      } else {
        actorSelect.value = "custom";
        this.onActorTypeChange("custom");
        const customInput = document.getElementById("hist-form-actor-custom");
        if (customInput) customInput.value = actor;
      }
    }

    document.getElementById("hist-form-worker").value = prefill.workerName || window.apiClient?.user?.name || "";
    document.getElementById("hist-form-status").value = prefill.resultStatus || "완료";
    document.getElementById("hist-form-cost").value = prefill.cost || "";

    const descEl = document.getElementById("hist-form-desc");
    if (descEl) {
      if (prefill.description) {
        descEl.value = prefill.description;
      } else {
        this.autoComposeDescription();
      }
    }

    document.getElementById("hist-form-memo").value = prefill.memo || "";

    const modal = document.getElementById("maint-history-form-modal");
    if (modal) modal.classList.add("active");
  }

  async openEditModal(historyId) {
    this.editingHistoryId = historyId;
    let item = this.historyList.find(h => String(h.id) === String(historyId)) ||
               this.currentStationHistory.find(h => String(h.id) === String(historyId));

    if (!item) {
      try {
        const res = await window.apiClient.getMaintenanceHistory();
        if (res.success && res.data) {
          item = res.data.find(h => String(h.id) === String(historyId));
        }
      } catch (e) {}
    }

    if (!item) {
      alert("수정할 이력 정보를 찾을 수 없습니다.");
      return;
    }

    const titleEl = document.getElementById("maint-hist-form-modal-title");
    if (titleEl) titleEl.textContent = `🛠️ 유지관리 조치 이력 수정 - ${item.station_name}`;

    const allStations = window.dataManager.getAll();
    const selectEl = document.getElementById("hist-form-station-id");
    if (selectEl) {
      selectEl.innerHTML = allStations.map(s => {
        const isSel = String(s.id) === String(item.station_id) ? "selected" : "";
        return `<option value="${s.id}" data-name="${s.name}" ${isSel}>${s.name} (${s.river || s.region})</option>`;
      }).join("");
    }

    const issueDateEl = document.getElementById("hist-form-issue-date");
    if (issueDateEl) issueDateEl.value = item.issue_date || item.action_date || "";
    document.getElementById("hist-form-date").value = item.action_date || "";
    document.getElementById("hist-form-type").value = item.action_type || "정기점검";
    document.getElementById("hist-form-category").value = item.category || "전원·안전";

    // Cause
    const causeSelect = document.getElementById("hist-form-cause");
    const causeCustom = document.getElementById("hist-form-cause-custom");
    const itemCause = item.cause_category || "통신망 불안정 / 일시적 지연";
    if (causeSelect) {
      const hasOpt = Array.from(causeSelect.options).some(o => o.value === itemCause);
      if (hasOpt) {
        causeSelect.value = itemCause;
        if (causeCustom) { causeCustom.style.display = "none"; causeCustom.value = ""; }
      } else {
        causeSelect.value = "custom";
        if (causeCustom) { causeCustom.style.display = "block"; causeCustom.value = itemCause; }
      }
    }

    // Equipment
    const eqSelect = document.getElementById("hist-form-equipment-select");
    const eqCustom = document.getElementById("hist-form-equipment-custom");
    const itemEq = item.target_equipment || "통신 모뎀 (LTE/CDMA Router)";
    if (eqSelect) {
      const hasOpt = Array.from(eqSelect.options).some(o => o.value === itemEq);
      if (hasOpt) {
        eqSelect.value = itemEq;
        if (eqCustom) { eqCustom.style.display = "none"; eqCustom.value = ""; }
      } else {
        eqSelect.value = "custom";
        if (eqCustom) { eqCustom.style.display = "block"; eqCustom.value = itemEq; }
      }
    }

    // Action Method
    const methodSelect = document.getElementById("hist-form-action-method");
    const methodCustom = document.getElementById("hist-form-action-method-custom");
    const itemMethod = item.action_method || "단말기/RTU 원격 명령 재부팅";
    if (methodSelect) {
      const hasOpt = Array.from(methodSelect.options).some(o => o.value === itemMethod);
      if (hasOpt) {
        methodSelect.value = itemMethod;
        if (methodCustom) { methodCustom.style.display = "none"; methodCustom.value = ""; }
      } else {
        methodSelect.value = "custom";
        if (methodCustom) { methodCustom.style.display = "block"; methodCustom.value = itemMethod; }
      }
    }

    const actorSelect = document.getElementById("hist-form-actor-type");
    const customInput = document.getElementById("hist-form-actor-custom");
    const actor = item.actor_type || "기술원(자체)";

    if (actor === "기술원(자체)" || actor.includes("기술원")) {
      actorSelect.value = "기술원(자체)";
      this.onActorTypeChange("기술원(자체)");
    } else if (actor === "용역사(리버앤씨)" || actor.includes("리버앤씨") || actor.includes("RNS")) {
      actorSelect.value = "용역사(리버앤씨)";
      this.onActorTypeChange("용역사(리버앤씨)");
    } else {
      actorSelect.value = "custom";
      this.onActorTypeChange("custom");
      if (customInput) customInput.value = actor;
    }

    document.getElementById("hist-form-worker").value = item.worker_name || "";
    document.getElementById("hist-form-status").value = item.result_status || "완료";
    document.getElementById("hist-form-cost").value = item.cost || "";
    document.getElementById("hist-form-desc").value = item.description || "";
    document.getElementById("hist-form-memo").value = item.memo || "";

    const modal = document.getElementById("maint-history-form-modal");
    if (modal) modal.classList.add("active");
  }

  closeFormModal() {
    const modal = document.getElementById("maint-history-form-modal");
    if (modal) modal.classList.remove("active");
    this.editingHistoryId = null;
  }

  async saveForm() {
    const stationSelect = document.getElementById("hist-form-station-id");
    const stationId = parseInt(stationSelect.value, 10);
    const stationName = stationSelect.options[stationSelect.selectedIndex]?.dataset.name || "";

    const issueDateEl = document.getElementById("hist-form-issue-date");
    const actionDate = document.getElementById("hist-form-date").value.trim();
    const issueDate = (issueDateEl ? issueDateEl.value.trim() : "") || actionDate;

    const actionType = document.getElementById("hist-form-type").value;
    const category = document.getElementById("hist-form-category").value;

    const causeSelect = document.getElementById("hist-form-cause");
    let causeCategory = causeSelect ? causeSelect.value : "";
    if (causeCategory === "custom") {
      causeCategory = (document.getElementById("hist-form-cause-custom")?.value || "").trim() || "기타/일반";
    }

    const eqSelect = document.getElementById("hist-form-equipment-select");
    let targetEquipment = eqSelect ? eqSelect.value : "";
    if (targetEquipment === "custom") {
      targetEquipment = (document.getElementById("hist-form-equipment-custom")?.value || "").trim() || "기타 장비";
    }

    const methodSelect = document.getElementById("hist-form-action-method");
    let actionMethod = methodSelect ? methodSelect.value : "";
    if (actionMethod === "custom") {
      actionMethod = (document.getElementById("hist-form-action-method-custom")?.value || "").trim() || "기타 조치";
    }

    const actorSelectVal = document.getElementById("hist-form-actor-type").value;
    let actorType = actorSelectVal;
    if (actorSelectVal === "custom") {
      actorType = document.getElementById("hist-form-actor-custom").value.trim() || "기타(직접입력)";
    }

    const workerName = document.getElementById("hist-form-worker").value.trim();
    const resultStatus = document.getElementById("hist-form-status").value;
    const cost = parseInt(document.getElementById("hist-form-cost").value, 10) || 0;
    const description = document.getElementById("hist-form-desc").value.trim();
    const memo = document.getElementById("hist-form-memo").value.trim();

    if (!stationId || !actionDate || !description) {
      alert("관측시설, 조치일자, 작업 상세내용은 필수 입력 항목입니다.");
      return;
    }

    const payload = {
      station_id: stationId,
      station_name: stationName,
      issue_date: issueDate,
      action_date: actionDate,
      action_type: actionType,
      category,
      cause_category: causeCategory,
      target_equipment: targetEquipment,
      action_method: actionMethod,
      actor_type: actorType,
      worker_name: workerName,
      result_status: resultStatus,
      cost,
      description,
      memo
    };

    try {
      if (this.editingHistoryId) {
        const res = await window.apiClient.updateMaintenanceHistory(this.editingHistoryId, payload);
        if (!res.success) throw new Error(res.message);
        window.app.showToast("유지관리 조치 이력이 성공적으로 수정되었습니다.", "success");
      } else {
        const res = await window.apiClient.createMaintenanceHistory(payload);
        if (!res.success) throw new Error(res.message);
        window.app.showToast("새로운 유지관리 조치 이력이 등록되었습니다.", "success");
      }

      this.closeFormModal();

      // Refresh views
      if (this.activeTab === "history") {
        this.loadGlobalHistory();
      }
      if (this.currentStationId) {
        this.loadStationHistory(this.currentStationId);
      }
      if (window.monitorManager && typeof window.monitorManager.refreshStationActionHistory === "function") {
        window.monitorManager.refreshStationActionHistory(stationId);
      }
      window.app.refreshAll();
    } catch (e) {
      console.error("Save maintenance history error:", e);
      alert("이력 저장 실패: " + e.message);
    }
  }

  async deleteRecord(historyId, stationId = null) {
    if (!confirm("정말로 이 유지관리 조치 이력을 삭제하시겠습니까?")) return;

    try {
      const res = await window.apiClient.deleteMaintenanceHistory(historyId);
      if (!res.success) throw new Error(res.message);

      window.app.showToast("조치 이력이 삭제되었습니다.", "info");

      if (this.activeTab === "history") {
        this.loadGlobalHistory();
      }
      const targetStId = stationId || this.currentStationId;
      if (targetStId) {
        this.loadStationHistory(targetStId);
      }
      if (window.monitorManager && typeof window.monitorManager.refreshStationActionHistory === "function") {
        window.monitorManager.refreshStationActionHistory(targetStId);
      }
      window.app.refreshAll();
    } catch (e) {
      console.error("Delete maintenance history error:", e);
      alert("이력 삭제 실패: " + e.message);
    }
  }

  exportCsv() {
    if (!this.historyList || this.historyList.length === 0) {
      alert("내보낼 이력 데이터가 없습니다.");
      return;
    }

    const headers = ["순번", "문제발생(인지)일", "조치완료(작업)일", "관측소명", "조치구분", "과업분류", "대상장비", "조치내용", "수행주체", "작업자", "조치결과", "소요비용(원)", "비고"];
    const rows = this.historyList.map((item, idx) => [
      idx + 1,
      `"${item.issue_date || item.action_date}"`,
      `"${item.action_date}"`,
      `"${item.station_name}"`,
      `"${item.action_type}"`,
      `"${item.category || ""}"`,
      `"${item.target_equipment || ""}"`,
      `"${(item.description || "").replace(/"/g, '""')}"`,
      `"${item.actor_type || ""}"`,
      `"${item.worker_name || ""}"`,
      `"${item.result_status || ""}"`,
      item.cost || 0,
      `"${(item.memo || "").replace(/"/g, '""')}"`
    ]);

    const csvContent = "\uFEFF" + [headers.join(","), ...rows.map(r => r.join(","))].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const today = new Date().toISOString().slice(0, 10);
    link.setAttribute("href", url);
    link.setAttribute("download", `한국수자원조사기술원_유지관리_조치이력대장_${today}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  // ==========================================
  // 4. BADGE HELPERS
  // ==========================================
  getActionTypeBadge(type) {
    if (!type) return `<span class="badge badge-gray">-</span>`;
    if (type.includes("정기점검")) return `<span class="badge badge-blue">🔍 정기점검</span>`;
    if (type.includes("긴급") || type.includes("장애")) return `<span class="badge badge-red">🚨 긴급보수</span>`;
    if (type.includes("교체")) return `<span class="badge badge-amber">🔧 부품교체</span>`;
    if (type.includes("수위계")) return `<span class="badge badge-green">📏 수위계정비</span>`;
    if (type.includes("검정")) return `<span class="badge badge-purple">🎯 정도검정</span>`;
    if (type.includes("전원") || type.includes("통신")) return `<span class="badge" style="background:#e0e7ff; color:#3730a3; font-weight:700;">⚡ 통신/전원</span>`;
    return `<span class="badge badge-gray">🛠️ ${type}</span>`;
  }

  getResultStatusBadge(status) {
    if (status === "완료" || status === "조치완료") {
      return `<span class="badge badge-green" style="font-weight:700;">✅ 완료</span>`;
    } else if (status === "진행중") {
      return `<span class="badge badge-blue" style="font-weight:700;">🔄 진행중</span>`;
    } else if (status === "추가조치필요") {
      return `<span class="badge badge-red" style="font-weight:700;">⚠️ 추가조치</span>`;
    } else if (status === "자재발주대기" || status === "부품발주대기") {
      return `<span class="badge badge-amber" style="font-weight:700;">📦 발주대기</span>`;
    }
    return `<span class="badge badge-gray">${status || "대기"}</span>`;
  }

  escapeHtml(str) {
    if (!str) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }
}

window.maintenanceHistoryManager = new MaintenanceHistoryManager();
