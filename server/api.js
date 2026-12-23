const express = require("express");
const router = express.Router();
const bcrypt = require("bcryptjs");
const { db, dbService, logActivity } = require("./db");
const { generateToken, verifyToken } = require("./auth");
const liveMonitor = require("./monitor");
const notifier = require("./notifier");
const waterLevelService = require("./waterlevel");
const timeseriesService = require("./timeseries");
const sftpCollector = require("./sftpCollector");

// 1. Auth: Login
router.post("/auth/login", async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ success: false, message: "아이디와 비밀번호를 입력해주세요." });
    }

    const user = await dbService.getUserByUsername(username);
    if (!user) {
      return res.status(401).json({ success: false, message: "등록되지 않은 사용자 계정입니다." });
    }

    const isMatch = bcrypt.compareSync(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: "비밀번호가 일치하지 않습니다." });
    }

    const token = generateToken(user);
    
    // Log Activity
    logActivity(user, "로그인", "시스템 로그인", "정상 로그인 접속", req.ip || req.connection.remoteAddress);

    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        position: user.position || "팀원",
        role: user.role,
        region: user.region,
        team: user.team
      }
    });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ success: false, message: "데이터베이스 오류" });
  }
});

// 2. Auth: Get Current User Profile
router.get("/auth/me", verifyToken, async (req, res) => {
  try {
    const user = await dbService.getUserByUsername(req.user.username);
    if (user) {
      return res.json({
        success: true,
        user: {
          id: user.id,
          username: user.username,
          name: user.name,
          position: user.position || "팀원",
          role: user.role,
          region: user.region,
          team: user.team,
          email: user.email || ""
        }
      });
    }
    res.json({ success: true, user: req.user });
  } catch (e) {
    res.json({ success: true, user: req.user });
  }
});

// 2-1. Auth: Get Profile Details
router.get("/auth/profile", verifyToken, async (req, res) => {
  try {
    const user = await dbService.getUserByUsername(req.user.username);
    if (!user) {
      return res.status(404).json({ success: false, message: "사용자를 찾을 수 없습니다." });
    }
    res.json({
      success: true,
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        position: user.position || "팀원",
        role: user.role,
        region: user.region,
        team: user.team,
        email: user.email || ""
      }
    });
  } catch (err) {
    console.error("Get profile error:", err);
    res.status(500).json({ success: false, message: "프로필 조회 실패" });
  }
});

// 2-2. Auth: Update User Profile (Email)
router.put("/auth/profile", verifyToken, async (req, res) => {
  try {
    const { email } = req.body;
    if (email !== undefined && email !== "") {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email.trim())) {
        return res.status(400).json({ success: false, message: "올바른 이메일 형식(예: user@kihs.re.kr)을 입력해주세요." });
      }
    }

    await dbService.updateUserProfile(req.user.username, { email });
    const updated = await dbService.getUserByUsername(req.user.username);

    logActivity(req.user, "정보수정", "마이페이지 프로필", `이메일 정보 설정 (${email || "미설정"})`, req.ip || req.connection.remoteAddress);

    res.json({
      success: true,
      message: "회원 정보가 성공적으로 수정되었습니다.",
      user: {
        id: updated.id,
        username: updated.username,
        name: updated.name,
        position: updated.position || "팀원",
        role: updated.role,
        region: updated.region,
        team: updated.team,
        email: updated.email || ""
      }
    });
  } catch (err) {
    console.error("Update profile error:", err);
    res.status(500).json({ success: false, message: "프로필 수정 실패" });
  }
});

// 2-3. Auth: Change Password
router.put("/auth/password", verifyToken, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: "현재 비밀번호와 새 비밀번호를 모두 입력해주세요." });
    }

    if (newPassword.length < 4) {
      return res.status(400).json({ success: false, message: "새 비밀번호는 최소 4자 이상이어야 합니다." });
    }

    const user = await dbService.getUserByUsername(req.user.username);
    if (!user) {
      return res.status(404).json({ success: false, message: "사용자 계정을 찾을 수 없습니다." });
    }

    const isMatch = bcrypt.compareSync(currentPassword, user.password_hash);
    if (!isMatch) {
      return res.status(400).json({ success: false, message: "현재 비밀번호가 일치하지 않습니다." });
    }

    const newHash = bcrypt.hashSync(newPassword, 10);
    await dbService.updateUserPassword(req.user.username, newHash);

    logActivity(req.user, "비밀번호변경", "마이페이지 보안", "사용자 비밀번호 변경 완료", req.ip || req.connection.remoteAddress);

    res.json({ success: true, message: "비밀번호가 성공적으로 변경되었습니다." });
  } catch (err) {
    console.error("Change password error:", err);
    res.status(500).json({ success: false, message: "비밀번호 변경 실패" });
  }
});

// 2-4. Auth: Forgot Password (Send Temp Password to Email)
router.post("/auth/forgot-password", async (req, res) => {
  try {
    const { username, email } = req.body;
    if (!username || !email) {
      return res.status(400).json({ success: false, message: "아이디와 등록된 이메일 주소를 모두 입력해주세요." });
    }

    const cleanUser = username.trim();
    const cleanEmail = email.trim();

    // 1. Check if user exists
    const user = await dbService.getUserByUsername(cleanUser);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: `등록되지 않은 아이디('${cleanUser}')입니다. 아이디를 다시 확인해주세요.`
      });
    }

    // 2. Check if user has registered an email
    if (!user.email || user.email.trim() === "") {
      return res.status(400).json({
        success: false,
        message: `계정('${cleanUser}')에 등록된 이메일 주소가 없습니다. 관리자에게 문의하여 비밀번호를 재설정하거나, 로그인 후 [마이페이지]에서 이메일을 먼저 등록해주세요.`
      });
    }

    // 3. Check if email matches
    if (user.email.trim().toLowerCase() !== cleanEmail.toLowerCase()) {
      return res.status(400).json({
        success: false,
        message: "입력하신 이메일 주소가 계정에 등록된 이메일과 일치하지 않습니다. 등록된 이메일을 입력해주세요."
      });
    }

    // Generate random 8-character temporary password
    const chars = "abcdefghjkmnpqrstuvwxyz23456789";
    let randStr = "";
    for (let i = 0; i < 5; i++) {
      randStr += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    const tempPassword = `kh!${randStr}${Math.floor(10 + Math.random() * 90)}`;

    const newHash = bcrypt.hashSync(tempPassword, 10);
    await dbService.updateUserPassword(user.username, newHash);

    // Send email via notifier
    const mailRes = await notifier.sendPasswordResetEmail(user.email, user.username, user.name, tempPassword);

    logActivity(user, "비밀번호초기화", "비밀번호 찾기", `임시 비밀번호 발급 및 메일 전송 (${user.email})`, req.ip || req.connection.remoteAddress);

    res.json({
      success: true,
      message: `등록된 이메일(${user.email})로 임시 비밀번호가 발송되었습니다. 이메일을 확인한 후 로그인해 주세요.`,
      email: user.email,
      mode: mailRes.mode
    });
  } catch (err) {
    console.error("Forgot password error:", err);
    res.status(500).json({ success: false, message: "비밀번호 재설정 처리 중 오류가 발생했습니다." });
  }
});

// 3. Activity Logs: Get Audit History (Admin & Manager)
router.get("/logs", verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin" && req.user.role !== "manager") {
      return res.status(403).json({ success: false, message: "관리자 전용 메뉴입니다. 권한이 없습니다." });
    }
    const limit = parseInt(req.query.limit, 10) || 200;
    const username = req.query.username;
    const actionType = req.query.actionType;

    const rows = await dbService.getActivityLogs({ limit, username, actionType });
    res.json({ success: true, count: rows.length, data: rows });
  } catch (err) {
    console.error("Logs error:", err);
    res.status(500).json({ success: false, message: "이력 조회 실패" });
  }
});

