/**
 * ApiClient
 * Handles JWT authentication tokens, HTTP REST API calls to backend server, and automatic auth checking.
 */
class ApiClient {
  constructor() {
    this.baseUrl = "/api";
    this.token = localStorage.getItem("khydro_auth_token") || null;
    this.user = null;
    try {
      this.user = JSON.parse(localStorage.getItem("khydro_user_profile") || "null");
    } catch(e) {}
  }

  getHeaders() {
    const headers = { "Content-Type": "application/json" };
    if (this.token) {
      headers["Authorization"] = `Bearer ${this.token}`;
    }
    return headers;
  }

  async checkAuth() {
    if (!this.token) {
      this.redirectToLogin();
      return false;
    }

    try {
      const res = await fetch(`${this.baseUrl}/auth/me`, {
        headers: this.getHeaders()
      });

      if (res.status === 401) {
        this.logout();
        return false;
      }

      const data = await res.json();
      if (data.success) {
        this.user = data.user;
        localStorage.setItem("khydro_user_profile", JSON.stringify(data.user));
        this.renderUserBadge();
        return true;
      } else {
        this.logout();
        return false;
      }
    } catch(e) {
      console.warn("Server connection offline or running in static mode.", e);
      return true; // Fallback to offline mode
    }
  }

  renderUserBadge() {
    const badgeContainer = document.getElementById("header-user-badge");
    if (!badgeContainer || !this.user) return;

    const posText = this.user.position || (this.user.role === "admin" ? "최고관리자" : (this.user.role === "manager" ? "관리자" : "팀원"));
    let badgeClass = "badge-blue";
    if (this.user.role === "admin") {
      badgeClass = "badge-purple";
    } else if (this.user.role === "manager") {
      badgeClass = "badge-indigo";
    }
    const roleBadge = `<span class="badge ${badgeClass}" style="font-weight:700;">${posText}</span>`;

    badgeContainer.innerHTML = `
      <div style="display:flex; align-items:center; gap:0.5rem;">
        <div style="text-align:right;">
          <div style="font-size:0.85rem; font-weight:700; color:#1e293b;">${this.user.name}</div>
          <div style="font-size:0.72rem; color:#64748b;">${this.user.team}</div>
        </div>
        ${roleBadge}
        <button class="btn btn-outline btn-sm" onclick="window.app.openMyPageModal()" style="padding:4px 9px; font-size:0.76rem; font-weight:600; color:#2563eb; border-color:#bfdbfe; background:#eff6ff;" title="내 정보 및 비밀번호 변경">
          👤 마이페이지
        </button>
        <button class="btn btn-outline btn-sm" onclick="window.apiClient.logout()" style="padding:4px 8px; font-size:0.75rem; color:#ef4444; border-color:#fecaca;" title="로그아웃">
          로그아웃
        </button>
      </div>
    `;

    // Admin & Manager can see Audit Logs Navigation Menu & Email Notification Logs
    const canViewLogs = this.user && (this.user.role === "admin" || this.user.role === "manager");
    const navLogsBtn = document.getElementById("nav-logs-btn");
    if (navLogsBtn) {
      navLogsBtn.style.display = canViewLogs ? "flex" : "none";
    }
    const emailLogsBtn = document.getElementById("monitor-admin-email-logs-btn");
    if (emailLogsBtn) {
      emailLogsBtn.style.display = canViewLogs ? "inline-flex" : "none";
    }

    // Only SuperAdmin (role === 'admin') can access Data Import (엑셀 밀어넣기), Restore, Reset, and Delete
    const isSuperAdmin = this.user && this.user.role === "admin";
    const canDownloadMasterPack = this.user && (this.user.role === "admin" || this.user.role === "manager");

    const masterPackEl = document.getElementById("setting-admin-masterpack");
    const userNoticeEl = document.getElementById("setting-user-excel-notice");
    const excelImportEl = document.getElementById("setting-admin-excel-import");
    const stationsExcelImportBtn = document.getElementById("btn-stations-excel-import");
    const detailDeleteBtn = document.getElementById("detail-btn-delete");
    const jsonRestoreEl = document.getElementById("setting-admin-json-restore");
    const factoryResetEl = document.getElementById("setting-admin-factory-reset");
    const memberNoticeEl = document.getElementById("setting-member-notice");

    if (masterPackEl) masterPackEl.style.display = canDownloadMasterPack ? "flex" : "none";
    if (userNoticeEl) userNoticeEl.style.display = isSuperAdmin ? "none" : "block";
    // Keep the 6-section Excel hub grid visible for all users (downloads), hide only admin upload buttons for non-admins
    if (excelImportEl) excelImportEl.style.display = "grid";
    document.querySelectorAll(".admin-excel-upload-btn").forEach(btn => {
      btn.style.display = isSuperAdmin ? "inline-flex" : "none";
    });
    if (stationsExcelImportBtn) stationsExcelImportBtn.style.display = isSuperAdmin ? "inline-flex" : "none";
    if (detailDeleteBtn) detailDeleteBtn.style.display = isSuperAdmin ? "inline-flex" : "none";
    if (jsonRestoreEl) jsonRestoreEl.style.display = isSuperAdmin ? "block" : "none";
    if (factoryResetEl) factoryResetEl.style.display = isSuperAdmin ? "block" : "none";
    if (memberNoticeEl) memberNoticeEl.style.display = isSuperAdmin ? "none" : "block";
  }

