'use strict';

/* ─────────────────────────────────────────
   CONFIG — all constants and cost tables
   ───────────────────────────────────────── */

const CONFIG = Object.freeze({

  CESIUM_BASE_URL: 'https://cesium.com/downloads/cesiumjs/releases/1.115/Build/Cesium/',

  // Initial camera: centred on the Norwegian coast
  INITIAL_CAMERA: { lon: 8.0, lat: 64.5, height: 1_900_000 },

  // ── Node types ───────────────────────────────────────────────────────────
  // costBasis: 'per_mw'   → costEUR = capacityMW × costPerMW
  //            'per_unit' → costEUR = costPerUnit  (fixed)
  NODE_TYPES: {
    offshore_wind: {
      label: 'Offshore Wind Park',
      icon: '💨',
      category: 'source',    // source | sink | passive
      color: '#2563eb',      // billboard circle colour
      defaults: {
        capacityMW: 500,
        capacityFactor: 0.45,
        costBasis: 'per_mw',
        costPerMW: 3_500_000,   // EUR/MW installed
      },
      description: '320 kV HVDC-ready offshore wind',
    },
    onshore_wind: {
      label: 'Onshore Wind Park',
      icon: '🌬',
      category: 'source',
      color: '#16a34a',
      defaults: {
        capacityMW: 200,
        capacityFactor: 0.35,
        costBasis: 'per_mw',
        costPerMW: 1_300_000,   // EUR/MW installed
      },
      description: 'Onshore wind connected to HVDC backbone',
    },
    gas_ccs: {
      label: 'Offshore Gas + CCS',
      icon: '🔥',
      category: 'source',
      color: '#dc2626',
      defaults: {
        capacityMW: 250,        // Ocean Power ~250 MW per plant
        capacityFactor: 0.85,
        costBasis: 'per_unit',
        costPerUnit: 750_000_000, // EUR per plant
      },
      description: 'Natural gas with carbon capture (Ocean Power concept, ~250 MW)',
    },
    substation_offshore: {
      label: 'Offshore Substation',
      icon: '⬡',
      category: 'passive',
      color: '#7c3aed',
      defaults: {
        capacityMW: 1_400,
        capacityFactor: 1.0,
        costBasis: 'per_unit',
        costPerUnit: 300_000_000, // EUR per platform
      },
      description: 'HVDC offshore converter/collector platform',
    },
    substation_onshore: {
      label: 'Onshore Substation',
      icon: '⬡',
      category: 'passive',
      color: '#5b21b6',
      defaults: {
        capacityMW: 1_400,
        capacityFactor: 1.0,
        costBasis: 'per_unit',
        costPerUnit: 120_000_000, // EUR per station
      },
      description: 'Onshore HVDC termination station',
    },
    dc_ac: {
      label: 'DC–AC Converter',
      icon: '⚡',
      category: 'passive',
      color: '#d97706',
      defaults: {
        capacityMW: 700,
        capacityFactor: 1.0,
        costBasis: 'per_unit',
        costPerUnit: 200_000_000, // EUR per 700 MW VSC station
      },
      description: 'VSC back-to-back DC–AC converter, 700 MW per unit',
    },
    data_center: {
      label: 'Data Center',
      icon: '🖥',
      category: 'sink',
      color: '#475569',
      defaults: {
        capacityMW: 100,
        capacityFactor: 0.80,
        costBasis: 'per_mw',
        costPerMW: 8_000_000,   // EUR/MW IT load
      },
      description: 'High-density hyperscale data centre (consumer)',
    },
  },

  // ── Cable ────────────────────────────────────────────────────────────────
  CABLE: {
    VOLTAGE_KV: 320,                    // HVDC voltage
    CAPACITY_PER_CABLE_MW: 700,         // each 320 kV HVDC cable = 700 MW
    MAX_PARALLEL: 3,
    COST_PER_KM: {
      submarine: 1_500_000,  // EUR/km (installed, inc. laying)
      land:        600_000,  // EUR/km (land HVDC cable)
    },
    COLORS: {
      submarine: '#1d4ed8',
      land:      '#15803d',
    },
    // Polyline widths (px) indexed by parallelCount-1
    WIDTHS: [3, 5, 8],
    // Perpendicular offset in degrees for parallel cable rendering
    OFFSET_DEG: 0.004,
  },

  // ── App behaviour ────────────────────────────────────────────────────────
  AUTOSAVE_INTERVAL_MS: 30_000,
  AUTOSAVE_KEY: 'norsk_sokkelnett_autosave',

});