// 4. Stations: Get All Stations
router.get("/stations", verifyToken, async (req, res) => {
  try {
    const rows = await dbService.getAllStations();
    const stations = rows.map(r => {
      let maint = {};
      try { maint = JSON.parse(r.maintenance_json || "{}"); } catch(e) {}

      return {
        id: r.id,
        seq: r.seq,
        region: r.region,
        river: r.river,
        name: r.name,
        code: r.code,
        address: r.address,
        installYear: r.install_year,
        obsStartYear: r.obs_start_year,
        isOperating2026: r.is_operating === 1,
        installDirection: maint.installDirection || "",
        gaugeType: r.gauge_type,
        gaugeCategory: r.is_dual === 1 ? "DUAL" : (r.gauge_type?.includes("EWSV") ? "EWSV" : "ADVM"),
        isDualGauge: r.is_dual === 1,
        advmCount: r.advm_count,
        ewsvCount: r.ewsv_count,
        ewsvWireless: r.ewsv_wireless === 1 || !!maint.ewsvWireless,
        calib2026: r.calib_2026 === 1,
        calibCount2026: r.calib_count,
        calibrationStatus: r.calib_status || "pending",
        calibrationDate: r.calib_date || "",
        calibrationCertNo: maint.calibrationCertNo || "",
        solarInstall: r.solar_install === 1,
        floodAlert: r.flood_alert === 1,
        droughtAlert: r.drought_alert === 1,
        drainage: !!maint.drainage,
        tide: !!maint.tide,
        pollutionTotal: r.pollution_total === 1,
        waterLevelType: r.water_level_type,
        refWaterLevel: r.ref_water_level,
        mountType: r.mount_type || maint.mountType || "-",
        shelterType: r.shelter_type || maint.shelterType || "-",
        rvBoxInstalled: r.rv_box_installed === 1 ? true : (r.rv_box_installed === 0 ? false : (maint.rvBoxInstalled !== undefined ? maint.rvBoxInstalled : null)),
        rvBoxStatus: maint.rvBox?.status || (r.rv_box_installed === 1 ? "설치완료" : (r.rv_box_installed === 0 ? "미설치" : "미운영/대상외")),
        rvBoxAgents: maint.rvBoxAgents || (r.rv_box_agents ? JSON.parse(r.rv_box_agents || "[]") : []),
        rvBox: maint.rvBox || {
          isTarget: r.rv_box_installed !== null && r.rv_box_installed !== undefined,
          installed: r.rv_box_installed === 1 ? true : (r.rv_box_installed === 0 ? false : null),
          status: r.rv_box_installed === 1 ? "설치완료" : (r.rv_box_installed === 0 ? "미설치" : "미운영/대상외"),
          logger: (maint.rvBoxAgents || (r.rv_box_agents ? JSON.parse(r.rv_box_agents || "[]") : [])).find(a => a.endsWith('_L') || a.includes('양수장')) ? { agentName: (maint.rvBoxAgents || (r.rv_box_agents ? JSON.parse(r.rv_box_agents || "[]") : [])).find(a => a.endsWith('_L') || a.includes('양수장')), installed: r.rv_box_installed === 1 } : null,
          sender: (maint.rvBoxAgents || (r.rv_box_agents ? JSON.parse(r.rv_box_agents || "[]") : [])).find(a => a.endsWith('_S')) ? { agentName: (maint.rvBoxAgents || (r.rv_box_agents ? JSON.parse(r.rv_box_agents || "[]") : [])).find(a => a.endsWith('_S')), installed: r.rv_box_installed === 1 } : null,
          agents: maint.rvBoxAgents || (r.rv_box_agents ? JSON.parse(r.rv_box_agents || "[]") : [])
        },
        memo: r.memo,
        coords: {
          lat: r.lat,
          lon: r.lon,
          latDMS: r.lat_dms,
          lonDMS: r.lon_dms
        },
        maintenance: maint
      };
    });

    res.json({ success: true, count: stations.length, data: stations });
  } catch (err) {
    console.error("Get stations error:", err);
    res.status(500).json({ success: false, message: "지점 조회 오류" });
  }
});

// 5. Stations: Update Station
router.put("/stations/:id", verifyToken, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const st = req.body;
    let maint = typeof st.maintenance === "object" && st.maintenance !== null ? { ...st.maintenance } : {};
    maint.mountType = st.mountType || "-";
    maint.shelterType = st.shelterType || "-";
    maint.ewsvWireless = !!st.ewsvWireless;
    if (st.installDirection !== undefined) maint.installDirection = st.installDirection || "";
    if (st.drainage !== undefined) maint.drainage = !!st.drainage;
    if (st.tide !== undefined) maint.tide = !!st.tide;
    if (st.calibrationCertNo !== undefined || st.calibCertNo !== undefined) {
      maint.calibrationCertNo = st.calibrationCertNo || st.calibCertNo || "";
    }

    if (st.rvBox) {
      maint.rvBox = st.rvBox;
    } else if (st.rvBoxStatus || st.rvBoxInstalled !== undefined) {
      maint.rvBox = {
        isTarget: st.rvBoxStatus !== "미운영/대상외",
        installed: st.rvBoxInstalled === true ? true : (st.rvBoxInstalled === false ? false : null),
        status: st.rvBoxStatus || (st.rvBoxInstalled === true ? "설치완료" : (st.rvBoxInstalled === false ? "미설치" : "미운영/대상외")),
        logger: (st.rvBoxAgents || []).find(a => a.endsWith('_L') || a.includes('양수장')) ? { agentName: (st.rvBoxAgents || []).find(a => a.endsWith('_L') || a.includes('양수장')), installed: st.rvBoxInstalled === true } : null,
        sender: (st.rvBoxAgents || []).find(a => a.endsWith('_S')) ? { agentName: (st.rvBoxAgents || []).find(a => a.endsWith('_S')), installed: st.rvBoxInstalled === true } : null,
        agents: st.rvBoxAgents || []
      };
    }
    if (st.rvBoxInstalled !== undefined) maint.rvBoxInstalled = st.rvBoxInstalled;
    if (st.rvBoxAgents) maint.rvBoxAgents = st.rvBoxAgents;

    const updateFields = {
      seq: st.seq,
      region: st.region,
      river: st.river,
      name: st.name,
      code: st.code,
      address: st.address,
      install_year: st.installYear,
      obs_start_year: st.obsStartYear,
      is_operating: st.isOperating2026 ? 1 : 0,
      gauge_type: st.gaugeType,
      is_dual: st.isDualGauge ? 1 : 0,
      advm_count: st.advmCount,
      ewsv_count: st.ewsvCount,
      ewsv_wireless: st.ewsvWireless ? 1 : 0,
      calib_2026: st.calib2026 ? 1 : 0,
      calib_count: st.calibCount2026,
      calib_status: st.calibrationStatus || "pending",
      calib_date: st.calibrationDate || "",
      solar_install: st.solarInstall ? 1 : 0,
      flood_alert: st.floodAlert ? 1 : 0,
      drought_alert: st.droughtAlert ? 1 : 0,
      pollution_total: st.pollutionTotal ? 1 : 0,
      water_level_type: st.waterLevelType,
      ref_water_level: st.refWaterLevel,
      mount_type: st.mountType || "-",
      shelter_type: st.shelterType || "-",
      rv_box_installed: st.rvBoxInstalled === true ? 1 : (st.rvBoxInstalled === false ? 0 : null),
      rv_box_agents: JSON.stringify(st.rvBoxAgents || []),
      memo: st.memo,
      lat: st.coords?.lat || null,
      lon: st.coords?.lon || null,
      lat_dms: st.coords?.latDMS || "",
      lon_dms: st.coords?.lonDMS || "",
      maintenance_json: JSON.stringify(maint)
    };

    await dbService.updateStation(id, updateFields);
    logActivity(req.user, "제원수정", st.name, `관측소 제원 정보 수정 (코드: ${st.code})`, req.ip);
    res.json({ success: true, message: "관측시설 정보가 수정되었습니다." });
  } catch (err) {
    console.error("Update station error:", err);
    res.status(500).json({ success: false, message: "지점 수정 실패" });
  }
});

// 5-1. Stations: Add New Station
router.post("/stations", verifyToken, async (req, res) => {
  try {
    const st = req.body;
    const id = parseInt(st.id, 10);
    if (!id) {
      return res.status(400).json({ success: false, message: "유효하지 않은 관측소 ID입니다." });
    }

    let maint = typeof st.maintenance === "object" && st.maintenance !== null ? { ...st.maintenance } : {};
    maint.mountType = st.mountType || "-";
    maint.shelterType = st.shelterType || "-";
    maint.ewsvWireless = !!st.ewsvWireless;
    if (st.installDirection !== undefined) maint.installDirection = st.installDirection || "";
    if (st.drainage !== undefined) maint.drainage = !!st.drainage;
    if (st.tide !== undefined) maint.tide = !!st.tide;
    if (st.rvBox) maint.rvBox = st.rvBox;
    if (st.rvBoxInstalled !== undefined) maint.rvBoxInstalled = st.rvBoxInstalled;
    if (st.rvBoxAgents) maint.rvBoxAgents = st.rvBoxAgents;

    const insertFields = {
      seq: st.seq || id,
      region: st.region || "",
      river: st.river || "",
      name: st.name || "",
      code: st.code || "",
      address: st.address || "",
      install_year: st.installYear || "",
      obs_start_year: st.obsStartYear || "",
      is_operating: st.isOperating2026 ? 1 : 0,
      gauge_type: st.gaugeType || "",
      is_dual: st.isDualGauge ? 1 : 0,
      advm_count: st.advmCount || "",
      ewsv_count: st.ewsvCount || "",
      ewsv_wireless: st.ewsvWireless ? 1 : 0,
      calib_2026: st.calib2026 ? 1 : 0,
      calib_count: st.calibCount2026 || "",
      calib_status: st.calibrationStatus || "pending",
      calib_date: st.calibrationDate || "",
      solar_install: st.solarInstall ? 1 : 0,
      flood_alert: st.floodAlert ? 1 : 0,
      drought_alert: st.droughtAlert ? 1 : 0,
      pollution_total: st.pollutionTotal ? 1 : 0,
      water_level_type: st.waterLevelType || "",
      ref_water_level: st.refWaterLevel || "",
      mount_type: st.mountType || "-",
      shelter_type: st.shelterType || "-",
      rv_box_installed: st.rvBoxInstalled === true ? 1 : (st.rvBoxInstalled === false ? 0 : null),
      rv_box_agents: JSON.stringify(st.rvBoxAgents || []),
      memo: st.memo || "",
      lat: st.coords?.lat || null,
      lon: st.coords?.lon || null,
      lat_dms: st.coords?.latDMS || "",
      lon_dms: st.coords?.lonDMS || "",
      maintenance_json: JSON.stringify(maint)
    };

    await dbService.upsertStation(id, insertFields);
    logActivity(req.user, "신규등록", st.name, `신규 관측소 등록 (코드: ${st.code || "-"})`, req.ip);
    res.json({ success: true, message: "신규 관측시설이 등록되었습니다." });
  } catch (err) {
    console.error("Add station error:", err);
    res.status(500).json({ success: false, message: "신규 지점 등록 실패" });
  }
});

