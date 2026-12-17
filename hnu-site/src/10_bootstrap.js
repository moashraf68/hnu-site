/**
 * 10_bootstrap.js - Application Bootstrap & Bandwidth-Protected Cloud Polling
 * Part of HNU Students For Egypt Platform
 */

// One-time auto-wipe of legacy test attendance from client localStorage
if (localStorage.getItem('cf_att_reset_v3') !== 'done') {
  localStorage.removeItem('cf_attendance');
  localStorage.removeItem('cf_events_archive');
  localStorage.removeItem('cf_active_qr');
  localStorage.removeItem('cf_deleted_archive_ids');
  localStorage.setItem('cf_att_reset_v3', 'done');
}

statics();
render();

// Bandwidth protection: public visitors on / ONLY sync gallery; authenticated users sync scoped data
(function initialSync() {
  const token = getAuthToken();
  const role = localStorage.getItem('cf_role');
  if (token && role) {
    syncWithCloud(true);
    if (role === 'STUDENT') {
      const userId = localStorage.getItem('cf_user_id');
      const user = getStore('cf_cur_user', null) || getUsers().find(u => u.id === userId);
      if (user) setTimeout(() => generateMemberQr(user), 150);
    }
  } else {
    syncGalleryWithCloud(true);
  }
})();

// --- Smart, Bandwidth-Protected Background Polling ---
let smartPollTimer = null;

function runSmartPolling() {
  if (smartPollTimer) clearInterval(smartPollTimer);

  smartPollTimer = setInterval(() => {
    if (document.hidden) return;

    const token = getAuthToken();
    const role = localStorage.getItem('cf_role');
    if (!token || !role) return;

    const path = location.pathname.replace(/\/+$/, "") || "/";

    // Landing page & public committees pages: ZERO POLLING
    if (path === '/' || path.startsWith('/committees')) return;

    // Member Portal (/portal): Only sync scoped attendance + active QR state
    if (path === '/portal' && role === 'STUDENT') {
      const activeQr = getStore("cf_active_qr", { active: false });
      const now = Date.now();
      const lastPoll = window._lastPortalPoll || 0;
      const minInterval = activeQr.active ? 15000 : 45000;
      if (now - lastPoll >= minInterval) {
        window._lastPortalPoll = now;
        syncAttendanceWithCloud();
      }
      return;
    }

    // Admin Panel (/admin): Poll active tab only
    if ((path === '/admin' || path === '/portal') && (role === 'ADMIN' || role === 'SUPER_ADMIN')) {
      const now = Date.now();
      if (typeof curAtab !== 'undefined' && curAtab === 'qr') {
        const lastAttPoll = window._lastAdminAttPoll || 0;
        if (now - lastAttPoll >= 15000) {
          window._lastAdminAttPoll = now;
          syncAttendanceWithCloud();
        }
      } else if (typeof curAtab !== 'undefined' && curAtab === 'sugs') {
        const lastSugPoll = window._lastAdminSugPoll || 0;
        if (now - lastSugPoll >= 60000) {
          window._lastAdminSugPoll = now;
          syncSuggestionsWithCloud();
        }
      } else if (typeof curAtab !== 'undefined' && curAtab === 'gallery') {
        const lastGalPoll = window._lastAdminGalPoll || 0;
        if (now - lastGalPoll >= 60000) {
          window._lastAdminGalPoll = now;
          syncGalleryWithCloud(false);
        }
      } else {
        const lastStdPoll = window._lastAdminStdPoll || 0;
        if (now - lastStdPoll >= 120000) {
          window._lastAdminStdPoll = now;
          if (typeof syncStudentsOnly === 'function') syncStudentsOnly();
        }
      }
    }
  }, 5000);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (smartPollTimer) clearInterval(smartPollTimer);
    smartPollTimer = null;
  } else {
    runSmartPolling();
    const token = getAuthToken();
    const role = localStorage.getItem('cf_role');
    const path = location.pathname.replace(/\/+$/, "") || "/";
    if (token && role && (path === '/portal' || path === '/admin')) {
      syncAttendanceWithCloud();
    }
  }
});

runSmartPolling();
