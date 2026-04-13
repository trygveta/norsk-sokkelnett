'use strict';

/* ─────────────────────────────────────────
   IO — save / load / autosave
   ───────────────────────────────────────── */

const IOManager = (() => {

  function sanitiseFilename(name) {
    return (name || 'untitled')
      .replace(/[^a-z0-9_\-\s]/gi, '')
      .trim()
      .replace(/\s+/g, '_')
      .toLowerCase()
      || 'untitled';
  }

  // ── Save ─────────────────────────────────────────────────────────────────
  function saveGrid() {
    const name = GridState.getName();
    const json = GridState.toJSON();
    const blob = new Blob([json], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = sanitiseFilename(name) + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    UIManager.showToast('Saved: ' + sanitiseFilename(name) + '.json', 'success');
  }

  // ── Load ─────────────────────────────────────────────────────────────────
  function loadGridFromFile(file, onLoaded) {
    const reader = new FileReader();
    reader.onload = e => {
      try {
        GridState.fromJSON(e.target.result);
        document.getElementById('grid-name').value = GridState.getName();
        onLoaded();
        UIManager.showToast('Loaded: ' + GridState.getName(), 'success');
      } catch (err) {
        UIManager.showToast('Error loading file: ' + err.message, 'error', 5000);
      }
    };
    reader.onerror = () => UIManager.showToast('Could not read file', 'error');
    reader.readAsText(file);
  }

  // ── Autosave ─────────────────────────────────────────────────────────────
  function autosave() {
    try {
      localStorage.setItem(CONFIG.AUTOSAVE_KEY, GridState.toJSON());
      const t = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      UIManager.setAutosaveStatus('✓ ' + t, true);
    } catch (_) {
      UIManager.setAutosaveStatus('⚠ autosave failed', false);
    }
  }

  function setupAutosave() {
    setInterval(autosave, CONFIG.AUTOSAVE_INTERVAL_MS);
  }

  // ── Restore prompt ───────────────────────────────────────────────────────
  function checkAutosave(onRestore) {
    const raw = localStorage.getItem(CONFIG.AUTOSAVE_KEY);
    if (!raw) return;
    let data;
    try { data = JSON.parse(raw); } catch (_) { return; }
    if (!data || !data.nodes || data.nodes.length === 0) return;

    UIManager.showRestoreToast(data, () => {
      GridState.fromJSON(raw);
      document.getElementById('grid-name').value = GridState.getName();
      onRestore();
      UIManager.showToast('Session restored!', 'success');
    });
  }

  function clearAutosave() {
    localStorage.removeItem(CONFIG.AUTOSAVE_KEY);
  }

  return { saveGrid, loadGridFromFile, autosave, setupAutosave, checkAutosave, clearAutosave };
})();