// 5-1b. Stations: Delete Station (Admin Only)
router.delete("/stations/:id", verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "관측소 정보 삭제는 최고 관리자(admin)만 가능합니다." });
    }
    const id = parseInt(req.params.id, 10);
    if (!id) {
      return res.status(400).json({ success: false, message: "유효하지 않은 관측소 ID입니다." });
    }

    const existing = await dbService.getStationById(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: "삭제할 관측소를 찾을 수 없습니다." });
    }

    await dbService.deleteStation(id);
    logActivity(req.user, "관측소삭제", existing.name || `지점 #${id}`, `관측시설 정보 삭제 처리 (코드: ${existing.code || "-"})`, req.ip);
    res.json({ success: true, message: "관측시설이 삭제되었습니다." });
  } catch (err) {
    console.error("Delete station error:", err);
    res.status(500).json({ success: false, message: "관측소 삭제 실패: " + err.message });
  }
});

// 5-2. Stations: Batch Update Stations (Admin Only Excel Import & Sync)
router.post("/stations/batch", verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "관측시설 데이터 일괄 갱신은 최고 관리자(admin)만 가능합니다." });
    }
    const { stations } = req.body;
    if (!Array.isArray(stations) || stations.length === 0) {
      return res.status(400).json({ success: false, message: "일괄 갱신할 지점 데이터가 비어있습니다." });
    }

    const validStations = stations.filter(st => parseInt(st.id, 10) > 0);
    let updatedCount = 0;

    // Process in parallel chunks of 20 for fast & reliable Supabase + SQLite sync
    const chunkSize = 20;
    for (let i = 0; i < validStations.length; i += chunkSize) {
      const chunk = validStations.slice(i, i + chunkSize);
      await Promise.all(chunk.map(async (st) => {
        const id = parseInt(st.id, 10);

        let maint = typeof st.maintenance === "object" && st.maintenance !== null ? { ...st.maintenance } : {};
        maint.mountType = st.mountType || "-";
        maint.shelterType = st.shelterType || "-";
        maint.ewsvWireless = !!st.ewsvWireless;
        if (st.installDirection !== undefined) maint.installDirection = st.installDirection || "";
        if (st.drainage !== undefined) maint.drainage = !!st.drainage;
        if (st.tide !== undefined) maint.tide = !!st.tide;
        if (st.calibrationCertNo !== undefined || st.calibCertNo !== undefined) {
          maint.calibrationCertNo = st.calibrationCertNo || st.calibCertNo || "";
        }

        if (st.rvBox) {
          maint.rvBox = st.rvBox;
        } else if (st.rvBoxStatus || st.rvBoxInstalled !== undefined) {
          maint.rvBox = {
            isTarget: st.rvBoxStatus !== "미운영/대상외" && st.rvBoxStatus !== "대상외",
            installed: st.rvBoxInstalled === true ? true : (st.rvBoxInstalled === false ? false : null),
            status: st.rvBoxStatus || (st.rvBoxInstalled === true ? "설치완료" : (st.rvBoxInstalled === false ? "미설치" : "미운영/대상외")),
            logger: (st.rvBoxAgents || []).find(a => a.endsWith('_L') || a.includes('양수장')) ? { agentName: (st.rvBoxAgents || []).find(a => a.endsWith('_L') || a.includes('양수장')), installed: st.rvBoxInstalled === true } : null,
            sender: (st.rvBoxAgents || []).find(a => a.endsWith('_S')) ? { agentName: (st.rvBoxAgents || []).find(a => a.endsWith('_S')), installed: st.rvBoxInstalled === true } : null,
            agents: st.rvBoxAgents || []
          };
        }
        if (st.rvBoxInstalled !== undefined) maint.rvBoxInstalled = st.rvBoxInstalled;
        if (st.rvBoxAgents) maint.rvBoxAgents = st.rvBoxAgents;

        const updateFields = {
          seq: st.seq || id,
          region: st.region || "",
          river: st.river || "",
          name: st.name || "",
          code: st.code || "",
          address: st.address || "",
          install_year: st.installYear || "",
          obs_start_year: st.obsStartYear || "",
          is_operating: st.isOperating2026 ? 1 : 0,
          gauge_type: st.gaugeType || "",
          is_dual: st.isDualGauge ? 1 : 0,
          advm_count: st.advmCount || "",
          ewsv_count: st.ewsvCount || "",
          ewsv_wireless: st.ewsvWireless ? 1 : 0,
          calib_2026: st.calib2026 ? 1 : 0,
          calib_count: st.calibCount2026 || "",
          calib_status: st.calibrationStatus || st.calibStatus || "pending",
          calib_date: st.calibrationDate || st.calibDate || "",
          solar_install: st.solarInstall ? 1 : 0,
          flood_alert: st.floodAlert ? 1 : 0,
          drought_alert: st.droughtAlert ? 1 : 0,
          pollution_total: st.pollutionTotal ? 1 : 0,
          water_level_type: st.waterLevelType || "",
          ref_water_level: st.refWaterLevel || "",
          mount_type: st.mountType || "-",
          shelter_type: st.shelterType || "-",
          rv_box_installed: st.rvBoxInstalled === true ? 1 : (st.rvBoxInstalled === false ? 0 : null),
          rv_box_agents: JSON.stringify(st.rvBoxAgents || []),
          memo: st.memo || "",
          lat: st.coords?.lat || null,
          lon: st.coords?.lon || null,
          lat_dms: st.coords?.latDMS || "",
          lon_dms: st.coords?.lonDMS || "",
          maintenance_json: JSON.stringify(maint)
        };

        await dbService.upsertStation(id, updateFields);
        updatedCount++;
      }));
    }

    logActivity(req.user, "엑셀일괄갱신", `${updatedCount}개소 일괄반영`, `관리자 엑셀 수동 편집 파일 일괄 데이터베이스 밀어넣기 처리`, req.ip);
    res.json({ success: true, count: updatedCount, message: `${updatedCount}개 지점의 데이터가 일괄 갱신되었습니다.` });
  } catch (err) {
    console.error("Batch update stations error:", err);
    res.status(500).json({ success: false, message: "지점 일괄 갱신 실패: " + err.message });
  }
});

// 5-3. Stations: Factory Reset to Initial 223 Stations (Admin Only with Password Check)
router.post("/stations/reset", verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "데이터 원본 초기화는 최고 관리자(admin)만 실행할 수 있습니다." });
    }

    const { password } = req.body;
    if (!password) {
      return res.status(400).json({ success: false, message: "관리자 비밀번호를 입력해주세요." });
    }

    // Verify admin account password
    const adminUser = await dbService.getUserByUsername(req.user.username);
    if (!adminUser) {
      return res.status(404).json({ success: false, message: "관리자 계정 정보를 찾을 수 없습니다." });
    }

    const isMatch = bcrypt.compareSync(password, adminUser.password_hash);
    if (!isMatch) {
      logActivity(req.user, "초기화실패", "전체지점", "관리자 비밀번호 불일치로 원본 초기화 거부됨", req.ip);
      return res.status(401).json({ success: false, message: "관리자 비밀번호가 일치하지 않습니다. 비밀번호를 다시 확인해주세요." });
    }

    const initialStations = await dbService.resetStationsToInitial();
    logActivity(req.user, "데이터초기화", "전체 223개소", "관리자 비밀번호 인증 후 시스템 전체를 초기 223개소 원본 데이터셋으로 롤백", req.ip);

    res.json({ success: true, count: initialStations.length, message: "초기 223개소 원본 데이터로 성공적으로 초기화되었습니다." });
  } catch (err) {
    console.error("Reset stations error:", err);
    res.status(500).json({ success: false, message: "데이터 초기화 실패: " + err.message });
  }
});

// 6. Maintenance: Toggle Task Completion (Audit Logged)
router.post("/stations/:id/maintenance/toggle", verifyToken, async (req, res) => {
  try {
    const stationId = parseInt(req.params.id, 10);
    const { taskKey, isDone, note, taskLabel } = req.body;

    const row = await dbService.getStationById(stationId);
    if (!row) return res.status(404).json({ success: false, message: "지점을 찾을 수 없습니다." });

    let maint = {};
    try { maint = JSON.parse(row.maintenance_json || "{}"); } catch(e) {}
    if (!maint.completedTasks) maint.completedTasks = {};

    const today = new Date().toISOString().slice(0, 10);
    const actor = `${req.user.name} (${req.user.position || "팀원"})`;

    if (isDone) {
      maint.completedTasks[taskKey] = {
        completed: true,
        completedDate: today,
        user: actor,
        note: note || ""
      };
    } else {
      delete maint.completedTasks[taskKey];
    }

    await dbService.updateStation(stationId, { maintenance_json: JSON.stringify(maint) });

    const actionText = isDone ? "조치완료 체크" : "조치대기 전환";
    const noteSuffix = note ? ` [비고: ${note}]` : "";
    logActivity(
      req.user,
      "유지관리체크",
      row.name,
      `[${taskLabel || taskKey}] ${actionText}${noteSuffix}`,
      req.ip
    );

    res.json({ success: true, maintenance: maint });
  } catch (err) {
    console.error("Maintenance toggle error:", err);
    res.status(500).json({ success: false, message: "유지관리 상태 갱신 실패" });
  }
});

