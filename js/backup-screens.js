/* Fit Log: export, import and erase, and the screen shown when saved data can't be read. The
   checks themselves are in js/backup.js. Loaded after app.js and shares its top level. */
'use strict';

/* Backup validation
   The checks live in js/backup.js (FitBackup.validate). Returns an error string or null. */

function validateBackupShape(parsed) {
  return window.FitBackup.validate(parsed, { schemaVersion: SCHEMA_VERSION, macroKeys: MACRO_KEYS, todayIso: todayISO(), strengthKeys: S.STRENGTH_KEYS, activityKeys: Object.keys(S.ACTIVITY_LEVELS), goalKeys: Object.keys(S.GOAL_ADJUST) });
}

function exportBackup() {
  downloadJson(`fit-log-backup-${todayISO()}.json`, JSON.stringify(state, null, 2));
  state.settings.lastBackupAt = todayISO();
  state.settings.backupNudgeAfter = null;
  const days = state.settings.backupDays || [];
  if (!days.some((d) => d.slice(0, 7) === todayISO().slice(0, 7))) state.settings.backupDays = [...days, todayISO()];
  if (save()) renderHome();
  toast('Backup downloaded');
}

// Settings > Erase data. Removes the one storage key and reloads, so the app comes back
// exactly as on a first install (the setup guide). Nothing is sent anywhere; there is no
// other copy, which is why the dialog says so and offers a backup first.
function eraseAllData() {
  openModal(`
    <div class="modal-title-row"><h2>Erase all data?</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
    <p class="muted-text"><strong>This can&rsquo;t be reversed.</strong> Every exercise, entry, measurement, lab result, water and food log, habit, your profile and your settings will be deleted from this device, and Fit Log will start over from the setup guide.</p>
    <p class="muted-text">There is no other copy. Export a backup first if you might want your data back.</p>
    <button type="button" class="btn btn-secondary btn-block btn-icon-label" id="eraseExportBtn"><span data-icon="download"></span>Export a backup first</button>
    <div class="btn-row confirm-actions">
      <button class="btn btn-secondary" data-action="close-modal">Cancel</button>
      <button class="btn btn-danger-solid" id="eraseConfirmBtn">Erase everything</button>
    </div>
  `);
  hydrateStaticIcons();
  document.getElementById('eraseExportBtn').addEventListener('click', exportBackup);
  document.getElementById('eraseConfirmBtn').addEventListener('click', () => {
    try { localStorage.removeItem(BEFORE_UPGRADE_KEY); localStorage.removeItem(STORAGE_KEY); } catch (e) { warn('Could not erase: your browser blocked access to storage.'); return; }
    location.reload();
  });
}

// A real backup is well under a few MB; refuse absurd files before parsing them.
const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
// `fromSetup`: restoring from the first setup screen, where there is nothing to overwrite.
function importBackup(file, fromSetup = false) {
  if (file && file.size > MAX_IMPORT_BYTES) { warn("Can't import: that file is too large to be a Fit Log backup."); return; }
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      // Imported data is untrusted: check its shape in full before upgradeData() or state see it.
      const shapeError = validateBackupShape(parsed);
      if (shapeError) { warn(`Can't import: ${shapeError}`); return; }
      const restore = () => {
        // Kept so a failed write below can restore the in-memory state.
        const previousState = state;
        // Same pipeline as load(): older backups are upgraded additively, not rejected.
        try { state = upgradeData(parsed); } catch (e) { state = previousState; warn("Can't import: that backup could not be upgraded."); return; }
        if (!save()) { state = previousState; return; }
        setDrafts.clear();
        writeDrafts();
        labUI.reset();
        knownEarned = null;
        restoreSessions();
        document.getElementById('logDynamicFields').dataset.exercise = '';
        document.getElementById('logNote').value = '';
        applyTheme();
        if (fromSetup) {
          needsSetup = false;
          keepStorage();
          showAppChrome();
          switchTab('dashboard');
        }
        renderAll();
        toast('Backup imported');
      };
      if (fromSetup) restore();
      else confirmDialog('Replace all data?', 'Importing will overwrite everything currently in the app with this backup file.', 'Import', restore, { danger: true });
    } catch (e) {
      warn("That file doesn't look like a valid Fit Log backup.");
    }
  };
  reader.onerror = () => warn('Could not read that file.');
  reader.readAsText(file);
}

/* Data recovery screen
   Shown instead of the app when load() could not read an existing saved payload. It offers an
   explicit choice instead of discarding data that may be salvageable. */

function showRecoveryScreen() {
  hideAppChrome();
  switchTab('recover');
  document.getElementById('recoverExportBtn').addEventListener('click', () => {
    downloadJson(`fit-log-recovery-${todayISO()}.json`, rawCorrupt || '');
    toast('Recovery file downloaded');
  });
  document.getElementById('recoverResetBtn').addEventListener('click', () => {
    confirmDialog(
      'Permanently delete this data?',
      "This clears the data Fit Log couldn't read and starts fresh. Export a recovery file first if you haven't already. This can't be undone.",
      'Delete and start fresh',
      () => {
        try { localStorage.removeItem(BEFORE_UPGRADE_KEY); localStorage.removeItem(STORAGE_KEY); } catch (e) { warn('Could not erase: your browser blocked access to storage.'); return; }
        location.reload();
      },
      { danger: true }
    );
  });
}
