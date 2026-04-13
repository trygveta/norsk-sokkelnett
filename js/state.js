'use strict';

/* ─────────────────────────────────────────
   STATE — in-memory grid model
   All mutations go through this module.
   ───────────────────────────────────────── */

const GridState = (() => {

  // ── Internal state ───────────────────────────────────────────────────────
  let _name  = 'Untitled Grid';
  let _nodes  = new Map();   // id → NodeObj
  let _cables = new Map();   // id → CableObj

  // ── Helpers ──────────────────────────────────────────────────────────────
  function genId() {
    return 'n' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    const R    = 6_371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a    = Math.sin(dLat / 2) ** 2
               + Math.cos(lat1 * Math.PI / 180)
               * Math.cos(lat2 * Math.PI / 180)
               * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function autoNodeCost(node) {
    const cfg = CONFIG.NODE_TYPES[node.type];
    if (!cfg) return 0;
    if (cfg.defaults.costBasis === 'per_mw') {
      return (node.capacityMW || 0) * cfg.defaults.costPerMW;
    }
    return cfg.defaults.costPerUnit;
  }

  function autoCableCost(cable) {
    const ratePerKm = cable.costEURPerKm
      ?? CONFIG.CABLE.COST_PER_KM[cable.cableType] ?? CONFIG.CABLE.COST_PER_KM.submarine;
    return ratePerKm * (cable.lengthKm || 0) * (cable.parallelCount || 1);
  }

  function recalcCableLength(cable) {
    const from = _nodes.get(cable.fromId);
    const to   = _nodes.get(cable.toId);
    if (from && to) {
      cable.lengthKm = haversineKm(from.lat, from.lon, to.lat, to.lon);
    }
  }

  // ── Public API ───────────────────────────────────────────────────────────
  const api = {

    // Grid metadata
    getName()         { return _name; },
    setName(n)        { _name = String(n || 'Untitled Grid'); },

    // Read
    getNodes()        { return _nodes; },
    getCables()       { return _cables; },
    getNode(id)       { return _nodes.get(id) ?? null; },
    getCable(id)      { return _cables.get(id) ?? null; },

    // ── Node CRUD ──────────────────────────────────────────────────────────
    addNode(type, lat, lon) {
      const cfg = CONFIG.NODE_TYPES[type];
      if (!cfg) throw new Error('Unknown node type: ' + type);
      const id   = genId();
      const seq  = _nodes.size + 1;
      const node = {
        id,
        type,
        name:          cfg.label + ' ' + seq,
        lat,
        lon,
        capacityMW:    cfg.defaults.capacityMW,
        capacityFactor:cfg.defaults.capacityFactor,
        direction:     cfg.category,   // source | sink | passive
        costOverride:  null,           // null = auto-calculate
      };
      _nodes.set(id, node);
      return node;
    },

    updateNode(id, patch) {
      const node = _nodes.get(id);
      if (!node) return null;
      Object.assign(node, patch);
      return node;
    },

    moveNode(id, lat, lon) {
      const node = _nodes.get(id);
      if (!node) return;
      node.lat = lat;
      node.lon = lon;
      // Update lengths of all attached cables
      for (const cable of _cables.values()) {
        if (cable.fromId === id || cable.toId === id) {
          recalcCableLength(cable);
        }
      }
    },

    /** Returns array of cable ids that were also removed. */
    removeNode(id) {
      _nodes.delete(id);
      const removed = [];
      for (const [cid, cable] of _cables) {
        if (cable.fromId === id || cable.toId === id) {
          _cables.delete(cid);
          removed.push(cid);
        }
      }
      return removed;
    },

    // ── Cable CRUD ─────────────────────────────────────────────────────────
    addCable(fromId, toId) {
      const from = _nodes.get(fromId);
      const to   = _nodes.get(toId);
      if (!from || !to) return null;
      const id    = genId();
      const cable = {
        id,
        fromId,
        toId,
        parallelCount: 1,
        voltageKV:     CONFIG.CABLE.VOLTAGE_KV,
        cableType:     'submarine',
        costEURPerKm:  CONFIG.CABLE.COST_PER_KM.submarine,
        lengthKm:      haversineKm(from.lat, from.lon, to.lat, to.lon),
        costOverride:  null,
      };
      _cables.set(id, cable);
      return cable;
    },

    updateCable(id, patch) {
      const cable = _cables.get(id);
      if (!cable) return null;
      Object.assign(cable, patch);
      // If cableType changed without explicit costEURPerKm, reset rate
      if (patch.cableType && patch.costEURPerKm === undefined) {
        cable.costEURPerKm = CONFIG.CABLE.COST_PER_KM[cable.cableType];
      }
      return cable;
    },

    removeCable(id) {
      _cables.delete(id);
    },

    // ── Derived values ─────────────────────────────────────────────────────
    getNodeCost(node) {
      return node.costOverride !== null && node.costOverride !== undefined
        ? node.costOverride
        : autoNodeCost(node);
    },

    getCableCost(cable) {
      return cable.costOverride !== null && cable.costOverride !== undefined
        ? cable.costOverride
        : autoCableCost(cable);
    },

    getCableCapacityMW(cable) {
      return CONFIG.CABLE.CAPACITY_PER_CABLE_MW * (cable.parallelCount || 1);
    },

    computeSummary() {
      let totalCAPEX     = 0;
      let genMW          = 0;   // nameplate generation
      let genAvgMW       = 0;   // capacity-factor-adjusted generation
      let conMW          = 0;   // nameplate consumption
      let conAvgMW       = 0;

      for (const node of _nodes.values()) {
        totalCAPEX += api.getNodeCost(node);
        if (node.direction === 'source') {
          genMW    += node.capacityMW || 0;
          genAvgMW += (node.capacityMW || 0) * (node.capacityFactor || 0);
        } else if (node.direction === 'sink') {
          conMW    += node.capacityMW || 0;
          conAvgMW += (node.capacityMW || 0) * (node.capacityFactor || 0);
        }
      }

      for (const cable of _cables.values()) {
        totalCAPEX += api.getCableCost(cable);
      }

      return {
        totalCAPEX,
        genMW,
        genAvgMW,
        conMW,
        conAvgMW,
        balanceMW:  genAvgMW - conAvgMW,
        nodeCount:  _nodes.size,
        cableCount: _cables.size,
      };
    },

    // ── Serialisation ──────────────────────────────────────────────────────
    toJSON() {
      return JSON.stringify({
        version: 1,
        name:    _name,
        nodes:   Array.from(_nodes.values()),
        cables:  Array.from(_cables.values()),
      }, null, 2);
    },

    fromJSON(src) {
      const data = typeof src === 'string' ? JSON.parse(src) : src;
      _name   = data.name || 'Untitled Grid';
      _nodes  = new Map();
      _cables = new Map();
      for (const n of (data.nodes || []))  _nodes.set(n.id, n);
      for (const c of (data.cables || [])) _cables.set(c.id, c);
    },

    clear() {
      _name   = 'Untitled Grid';
      _nodes  = new Map();
      _cables = new Map();
    },

    // Expose haversine for external use
    haversineKm,
  };

  return api;
})();