// 6-2. Maintenance: Full Save / Edit Tasks (User Direct Input & Modification)
router.post("/stations/:id/maintenance/save", verifyToken, async (req, res) => {
  try {
    const stationId = parseInt(req.params.id, 10);
    const { maintenance } = req.body;

    const row = await dbService.getStationById(stationId);
    if (!row) return res.status(404).json({ success: false, message: "지점을 찾을 수 없습니다." });

    if (!maintenance || typeof maintenance !== "object") {
      return res.status(400).json({ success: false, message: "유효한 유지관리 데이터가 아닙니다." });
    }

    let existingMaint = {};
    try { existingMaint = JSON.parse(row.maintenance_json || "{}"); } catch(e) {}
    const mergedMaint = { ...existingMaint, ...maintenance, hasMaintData: true };

    await dbService.updateStation(stationId, { maintenance_json: JSON.stringify(mergedMaint) });

    logActivity(
      req.user,
      "유지관리수정",
      row.name,
      `유지관리 과업 항목 및 조치 현황 직접 수정/입력`,
      req.ip
    );

    res.json({ success: true, maintenance: mergedMaint });
  } catch (err) {
    console.error("Maintenance save error:", err);
    res.status(500).json({ success: false, message: "유지관리 과업 저장 실패: " + err.message });
  }
});

// 7. Schedules: Get All Schedules (Team Calendar)
router.get("/schedules", verifyToken, async (req, res) => {
  try {
    const rows = await dbService.getAllSchedules();
    res.json({ success: true, schedules: rows });
  } catch (err) {
    console.error("Get schedules error:", err);
    res.status(500).json({ success: false, message: "일정 조회 실패" });
  }
});

// 8. Schedules: Create New Schedule
router.post("/schedules", verifyToken, async (req, res) => {
  try {
    const title = req.body.title;
    const schedule_type = req.body.schedule_type || req.body.scheduleType;
    const start_date = req.body.start_date || req.body.startDate;
    const end_date = req.body.end_date || req.body.endDate || start_date;
    const station_id = req.body.station_id || req.body.stationId || "";
    const station_name = req.body.station_name || req.body.stationName || "";
    const assignee = req.body.assignee;
    const attendees = req.body.attendees || "";
    const status = req.body.status || "scheduled";
    const description = req.body.description || "";

    if (!title || !schedule_type || !start_date || !assignee) {
      return res.status(400).json({ success: false, message: "필수 항목(제목, 구분, 시작일, 담당자)을 모두 입력해주세요." });
    }

    const createdBy = `${req.user.name} (${req.user.username})`;
    const scheduleData = {
      title,
      station_id: station_id ? String(station_id) : "",
      station_name: station_name || "",
      schedule_type,
      start_date,
      end_date: end_date || start_date,
      assignee,
      attendees: attendees || "",
      status: status || "scheduled",
      description: description || "",
      created_by: createdBy
    };

    const newSchedule = await dbService.createSchedule(scheduleData);
    logActivity(req.user, "일정등록", title, `[${schedule_type}] ${start_date} ~ ${end_date || start_date} (등록자: ${req.user.name}, 담당: ${assignee})`, req.ip);

    res.json({ success: true, schedule: newSchedule, message: "일정이 등록되었습니다." });
  } catch (err) {
    console.error("Create schedule error:", err);
    res.status(500).json({ success: false, message: "일정 등록 실패" });
  }
});

// 9. Schedules: Update Schedule (With Permission Check)
router.put("/schedules/:id", verifyToken, async (req, res) => {
  try {
    const id = req.params.id;
    const schedules = await dbService.getAllSchedules();
    const existing = schedules.find(s => String(s.id) === String(id));

    if (!existing) {
      return res.status(404).json({ success: false, message: "수정할 일정을 찾을 수 없습니다." });
    }

    const isAdmin = req.user.role === "admin" || req.user.role === "manager";
    const isCreator = existing.created_by && existing.created_by.includes(req.user.username);
    const isAssignee = existing.assignee === req.user.name;
    const isAttendee = existing.attendees && existing.attendees.split(",").map(a => a.trim()).includes(req.user.name);

    if (!isAdmin && !isCreator && !isAssignee && !isAttendee) {
      return res.status(403).json({ success: false, message: "해당 일정을 수정할 권한이 없습니다. (등록자, 담당자, 동행자 또는 관리자만 수정 가능)" });
    }

    const title = req.body.title || existing.title;
    const schedule_type = req.body.schedule_type || req.body.scheduleType || existing.schedule_type;
    const start_date = req.body.start_date || req.body.startDate || existing.start_date;
    const end_date = req.body.end_date || req.body.endDate || start_date || existing.end_date;
    const station_id = req.body.station_id !== undefined ? String(req.body.station_id) : (req.body.stationId !== undefined ? String(req.body.stationId) : existing.station_id);
    const station_name = req.body.station_name !== undefined ? req.body.station_name : (req.body.stationName !== undefined ? req.body.stationName : existing.station_name);
    const assignee = req.body.assignee || existing.assignee;
    const attendees = req.body.attendees !== undefined ? req.body.attendees : existing.attendees;
    const status = req.body.status || existing.status;
    const description = req.body.description !== undefined ? req.body.description : existing.description;

    const updateData = {
      title,
      station_id,
      station_name,
      schedule_type,
      start_date,
      end_date,
      assignee,
      attendees,
      status,
      description
    };

    const updated = await dbService.updateSchedule(id, updateData);
    logActivity(req.user, "일정수정", updateData.title, `[${updateData.schedule_type}] 일정 내용 수정 처리`, req.ip);

    res.json({ success: true, schedule: updated, message: "일정이 수정되었습니다." });
  } catch (err) {
    console.error("Update schedule error:", err);
    res.status(500).json({ success: false, message: "일정 수정 실패" });
  }
});

// 10. Schedules: Delete Schedule (With Permission Check)
router.delete("/schedules/:id", verifyToken, async (req, res) => {
  try {
    const id = req.params.id;
    const schedules = await dbService.getAllSchedules();
    const existing = schedules.find(s => String(s.id) === String(id));

    if (!existing) {
      return res.status(404).json({ success: false, message: "삭제할 일정을 찾을 수 없습니다." });
    }

    const isAdmin = req.user.role === "admin" || req.user.role === "manager";
    const isCreator = existing.created_by && existing.created_by.includes(req.user.username);
    const isAssignee = existing.assignee === req.user.name;

    if (!isAdmin && !isCreator && !isAssignee) {
      return res.status(403).json({ success: false, message: "해당 일정을 삭제할 권한이 없습니다. (등록자, 담당자 또는 관리자만 삭제 가능)" });
    }

    await dbService.deleteSchedule(id);
    logActivity(req.user, "일정삭제", existing.title, `[${existing.schedule_type}] 일정 삭제 처리`, req.ip);

    res.json({ success: true, message: "일정이 삭제되었습니다." });
  } catch (err) {
    console.error("Delete schedule error:", err);
    res.status(500).json({ success: false, message: "일정 삭제 실패" });
  }
});

// ========================================================
// 11. Maintenance History: Facility Action History Management
// ========================================================
router.get("/maintenance-history", verifyToken, async (req, res) => {
  try {
    const { stationId, actionType, category, actorType, resultStatus, startDate, endDate, keyword, limit } = req.query;
    const rows = await dbService.getAllMaintenanceHistory({
      stationId, actionType, category, actorType, resultStatus, startDate, endDate, keyword, limit: limit ? parseInt(limit, 10) : 500
    });
    res.json({ success: true, count: rows.length, data: rows });
  } catch (err) {
    console.error("Get maintenance history error:", err);
    res.status(500).json({ success: false, message: "유지관리 이력 조회 실패: " + err.message });
  }
});

router.get("/stations/:id/maintenance-history", verifyToken, async (req, res) => {
  try {
    const stationId = parseInt(req.params.id, 10);
    const rows = await dbService.getMaintenanceHistoryByStation(stationId);
    res.json({ success: true, count: rows.length, data: rows });
  } catch (err) {
    console.error("Get station maintenance history error:", err);
    res.status(500).json({ success: false, message: "관측소 유지관리 이력 조회 실패: " + err.message });
  }
});

