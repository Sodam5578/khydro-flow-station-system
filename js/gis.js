/**
 * GISManager
 * Leaflet-based map manager for Flow Stations with Clean Basemap & Official 850 Standard Watershed Boundaries
 * Enhanced with Dynamic Station Counts in all Filter Layer options & Real-time Diagnostic Pin Alerts (🚨 Pulse).
 */
class GISManager {
  constructor() {
    this.map = null;
    this.markersLayer = null;
    this.basinsLayer = null;
    this.allMarkers = [];
    this.currentStations = [];
    this.showBasins = true;
    this.filters = {
      region: "all",
      gaugeType: "all",
      installYear: "all",
      monitorStatus: "all", // "all", "normal", "abnormal"
      operatingOnly: false,
      floodOnly: false,
      droughtOnly: false,
      calibOnly: false,
      solarOnly: false,
      dualOnly: false,
      wirelessOnly: false,
      searchKeyword: ""
    };
  }

  init(containerId = "map") {
    if (this.map) return;

    // Center on South Korea with Canvas hardware acceleration
    this.map = L.map(containerId, {
      center: [36.3, 127.8],
      zoom: 7.5,
      zoomControl: true,
      preferCanvas: true
    });

    // 1. Create Dedicated Basins Pane
    this.map.createPane("basinsPane");
    this.map.getPane("basinsPane").style.zIndex = 350;

    // 2. Base Tile Layers with tile caching buffer
    const esriGrayBase = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
      attribution: "Tiles &copy; Esri",
      maxZoom: 16,
      keepBuffer: 6
    });

    const esriGrayLabels = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}", {
      attribution: "",
      maxZoom: 16,
      keepBuffer: 6
    });

    const esriTopo = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}", {
      attribution: "Tiles &copy; Esri",
      maxZoom: 18,
      keepBuffer: 6
    });

    const osmLayer = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors",
      keepBuffer: 6
    });

    const cleanLightGroup = L.layerGroup([esriGrayBase, esriGrayLabels]);
    cleanLightGroup.addTo(this.map);

    const baseMaps = {
      "심플 라이트 (추천)": cleanLightGroup,
      "지형 및 수계 지도": esriTopo,
      "일반 표준지도": osmLayer
    };

    L.control.layers(baseMaps, null, { position: "topleft" }).addTo(this.map);

    // 3. Render Real 850 Standard Watersheds
    this.initBasinsLayer();

    // 4. Create Dedicated Layer Panes for Hierarchy:
    // Green (Normal: 610) -> Yellow (Caution: 630) -> Red (Critical/Warning: 660)
    if (!this.map.getPane("normalStationPane")) {
      this.map.createPane("normalStationPane");
      this.map.getPane("normalStationPane").style.zIndex = "610";
    }
    if (!this.map.getPane("cautionStationPane")) {
      this.map.createPane("cautionStationPane");
      this.map.getPane("cautionStationPane").style.zIndex = "630";
    }
    if (!this.map.getPane("criticalStationPane")) {
      this.map.createPane("criticalStationPane");
      this.map.getPane("criticalStationPane").style.zIndex = "660";
    }

    // 5. Render Station Markers on top
    this.markersLayer = L.layerGroup().addTo(this.map);

    this.renderMarkers();
  }

  getBasinColor(props = {}) {
    const major = String(props.majorBasin || props.region || "");
    if (major.includes("한강")) return "#2563eb";   // 한강: 파란색 (Royal Blue)
    if (major.includes("금강")) return "#9333ea";   // 금강: 보라색 (Vivid Purple - 초록색 배제, 한강·낙동강과 대비)
    if (major.includes("낙동강")) return "#9a3412"; // 낙동강: 갈색 (Russet Brown)
    if (major.includes("영산강") || major.includes("섬진강")) return "#0891b2"; // 영산강·섬진강: 시안/청옥색 (Deep Cyan)
    return "#64748b"; // 제주·기타: 슬레이트 그레이
  }

  isCriticalIssue(item) {
    if (!item) return false;
    const r = (item.ruleId || "").toUpperCase();
    const p = (item.problem || "").toLowerCase();
    const d = (item.detail || "").toLowerCase();
    const isMissing = r === "ADVM-R01" || r === "EWSV-R01" || p.includes("미수신") || d.includes("미수신");
    const isBattery = r === "ADVM-R10" || r === "EWSV-R10" || p.includes("배터리") || p.includes("battery") || d.includes("배터리");
    return isMissing || isBattery;
  }

  classifyStationIssues(issues = []) {
    if (!issues || issues.length === 0) return "normal";
    if (issues.some(iss => this.isCriticalIssue(iss))) return "critical";
    return "caution";
  }

  initBasinsLayer() {
    const geojsonData = window.REAL_STANDARD_BASINS_GEOJSON;
    if (!geojsonData) {
      console.warn("REAL_STANDARD_BASINS_GEOJSON is not loaded yet.");
      return;
    }

    if (this.basinsLayer && this.map.hasLayer(this.basinsLayer)) {
      this.map.removeLayer(this.basinsLayer);
    }

    // High-performance HTML5 Canvas renderer for 117 middle basins (32,871 coordinates)
    const basinsRenderer = L.canvas({ pane: "basinsPane", tolerance: 6 });

    this.basinsLayer = L.geoJSON(geojsonData, {
      pane: "basinsPane",
      renderer: basinsRenderer,
      style: (feature) => {
        const c = this.getBasinColor(feature.properties || {});
        return {
          color: c,
          weight: 1.5,
          opacity: 0.85,
          fillColor: c,
          fillOpacity: 0.12
        };
      },
      onEachFeature: (feature, layer) => {
        const props = feature.properties || {};
        const title = props.name || "중권역";
        const code = props.code || "";
        const major = props.majorBasin || props.region || "-";

        layer.bindTooltip(`
          <div style="font-family:'Pretendard',sans-serif; font-size:12px; line-height:1.4;">
            <div style="font-weight:800; color:#1e3a8a;">🌊 ${title} 중권역 <span style="font-size:10px; color:#64748b; font-weight:normal;">(코드: ${code})</span></div>
            <div style="color:#475569; font-size:11px; margin-top:2px;">대권역 수계: <b>${major}</b></div>
          </div>
        `, { sticky: true, className: 'basin-leaflet-tooltip' });

        layer.on("mouseover", () => {
          layer.setStyle({
            weight: 2.8,
            opacity: 1,
            fillOpacity: 0.25
          });
        });

        layer.on("mouseout", () => {
          this.basinsLayer.resetStyle(layer);
        });
      }
    });

    if (this.showBasins) {
      this.basinsLayer.addTo(this.map);
    }
  }

  toggleBasins(show) {
    this.showBasins = show;
    if (!this.map || !this.basinsLayer) return;

    if (show) {
      if (!this.map.hasLayer(this.basinsLayer)) {
        this.basinsLayer.addTo(this.map);
      }
    } else {
      if (this.map.hasLayer(this.basinsLayer)) {
        this.map.removeLayer(this.basinsLayer);
      }
    }
  }

  getRegionClass(region) {
    if (!region) return "pin-river-other";
    if (region.includes("한강")) return "pin-river-han";
    if (region.includes("낙동강")) return "pin-river-nakdong";
    if (region.includes("금강")) return "pin-river-geum";
    if (region.includes("영산강") || region.includes("섬진강")) return "pin-river-yeongsan";
    return "pin-river-other";
  }

  setStations(stations) {
    this.currentStations = stations || [];
    this.renderMarkers(true);
  }

  updateFilterLabelsWithCounts(forceRebuild = false) {
    const allStations = window.dataManager ? window.dataManager.getAll() : [];
    if (!allStations || allStations.length === 0) return;
    const liveIssuesMap = window.liveIssuesMap || {};
    const totalCount = allStations.length;

    // 1. Region Counts
    const regionSelect = document.getElementById("gis-filter-region");
    if (regionSelect) {
      if (forceRebuild || regionSelect.options.length <= 1) {
        let hanCount = 0, nakdongCount = 0, geumCount = 0, yeongsanCount = 0;
        allStations.forEach(st => {
          const reg = st.region || "";
          if (reg.includes("한강")) hanCount++;
          else if (reg.includes("낙동강")) nakdongCount++;
          else if (reg.includes("금강")) geumCount++;
          else if (reg.includes("영산강") || reg.includes("섬진강")) yeongsanCount++;
        });
        const cur = this.filters.region;
        regionSelect.innerHTML = `
          <option value="all" ${cur === "all" ? "selected" : ""}>전체 권역 보기 (${totalCount}개소)</option>
          <option value="한강" ${cur === "한강" ? "selected" : ""}>한강 권역 (${hanCount}개소)</option>
          <option value="낙동강" ${cur === "낙동강" ? "selected" : ""}>낙동강 권역 (${nakdongCount}개소)</option>
          <option value="금강" ${cur === "금강" ? "selected" : ""}>금강 권역 (${geumCount}개소)</option>
          <option value="영산강" ${cur === "영산강" ? "selected" : ""}>영산강·섬진강 권역 (${yeongsanCount}개소)</option>
        `;
      }
      regionSelect.value = this.filters.region;
    }

    // 2. Gauge Type Counts
    const gaugeSelect = document.getElementById("gis-filter-gauge");
    if (gaugeSelect) {
      if (forceRebuild || gaugeSelect.options.length <= 1) {
        let dualCount = 0, ewsvCount = 0, advmCount = 0;
        allStations.forEach(st => {
          const isDual = !!st.isDualGauge || st.gaugeCategory === "DUAL" || (st.gaugeType && st.gaugeType.includes("EWSV") && st.gaugeType.includes("ADVM"));
          if (isDual) dualCount++;
          else if (st.gaugeType && st.gaugeType.includes("EWSV")) ewsvCount++;
          else if (st.gaugeType && st.gaugeType.includes("ADVM")) advmCount++;
        });
        const cur = this.filters.gaugeType;
        gaugeSelect.innerHTML = `
          <option value="all" ${cur === "all" ? "selected" : ""}>전체 형식 보기 (${totalCount}개소)</option>
          <option value="DUAL" ${cur === "DUAL" ? "selected" : ""}>⚡ EWSV + ADVM (이중화 ${dualCount}개소)</option>
          <option value="EWSV" ${cur === "EWSV" ? "selected" : ""}>EWSV (전자파 단독 ${ewsvCount}개소)</option>
          <option value="ADVM" ${cur === "ADVM" ? "selected" : ""}>ADVM (초음파 단독 ${advmCount}개소)</option>
        `;
      }
      gaugeSelect.value = this.filters.gaugeType;
    }

    // 3. Monitor Status Counts
    const monitorSelect = document.getElementById("gis-filter-monitor");
    if (monitorSelect) {
      if (forceRebuild || monitorSelect.options.length <= 1) {
        let criticalCount = 0, cautionCount = 0, abnormalCount = 0;
        allStations.forEach(st => {
          const stCodeStr = String(st.code || "").trim();
          const stNameStr = String(st.name || "").trim();
          const cleanName = stNameStr.replace(/[\(\)\s]/g, "");
          const issues = (stCodeStr && liveIssuesMap[stCodeStr]) || (stNameStr && liveIssuesMap[stNameStr]) || (cleanName && liveIssuesMap[cleanName]) || [];
          const statusType = this.classifyStationIssues(issues);
          if (statusType === "critical") {
            criticalCount++;
            abnormalCount++;
          } else if (statusType === "caution") {
            cautionCount++;
            abnormalCount++;
          }
        });
        const normalCount = Math.max(0, totalCount - abnormalCount);
        const cur = this.filters.monitorStatus;
        monitorSelect.innerHTML = `
          <option value="all" ${cur === "all" ? "selected" : ""}>전체 관측상태 보기 (${totalCount}개소)</option>
          <option value="critical" ${cur === "critical" ? "selected" : ""} style="color:#b91c1c; font-weight:700;">🔴 미수신·배터리 이상 (${criticalCount}개소)</option>
          <option value="caution" ${cur === "caution" ? "selected" : ""} style="color:#a16207; font-weight:700;">🟡 기타 이상 주의 (${cautionCount}개소)</option>
          <option value="abnormal" ${cur === "abnormal" ? "selected" : ""}>🚨 전체 이상 발생 (${abnormalCount}개소)</option>
          <option value="normal" ${cur === "normal" ? "selected" : ""} style="color:#15803d; font-weight:700;">🟢 정상 수신 지점 (${normalCount}개소)</option>
        `;
      }
      monitorSelect.value = this.filters.monitorStatus;
    }

    // 4. Designated Checkboxes Counts
    if (forceRebuild || !this._checkboxLabelsSet) {
      let dualCount = 0;
      allStations.forEach(st => {
        const isDual = !!st.isDualGauge || st.gaugeCategory === "DUAL" || (st.gaugeType && st.gaugeType.includes("EWSV") && st.gaugeType.includes("ADVM"));
        if (isDual) dualCount++;
      });
      let operatingCount = 0, floodCount = 0, droughtCount = 0, calibCount = 0, solarCount = 0, wirelessCount = 0;
      allStations.forEach(st => {
        if (st.isOperating2026) operatingCount++;
        if (st.floodAlert) floodCount++;
        if (st.droughtAlert) droughtCount++;
        if (st.calib2026) calibCount++;
        if (st.solarInstall) solarCount++;
        if (st.ewsvWireless || st.maintenance?.ewsvWireless) wirelessCount++;
      });

      const setCheckLabel = (checkId, labelText) => {
        const input = document.getElementById(checkId);
        if (input && input.parentElement) {
          const span = input.parentElement.querySelector("span");
          if (span) span.textContent = labelText;
        }
      };

      setCheckLabel("gis-check-dual", `⚡ 이중화 지점 (${dualCount}개소)`);
      setCheckLabel("gis-check-wireless", `📶 EWSV 무선지점 (${wirelessCount}개소)`);
      setCheckLabel("gis-check-operating", `2026년 정상 운영 지점 (${operatingCount}개소)`);
      setCheckLabel("gis-check-flood", `홍수특보 지정 지점 (${floodCount}개소)`);
      setCheckLabel("gis-check-drought", `갈수예보 지정 지점 (${droughtCount}개소)`);
      setCheckLabel("gis-check-calib", `26년 검정대상 지점 (${calibCount}개소)`);
      setCheckLabel("gis-check-solar", `태양광 설치 지점 (${solarCount}개소)`);
      this._checkboxLabelsSet = true;
    }

    // 5. Install Year Counts
    const yearSelect = document.getElementById("gis-filter-year");
    if (yearSelect) {
      if (forceRebuild || yearSelect.options.length <= 1) {
        const yearsMap = {};
        allStations.forEach(st => {
          if (st.installYear) {
            const y = String(st.installYear).trim();
            yearsMap[y] = (yearsMap[y] || 0) + 1;
          }
        });
        const sortedYears = Object.keys(yearsMap).sort((a, b) => parseInt(b, 10) - parseInt(a, 10));
        const currentVal = this.filters.installYear;

        let optionsHtml = `<option value="all" ${currentVal === "all" ? "selected" : ""}>전체 설치년도 보기 (${totalCount}개소)</option>`;
        sortedYears.forEach(y => {
          optionsHtml += `<option value="${y}" ${currentVal === y ? "selected" : ""}>${y}년 설치 (${yearsMap[y]}개소)</option>`;
        });
        yearSelect.innerHTML = optionsHtml;
      }
      yearSelect.value = this.filters.installYear;
    }
  }

  setFilters(newFilters) {
    this.filters = { ...this.filters, ...newFilters };
    this.renderMarkers(false);
  }

  renderMarkers(forceRebuild = false) {
    if (!this.map || !this.markersLayer) return;

    // Ensure dedicated hierarchy panes exist
    if (!this.map.getPane("normalStationPane")) {
      this.map.createPane("normalStationPane");
      this.map.getPane("normalStationPane").style.zIndex = "610";
    }
    if (!this.map.getPane("cautionStationPane")) {
      this.map.createPane("cautionStationPane");
      this.map.getPane("cautionStationPane").style.zIndex = "630";
    }
    if (!this.map.getPane("criticalStationPane")) {
      this.map.createPane("criticalStationPane");
      this.map.getPane("criticalStationPane").style.zIndex = "660";
    }

    this.updateFilterLabelsWithCounts(forceRebuild);
    this.markersLayer.clearLayers();
    this.allMarkers = [];

    const stations = this.currentStations.length > 0 ? this.currentStations : (window.dataManager ? window.dataManager.getAll() : []);
    const liveIssuesMap = window.liveIssuesMap || {};

    let visibleCount = 0;

    // Precompute station priorities & issues to avoid redundant string parsing and regex
    const stationInfoMap = new Map();
    stations.forEach(st => {
      let issues = [];
      const stCodeStr = String(st.code || "").trim();
      const stNameStr = String(st.name || "").trim();
      const cleanName = stNameStr.replace(/[\(\)\s]/g, "");

      if (stCodeStr && liveIssuesMap[stCodeStr]) issues = liveIssuesMap[stCodeStr];
      else if (stNameStr && liveIssuesMap[stNameStr]) issues = liveIssuesMap[stNameStr];
      else if (cleanName && liveIssuesMap[cleanName]) issues = liveIssuesMap[cleanName];

      const statusType = this.classifyStationIssues(issues);
      const priority = statusType === "critical" ? 3 : (statusType === "caution" ? 2 : 1);
      stationInfoMap.set(st.id, { issues, statusType, priority });
    });

    // Layer Hierarchy Ordering:
    // 1. Normal (Green / Dual) on bottom -> 2. Caution (Yellow) in middle -> 3. Critical (Red Warning) on top
    const sortedStations = [...stations].sort((a, b) => {
      const pA = stationInfoMap.get(a.id)?.priority || 1;
      const pB = stationInfoMap.get(b.id)?.priority || 1;
      return pA - pB;
    });

    sortedStations.forEach(st => {
      const lat = st.coords?.lat;
      const lon = st.coords?.lon;
      if (!lat || !lon) return;

      const isDual = !!st.isDualGauge || st.gaugeCategory === "DUAL" || (st.gaugeType && st.gaugeType.includes("EWSV") && st.gaugeType.includes("ADVM"));

      const info = stationInfoMap.get(st.id) || { issues: [], statusType: "normal", priority: 1 };
      const issues = info.issues;
      const statusType = info.statusType;
      const isAbnormal = statusType !== "normal";
      const isCritical = statusType === "critical";
      const isCaution = statusType === "caution";

      // Filter: Region
      if (this.filters.region !== "all" && !st.region.includes(this.filters.region)) {
        return;
      }

      // Filter: Gauge Type (EWSV / ADVM / DUAL)
      if (this.filters.gaugeType !== "all") {
        if (this.filters.gaugeType === "DUAL" && !isDual) return;
        if (this.filters.gaugeType === "EWSV" && (isDual || !st.gaugeType?.includes("EWSV"))) return;
        if (this.filters.gaugeType === "ADVM" && (isDual || !st.gaugeType?.includes("ADVM"))) return;
      }

      // Filter: Install Year
      if (this.filters.installYear !== "all") {
        if (String(st.installYear).trim() !== this.filters.installYear) return;
      }

      // Filter: Real-time Monitor Status
      if (this.filters.monitorStatus === "critical" && !isCritical) return;
      if (this.filters.monitorStatus === "caution" && !isCaution) return;
      if (this.filters.monitorStatus === "abnormal" && !isAbnormal) return;
      if (this.filters.monitorStatus === "normal" && isAbnormal) return;

      // Filter: Designated Flags
      if (this.filters.operatingOnly && !st.isOperating2026) return;
      if (this.filters.floodOnly && !st.floodAlert) return;
      if (this.filters.droughtOnly && !st.droughtAlert) return;
      if (this.filters.calibOnly && !st.calib2026) return;
      if (this.filters.solarOnly && !st.solarInstall) return;
      if (this.filters.dualOnly && !isDual) return;
      const isWireless = !!(st.ewsvWireless || st.maintenance?.ewsvWireless);
      if (this.filters.wirelessOnly && !isWireless) return;

      // Filter: Keyword search
      if (this.filters.searchKeyword) {
        const kw = this.filters.searchKeyword.toLowerCase().trim();
        const match = (st.name && st.name.toLowerCase().includes(kw)) ||
                      (st.river && st.river.toLowerCase().includes(kw)) ||
                      (st.region && st.region.toLowerCase().includes(kw)) ||
                      (st.address && st.address.toLowerCase().includes(kw)) ||
                      (st.code && String(st.code).includes(kw));
        if (!match) return;
      }

      visibleCount++;

      const iconLetter = st.gaugeType?.includes("EWSV") ? "E" : (st.gaugeType?.includes("ADVM") ? "A" : "○");
      let markerHtml = "";
      let markerPane = "normalStationPane";
      let zOffset = 0;
      let iconSize = [30, 30];
      let iconAnchor = [15, 15];
      let popupAnchor = [0, -15];

      if (isCritical) {
        // Red Warning: Slightly larger pin size (36px) & Top layer pane (z-index: 660, zOffset: 2500)
        markerPane = "criticalStationPane";
        zOffset = 2500;
        iconSize = [36, 36];
        iconAnchor = [18, 18];
        popupAnchor = [0, -18];
        markerHtml = `
          <div class="station-pin pin-issue-abnormal" title="🚨 [경고] 자료 미수신/배터리 이상: ${st.name} (${issues.length}건)">
            <span>🚨</span>
          </div>
        `;
      } else if (isCaution) {
        // Yellow Caution: Middle layer pane (z-index: 630, zOffset: 1200)
        markerPane = "cautionStationPane";
        zOffset = 1200;
        iconSize = [30, 30];
        iconAnchor = [15, 15];
        popupAnchor = [0, -15];
        markerHtml = `
          <div class="station-pin pin-issue-caution" title="⚠️ [주의] 기타 품질 이상: ${st.name} (${issues.length}건)">
            ${isDual ? "⚡" : iconLetter}
          </div>
        `;
      } else if (isDual) {
        // Dual Normal: Bottom layer pane (z-index: 610, zOffset: 100)
        markerPane = "normalStationPane";
        zOffset = 100;
        iconSize = [30, 30];
        iconAnchor = [15, 15];
        popupAnchor = [0, -15];
        markerHtml = `
          <div class="station-pin pin-gauge-dual" title="⚡ 이중화(정상): ${st.name} (${st.gaugeType})">
            <span>⚡</span>
          </div>
        `;
      } else {
        // Green Normal: Bottom layer pane (z-index: 610, zOffset: 0)
        markerPane = "normalStationPane";
        zOffset = 0;
        iconSize = [30, 30];
        iconAnchor = [15, 15];
        popupAnchor = [0, -15];
        markerHtml = `
          <div class="station-pin pin-status-normal" title="🟢 정상 수신: ${st.name} (${st.gaugeType})">
            ${iconLetter}
          </div>
        `;
      }

      const customIcon = L.divIcon({
        className: `custom-div-icon ${isCritical ? "critical-div-icon" : (isCaution ? "caution-div-icon" : "normal-div-icon")}`,
        html: markerHtml,
        iconSize: iconSize,
        iconAnchor: iconAnchor,
        popupAnchor: popupAnchor
      });

      const marker = L.marker([lat, lon], {
        icon: customIcon,
        pane: markerPane,
        zIndexOffset: zOffset
      });

      // Real-time issues alert card in popup
      let warningBoxHtml = "";
      if (isCritical) {
        warningBoxHtml = `
          <div class="popup-warning-box">
            <div class="popup-warning-header">
              <span>🚨 긴급 조치 필요 — 미수신/배터리 이상 (${issues.length}건)</span>
            </div>
            ${issues.slice(0, 3).map(iss => `
              <div class="popup-warning-item">
                • <b>[${iss.ruleId}] ${iss.problem}</b>: ${iss.detail} <span style="color:#b91c1c; font-weight:700;">(연속 ${iss.continuousCount}회)</span>
              </div>
            `).join("")}
          </div>
        `;
      } else if (isCaution) {
        warningBoxHtml = `
          <div class="popup-caution-box">
            <div class="popup-caution-header">
              <span>⚠️ 주의 — 기타 관측 품질 이상 (${issues.length}건)</span>
            </div>
            ${issues.slice(0, 3).map(iss => `
              <div class="popup-caution-item">
                • <b>[${iss.ruleId}] ${iss.problem}</b>: ${iss.detail} <span style="color:#a16207; font-weight:700;">(연속 ${iss.continuousCount}회)</span>
              </div>
            `).join("")}
          </div>
        `;
      }

      const primaryIssue = isAbnormal ? issues[0] : null;
      const safeName = (st.name || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
      const scheduleBtnAction = primaryIssue 
        ? `window.scheduleManager.openAddModalWithStation(${st.id}, '${safeName}', '[${primaryIssue.ruleId}] ${primaryIssue.problem}', '${primaryIssue.detail} (연속 ${primaryIssue.continuousCount}회)')`
        : `window.scheduleManager.openAddModalWithStation(${st.id}, '${safeName}', '', '')`;

      let headerBadge = "";
      let popupHeaderStyle = "";
      let popupSubStyle = "";
      if (isCritical) {
        headerBadge = '<span class="badge" style="background:#fef2f2; color:#b91c1c; font-weight:700;">🚨 조치 필요</span>';
        popupHeaderStyle = "background: linear-gradient(135deg, #b91c1c, #991b1b); color: white;";
        popupSubStyle = "color:#fecaca;";
      } else if (isCaution) {
        headerBadge = '<span class="badge" style="background:#fefce8; color:#a16207; font-weight:700;">⚠️ 주의 (기타 이상)</span>';
        popupHeaderStyle = "background: linear-gradient(135deg, #ca8a04, #d97706); color: white;";
        popupSubStyle = "color:#fef08a;";
      } else if (isDual) {
        headerBadge = '<span class="badge-dual-chip">⚡ 이중화 지점</span>';
      } else {
        headerBadge = '<span class="badge" style="background:#dcfce7; color:#166534; font-weight:700;">🟢 정상 수신</span>';
      }

      const popupHtml = `
        <div class="custom-map-popup">
          <div class="popup-header ${isAbnormal ? "abnormal" : (isDual ? "dual" : "")}" style="${popupHeaderStyle}">
            <div class="popup-title">
              <span style="word-break:keep-all;">${st.name || "-"}</span>
              ${headerBadge}
            </div>
            <div class="popup-subtitle" style="${popupSubStyle}">${st.region || "-"}권역 | ${st.river || "-"}천 (코드: ${st.code || "-"})</div>
          </div>
          
          <div class="popup-body">
            ${warningBoxHtml}
            <div class="popup-row" style="margin-top:4px;"><span class="popup-row-label">위치(주소):</span> <span class="popup-row-val" style="font-weight:500;">${st.address || "-"}</span></div>
            <div class="popup-row">
              <span class="popup-row-label">유속계 형식:</span> 
              <span class="popup-row-val"><b style="color:${isDual ? "#7c3aed" : "#1d4ed8"};">${st.gaugeType || "-"}</b> ${isDual ? "(EWSV+ADVM 복합)" : ""} ${isWireless ? '<span class="badge badge-cyan" style="font-weight:700;">📶 무선</span>' : ""}</span>
            </div>
            <div class="popup-row" style="align-items:center;">
              <span class="popup-row-label">장비 대수:</span> 
              <span class="popup-row-val" style="display:inline-flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:5px;">
                <span style="white-space:nowrap;">EWSV: <b>${st.ewsvCount||"-"}대</b> / ADVM: <b>${st.advmCount||"-"}대</b></span>
                <button type="button" class="btn btn-outline btn-sm" style="padding:1px 6px; font-size:0.7rem; color:#1e40af; border-color:#93c5fd; background:#eff6ff; font-weight:700; border-radius:4px; white-space:nowrap;" onclick="window.equipmentManager.navigateToStation(${st.id}, '${safeName}', 'devices')" title="해당 관측소 장비 상세 현황으로 바로 이동">
                  장비 상세 ➔
                </button>
              </span>
            </div>
            <div class="popup-row"><span class="popup-row-label">설치/개시:</span> <span class="popup-row-val" style="white-space:nowrap;">${st.installYear || "-"}년 / ${st.obsStartYear || "-"}년</span></div>
            <div class="popup-row" style="align-items:center;"><span class="popup-row-label">26년 운영여부:</span> <span class="popup-row-val">${st.isOperating2026 ? "<span class=\"badge badge-green\">운영중</span>" : "<span class=\"badge badge-gray\">미운영/대기</span>"}</span></div>
            <div class="popup-row"><span class="popup-row-label">지정 구분:</span> <span class="popup-row-val" style="display:inline-flex; flex-wrap:wrap; justify-content:flex-end; gap:4px;">${st.solarInstall ? "<span class=\"badge badge-amber\">☀️ 태양광</span>" : ""}${st.floodAlert ? "<span class=\"badge badge-red\">홍수</span>" : ""}${st.droughtAlert ? "<span class=\"badge badge-amber\">갈수</span>" : ""}${st.calib2026 ? "<span class=\"badge badge-cyan\">검정</span>" : ""}${!st.solarInstall && !st.floodAlert && !st.droughtAlert && !st.calib2026 ? "-" : ""}</span></div>
          </div>
          
          <div class="popup-footer">
            <button class="btn btn-outline btn-sm" onclick="window.modalManager.openDetail(${st.id})" title="지점 기본정보 및 점검현황">📋 상세제원</button>
            <button class="btn btn-outline btn-sm" style="color:#0f766e; border-color:#99f6e4; background:#f0fdfa; font-weight:700;" onclick="window.monitorManager ? window.monitorManager.openStationActionHistoryModal(${st.id}, '${safeName}', '${st.code || ""}') : window.maintenanceHistoryManager.openCreateModal(${st.id})" title="이 지점의 과거 조치 이력 확인 및 등록">
              📜 조치이력
            </button>
            <button class="btn btn-outline btn-sm" style="color:#1e40af; border-color:#93c5fd; background:#eff6ff; font-weight:700;" onclick="window.equipmentManager.navigateToStation(${st.id}, '${safeName}', 'devices')" title="이 지점의 전체 장비 리스트 및 교체·수리 이력으로 이동">
              🛠️ 장비 목록
            </button>
            <button class="btn btn-primary btn-sm" style="${isAbnormal ? "background:#dc2626; border-color:#dc2626;" : ""}" onclick="${scheduleBtnAction}">
              🚗 점검일정
            </button>
          </div>
        </div>
      `;

      marker.bindPopup(popupHtml);
      marker.stationId = st.id;

      marker.addTo(this.markersLayer);
      this.allMarkers.push(marker);
    });

    const counterEl = document.getElementById("map-visible-count");
    if (counterEl) {
      counterEl.textContent = visibleCount;
    }
  }

  focusStation(id) {
    const station = window.dataManager.getById(id);
    if (!station || !station.coords?.lat || !station.coords?.lon) return;

    if (!this.map) return;

    this.map.setView([station.coords.lat, station.coords.lon], 13, { animate: true });

    const targetMarker = this.allMarkers.find(m => m.stationId === station.id);
    if (targetMarker) {
      targetMarker.openPopup();
    }
  }

  resetView() {
    if (this.map) {
      this.map.setView([36.3, 127.8], 7.5, { animate: true });
    }
  }
}

window.gisManager = new GISManager();
