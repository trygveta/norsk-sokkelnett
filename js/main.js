'use strict';

/* ─────────────────────────────────────────
   MAIN — initialise app, wire all modules
   ───────────────────────────────────────── */

(function initApp() {

  // ── Helper: show node props with update callback ─────────────────────────
  function openNodePanel(nodeId) {
    UIManager.showNodeProperties(nodeId, id => {
      MapManager.refreshNode(id);
      UIManager.updateSummary();
      IOManager.autosave();
    });
  }

  function openCablePanel(cableId) {
    UIManager.showCableProperties(cableId, id => {
      MapManager.refreshCable(id);
      UIManager.updateSummary();
      IOManager.autosave();
    });
  }

  // ── Initialise map with callbacks ────────────────────────────────────────
  MapManager.init({

    onNodeSelected(id) {
      openNodePanel(id);
    },

    onCableSelected(id) {
      openCablePanel(id);
    },

    onDeselected() {
      UIManager.showEmptyProperties();
    },

    onCableFirstNode(/* id */) {
      // First node picked — show "now click second node" hint
      UIManager.setCableSecondHintVisible(true);
    },

    onCableCancelled() {
      UIManager.setCableSecondHintVisible(false);
    },

    onCableCreated(id) {
      UIManager.setCableSecondHintVisible(false);
      MapManager.select(id, 'cable');
      openCablePanel(id);
      UIManager.updateSummary();
      UIManager.showToast('Cable created — edit properties in the panel', 'success', 2500);
      IOManager.autosave();
    },

    onNodeMoved(id) {
      // Refresh coords in properties panel if this node is selected
      if (MapManager.getSelectedId() === id && MapManager.getSelectedType() === 'node') {
        openNodePanel(id);
      }
      UIManager.updateSummary();
    },

    onEntityDeleted(id, type, cableIds) {
      UIManager.showEmptyProperties();
      UIManager.updateSummary();
      IOManager.autosave();
      if (cableIds.length > 0) {
        UIManager.showToast(
          'Node deleted — ' + cableIds.length + ' attached cable(s) removed', 'info'
        );
      } else {
        UIManager.showToast(type === 'node' ? 'Node deleted' : 'Cable deleted', 'info');
      }
    },
  });

  // ── Populate sidebar ─────────────────────────────────────────────────────
  UIManager.initSidebar();
  UIManager.updateSummary();

  // ── Mode buttons ─────────────────────────────────────────────────────────
  document.getElementById('btn-select').addEventListener('click', () => activateMode('select'));
  document.getElementById('btn-cable').addEventListener('click',  () => activateMode('cable'));
  document.getElementById('btn-delete').addEventListener('click', () => activateMode('delete'));

  function activateMode(m) {
    MapManager.setMode(m);
    UIManager.setActiveMode(m);
    UIManager.setCableHintVisible(m === 'cable');
    UIManager.setCableSecondHintVisible(false);
    if (m !== 'select') {
      MapManager.deselect();
      UIManager.showEmptyProperties();
    }
  }

  // ── Grid name ─────────────────────────────────────────────────────────────
  document.getElementById('grid-name').addEventListener('change', e => {
    GridState.setName(e.target.value);
  });

  // ── Save ──────────────────────────────────────────────────────────────────
  document.getElementById('btn-save').addEventListener('click', () => {
    GridState.setName(document.getElementById('grid-name').value);
    IOManager.saveGrid();
  });

  // ── Load ──────────────────────────────────────────────────────────────────
  document.getElementById('btn-load').addEventListener('click', () => {
    document.getElementById('file-input').click();
  });

  document.getElementById('file-input').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    IOManager.loadGridFromFile(file, () => {
      MapManager.renderAll();
      MapManager.deselect();
      UIManager.showEmptyProperties();
      UIManager.updateSummary();
    });
    e.target.value = '';   // allow re-selecting same file
  });

  // ── New grid ──────────────────────────────────────────────────────────────
  document.getElementById('btn-new').addEventListener('click', () => {
    const hasData = GridState.getNodes().size > 0 || GridState.getCables().size > 0;
    if (hasData && !confirm('Start a new grid? Unsaved changes will be lost.')) return;
    GridState.clear();
    document.getElementById('grid-name').value = 'Untitled Grid';
    MapManager.renderAll();
    MapManager.deselect();
    UIManager.showEmptyProperties();
    UIManager.updateSummary();
    IOManager.clearAutosave();
    UIManager.showToast('New grid started', 'info', 2000);
  });

  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  document.addEventListener('keydown', e => {
    // Don't fire shortcuts when typing in inputs
    const tag = document.activeElement?.tagName;
    const isInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (e.key === 'Escape') {
      if (MapManager.getMode() === 'cable') {
        MapManager.cancelCable();
        UIManager.setCableSecondHintVisible(false);
      } else {
        MapManager.deselect();
        UIManager.showEmptyProperties();
        activateMode('select');
      }
      return;
    }

    if (isInput) return;

    // S — select mode
    if (e.key === 's' || e.key === 'S') { activateMode('select'); return; }
    // C — cable mode
    if (e.key === 'c' || e.key === 'C') { activateMode('cable');  return; }
    // D — delete mode
    if (e.key === 'd' || e.key === 'D') { activateMode('delete'); return; }

    // Delete / Backspace — delete selected entity
    if (e.key === 'Delete' || e.key === 'Backspace') {
      const id   = MapManager.getSelectedId();
      const type = MapManager.getSelectedType();
      if (!id) return;

      if (type === 'node') {
        const cableIds = GridState.removeNode(id);
        MapManager.removeNodeEntity(id);
        cableIds.forEach(cid => MapManager.removeCableEntities(cid));
        MapManager.deselect();
        UIManager.showEmptyProperties();
        UIManager.updateSummary();
        IOManager.autosave();
        UIManager.showToast(
          cableIds.length > 0
            ? 'Node deleted — ' + cableIds.length + ' cable(s) removed'
            : 'Node deleted',
          'info'
        );
      } else if (type === 'cable') {
        GridState.removeCable(id);
        MapManager.removeCableEntities(id);
        MapManager.deselect();
        UIManager.showEmptyProperties();
        UIManager.updateSummary();
        IOManager.autosave();
        UIManager.showToast('Cable deleted', 'info');
      }
    }
  });

  // ── Autosave ──────────────────────────────────────────────────────────────
  IOManager.setupAutosave();

  // Offer to restore previous session
  IOManager.checkAutosave(() => {
    MapManager.renderAll();
    UIManager.updateSummary();
  });

})();