router.post("/maintenance-history", verifyToken, async (req, res) => {
  try {
    const { station_id, station_name, issue_date, action_date, action_type, category, cause_category, target_equipment, action_method, description, actor_type, worker_name, result_status, cost, memo } = req.body;
    if (!station_id || !action_date || !description) {
      return res.status(400).json({ success: false, message: "필수 항목(관측시설, 조치일자, 작업내용)을 입력해주세요." });
    }

    const createdBy = `${req.user.name} (${req.user.username})`;
    const record = await dbService.createMaintenanceHistory({
      station_id, station_name, issue_date, action_date, action_type, category, cause_category, target_equipment, action_method, description, actor_type, worker_name, result_status, cost, memo, created_by: createdBy
    });

    logActivity(req.user, "유지관리이력등록", station_name, `[${action_type || "유지관리"}] ${description} (작업자: ${worker_name || actor_type || "미지정"})`, req.ip);

    res.json({ success: true, data: record, message: "유지관리 조치 이력이 등록되었습니다." });
  } catch (err) {
    console.error("Create maintenance history error:", err);
    res.status(500).json({ success: false, message: "유지관리 이력 등록 실패: " + err.message });
  }
});

router.put("/maintenance-history/:id", verifyToken, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { station_id, station_name, issue_date, action_date, action_type, category, cause_category, target_equipment, action_method, description, actor_type, worker_name, result_status, cost, memo } = req.body;

    const record = await dbService.updateMaintenanceHistory(id, {
      station_id, station_name, issue_date, action_date, action_type, category, cause_category, target_equipment, action_method, description, actor_type, worker_name, result_status, cost, memo
    });

    logActivity(req.user, "유지관리이력수정", station_name, `[${action_type || "유지관리"}] 이력 수정 (${action_date})`, req.ip);

    res.json({ success: true, data: record, message: "유지관리 조치 이력이 수정되었습니다." });
  } catch (err) {
    console.error("Update maintenance history error:", err);
    res.status(500).json({ success: false, message: "유지관리 이력 수정 실패: " + err.message });
  }
});

router.delete("/maintenance-history/:id", verifyToken, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    await dbService.deleteMaintenanceHistory(id);
    logActivity(req.user, "유지관리이력삭제", `이력 #${id}`, `유지관리 조치 이력 삭제 처리`, req.ip);
    res.json({ success: true, message: "유지관리 조치 이력이 삭제되었습니다." });
  } catch (err) {
    console.error("Delete maintenance history error:", err);
    res.status(500).json({ success: false, message: "유지관리 이력 삭제 실패: " + err.message });
  }
});

router.post("/maintenance-history/batch", verifyToken, async (req, res) => {
  try {
    const { records } = req.body;
    if (!Array.isArray(records) || records.length === 0) {
      return res.status(400).json({ success: false, message: "가져올 이력 데이터 목록이 비어있습니다." });
    }
    const result = await dbService.batchCreateMaintenanceHistory(records);
    logActivity(req.user, "유지관리이력일괄등록", `${result.count}건`, `유지관리 이력 엑셀 반영 (신규 ${result.inserted}건, 수정 ${result.updated}건, 중복제외 ${result.skipped}건)`, req.ip);
    res.json({
      success: true,
      ...result,
      message: `유지관리 이력 반영 완료: 신규 ${result.inserted}건, 수정 ${result.updated}건${result.skipped > 0 ? `, 중복제외 ${result.skipped}건` : ""}`
    });
  } catch (err) {
    console.error("Batch maintenance history error:", err);
    res.status(500).json({ success: false, message: "유지관리 이력 일괄 등록 실패: " + err.message });
  }
});

router.post("/monitoring-logs/batch", verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "모니터링 오류·조치 이력 엑셀 일괄 반영은 최고 관리자(admin)만 가능합니다." });
    }
    const { records } = req.body;
    if (!Array.isArray(records) || records.length === 0) {
      return res.status(400).json({ success: false, message: "반영할 모니터링 오류·조치 이력 데이터가 비어있습니다." });
    }
    const result = await dbService.batchUpsertMonitoringErrorLogs(records, `${req.user.name} (엑셀반영)`);
    logActivity(req.user, "모니터링이력일괄반영", `${result.count}건`, `모니터링 오류관리대장 엑셀 반영 (신규 ${result.inserted}건, 수정 ${result.updated}건, 중복제외 ${result.skipped}건)`, req.ip);
    res.json({
      success: true,
      ...result,
      message: `모니터링 오류관리대장 반영 완료: 신규 ${result.inserted}건, 수정 ${result.updated}건${result.skipped > 0 ? `, 중복제외 ${result.skipped}건` : ""}`
    });
  } catch (err) {
    console.error("Batch monitoring error logs error:", err);
    res.status(500).json({ success: false, message: "모니터링 오류관리대장 일괄 반영 실패: " + err.message });
  }
});

// 11.4 Annual Maintenance Year Plans (Multi-Year Generic Task Definitions & Carryover)
router.get("/maintenance-years", verifyToken, async (req, res) => {
  try {
    const years = await dbService.getMaintenanceYears();
    res.json({ success: true, data: years });
  } catch (err) {
    console.error("Get maintenance years error:", err);
    res.status(500).json({ success: false, message: "연도별 유지관리 과업 목록 조회 실패: " + err.message });
  }
});

router.post("/maintenance-years", verifyToken, async (req, res) => {
  try {
    const result = await dbService.createMaintenanceYear(req.body || {});
    logActivity(
      req.user,
      "연도별과업생성",
      `${result.yearConfig.year}년 과업계획`,
      `방식: ${req.body.mode || "carryover"} (이월 지점: ${result.carriedStationsCount}개소, 이월 과업: ${result.carriedTasksCount}건)`,
      req.ip
    );
    res.json({
      success: true,
      ...result,
      message: `${result.yearConfig.year}년 유지관리 과업 계획이 생성되었습니다.${result.carriedTasksCount > 0 ? ` (미완료 ${result.carriedTasksCount}건 / ${result.carriedStationsCount}개소 자동 이월)` : ""}`
    });
  } catch (err) {
    console.error("Create maintenance year error:", err);
    res.status(400).json({ success: false, message: err.message });
  }
});

router.put("/maintenance-years/:year", verifyToken, async (req, res) => {
  try {
    const updated = await dbService.saveMaintenanceYear(req.params.year, req.body || {});
    logActivity(req.user, "연도별과업항목수정", `${updated.year}년 과업계획`, `과업 항목 ${updated.taskDefinitions.length}종 저장 (${updated.contractor})`, req.ip);
    res.json({ success: true, data: updated, message: `${updated.year}년 과업 항목(${updated.taskDefinitions.length}종)이 저장되었습니다.` });
  } catch (err) {
    console.error("Update maintenance year error:", err);
    res.status(400).json({ success: false, message: err.message });
  }
});

router.delete("/maintenance-years/:year", verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "연도별 과업 계획 삭제는 최고 관리자(admin)만 가능합니다." });
    }
    const result = await dbService.deleteMaintenanceYear(req.params.year);
    logActivity(req.user, "연도별과업삭제", `${result.deleted}년 과업계획`, `연도별 과업 구성 삭제`, req.ip);
    res.json({ success: true, ...result, message: `${result.deleted}년 과업 계획이 삭제되었습니다.` });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// ========================================================
// 11.5 Monitoring Error Response Ledger (오류관리대장 & Rule_Codebook)
// ========================================================
router.get("/monitoring-logs/metadata", verifyToken, async (req, res) => {
  try {
    const meta = await dbService.getMonitoringMetadata();
    res.json({ success: true, ...meta });
  } catch (err) {
    console.error("Get monitoring metadata error:", err);
    res.status(500).json({ success: false, message: "모니터링 코드북/배정기준 조회 실패: " + err.message });
  }
});

router.put("/monitoring-logs/station-assignment", verifyToken, async (req, res) => {
  try {
    const updated = await dbService.upsertStationAssignment(req.body || {});
    logActivity(
      req.user,
      "지점담당자변경",
      updated.station_name,
      `관측소 기본 담당 변경: ${updated.region || ""} ${updated.assigned_team}팀 ${updated.assigned_manager}`,
      req.ip
    );
    res.json({ success: true, data: updated, message: "지점 기본 담당자 정보가 저장되었습니다." });
  } catch (err) {
    console.error("Update station assignment error:", err);
    res.status(500).json({ success: false, message: "지점 담당자 저장 실패: " + err.message });
  }
});

router.put("/monitoring-logs/station-assignments/bulk", verifyToken, async (req, res) => {
  try {
    const records = req.body.records || req.body.assignments || [];
    const result = await dbService.bulkUpsertStationAssignments(records);
    logActivity(
      req.user,
      "지점담당자일괄변경",
      `엑셀일괄업로드(${result.count}개소)`,
      `엑셀 파일로 지점별 담당팀·담당자 ${result.count}개소 일괄 업데이트`,
      req.ip
    );
    res.json({ success: true, count: result.count, message: `${result.count}개 관측소의 지점 담당자 정보가 일괄 반영되었습니다.` });
  } catch (err) {
    console.error("Bulk update station assignments error:", err);
    res.status(500).json({ success: false, message: "지점 담당자 일괄 반영 실패: " + err.message });
  }
});

router.get("/monitoring-logs", verifyToken, async (req, res) => {
  try {
    const result = await dbService.getMonitoringErrorLogs(req.query || {});
    res.json({ success: true, ...result });
  } catch (err) {
    console.error("Get monitoring error logs error:", err);
    res.status(500).json({ success: false, message: "오류관리대장 조회 실패: " + err.message });
  }
});

