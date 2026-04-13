'use strict';

/* ─────────────────────────────────────────
   UI — sidebar, properties panel, summary bar,
        toasts, mode buttons
   ───────────────────────────────────────── */

const UIManager = (() => {

  // ── Formatters ───────────────────────────────────────────────────────────
  function fmtEUR(v) {
    if (v === null || v === undefined || isNaN(v)) return '—';
    if (v >= 1e9)  return '€' + (v / 1e9).toFixed(2)  + ' B';
    if (v >= 1e6)  return '€' + (v / 1e6).toFixed(1)  + ' M';
    if (v >= 1e3)  return '€' + (v / 1e3).toFixed(0)  + ' K';
    return '€' + v.toFixed(0);
  }

  function fmtMW(v) {
    if (v === null || v === undefined || isNaN(v)) return '—';
    return v.toFixed(0) + ' MW';
  }

  function esc(s) {
    const d = document.createElement('div');
    d.appendChild(document.createTextNode(String(s)));
    return d.innerHTML;
  }

  // ── Sidebar ──────────────────────────────────────────────────────────────
  function initSidebar() {
    const sidebar = document.getElementById('sidebar');

    const groups = {
      source:  { label: 'Generation', types: [] },
      passive: { label: 'Infrastructure', types: [] },
      sink:    { label: 'Consumers', types: [] },
    };

    for (const [key, cfg] of Object.entries(CONFIG.NODE_TYPES)) {
      groups[cfg.category].types.push({ key, cfg });
    }

    for (const group of Object.values(groups)) {
      if (group.types.length === 0) continue;

      const groupEl  = document.createElement('div');
      groupEl.className = 'sidebar-group';

      const header   = document.createElement('div');
      header.className = 'sidebar-group-header';
      header.textContent = group.label;
      groupEl.appendChild(header);

      for (const { key, cfg } of group.types) {
        const item = document.createElement('div');
        item.className   = 'sidebar-item';
        item.draggable   = true;
        item.dataset.type = key;
        item.title       = cfg.description || cfg.label;
        item.innerHTML   = `
          <span class="sidebar-icon" style="background:${cfg.color}">${cfg.icon}</span>
          <span class="sidebar-label">${cfg.label}</span>
        `;
        item.addEventListener('dragstart', e => {
          e.dataTransfer.setData('text/plain', key);
          e.dataTransfer.effectAllowed = 'copy';
          item.classList.add('dragging');
        });
        item.addEventListener('dragend', () => item.classList.remove('dragging'));
        groupEl.appendChild(item);
      }

      sidebar.appendChild(groupEl);
    }

    // Cable info block at bottom of sidebar
    const cableSection = document.createElement('div');
    cableSection.className = 'sidebar-cable-section';
    cableSection.innerHTML = `
      <div class="sidebar-group-header">Cables</div>
      <div style="padding:8px 0">
        <div class="sidebar-item" style="cursor:default;opacity:0.8">
          <span class="sidebar-icon" style="background:#1d4ed8">🔌</span>
          <span class="sidebar-label">HVDC 320 kV<br>700 MW / cable</span>
        </div>
        <div class="sidebar-cable-desc" style="padding:6px 12px">
          Use <strong>Cable mode</strong> to connect any two nodes. Up to 3 parallel cables per route.
        </div>
      </div>
    `;
    sidebar.appendChild(cableSection);
  }

  // ── Properties panel — Node ──────────────────────────────────────────────
  function showNodeProperties(nodeId, onChange) {
    const node = GridState.getNode(nodeId);
    if (!node) return;
    const cfg  = CONFIG.NODE_TYPES[node.type];
    if (!cfg) return;
    const autoCost = GridState.getNodeCost({ ...node, costOverride: null });

    const panel = document.getElementById('properties-content');
    panel.innerHTML = `
      <div class="prop-section">
        <div class="prop-type-badge" style="background:${cfg.color}">
          ${cfg.icon} ${cfg.label}
        </div>

        <div class="prop-group">
          <label>Name</label>
          <input type="text" id="pn-name" value="${esc(node.name)}" autocomplete="off">
        </div>

        <div class="prop-group">
          <label>Capacity (MW)</label>
          <input type="number" id="pn-cap" value="${node.capacityMW}" min="0" step="10">
        </div>

        <div class="prop-group">
          <label>Capacity Factor <span id="pn-cf-val">${(node.capacityFactor * 100).toFixed(0)}%</span></label>
          <div class="cf-row">
            <input type="range" id="pn-cf" min="0" max="1" step="0.01" value="${node.capacityFactor}">
            <span class="cf-value" id="pn-cf-disp">${(node.capacityFactor * 100).toFixed(0)}%</span>
          </div>
        </div>

        <div class="prop-group">
          <label>Energy Flow</label>
          <select id="pn-dir">
            <option value="source"  ${node.direction === 'source'  ? 'selected' : ''}>Source — Generation</option>
            <option value="sink"    ${node.direction === 'sink'    ? 'selected' : ''}>Sink — Consumption</option>
            <option value="passive" ${node.direction === 'passive' ? 'selected' : ''}>Passive — Infrastructure</option>
          </select>
        </div>

        <div class="prop-group">
          <label>CAPEX (EUR)</label>
          <div class="cost-auto-line">⚙ Auto: ${fmtEUR(autoCost)}</div>
          <label class="override-row">
            <input type="checkbox" id="pn-override" ${node.costOverride !== null ? 'checked' : ''}>
            Manual override
          </label>
          <input type="number" id="pn-cost-manual"
            value="${node.costOverride !== null ? node.costOverride : autoCost}"
            min="0" step="1000000"
            ${node.costOverride !== null ? '' : 'disabled'}>
        </div>

        <div class="prop-stats">
          <div class="stat-row">
            <span>Avg output:</span>
            <span>${fmtMW((node.capacityMW || 0) * (node.capacityFactor || 0))}</span>
          </div>
          <div class="stat-row">
            <span>Est. cost:</span>
            <span id="pn-cost-display">${fmtEUR(GridState.getNodeCost(node))}</span>
          </div>
        </div>

        <div class="prop-coords">
          <span>Lat ${node.lat.toFixed(4)}°</span>
          <span>Lon ${node.lon.toFixed(4)}°</span>
        </div>

        <button class="prop-delete-btn" id="pn-delete">🗑 Delete node</button>
      </div>
    `;

    const nameEl     = document.getElementById('pn-name');
    const capEl      = document.getElementById('pn-cap');
    const cfEl       = document.getElementById('pn-cf');
    const cfDisp     = document.getElementById('pn-cf-disp');
    const dirEl      = document.getElementById('pn-dir');
    const overrideEl = document.getElementById('pn-override');
    const manualEl   = document.getElementById('pn-cost-manual');
    const costDisp   = document.getElementById('pn-cost-display');
    const deleteBtn  = document.getElementById('pn-delete');

    // CF slider live preview
    cfEl.addEventListener('input', () => {
      cfDisp.textContent = (parseFloat(cfEl.value) * 100).toFixed(0) + '%';
    });

    // Override toggle
    overrideEl.addEventListener('change', () => {
      manualEl.disabled = !overrideEl.checked;
      if (!overrideEl.checked) {
        GridState.updateNode(nodeId, { costOverride: null });
        refreshCostDisplay();
        onChange(nodeId);
      }
    });

    function refreshCostDisplay() {
      const n = GridState.getNode(nodeId);
      if (n && costDisp) costDisp.textContent = fmtEUR(GridState.getNodeCost(n));
    }

    function commit() {
      const patch = {
        name:          nameEl.value.trim() || node.name,
        capacityMW:    Math.max(0, parseFloat(capEl.value) || 0),
        capacityFactor:Math.min(1, Math.max(0, parseFloat(cfEl.value) || 0)),
        direction:     dirEl.value,
        costOverride:  overrideEl.checked ? (parseFloat(manualEl.value) || 0) : null,
      };
      GridState.updateNode(nodeId, patch);
      refreshCostDisplay();
      onChange(nodeId);
    }

    nameEl.addEventListener('change', commit);
    capEl.addEventListener('change', commit);
    cfEl.addEventListener('change', commit);
    dirEl.addEventListener('change', commit);
    manualEl.addEventListener('change', commit);

    deleteBtn.addEventListener('click', () => {
      if (confirm('Delete "' + (GridState.getNode(nodeId)?.name || nodeId) + '"?')) {
        const cableIds = GridState.removeNode(nodeId);
        MapManager.removeNodeEntity(nodeId);
        cableIds.forEach(cid => MapManager.removeCableEntities(cid));
        MapManager.deselect();
        showEmptyProperties();
        updateSummary();
        IOManager.autosave();
        showToast('Node deleted', 'info');
      }
    });
  }

  // ── Properties panel — Cable ─────────────────────────────────────────────
  function showCableProperties(cableId, onChange) {
    const cable   = GridState.getCable(cableId);
    if (!cable) return;
    const fromNode = GridState.getNode(cable.fromId);
    const toNode   = GridState.getNode(cable.toId);
    const capMW    = GridState.getCableCapacityMW(cable);
    const cost     = GridState.getCableCost(cable);

    const panel = document.getElementById('properties-content');
    panel.innerHTML = `
      <div class="prop-section">
        <div class="prop-type-badge" style="background:#1d4ed8">
          🔌 HVDC Cable (${cable.voltageKV} kV)
        </div>

        <div class="prop-group">
          <label>From</label>
          <div class="prop-readonly">${esc(fromNode?.name ?? '(unknown)')}</div>
        </div>
        <div class="prop-group">
          <label>To</label>
          <div class="prop-readonly">${esc(toNode?.name ?? '(unknown)')}</div>
        </div>

        <div class="prop-group">
          <label>Parallel Cables (1–3)</label>
          <div class="parallel-toggle">
            ${[1, 2, 3].map(n => `
              <button class="parallel-btn ${cable.parallelCount === n ? 'active' : ''}"
                      data-count="${n}">
                ${n}&times; 700 MW
              </button>
            `).join('')}
          </div>
          <span class="capacity-chip" id="cap-chip">⚡ ${capMW} MW total</span>
        </div>

        <div class="prop-group">
          <label>Cable Type</label>
          <select id="pc-type">
            <option value="submarine" ${cable.cableType === 'submarine' ? 'selected' : ''}>Submarine</option>
            <option value="land"      ${cable.cableType === 'land'      ? 'selected' : ''}>Land</option>
          </select>
        </div>

        <div class="prop-group">
          <label>Cost per km (EUR)</label>
          <input type="number" id="pc-cost-km" value="${cable.costEURPerKm}" min="0" step="50000">
        </div>

        <div class="prop-stats">
          <div class="stat-row">
            <span>Length:</span>
            <span>${cable.lengthKm != null ? cable.lengthKm.toFixed(1) + ' km' : '—'}</span>
          </div>
          <div class="stat-row">
            <span>Est. total cost:</span>
            <span id="pc-total-cost">${fmtEUR(cost)}</span>
          </div>
          <div class="stat-row">
            <span>Total capacity:</span>
            <span id="pc-total-cap">${capMW} MW</span>
          </div>
          <div class="stat-row">
            <span>Voltage:</span>
            <span>${cable.voltageKV} kV HVDC</span>
          </div>
        </div>

        <button class="prop-delete-btn" id="pc-delete">🗑 Delete cable</button>
      </div>
    `;

    // Parallel toggle
    document.querySelectorAll('.parallel-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const n = parseInt(btn.dataset.count, 10);
        GridState.updateCable(cableId, { parallelCount: n });
        onChange(cableId);
        // Refresh the panel in place
        showCableProperties(cableId, onChange);
      });
    });

    // Type
    const typeEl = document.getElementById('pc-type');
    typeEl.addEventListener('change', () => {
      const t = typeEl.value;
      const defaultRate = CONFIG.CABLE.COST_PER_KM[t];
      GridState.updateCable(cableId, { cableType: t, costEURPerKm: defaultRate });
      document.getElementById('pc-cost-km').value = defaultRate;
      refreshCableStats();
      onChange(cableId);
    });

    // Cost per km
    const costKmEl = document.getElementById('pc-cost-km');
    costKmEl.addEventListener('change', () => {
      GridState.updateCable(cableId, { costEURPerKm: parseFloat(costKmEl.value) || 0 });
      refreshCableStats();
      onChange(cableId);
    });

    function refreshCableStats() {
      const c = GridState.getCable(cableId);
      if (!c) return;
      const el = document.getElementById('pc-total-cost');
      if (el) el.textContent = fmtEUR(GridState.getCableCost(c));
    }

    // Delete
    document.getElementById('pc-delete').addEventListener('click', () => {
      GridState.removeCable(cableId);
      MapManager.removeCableEntities(cableId);
      MapManager.deselect();
      showEmptyProperties();
      updateSummary();
      IOManager.autosave();
      showToast('Cable deleted', 'info');
    });
  }

  // ── Panel: empty ─────────────────────────────────────────────────────────
  function showEmptyProperties() {
    document.getElementById('properties-content').innerHTML =
      '<p class="hint">Click a node or cable<br>to view its properties.</p>';
  }

  // ── Summary bar ──────────────────────────────────────────────────────────
  function updateSummary() {
    const s = GridState.computeSummary();
    document.getElementById('sum-capex').textContent     = fmtEUR(s.totalCAPEX);
    document.getElementById('sum-gen').textContent       = fmtMW(s.genMW);
    document.getElementById('sum-gen-avg').textContent   = fmtMW(s.genAvgMW);
    document.getElementById('sum-con').textContent       = fmtMW(s.conMW);
    document.getElementById('sum-count').textContent     = s.nodeCount + ' / ' + s.cableCount;

    const balEl = document.getElementById('sum-balance');
    balEl.textContent = fmtMW(s.balanceMW);
    if (s.genMW === 0 && s.conMW === 0) {
      balEl.className = 'summary-value neutral';
    } else {
      balEl.className = 'summary-value ' + (s.balanceMW >= 0 ? 'positive' : 'negative');
    }
  }

  // ── Mode button appearance ───────────────────────────────────────────────
  function setActiveMode(m) {
    document.querySelectorAll('.mode-btn').forEach(b => {
      b.classList.remove('active', 'active-delete');
    });
    const btn = document.getElementById('btn-' + m);
    if (btn) btn.classList.add(m === 'delete' ? 'active-delete' : 'active');
  }

  // ── Autosave indicator ───────────────────────────────────────────────────
  function setAutosaveStatus(text, ok) {
    const el = document.getElementById('autosave-indicator');
    el.textContent = text;
    el.className   = ok ? 'autosave-ok' : 'autosave-error';
  }

  // ── Toast ────────────────────────────────────────────────────────────────
  let _toastTimer = null;
  function showToast(msg, type = 'info', duration = 3000) {
    const toast = document.getElementById('toast');
    clearTimeout(_toastTimer);
    toast.innerHTML   = esc(msg);
    toast.className   = 'toast toast-' + type;
    _toastTimer = setTimeout(() => { toast.className = 'toast hidden'; }, duration);
  }

  function showRestoreToast(data, onRestore) {
    const toast = document.getElementById('toast');
    clearTimeout(_toastTimer);
    toast.className = 'toast toast-restore';
    toast.innerHTML = `
      <span>Restore last session: <strong>${esc(data.name || 'Untitled')}</strong>
        (${(data.nodes || []).length} nodes, ${(data.cables || []).length} cables)?
      </span>
      <div class="toast-restore-btns">
        <button class="restore" id="tr-restore">Restore</button>
        <button id="tr-dismiss">Dismiss</button>
      </div>
    `;
    document.getElementById('tr-restore').addEventListener('click', () => {
      toast.className = 'toast hidden';
      onRestore();
    });
    document.getElementById('tr-dismiss').addEventListener('click', () => {
      toast.className = 'toast hidden';
    });
  }

  // ── Cable mode hints ─────────────────────────────────────────────────────
  function setCableHintVisible(v) {
    document.getElementById('cable-hint').className = v ? 'cable-hint' : 'cable-hint hidden';
  }
  function setCableSecondHintVisible(v) {
    document.getElementById('cable-hint-second').className = v ? 'cable-hint' : 'cable-hint hidden';
  }

  // ── Public ───────────────────────────────────────────────────────────────
  return {
    initSidebar,
    showNodeProperties,
    showCableProperties,
    showEmptyProperties,
    updateSummary,
    setActiveMode,
    setAutosaveStatus,
    showToast,
    showRestoreToast,
    setCableHintVisible,
    setCableSecondHintVisible,
    fmtEUR,
    fmtMW,
  };
})();