  logout() {
    localStorage.removeItem("khydro_auth_token");
    localStorage.removeItem("khydro_user_profile");
    this.token = null;
    this.user = null;
    this.redirectToLogin();
  }

  redirectToLogin() {
    if (!window.location.pathname.endsWith("login.html")) {
      window.location.href = "login.html";
    }
  }

  // REST API: Stations
  async getStations() {
    const res = await fetch(`${this.baseUrl}/stations`, { headers: this.getHeaders() });
    return await res.json();
  }

  async addStation(stData) {
    const res = await fetch(`${this.baseUrl}/stations`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify(stData)
    });
    return await res.json();
  }

  async updateStation(id, stData) {
    const res = await fetch(`${this.baseUrl}/stations/${id}`, {
      method: "PUT",
      headers: this.getHeaders(),
      body: JSON.stringify(stData)
    });
    return await res.json();
  }

  async deleteStation(id) {
    const res = await fetch(`${this.baseUrl}/stations/${id}`, {
      method: "DELETE",
      headers: this.getHeaders()
    });
    return await res.json();
  }

  // REST API: Maintenance Task Toggle
  async toggleMaintenanceTask(stationId, taskKey, isDone, note = "", taskLabel = "") {
    const res = await fetch(`${this.baseUrl}/stations/${stationId}/maintenance/toggle`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({ taskKey, isDone, note, taskLabel })
    });
    return await res.json();
  }

  // REST API: Full Maintenance Save / Edit
  async saveMaintenance(stationId, maintenanceData) {
    const res = await fetch(`${this.baseUrl}/stations/${stationId}/maintenance/save`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({ maintenance: maintenanceData })
    });
    return await res.json();
  }

  // REST API: Audit Activity Logs
  async getLogs(username = "all", actionType = "all", limit = 200) {
    const res = await fetch(`${this.baseUrl}/logs?username=${username}&actionType=${actionType}&limit=${limit}`, {
      headers: this.getHeaders()
    });
    return await res.json();
  }

  // REST API: Calibration Status Update
  async updateCalibration(stationId, status, date = "", certNo = "") {
    const res = await fetch(`${this.baseUrl}/stations/${stationId}/calibration/update`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({ status, date, certNo })
    });
    return await res.json();
  }

  // REST API: Schedules Management
  async getSchedules(assignee = "all", scheduleType = "all", status = "all") {
    const res = await fetch(`${this.baseUrl}/schedules?assignee=${assignee}&scheduleType=${scheduleType}&status=${status}`, {
      headers: this.getHeaders()
    });
    return await res.json();
  }

  async createSchedule(scheduleData) {
    const res = await fetch(`${this.baseUrl}/schedules`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify(scheduleData)
    });
    return await res.json();
  }

  async updateSchedule(id, scheduleData) {
    const res = await fetch(`${this.baseUrl}/schedules/${id}`, {
      method: "PUT",
      headers: this.getHeaders(),
      body: JSON.stringify(scheduleData)
    });
    return await res.json();
  }

  async deleteSchedule(id) {
    const res = await fetch(`${this.baseUrl}/schedules/${id}`, {
      method: "DELETE",
      headers: this.getHeaders()
    });
    return await res.json();
  }

  // REST API: Maintenance History (조치 이력) Management
  async getMaintenanceHistory(filters = {}) {
    const params = new URLSearchParams();
    Object.keys(filters).forEach(k => {
      if (filters[k] !== undefined && filters[k] !== null && filters[k] !== "") {
        params.append(k, filters[k]);
      }
    });
    const res = await fetch(`${this.baseUrl}/maintenance-history?${params.toString()}`, {
      headers: this.getHeaders()
    });
    return await res.json();
  }

  async getStationMaintenanceHistory(stationId) {
    const res = await fetch(`${this.baseUrl}/stations/${stationId}/maintenance-history`, {
      headers: this.getHeaders()
    });
    return await res.json();
  }

  async createMaintenanceHistory(data) {
    const res = await fetch(`${this.baseUrl}/maintenance-history`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify(data)
    });
    return await res.json();
  }

  async updateMaintenanceHistory(id, data) {
    const res = await fetch(`${this.baseUrl}/maintenance-history/${id}`, {
      method: "PUT",
      headers: this.getHeaders(),
      body: JSON.stringify(data)
    });
    return await res.json();
  }

  async deleteMaintenanceHistory(id) {
    const res = await fetch(`${this.baseUrl}/maintenance-history/${id}`, {
      method: "DELETE",
      headers: this.getHeaders()
    });
    return await res.json();
  }

  async batchImportMaintenanceHistory(records) {
    const res = await fetch(`${this.baseUrl}/maintenance-history/batch`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({ records })
    });
    return await res.json();
  }

  async batchUpsertMonitoringLogs(records) {
    const res = await fetch(`${this.baseUrl}/monitoring-logs/batch`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({ records })
    });
    return await res.json();
  }

  // REST API: Annual Maintenance Year Plans (Multi-Year Generic Tasks)
  async getMaintenanceYears() {
    const res = await fetch(`${this.baseUrl}/maintenance-years`, { headers: this.getHeaders() });
    return await res.json();
  }

  async createMaintenanceYear(payload) {
    const res = await fetch(`${this.baseUrl}/maintenance-years`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify(payload)
    });
    return await res.json();
  }

  async updateMaintenanceYear(year, payload) {
    const res = await fetch(`${this.baseUrl}/maintenance-years/${year}`, {
      method: "PUT",
      headers: this.getHeaders(),
      body: JSON.stringify(payload)
    });
    return await res.json();
  }

  async deleteMaintenanceYear(year) {
    const res = await fetch(`${this.baseUrl}/maintenance-years/${year}`, {
      method: "DELETE",
      headers: this.getHeaders()
    });
    return await res.json();
  }

  // REST API: Monitoring Error Response Ledger (오류관리대장 & Rule_Codebook)
  async getMonitoringMetadata() {
    const res = await fetch(`${this.baseUrl}/monitoring-logs/metadata`, {
      headers: this.getHeaders()
    });
    return await res.json();
  }

  async updateStationAssignment(data) {
    const res = await fetch(`${this.baseUrl}/monitoring-logs/station-assignment`, {
      method: "PUT",
      headers: this.getHeaders(),
      body: JSON.stringify(data)
    });
    return await res.json();
  }

  async getMonitoringErrorLogs(filters = {}) {
    const params = new URLSearchParams();
    Object.keys(filters).forEach(k => {
      if (filters[k] !== undefined && filters[k] !== null && filters[k] !== "") {
        params.append(k, filters[k]);
      }
    });
    const res = await fetch(`${this.baseUrl}/monitoring-logs?${params.toString()}`, {
      headers: this.getHeaders()
    });
    return await res.json();
  }

  async getStationMonitoringErrorLogs(params = {}) {
    const query = new URLSearchParams();
    Object.keys(params).forEach(k => {
      if (params[k] !== undefined && params[k] !== null && params[k] !== "") {
        query.append(k, params[k]);
      }
    });
    const res = await fetch(`${this.baseUrl}/monitoring-logs/station?${query.toString()}`, {
      headers: this.getHeaders()
    });
    return await res.json();
  }

  async getUnifiedActionHistory(params = {}) {
    const query = new URLSearchParams();
    Object.keys(params).forEach(k => {
      if (params[k] !== undefined && params[k] !== null && params[k] !== "") {
        query.append(k, params[k]);
      }
    });
    const res = await fetch(`${this.baseUrl}/monitoring-logs/unified?${query.toString()}`, {
      headers: this.getHeaders()
    });
    return await res.json();
  }

  async createMonitoringErrorLog(data) {
    const res = await fetch(`${this.baseUrl}/monitoring-logs`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify(data)
    });
    return await res.json();
  }

  async updateMonitoringErrorLog(id, data) {
    const res = await fetch(`${this.baseUrl}/monitoring-logs/${id}`, {
      method: "PUT",
      headers: this.getHeaders(),
      body: JSON.stringify(data)
    });
    return await res.json();
  }

  async deleteMonitoringErrorLog(id) {
    const res = await fetch(`${this.baseUrl}/monitoring-logs/${id}`, {
      method: "DELETE",
      headers: this.getHeaders()
    });
    return await res.json();
  }

  async bulkUpdateStationAssignments(records) {
    const res = await fetch(`${this.baseUrl}/monitoring-logs/station-assignments/bulk`, {
      method: "PUT",
      headers: this.getHeaders(),
      body: JSON.stringify({ records })
    });
    return await res.json();
  }

  // REST API: Admin Only Batch Update & Reset
  async batchUpdateStations(stations) {
    const res = await fetch(`${this.baseUrl}/stations/batch`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({ stations })
    });
    return await res.json();
  }

  async resetStations(password) {
    const res = await fetch(`${this.baseUrl}/stations/reset`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({ password })
    });
    return await res.json();
  }

  // REST API: Live Monitoring (HydroMonitor)
  async getMonitorSummary() {
    const res = await fetch(`${this.baseUrl}/monitor/summary`, { headers: this.getHeaders() });
    return await res.json();
  }

  async getMonitorIssues(filters = {}) {
    const query = new URLSearchParams(filters).toString();
    const res = await fetch(`${this.baseUrl}/monitor/issues?${query}`, { headers: this.getHeaders() });
    return await res.json();
  }

  async syncLiveMonitor() {
    const res = await fetch(`${this.baseUrl}/monitor/sync`, { method: "POST", headers: this.getHeaders() });
    return await res.json();
  }

  async getStationLiveStatus(stCode) {
    const res = await fetch(`${this.baseUrl}/monitor/station/${stCode}`, { headers: this.getHeaders() });
    return await res.json();
  }

  // REST API: Smart Email Notifications
  async getNotificationConfig() {
    const res = await fetch(`${this.baseUrl}/notifications/config`, { headers: this.getHeaders() });
    return await res.json();
  }

  async updateNotificationConfig(config) {
    const res = await fetch(`${this.baseUrl}/notifications/config`, {
      method: "PUT",
      headers: this.getHeaders(),
      body: JSON.stringify(config)
    });
    return await res.json();
  }

  async getNotificationLogs(forceRefresh = false) {
    const q = forceRefresh ? "?refresh=true" : "";
    const res = await fetch(`${this.baseUrl}/notifications/logs${q}`, { headers: this.getHeaders() });
    return await res.json();
  }

  async sendTestNotification(targetEmail) {
    const res = await fetch(`${this.baseUrl}/notifications/test`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({ targetEmail })
    });
    return await res.json();
  }

  async sendTestDigestNotification(targetEmail) {
    const res = await fetch(`${this.baseUrl}/notifications/test-digest`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({ targetEmail })
    });
    return await res.json();
  }

  // REST API: Real-time Water Level Comparison
  async getWaterLevelComparison(stCodeOrId, period = "24h") {
    const res = await fetch(`${this.baseUrl}/waterlevel/compare/${encodeURIComponent(stCodeOrId)}?period=${period}`, { headers: this.getHeaders() });
    return await res.json();
  }

  // REST API: 24h 7-metric Time Series
  async getTimeSeries(stCode) {
    const res = await fetch(`${this.baseUrl}/monitor/timeseries/${encodeURIComponent(stCode)}`, { headers: this.getHeaders() });
    return await res.json();
  }

  // REST API: User Profile & Password
  async getProfile() {
    const res = await fetch(`${this.baseUrl}/auth/profile`, { headers: this.getHeaders() });
    return await res.json();
  }

  async updateProfile(data) {
    const res = await fetch(`${this.baseUrl}/auth/profile`, {
      method: "PUT",
      headers: this.getHeaders(),
      body: JSON.stringify(data)
    });
    return await res.json();
  }

  async changePassword(currentPassword, newPassword) {
    const res = await fetch(`${this.baseUrl}/auth/password`, {
      method: "PUT",
      headers: this.getHeaders(),
      body: JSON.stringify({ currentPassword, newPassword })
    });
    return await res.json();
  }

  async forgotPassword(username, email) {
    const res = await fetch(`${this.baseUrl}/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, email })
    });
    return await res.json();
  }

  // ==========================================
  // REST API: Equipment & Asset Management
  // ==========================================
  async getEquipmentDashboard() {
    const res = await fetch(`${this.baseUrl}/equipment/dashboard`, { headers: this.getHeaders() });
    return await res.json();
  }

  async getEquipmentStations(filters = {}) {
    const q = new URLSearchParams(filters).toString();
    const res = await fetch(`${this.baseUrl}/equipment/stations?${q}`, { headers: this.getHeaders() });
    return await res.json();
  }

  async getEquipmentStationDetails(stationId) {
    const res = await fetch(`${this.baseUrl}/equipment/stations/${stationId}`, { headers: this.getHeaders() });
    return await res.json();
  }

  async getEquipmentDevices(filters = {}) {
    const q = new URLSearchParams(filters).toString();
    const res = await fetch(`${this.baseUrl}/equipment/devices?${q}`, { headers: this.getHeaders() });
    return await res.json();
  }

  async getEquipmentDeviceDetail(equipmentId) {
    const res = await fetch(`${this.baseUrl}/equipment/devices/${encodeURIComponent(equipmentId)}`, {
      headers: this.getHeaders()
    });
    return await res.json();
  }

  async getEquipmentCalibrations(equipmentId) {
    const res = await fetch(`${this.baseUrl}/equipment/devices/${encodeURIComponent(equipmentId)}/calibrations`, {
      headers: this.getHeaders()
    });
    return await res.json();
  }

  async createEquipmentCalibration(equipmentId, data) {
    const res = await fetch(`${this.baseUrl}/equipment/devices/${encodeURIComponent(equipmentId)}/calibrations`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify(data)
    });
    return await res.json();
  }

  async updateEquipmentCalibration(historyId, data) {
    const res = await fetch(`${this.baseUrl}/equipment/calibrations/${encodeURIComponent(historyId)}`, {
      method: "PUT",
      headers: this.getHeaders(),
      body: JSON.stringify(data)
    });
    return await res.json();
  }

  async deleteEquipmentCalibration(historyId) {
    const res = await fetch(`${this.baseUrl}/equipment/calibrations/${encodeURIComponent(historyId)}`, {
      method: "DELETE",
      headers: this.getHeaders()
    });
    return await res.json();
  }

  async createEquipmentDevice(data) {
    const res = await fetch(`${this.baseUrl}/equipment/devices`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify(data)
    });
    return await res.json();
  }

  async updateEquipmentDevice(equipmentId, data) {
    const res = await fetch(`${this.baseUrl}/equipment/devices/${encodeURIComponent(equipmentId)}`, {
      method: "PUT",
      headers: this.getHeaders(),
      body: JSON.stringify(data)
    });
    return await res.json();
  }

  async updateEquipmentStatus(equipmentId, status, location, reason, station_id = undefined) {
    const payload = { status, location, reason };
    if (station_id !== undefined) payload.station_id = station_id;
    const res = await fetch(`${this.baseUrl}/equipment/devices/${encodeURIComponent(equipmentId)}/status`, {
      method: "PATCH",
      headers: this.getHeaders(),
      body: JSON.stringify(payload)
    });
    return await res.json();
  }

  async createEquipmentWork(workData) {
    const res = await fetch(`${this.baseUrl}/equipment/works`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify(workData)
    });
    return await res.json();
  }

  async getEquipmentWorkDetail(workId) {
    const res = await fetch(`${this.baseUrl}/equipment/works/${encodeURIComponent(workId)}`, {
      headers: this.getHeaders()
    });
    return await res.json();
  }

  async updateEquipmentWork(workId, workData) {
    const res = await fetch(`${this.baseUrl}/equipment/works/${encodeURIComponent(workId)}`, {
      method: "PUT",
      headers: this.getHeaders(),
      body: JSON.stringify(workData)
    });
    return await res.json();
  }

  async deleteEquipmentWork(workId) {
    const res = await fetch(`${this.baseUrl}/equipment/works/${encodeURIComponent(workId)}`, {
      method: "DELETE",
      headers: this.getHeaders()
    });
    return await res.json();
  }

  async deleteEquipmentAction(actionId) {
    const res = await fetch(`${this.baseUrl}/equipment/actions/${encodeURIComponent(actionId)}`, {
      method: "DELETE",
      headers: this.getHeaders()
    });
    return await res.json();
  }

  async getEquipmentRepairs(filters = {}) {
    const q = new URLSearchParams(filters).toString();
    const res = await fetch(`${this.baseUrl}/equipment/repairs?${q}`, { headers: this.getHeaders() });
    return await res.json();
  }

  async createEquipmentRepair(repairData) {
    const res = await fetch(`${this.baseUrl}/equipment/repairs`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify(repairData)
    });
    return await res.json();
  }

  async updateEquipmentRepairStage(repairId, stage, memo, completedDate, cost) {
    const res = await fetch(`${this.baseUrl}/equipment/repairs/${repairId}/stage`, {
      method: "PATCH",
      headers: this.getHeaders(),
      body: JSON.stringify({ stage, memo, completedDate, cost })
    });
    return await res.json();
  }

  async getEquipmentActions(filters = {}) {
    const q = new URLSearchParams(filters).toString();
    const res = await fetch(`${this.baseUrl}/equipment/actions?${q}`, { headers: this.getHeaders() });
    return await res.json();
  }

  async validateBulkUpload(rows) {
    const res = await fetch(`${this.baseUrl}/equipment/bulk-upload/validate`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({ rows })
    });
    return await res.json();
  }

  async applyBulkUpload(items, reason) {
    const res = await fetch(`${this.baseUrl}/equipment/bulk-upload/apply`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({ items, reason })
    });
    return await res.json();
  }
}

window.apiClient = new ApiClient();