router.get("/monitoring-logs/station", verifyToken, async (req, res) => {
  try {
    const { stationId, stationCode, stationName } = req.query;
    const result = await dbService.getStationMonitoringErrorLogs(stationId, stationCode, stationName);
    res.json({ success: true, ...result });
  } catch (err) {
    console.error("Get station monitoring error logs error:", err);
    res.status(500).json({ success: false, message: "지점별 오류관리대장 조회 실패: " + err.message });
  }
});

// 11.6 Unified Station History Timeline (모니터링 조치 + 장비 유지관리·교체 + 수리 이력 통합 조회)
router.get("/monitoring-logs/unified", verifyToken, async (req, res) => {
  try {
    const { stationId, stationCode, stationName, region, sourceType, keyword, limit = 1500 } = req.query;

    // 1. Monitoring Error & Action Logs
    const monRes = await dbService.getMonitoringErrorLogs({
      stationId: stationId || "all",
      stationCode: stationCode || "all",
      region: region || "all",
      keyword: "",
      limit: 2000
    });
    let monRows = monRes.data || [];
    if (stationName && (!stationId || stationId === "all") && (!stationCode || stationCode === "all")) {
      monRows = monRows.filter(r => r.station_name && (r.station_name === stationName || r.station_name.includes(stationName)));
    }

    // 2. Equipment Field Works & Actions (유지관리·교체 이력)
    const eqActions = await equipmentService.getActions({
      stationId: stationId || stationName || "all",
      region: region || "all",
      search: "",
      limit: 2000
    });
    let eqFiltered = eqActions || [];
    if (stationCode && stationCode !== "all") {
      eqFiltered = eqFiltered.filter(a => String(a.station_code || "") === String(stationCode) || (stationId && String(a.station_id) === String(stationId)));
    }

    // 3. Legacy Maintenance History table (if any records exist)
    const maintRows = await dbService.getAllMaintenanceHistory({
      stationId: stationId || "all",
      limit: 1000
    });
    let maintFiltered = maintRows || [];
    if (stationName && (!stationId || stationId === "all")) {
      maintFiltered = maintFiltered.filter(m => m.station_name && m.station_name.includes(stationName));
    }

    // Build unified items list
    const unified = [];

    for (const m of monRows) {
      unified.push({
        uid: `MON-${m.id}`,
        source: "MONITORING",
        sourceLabel: "🛰️ 모니터링 조치·오류",
        id: m.id,
        date: m.first_occur_date || m.check_date || "",
        subDate: m.end_date ? `종료: ${m.end_date}` : `확인: ${m.check_date || "-"}`,
        station_id: m.station_id,
        station_code: m.station_code || "",
        station_name: m.station_name || "",
        region: m.region || "",
        install_method: m.install_method || "",
        assigned_team: m.assigned_team || "",
        assigned_manager: m.assigned_manager || "",
        code: m.error_code || "",
        title: m.error_name || "",
        cause_or_part: m.cause_basis && m.cause_basis !== "-" ? m.cause_basis : (m.phenomenon || "-"),
        action_summary: m.action_request || "-",
        actor_category: m.action_actor_category || "유지관리 용역사",
        worker: m.actual_worker || "",
        discoverer: m.discoverer || "",
        status: m.error_status || "조치요청",
        is_unresolved: Boolean(m.is_unresolved),
        duration_days: m.duration_days,
        priority: m.priority || "보통",
        detail: m.memo || "",
        raw: m
      });
    }

    for (const a of eqFiltered) {
      let partDesc = "-";
      if (a.before_sn && a.after_sn) {
        partDesc = `교체: ${a.before_model || ""} (${a.before_sn}) ➔ ${a.after_model || ""} (${a.after_sn})`;
      } else if (a.after_sn) {
        partDesc = `신규설치: ${a.after_model || ""} (${a.after_sn})`;
      } else if (a.before_sn) {
        partDesc = `회수/철거: ${a.before_model || ""} (${a.before_sn})`;
      } else if (a.part_name) {
        partDesc = `${a.part_name} (${a.part_qty || 1}EA)${a.param_change ? ` · ${a.param_change}` : ""}`;
      } else if (a.param_change) {
        partDesc = `파라미터: ${a.param_change}`;
      }

      unified.push({
        uid: `EQ-${a.id}`,
        source: "MAINTENANCE",
        sourceLabel: "🛠️ 현장 유지관리·교체",
        id: a.id,
        work_id: a.work_id,
        work_no: a.work_no || "",
        date: a.work_date || "",
        subDate: a.work_type || "현장점검",
        station_id: a.station_id,
        station_code: a.station_code || "",
        station_name: a.station_name || "",
        region: a.region || "",
        install_method: "",
        assigned_team: "",
        assigned_manager: "",
        code: a.action_code || "NORMAL_CHECK",
        title: a.action_name || "현장 점검·정비",
        cause_or_part: partDesc,
        action_summary: `[${a.work_type || "점검"}] ${a.action_category || "현장정비"}`,
        actor_category: "현장정비(장비·부품)",
        worker: a.workers || "",
        discoverer: "",
        status: "완료",
        is_unresolved: false,
        duration_days: null,
        priority: "보통",
        detail: a.detail_text || a.summary || "",
        raw: a
      });
    }

    for (const h of maintFiltered) {
      unified.push({
        uid: `HIST-${h.id}`,
        source: "MAINTENANCE",
        sourceLabel: "🛠️ 현장 유지관리·교체",
        id: h.id,
        date: h.action_date || h.issue_date || "",
        subDate: h.action_type || "유지관리",
        station_id: h.station_id,
        station_code: "",
        station_name: h.station_name || "",
        region: "",
        install_method: "",
        assigned_team: "",
        assigned_manager: "",
        code: h.category || "유지관리",
        title: h.action_method || h.action_type || "유지관리 조치",
        cause_or_part: h.target_equipment ? `${h.target_equipment} (${h.cause_category || "-"})` : (h.cause_category || "-"),
        action_summary: h.action_method || h.action_type || "-",
        actor_category: h.actor_type || "기술원(자체)",
        worker: h.worker_name || "",
        discoverer: "",
        status: h.result_status || "완료",
        is_unresolved: h.result_status !== "완료",
        duration_days: null,
        priority: "보통",
        detail: `${h.description || ""}${h.memo ? ` (${h.memo})` : ""}`,
        raw: h
      });
    }

    // Filter by sourceType if specified ("all" | "MONITORING" | "MAINTENANCE")
    let resultList = unified;
    if (sourceType && sourceType !== "all" && sourceType !== "ALL") {
      resultList = resultList.filter(item => item.source === sourceType);
    }

    // Filter by keyword if specified
    if (keyword && String(keyword).trim()) {
      const kw = String(keyword).trim().toLowerCase();
      resultList = resultList.filter(item =>
        (item.station_name || "").toLowerCase().includes(kw) ||
        (item.station_code || "").toLowerCase().includes(kw) ||
        (item.code || "").toLowerCase().includes(kw) ||
        (item.title || "").toLowerCase().includes(kw) ||
        (item.cause_or_part || "").toLowerCase().includes(kw) ||
        (item.action_summary || "").toLowerCase().includes(kw) ||
        (item.worker || "").toLowerCase().includes(kw) ||
        (item.assigned_manager || "").toLowerCase().includes(kw) ||
        (item.detail || "").toLowerCase().includes(kw)
      );
    }

    // Sort chronologically descending
    resultList.sort((a, b) => {
      const da = a.date || "0000-00-00";
      const db = b.date || "0000-00-00";
      if (da !== db) return db.localeCompare(da);
      return String(b.uid).localeCompare(String(a.uid));
    });

    const monCount = unified.filter(i => i.source === "MONITORING").length;
    const maintCount = unified.filter(i => i.source === "MAINTENANCE").length;
    const unresolvedCount = unified.filter(i => i.source === "MONITORING" && i.is_unresolved).length;

    res.json({
      success: true,
      counts: {
        total: unified.length,
        monitoring: monCount,
        maintenance: maintCount,
        unresolved: unresolvedCount,
        filtered: resultList.length
      },
      rows: resultList.slice(0, parseInt(limit, 10) || 1500)
    });
  } catch (err) {
    console.error("Get unified history error:", err);
    res.status(500).json({ success: false, message: "통합 이력 조회 실패: " + err.message });
  }
});

router.post("/monitoring-logs", verifyToken, async (req, res) => {
  try {
    const payload = {
      ...req.body,
      discoverer: req.body.discoverer || req.user.name || "미기록",
      created_by: `${req.user.name} (${req.user.username})`
    };
    if (!payload.station_name && !payload.station_code) {
      return res.status(400).json({ success: false, message: "대상 관측시설을 선택해주세요." });
    }
    const created = await dbService.createMonitoringErrorLog(payload);
    logActivity(
      req.user,
      "모니터링오류등록",
      payload.station_name,
      `[${created.error_code}] ${created.error_name} | 상태:${created.error_status} | 배정:${created.action_request} (${created.action_actor_category})`,
      req.ip
    );
    res.json({ success: true, data: created, message: "오류관리대장에 이력이 등록되었습니다." });
  } catch (err) {
    console.error("Create monitoring error log error:", err);
    res.status(500).json({ success: false, message: "오류관리대장 등록 실패: " + err.message });
  }
});

