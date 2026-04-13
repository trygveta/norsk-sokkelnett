'use strict';

/* ─────────────────────────────────────────
   MAP — CesiumJS globe, entity management,
         interaction modes (select / cable / delete)
   ───────────────────────────────────────── */

const MapManager = (() => {

  let viewer = null;

  // Entity lookups
  const nodeEntities  = new Map(); // nodeId  → Cesium.Entity
  const cableGroups   = new Map(); // cableId → Cesium.Entity[]

  // Interaction state
  let mode             = 'select'; // 'select' | 'cable' | 'delete'
  let selectedId       = null;
  let selectedType     = null;     // 'node' | 'cable'
  let dragNodeId       = null;
  let isDragging       = false;
  let pendingFromId    = null;     // first node picked in cable mode
  let pendingLine      = null;     // floating preview polyline
  let mouseCartographic = null;    // live mouse position (cartographic)

  // Callbacks injected by main.js
  let cb = {};

  // ── Icon canvas ──────────────────────────────────────────────────────────
  function makeIconCanvas(type, selected) {
    const cfg  = CONFIG.NODE_TYPES[type];
    const S    = 56;
    const cvs  = document.createElement('canvas');
    cvs.width  = S;
    cvs.height = S;
    const ctx  = cvs.getContext('2d');
    const cx   = S / 2, cy = S / 2, r = 20;

    // Drop shadow
    ctx.shadowColor   = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur    = 7;
    ctx.shadowOffsetY = 3;

    // Circle fill
    ctx.fillStyle = cfg.color;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur  = 0;
    ctx.shadowOffsetY = 0;

    // Selection ring
    if (selected) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth   = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth   = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Emoji icon
    ctx.font          = Math.round(r * 0.88) + 'px serif';
    ctx.textAlign     = 'center';
    ctx.textBaseline  = 'middle';
    ctx.fillText(cfg.icon, cx, cy + 1);

    return cvs;
  }

  // ── Perpendicular offset helpers ─────────────────────────────────────────
  function perpUnit(lat1, lon1, lat2, lon2) {
    const dlat = lat2 - lat1;
    const dlon = lon2 - lon1;
    const len  = Math.sqrt(dlat * dlat + dlon * dlon) || 1e-10;
    return { dlat: -dlon / len, dlon: dlat / len };
  }

  /** Build Cartesian3[] for one parallel cable track. */
  function buildCablePositions(cable, idx, total) {
    const from = GridState.getNode(cable.fromId);
    const to   = GridState.getNode(cable.toId);
    if (!from || !to) return null;

    const offsets = [[0], [-0.5, 0.5], [-1, 0, 1]];
    const o       = (offsets[total - 1] || [0])[idx] * CONFIG.CABLE.OFFSET_DEG;
    const { dlat, dlon } = perpUnit(from.lat, from.lon, to.lat, to.lon);

    // Interpolate with intermediate points for smooth globe curve
    const pts = [];
    const steps = 8;
    for (let s = 0; s <= steps; s++) {
      const t   = s / steps;
      const lat = from.lat + (to.lat - from.lat) * t + dlat * o;
      const lon = from.lon + (to.lon - from.lon) * t + dlon * o;
      pts.push(lon, lat, 0);
    }
    return Cesium.Cartesian3.fromDegreesArrayHeights(pts);
  }

  // ── Entity management ────────────────────────────────────────────────────
  function addNodeEntity(node) {
    removeNodeEntity(node.id);
    const sel    = selectedId === node.id && selectedType === 'node';
    const canvas = makeIconCanvas(node.type, sel);

    const entity = viewer.entities.add({
      id:       'node_' + node.id,
      position: Cesium.Cartesian3.fromDegrees(node.lon, node.lat, 0),
      billboard: {
        image:            canvas,
        width:            56,
        height:           56,
        verticalOrigin:   Cesium.VerticalOrigin.BOTTOM,
        heightReference:  Cesium.HeightReference.CLAMP_TO_GROUND,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        pixelOffset: new Cesium.Cartesian2(0, 0),
      },
      label: {
        text:             node.name,
        font:             '12px "Segoe UI", sans-serif',
        fillColor:        Cesium.Color.WHITE,
        outlineColor:     Cesium.Color.BLACK,
        outlineWidth:     2,
        style:            Cesium.LabelStyle.FILL_AND_OUTLINE,
        verticalOrigin:   Cesium.VerticalOrigin.TOP,
        pixelOffset:      new Cesium.Cartesian2(0, 4),
        heightReference:  Cesium.HeightReference.CLAMP_TO_GROUND,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        translucencyByDistance: new Cesium.NearFarScalar(80_000, 1.0, 1_800_000, 0.0),
      },
    });
    entity._nodeId = node.id;
    nodeEntities.set(node.id, entity);
    return entity;
  }

  function removeNodeEntity(id) {
    const e = nodeEntities.get(id);
    if (e) { viewer.entities.remove(e); nodeEntities.delete(id); }
  }

  function addCableEntities(cable) {
    removeCableEntities(cable.id);
    const sel    = selectedId === cable.id && selectedType === 'cable';
    const color  = Cesium.Color.fromCssColorString(CONFIG.CABLE.COLORS[cable.cableType] || CONFIG.CABLE.COLORS.submarine);
    const hiColor = Cesium.Color.YELLOW;
    const count  = cable.parallelCount || 1;
    const width  = (CONFIG.CABLE.WIDTHS[count - 1] || 3) + (sel ? 2 : 0);

    const entities = [];
    for (let i = 0; i < count; i++) {
      const positions = buildCablePositions(cable, i, count);
      if (!positions) continue;
      const e = viewer.entities.add({
        id: 'cable_' + cable.id + '_' + i,
        polyline: {
          positions,
          width,
          material:     sel ? hiColor : color,
          clampToGround: true,
          arcType:      Cesium.ArcType.GEODESIC,
        },
      });
      e._cableId = cable.id;
      entities.push(e);
    }
    cableGroups.set(cable.id, entities);
    return entities;
  }

  function removeCableEntities(id) {
    const group = cableGroups.get(id);
    if (group) {
      group.forEach(e => viewer.entities.remove(e));
      cableGroups.delete(id);
    }
  }

  // ── Selection ────────────────────────────────────────────────────────────
  function applySelection(id, type) {
    const prevId   = selectedId;
    const prevType = selectedType;
    selectedId   = id;
    selectedType = type;

    // Re-render previously selected entity
    if (prevId && prevType === 'node')  { const n = GridState.getNode(prevId);  if (n) addNodeEntity(n); }
    if (prevId && prevType === 'cable') { const c = GridState.getCable(prevId); if (c) addCableEntities(c); }

    // Re-render newly selected entity
    if (id && type === 'node')  { const n = GridState.getNode(id);  if (n) addNodeEntity(n); }
    if (id && type === 'cable') { const c = GridState.getCable(id); if (c) addCableEntities(c); }
  }

  function deselect() {
    applySelection(null, null);
    cb.onDeselected && cb.onDeselected();
  }

  // ── Pending cable visual ─────────────────────────────────────────────────
  function removePendingLine() {
    if (pendingLine) {
      viewer.entities.remove(pendingLine);
      pendingLine = null;
    }
  }

  function cancelCable() {
    pendingFromId = null;
    removePendingLine();
    cb.onCableCancelled && cb.onCableCancelled();
  }

  function createPendingLine(fromNode) {
    removePendingLine();
    pendingLine = viewer.entities.add({
      id: '__pending_cable__',
      polyline: {
        positions: new Cesium.CallbackProperty(() => {
          if (!pendingFromId || !mouseCartographic) return [];
          const n = GridState.getNode(pendingFromId);
          if (!n) return [];
          return Cesium.Cartesian3.fromDegreesArray([
            n.lon, n.lat,
            mouseCartographic.lon, mouseCartographic.lat,
          ]);
        }, false),
        width: 3,
        material: new Cesium.PolylineDashMaterialProperty({
          color:          Cesium.Color.YELLOW,
          dashLength:     16,
          dashPattern:    255,
        }),
        clampToGround:  true,
        arcType:        Cesium.ArcType.GEODESIC,
      },
    });
  }

  // ── Screen → Cartographic ────────────────────────────────────────────────
  function screenToCartographic(x, y) {
    try {
      const ray = viewer.camera.getPickRay(new Cesium.Cartesian2(x, y));
      if (!ray) return null;
      const pos = viewer.scene.globe.pick(ray, viewer.scene);
      if (!pos) return null;
      const c = Cesium.Cartographic.fromCartesian(pos);
      return {
        lat: Cesium.Math.toDegrees(c.latitude),
        lon: Cesium.Math.toDegrees(c.longitude),
      };
    } catch (_) { return null; }
  }

  // ── Event handlers ───────────────────────────────────────────────────────
  function setupEvents() {
    const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);

    // ── LEFT CLICK ──────────────────────────────────────────────────────────
    handler.setInputAction((evt) => {
      const picked = viewer.scene.pick(evt.position);
      const entity = Cesium.defined(picked) ? picked.id : null;

      if (mode === 'select') {
        if (entity && entity._nodeId) {
          applySelection(entity._nodeId, 'node');
          cb.onNodeSelected && cb.onNodeSelected(entity._nodeId);
        } else if (entity && entity._cableId) {
          applySelection(entity._cableId, 'cable');
          cb.onCableSelected && cb.onCableSelected(entity._cableId);
        } else {
          deselect();
        }

      } else if (mode === 'cable') {
        if (entity && entity._nodeId) {
          const nodeId = entity._nodeId;
          if (!pendingFromId) {
            // First click — set origin
            pendingFromId = nodeId;
            createPendingLine(GridState.getNode(nodeId));
            cb.onCableFirstNode && cb.onCableFirstNode(nodeId);
          } else if (nodeId !== pendingFromId) {
            // Second click — create cable
            const cable = GridState.addCable(pendingFromId, nodeId);
            if (cable) {
              addCableEntities(cable);
              cb.onCableCreated && cb.onCableCreated(cable.id);
            }
            cancelCable();
          }
          // Clicking the same node again cancels
          else {
            cancelCable();
          }
        } else if (!entity || !entity._nodeId) {
          // Clicking empty space cancels only if first node is already set
          if (pendingFromId) cancelCable();
        }

      } else if (mode === 'delete') {
        if (entity && entity._nodeId) {
          const id         = entity._nodeId;
          const cableIds   = GridState.removeNode(id);
          removeNodeEntity(id);
          cableIds.forEach(cid => removeCableEntities(cid));
          if (selectedId === id) { selectedId = null; selectedType = null; }
          cb.onEntityDeleted && cb.onEntityDeleted(id, 'node', cableIds);
        } else if (entity && entity._cableId) {
          const id = entity._cableId;
          GridState.removeCable(id);
          removeCableEntities(id);
          if (selectedId === id) { selectedId = null; selectedType = null; }
          cb.onEntityDeleted && cb.onEntityDeleted(id, 'cable', []);
        }
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    // ── LEFT DOWN — start drag ──────────────────────────────────────────────
    handler.setInputAction((evt) => {
      if (mode !== 'select') return;
      const picked = viewer.scene.pick(evt.position);
      const entity = Cesium.defined(picked) ? picked.id : null;
      if (entity && entity._nodeId) {
        dragNodeId = entity._nodeId;
        isDragging = false;
        viewer.scene.screenSpaceCameraController.enableRotate    = false;
        viewer.scene.screenSpaceCameraController.enableTranslate = false;
        viewer.scene.screenSpaceCameraController.enableZoom      = false;
      }
    }, Cesium.ScreenSpaceEventType.LEFT_DOWN);

    // ── MOUSE MOVE — drag node + pending line ───────────────────────────────
    handler.setInputAction((evt) => {
      const pos = screenToCartographic(evt.endPosition.x, evt.endPosition.y);
      if (pos) mouseCartographic = pos;

      if (dragNodeId !== null && pos) {
        isDragging = true;
        GridState.moveNode(dragNodeId, pos.lat, pos.lon);
        const n = GridState.getNode(dragNodeId);
        if (n) addNodeEntity(n);
        // Refresh attached cables
        for (const cable of GridState.getCables().values()) {
          if (cable.fromId === dragNodeId || cable.toId === dragNodeId) {
            addCableEntities(cable);
          }
        }
      }
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

    // ── LEFT UP — end drag ─────────────────────────────────────────────────
    handler.setInputAction(() => {
      if (dragNodeId !== null) {
        viewer.scene.screenSpaceCameraController.enableRotate    = true;
        viewer.scene.screenSpaceCameraController.enableTranslate = true;
        viewer.scene.screenSpaceCameraController.enableZoom      = true;
        if (isDragging) {
          cb.onNodeMoved && cb.onNodeMoved(dragNodeId);
        }
        dragNodeId = null;
        isDragging = false;
      }
    }, Cesium.ScreenSpaceEventType.LEFT_UP);
  }

  // ── HTML5 drag-drop from sidebar ─────────────────────────────────────────
  function setupDragDrop() {
    const canvas = viewer.canvas;
    canvas.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    canvas.addEventListener('drop', e => {
      e.preventDefault();
      const type = e.dataTransfer.getData('text/plain');
      if (!type || !CONFIG.NODE_TYPES[type]) return;

      const rect  = canvas.getBoundingClientRect();
      const x     = e.clientX - rect.left;
      const y     = e.clientY - rect.top;
      const carto = screenToCartographic(x, y);
      if (!carto) return;

      const node = GridState.addNode(type, carto.lat, carto.lon);
      addNodeEntity(node);
      applySelection(node.id, 'node');
      cb.onNodeSelected && cb.onNodeSelected(node.id);
    });
  }

  // ── Public API ───────────────────────────────────────────────────────────
  return {
    init(callbacks) {
      cb = callbacks || {};

      // Suppress Ion errors — we use OSM tiles
      Cesium.Ion.defaultAccessToken = '';

      viewer = new Cesium.Viewer('cesiumContainer', {
        imageryProvider: new Cesium.UrlTemplateImageryProvider({
          url:          'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
          subdomains:   ['a', 'b', 'c'],
          minimumLevel: 0,
          maximumLevel: 19,
          credit:       new Cesium.Credit(
            '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            true
          ),
        }),
        terrainProvider:     new Cesium.EllipsoidTerrainProvider(),
        baseLayerPicker:     false,
        geocoder:            false,
        homeButton:          false,
        sceneModePicker:     false,
        timeline:            false,
        animation:           false,
        navigationHelpButton:false,
        fullscreenButton:    false,
        infoBox:             false,
        selectionIndicator:  false,
        requestRenderMode:   false,
      });

      // Hide credit container (we keep attribution in the tile credit)
      viewer.cesiumWidget.creditContainer.style.display = 'none';

      // Initial view: Norwegian coast
      viewer.camera.setView({
        destination: Cesium.Cartesian3.fromDegrees(
          CONFIG.INITIAL_CAMERA.lon,
          CONFIG.INITIAL_CAMERA.lat,
          CONFIG.INITIAL_CAMERA.height
        ),
      });

      setupEvents();
      setupDragDrop();
      return viewer;
    },

    // Entity updates (called after state changes)
    refreshNode(id)  { const n = GridState.getNode(id);  if (n) addNodeEntity(n); },
    refreshCable(id) { const c = GridState.getCable(id); if (c) addCableEntities(c); },

    addNodeEntity,
    removeNodeEntity,
    addCableEntities,
    removeCableEntities,

    /** Re-render everything from scratch (after load / new). */
    renderAll() {
      viewer.entities.removeAll();
      nodeEntities.clear();
      cableGroups.clear();
      selectedId   = null;
      selectedType = null;
      pendingFromId = null;
      pendingLine   = null;
      // Cables first (drawn under nodes)
      for (const cable of GridState.getCables().values()) addCableEntities(cable);
      for (const node  of GridState.getNodes().values())  addNodeEntity(node);
    },

    // Mode
    setMode(m) {
      mode = m;
      if (m !== 'cable') cancelCable();
      if (m !== 'select' && dragNodeId) {
        viewer.scene.screenSpaceCameraController.enableRotate    = true;
        viewer.scene.screenSpaceCameraController.enableTranslate = true;
        viewer.scene.screenSpaceCameraController.enableZoom      = true;
        dragNodeId = null;
        isDragging = false;
      }
    },
    getMode()         { return mode; },

    // Selection
    select(id, type)  { applySelection(id, type); },
    deselect,
    cancelCable,
    getSelectedId()   { return selectedId; },
    getSelectedType() { return selectedType; },
  };
})();