router.put("/monitoring-logs/:id", verifyToken, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const updated = await dbService.updateMonitoringErrorLog(id, req.body);
    logActivity(
      req.user,
      "모니터링오류갱신",
      updated.station_name,
      `[${updated.error_code}] 상태:${updated.error_status} | 배정:${updated.action_request} | 비고:${updated.memo || "-"}`,
      req.ip
    );
    res.json({ success: true, data: updated, message: "오류관리대장 이력이 갱신되었습니다." });
  } catch (err) {
    console.error("Update monitoring error log error:", err);
    res.status(500).json({ success: false, message: "오류관리대장 갱신 실패: " + err.message });
  }
});

router.delete("/monitoring-logs/:id", verifyToken, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    await dbService.deleteMonitoringErrorLog(id);
    logActivity(req.user, "모니터링오류삭제", `오류이력 #${id}`, "오류관리대장 이력 삭제 처리", req.ip);
    res.json({ success: true, message: "오류관리대장 이력이 삭제되었습니다." });
  } catch (err) {
    console.error("Delete monitoring error log error:", err);
    res.status(500).json({ success: false, message: "오류관리대장 삭제 실패: " + err.message });
  }
});

// 12. Live Monitor: Summary KPI & Issues
router.get("/monitor/summary", (req, res) => {
  try {
    const data = liveMonitor.getData();
    res.json({ success: true, ...data });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 12. Live Monitor: Issues List
router.get("/monitor/issues", (req, res) => {
  try {
    const data = liveMonitor.getData();
    res.json({ success: true, issues: data.issues || [], targetTime: data.targetTime });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 13. Live Monitor: Single Station Diagnostic Issues
router.get("/monitor/station/:code", (req, res) => {
  try {
    const codeOrName = req.params.code;
    const issues = liveMonitor.getIssuesForStation(codeOrName);
    res.json({ success: true, count: issues.length, issues });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 14. Live Monitor: Manual On-Demand Sync
router.post("/monitor/sync", async (req, res) => {
  try {
    const result = await liveMonitor.sync();
    const data = liveMonitor.getData();
    res.json({ success: true, ...result, data });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 14-1. Live Monitor: 24h Time Series for 7 Metrics (KST [now - 20m - 24h] ~ [now - 20m])
router.get("/monitor/timeseries/:code", async (req, res) => {
  try {
    const code = req.params.code;
    const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";
    const mode = req.query.mode === "latest" ? "latest" : "realtime";
    const data = await timeseriesService.get24hTimeSeries(code, { forceRefresh, mode });
    res.json({ success: true, ...data });
  } catch (e) {
    console.error("[API] /monitor/timeseries error:", e);
    res.status(500).json({ success: false, error: e.message });
  }
});

// 14-2. Live Monitor: Raw SFTP Bridge Endpoint (Served by Hangang Bridge server for Mac/Render dev instances)
router.get("/monitor/raw-bridge/:code", async (req, res) => {
  try {
    const code = String(req.params.code || "").trim();
    const types = String(req.query.types || "ADVM,EWSV").split(",").map(s => s.trim().toUpperCase()).filter(Boolean);
    const dts = String(req.query.dts || "").split(",").map(s => s.trim()).filter(s => /^\d{12}$/.test(s)).slice(0, 150);
    const result = await sftpCollector.fetchStationRawLines(code, types, dts);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 15. Notifications: Get Config & Status
router.get("/notifications/config", verifyToken, (req, res) => {
  try {
    const config = notifier.getConfig();
    res.json({ success: true, config });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 16. Notifications: Update Config (Admin Only)
router.put("/notifications/config", verifyToken, (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "관리자만 알림 설정을 변경할 수 있습니다." });
    }
    notifier.updateConfig(req.body);
    logActivity(req.user, "설정변경", "이메일알림설정", "SMTP 및 알림 수신처 설정 갱신", req.ip);
    res.json({ success: true, message: "알림 설정이 저장되었습니다.", config: notifier.getConfig() });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 17. Notifications: Get Notification Logs (Cloud DB + Brevo API Synced)
router.get("/notifications/logs", verifyToken, async (req, res) => {
  try {
    const forceRefresh = req.query.refresh === "true";
    const logs = await notifier.getLogsAsync(forceRefresh);
    res.json({ success: true, count: logs.length, logs });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 18. Notifications: Send Test Email (Admin Only)
router.post("/notifications/test", verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "테스트 메일 발송은 최고 관리자(admin) 계정으로만 실행할 수 있습니다." });
    }
    const { targetEmail, mode } = req.body;
    let result;
    if (mode === "digest" || req.body.digest) {
      const issues = (liveMonitor.cache && liveMonitor.cache.issues) || [];
      result = await notifier.sendTestDigestEmail(targetEmail, issues);
      logActivity(req.user, "알림테스트", "정각통합리포트", `정각 종합 리포트 테스트 발송 (${targetEmail || "기본수신자"})`, req.ip);
    } else {
      result = await notifier.sendTestEmail(targetEmail);
      logActivity(req.user, "알림테스트", "SMTP테스트", `테스트 메일 발송 (${targetEmail || "기본수신자"})`, req.ip);
    }
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 18-1. Notifications: Send Test Digest Email (Admin Only)
router.post("/notifications/test-digest", verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "테스트 메일 발송은 최고 관리자(admin) 계정으로만 실행할 수 있습니다." });
    }
    const { targetEmail } = req.body;
    const issues = (liveMonitor.cache && liveMonitor.cache.issues) || [];
    const result = await notifier.sendTestDigestEmail(targetEmail, issues);
    logActivity(req.user, "알림테스트", "정각통합리포트", `정각 종합 리포트 테스트 발송 (${targetEmail || "기본수신자"})`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 19. Water Level: Real-time Comparison Dataset
router.get("/waterlevel/compare/:code", verifyToken, async (req, res) => {
  try {
    const codeOrId = req.params.code;
    const period = req.query.period || "24h"; // "24h" | "7d"
    const data = await waterLevelService.getComparisonData(codeOrId, period);
    res.json({ success: true, ...data });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 20. Equipment & Asset Management APIs
const equipmentService = require("./equipment");

// 20-0. Overall Equipment Dashboard Stats
router.get("/equipment/dashboard", verifyToken, async (req, res) => {
  try {
    const stats = await equipmentService.getDashboardStats();
    res.json({ success: true, ...stats });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 20-1. Stations Summary with Equipment Counts
router.get("/equipment/stations", verifyToken, async (req, res) => {
  try {
    const stations = await equipmentService.getStationsSummary(req.query);
    res.json({ success: true, count: stations.length, stations });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 20-2. Single Station Detailed Equipment & Timeline
router.get("/equipment/stations/:id", verifyToken, async (req, res) => {
  try {
    const data = await equipmentService.getStationDetails(req.params.id);
    if (!data) return res.status(404).json({ success: false, message: "지점을 찾을 수 없습니다." });
    res.json({ success: true, ...data });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 20-3. All Equipment List & Search
router.get("/equipment/devices", verifyToken, async (req, res) => {
  try {
    const result = await equipmentService.getDevices(req.query);
    res.json({ success: true, ...result });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 20-4. Register New Equipment
router.post("/equipment/devices", verifyToken, async (req, res) => {
  try {
    const result = await equipmentService.createDevice(req.body, req.user);
    logActivity(req.user, "장비등록", result.equipmentId, `신규 장비 등록: ${req.body.model_name || ""}`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 20-4a. Get Single Equipment Detail & Audit History
router.get("/equipment/devices/:id", verifyToken, async (req, res) => {
  try {
    const data = await equipmentService.getDeviceById(req.params.id);
    if (!data) return res.status(404).json({ success: false, message: "장비를 찾을 수 없습니다." });
    res.json({ success: true, ...data });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 20-4a-1. Get Calibration History for Equipment
router.get("/equipment/devices/:id/calibrations", verifyToken, async (req, res) => {
  try {
    const records = await equipmentService.getDeviceCalibrations(req.params.id);
    res.json({ success: true, count: records.length, records });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 20-4a-2. Add New Calibration Record for Equipment
router.post("/equipment/devices/:id/calibrations", verifyToken, async (req, res) => {
  try {
    const result = await equipmentService.addCalibrationRecord(req.params.id, req.body, req.user);
    logActivity(req.user, "검정이력등록", req.params.id, `새 검정 등록 (일자: ${req.body.calib_date || "-"})`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message, message: e.message });
  }
});

// 20-4a-3. Update Calibration Record
router.put("/equipment/calibrations/:historyId", verifyToken, async (req, res) => {
  try {
    const result = await equipmentService.updateCalibrationRecord(req.params.historyId, req.body, req.user);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message, message: e.message });
  }
});

// 20-4a-4. Delete Calibration Record
router.delete("/equipment/calibrations/:historyId", verifyToken, async (req, res) => {
  try {
    const result = await equipmentService.deleteCalibrationRecord(req.params.historyId, req.user);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message, message: e.message });
  }
});

// 20-4b. Update Single Equipment Full Details (Model, S/N, Asset No, Station, Status, Location, Memo)
router.put("/equipment/devices/:id", verifyToken, async (req, res) => {
  try {
    const result = await equipmentService.updateDevice(req.params.id, req.body, req.user);
    const summaryText = (result.changes || []).map(c => `${c.label}:${c.before || "-"}→${c.after || "-"}`).join(", ") || "정보 수정";
    logActivity(req.user, "장비정보수정", req.params.id, `장비 수정 (${summaryText})`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message, message: e.message });
  }
});

// 20-5. Update Equipment Status & Location (& Optional Station)
router.patch("/equipment/devices/:id/status", verifyToken, async (req, res) => {
  try {
    const { status, location, reason, station_id } = req.body;
    const result = await equipmentService.updateDeviceStatus(req.params.id, status, location, reason, req.user, station_id);
    logActivity(req.user, "장비상태변경", req.params.id, `상태 변경: ${result.statusLabel || status} (${result.stationName || "미배정"} / ${location || ""})`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message, message: e.message });
  }
});

// 20-6. Register Field Work with Structured Actions
router.post("/equipment/works", verifyToken, async (req, res) => {
  try {
    const result = await equipmentService.createWork(req.body, req.user);
    logActivity(req.user, "현장조치등록", result.workNo, `현장 조치 등록 (${req.body.summary || ""})`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message, message: e.message });
  }
});

// 20-6a. Get Single Field Work & Actions
router.get("/equipment/works/:id", verifyToken, async (req, res) => {
  try {
    const data = await equipmentService.getWorkById(req.params.id);
    if (!data) return res.status(404).json({ success: false, message: "현장 점검·조치 이력을 찾을 수 없습니다." });
    res.json({ success: true, ...data });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message, message: e.message });
  }
});

// 20-6b. Update Field Work & Actions
router.put("/equipment/works/:id", verifyToken, async (req, res) => {
  try {
    const result = await equipmentService.updateWork(req.params.id, req.body, req.user);
    logActivity(req.user, "현장조치수정", result.workNo || `WRK-${req.params.id}`, `[${result.stationName || "-"}] 현장 조치 이력 수정 (${result.summary || ""})`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message, message: e.message });
  }
});

// 20-6c. Delete Field Work & Actions
router.delete("/equipment/works/:id", verifyToken, async (req, res) => {
  try {
    const result = await equipmentService.deleteWork(req.params.id);
    logActivity(req.user, "현장조치삭제", result.workNo || `WRK-${req.params.id}`, `[${result.stationName || "-"}] 현장 조치 이력 삭제 (${result.summary || ""})`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message, message: e.message });
  }
});

// 20-6d. Delete Single Structured Action
router.delete("/equipment/actions/:id", verifyToken, async (req, res) => {
  try {
    const result = await equipmentService.deleteAction(req.params.id);
    logActivity(req.user, "세부조치삭제", `ACT-${req.params.id}`, `[${result.stationName || "-"}] 세부 조치 항목 삭제 (${result.actionName || ""})`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message, message: e.message });
  }
});

// 20-7. List Active Repairs & Stages
router.get("/equipment/repairs", verifyToken, async (req, res) => {
  try {
    const repairs = await equipmentService.getRepairs(req.query);
    res.json({ success: true, count: repairs.length, repairs });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 20-8. Open a New Repair Case
router.post("/equipment/repairs", verifyToken, async (req, res) => {
  try {
    const result = await equipmentService.createRepair(req.body, req.user);
    logActivity(req.user, "수리접수", result.repairNo, `수리 접수: ${req.body.equipment_name || ""}`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 20-9. Update Repair Stage
router.patch("/equipment/repairs/:id/stage", verifyToken, async (req, res) => {
  try {
    const { stage, memo, completedDate, cost } = req.body;
    const result = await equipmentService.updateRepairStage(req.params.id, stage, memo, completedDate, cost, req.user);
    logActivity(req.user, "수리단계변경", `수리ID:${req.params.id}`, `단계 변경: ${stage}`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 20-10. List Actions Across All Stations
router.get("/equipment/actions", verifyToken, async (req, res) => {
  try {
    const actions = await equipmentService.getActions(req.query);
    res.json({ success: true, count: actions.length, actions });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 20-11. Bulk Upload Validate Preview
router.post("/equipment/bulk-upload/validate", verifyToken, async (req, res) => {
  try {
    const { rows } = req.body;
    const result = await equipmentService.validateBulkUpload(rows);
    res.json({ success: true, ...result });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 20-12. Bulk Upload Apply Validated Changes
router.post("/equipment/bulk-upload/apply", verifyToken, async (req, res) => {
  try {
    const { items, reason } = req.body;
    const result = await equipmentService.applyBulkUpload(items, req.user, reason);
    logActivity(req.user, "일괄수정반영", `반영:${result.appliedCount}건`, `엑셀 일괄 수정 반영: ${reason || ""}`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// =========================================================================
// 21. OCCUPANCY PERMITS (하천·도로 점용현황 관리) API ROUTES
// =========================================================================
const occupancyService = require("./occupancy");

router.get("/occupancy/summary", verifyToken, async (req, res) => {
  try {
    const summary = await occupancyService.getSummary();
    res.json({ success: true, ...summary });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

router.get("/occupancy/permits", verifyToken, async (req, res) => {
  try {
    const permits = await occupancyService.getAllPermits(req.query);
    res.json({ success: true, count: permits.length, permits });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

router.get("/occupancy/station/:code", verifyToken, async (req, res) => {
  try {
    const data = await occupancyService.getStationOccupancy(req.params.code);
    res.json({ success: true, ...data });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

router.get("/occupancy/history", verifyToken, async (req, res) => {
  try {
    const { stationCode, permitType } = req.query;
    const history = await occupancyService.getStationHistory(stationCode, permitType);
    res.json({ success: true, count: history.length, history });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

router.post("/occupancy/permits", verifyToken, async (req, res) => {
  try {
    const result = await occupancyService.createPermit(req.body, req.user);
    logActivity(req.user, "점용허가등록", `${req.body.station_name || req.body.station_code}`, `${req.body.permit_type || "하천점용"} (${req.body.permit_no || "-"}) 신규 등록`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

router.put("/occupancy/permits/:id", verifyToken, async (req, res) => {
  try {
    const result = await occupancyService.updatePermit(req.params.id, req.body, req.user);
    logActivity(req.user, "점용허가수정", `ID:${req.params.id} (${req.body.station_name || ""})`, `${req.body.permit_type || ""} (${req.body.permit_no || "-"}) 정보 수정`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

router.delete("/occupancy/permits/:id", verifyToken, async (req, res) => {
  try {
    const result = await occupancyService.deletePermit(req.params.id);
    logActivity(req.user, "점용허가삭제", `ID:${req.params.id}`, `${result.deleted?.station_name || ""} (${result.deleted?.permit_no || ""}) 삭제`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

router.post("/occupancy/permits/:id/renewal", verifyToken, async (req, res) => {
  try {
    const result = await occupancyService.processRenewal(req.params.id, req.body, req.user);
    logActivity(req.user, "점용연장변경", `ID:${req.params.id}`, `모드:${result.mode}, 상태:${req.body.renewal_status || ""}`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

router.post("/occupancy/permits/:id/archive-temp", verifyToken, async (req, res) => {
  try {
    const result = await occupancyService.archiveTemporaryPermit(req.params.id, req.user);
    logActivity(req.user, "일시점용종료이관", `${result.archived?.station_name || ""}`, `${result.archived?.permit_no || ""} (${result.archived?.period_text || ""}) 과거이력 이관`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

router.post("/occupancy/history", verifyToken, async (req, res) => {
  try {
    const result = await occupancyService.addHistoryItem(req.body, req.user);
    logActivity(req.user, "점용이력추가", `${req.body.station_name || req.body.station_code}`, `${req.body.permit_type || ""} - ${req.body.history_type || ""}`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

router.put("/occupancy/history/:id", verifyToken, async (req, res) => {
  try {
    const result = await occupancyService.updateHistoryItem(req.params.id, req.body, req.user);
    logActivity(req.user, "점용이력수정", `이력ID:${req.params.id}`, `${req.body.permit_type || ""} - ${req.body.history_type || ""}`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

router.delete("/occupancy/history/:id", verifyToken, async (req, res) => {
  try {
    const result = await occupancyService.deleteHistoryItem(req.params.id);
    logActivity(req.user, "점용이력삭제", `이력ID:${req.params.id}`, "과거 점용이력 삭제", req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

router.post("/occupancy/bulk-import", verifyToken, async (req, res) => {
  try {
    const result = await occupancyService.bulkImportFromJson(req.body, req.user);
    logActivity(req.user, "점용엑셀반영", `허가:${result.permitInserted + result.permitUpdated}건, 이력:${result.historyInserted}건`, `방식:${result.mode}`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

router.post("/occupancy/upload/validate", verifyToken, async (req, res) => {
  try {
    const result = await occupancyService.validateRoundTripExcel(req.body);
    res.json({ success: true, ...result });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

router.post("/occupancy/upload/apply", verifyToken, async (req, res) => {
  try {
    const result = await occupancyService.applyRoundTripImport(req.body, req.user);
    logActivity(req.user, "점용엑셀반영", `수정:${result.updatedCount}건, 신규:${result.createdCount}건`, `이력자동백업:${result.historyBackedUpCount}건`, req.ip);
    res.json(result);
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

router.get("/occupancy/export-data", verifyToken, async (req, res) => {
  try {
    const data = await occupancyService.getExportData();
    res.json({ success: true, ...data });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

module.exports = router;
