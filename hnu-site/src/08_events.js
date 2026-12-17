/**
 * 08_events.js - Delegated Event Listeners & Interactive UI Wiring
 * Part of HNU Students For Egypt Platform
 */

/* ---------- Portal & Admin event handlers ---------- */
app.addEventListener("click", async e => {
  if (e.target.closest("#btn-show-register") || e.target.closest("#btn-show-register-sub")) {
    curAuthMode = "register";
    history.replaceState(null, "", "/register");
    render("keep");
    return;
  }
  if (e.target.closest("#btn-show-login") || e.target.closest("#btn-show-login-sub")) {
    curAuthMode = "login";
    history.replaceState(null, "", "/login");
    render("keep");
    return;
  }

  // Profile Edit Toggles
  if (e.target.closest("#btn-toggle-edit-profile")) {
    isEditingProfile = !isEditingProfile;
    render("keep");
    return;
  }
  if (e.target.closest("#btn-close-edit-profile")) {
    isEditingProfile = false;
    render("keep");
    return;
  }

  // BI Committee Slicer
  const biComBtn = e.target.closest("[data-bi-com]");
  if (biComBtn) {
    biFilterCom = biComBtn.dataset.biCom;
    render("keep");
    return;
  }

  // Directory view mode switcher
  const viewModeBtn = e.target.closest("[data-view-mode]");
  if (viewModeBtn) {
    memberViewMode = viewModeBtn.dataset.viewMode;
    render("keep");
    return;
  }

  if (e.target.closest("#btn-print-attendance")) {
    printAttendanceReport();
    return;
  }
  if (e.target.closest("#btn-export-attendance-csv")) {
    exportAttendanceCSV();
    return;
  }
  if (e.target.closest("#btn-print-students")) {
    printStudentsDirectory();
    return;
  }
  if (e.target.closest("#btn-export-students-csv")) {
    exportStudentsCSV();
    return;
  }

  // Photo zoom for admin & members
  const avZoom = e.target.closest(".av-zoom-btn");
  if (avZoom) {
    e.preventDefault();
    e.stopPropagation();
    const photo = avZoom.dataset.photo || avZoom.querySelector("img")?.src;
    const name = avZoom.dataset.name || avZoom.querySelector("img")?.alt || "";
    if (photo) {
      openMemberPhoto(photo, name);
    }
    return;
  }

  // Bio modal
  const bioBtnEl = e.target.closest(".av-bio-btn, [data-bio]");
  if (bioBtnEl && !e.target.closest("#bio-modal")) {
    e.preventDefault();
    const bioKey = bioBtnEl.dataset.bio;
    if (bioKey) openBioModal(bioKey);
    return;
  }
  if (e.target.closest("#bio-modal-x") || e.target === document.getElementById("bio-modal")) {
    closeBioModal();
    return;
  }

  // QR Scanner buttons
  if (e.target.closest("#btn-open-qr-scanner")) {
    await startQrScanner();
    return;
  }
  if (e.target.closest("#btn-close-qr-scanner")) {
    stopQrScanner();
    return;
  }

  const atab = e.target.closest("[data-atab]");
  if (atab) { curAtab = atab.dataset.atab; render("keep"); return; }

  const pwBtn = e.target.closest(".pw-toggle-btn");
  if (pwBtn) {
    const inp = pwBtn.parentElement.querySelector("input");
    if (inp) {
      if (inp.type === "password") {
        inp.type = "text";
        pwBtn.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>';
      } else {
        inp.type = "password";
        pwBtn.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
      }
    }
    return;
  }

  if (e.target.closest("#logout-btn")) {
    const isAr = lang === "ar";
    if (confirm(isAr ? "هل أنت متأكد من رغبتك في تسجيل الخروج من الحساب؟" : "Are you sure you want to log out?")) {
      apiFetch('/api/auth?action=logout', { method: 'POST' }).catch(() => {});
      clearAuthSession();
      curAuthMode = "login";
      statics();
      go("/portal");
    }
    return;
  }

  // Admin stops QR → archive attendees then clear
  if (e.target.closest("#btn-stop-qr") || e.target.closest("#btn-stop-qr-2")) {
    const isAr = lang === "ar";
    if (!confirm(isAr ? "هل تريد إنهاء الفعالية الحالية وإيقاف الـ QR وأرشفة سجلات الحضور؟" : "End event, stop QR and archive attendance records?")) return;
    const stopBtn = e.target.closest("#btn-stop-qr") || e.target.closest("#btn-stop-qr-2");
    if (stopBtn) { stopBtn.disabled = true; stopBtn.textContent = isAr ? 'جاري الإنهاء...' : 'Stopping...'; }

    const activeQr = getStore("cf_active_qr", {});
    const attendances = getStore("cf_attendance", []);
    const eventsArchive = getStore("cf_events_archive", INIT_EVENTS_ARCHIVE);

    let enrichedAttendees = [];
    if (activeQr.title) {
      const users = getUsers();
      enrichedAttendees = attendances
        .filter(a => (a.event || a.eventTitle) === activeQr.title)
        .map(a => {
          const u = users.find(x => x.id === a.studentId) || {};
          const rawPhoto = a.photo || u.photo || "";
          return {
            studentId: a.studentId,
            studentName: a.studentName || a.name || u.name || "—",
            college: a.college || u.college || "—",
            committee: a.committee || a.com || u.com || "—",
            year: a.year || u.year || "—",
            phone: a.phone || u.phone || "—",
            nid: a.nid || u.nid || "—",
            photo: rawPhoto.startsWith("data:") ? "" : rawPhoto,
            time: a.time,
            date: a.date
          };
        });
    }

    const archivePayload = activeQr.title ? {
      title: activeQr.title,
      date: new Date().toLocaleDateString('ar-EG'),
      time: new Date().toLocaleTimeString('ar-EG'),
      attendees: enrichedAttendees
    } : null;

    try {
      await apiFetch('/api/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'STOP_QR',
          archiveData: archivePayload
        })
      });
    } catch (err) {}

    if (archivePayload) {
      eventsArchive.unshift({
        id: "ev-" + Date.now(),
        title: archivePayload.title,
        date: archivePayload.date,
        time: archivePayload.time,
        totalAttendees: enrichedAttendees.length,
        attendees: enrichedAttendees
      });
      setStore("cf_events_archive", eventsArchive);
    }
    setStore("cf_attendance", []);
    setStore("cf_active_qr", { active: false, title: "", image: "", sessionToken: "" });
    render("keep");
    return;
  }

  const toggleSug = e.target.closest("[data-toggle-sug]");
  if (toggleSug) {
    const id = toggleSug.dataset.toggleSug;
    const sugs = getStore("cf_sugs", []);
    const item = sugs.find(x => x.id === id);
    if (item) {
      item.done = !item.done;
      setStore("cf_sugs", sugs);
      render("keep");
      try {
        await apiFetch('/api/suggestions', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id })
        });
      } catch (err) {
        console.warn('Suggestion status update notice:', err);
      }
    }
    return;
  }

  const delSug = e.target.closest("[data-delete-sug]");
  if (delSug) {
    const id = delSug.dataset.deleteSug;
    const isAr = lang === "ar";
    if (!confirm(isAr ? "هل أنت متأكد من رغبتك في مسح هذا المقترح نهائياً من قاعدة البيانات؟" : "Are you sure you want to permanently delete this suggestion?")) {
      return;
    }
    delSug.disabled = true;
    delSug.textContent = isAr ? 'جاري المسح...' : 'Deleting...';
    try {
      const res = await apiFetch(`/api/suggestions?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id })
      });
      const data = await res.json();
      if (data.success) {
        let sugs = getStore("cf_sugs", []).filter(x => x.id !== id);
        setStore("cf_sugs", sugs);
        render("keep");
      } else {
        alert(data.error || (isAr ? "فشل مسح المقترح." : "Failed to delete suggestion."));
        delSug.disabled = false;
        delSug.textContent = isAr ? 'مسح' : 'Delete';
      }
    } catch (e) {
      alert(isAr ? "حدث خطأ في الاتصال بالخادم." : "Connection failed.");
      delSug.disabled = false;
      delSug.textContent = isAr ? 'مسح' : 'Delete';
    }
    return;
  }

  if (e.target.closest("#btn-sync-sugs-now")) {
    const btn = e.target.closest("#btn-sync-sugs-now");
    const isAr = lang === "ar";
    btn.disabled = true;
    btn.textContent = isAr ? 'جاري التحديث...' : 'Syncing...';
    await syncSuggestionsWithCloud(true);
    btn.disabled = false;
    btn.textContent = isAr ? 'تم التحديث' : 'Synced';
    render("keep");
    setTimeout(() => {
      if (btn) btn.textContent = isAr ? 'تحديث المقترحات' : 'Refresh Suggestions';
    }, 2000);
    return;
  }

  const editGalleryItemBtn = e.target.closest("[data-edit-gallery-item]");
  if (editGalleryItemBtn) {
    editingGalleryItemId = editGalleryItemBtn.dataset.editGalleryItem || "";
    render("keep");
    return;
  }

  if (e.target.closest("[data-cancel-edit-gallery]")) {
    editingGalleryItemId = "";
    render("keep");
    return;
  }

  const delGalleryItem = e.target.closest("[data-delete-gallery-item]");
  if (delGalleryItem) {
    const id = delGalleryItem.dataset.deleteGalleryItem;
    const itemUrl = delGalleryItem.dataset.itemUrl || "";
    const isAr = lang === "ar";
    const curUserId = localStorage.getItem("cf_user_id");
    const curUser = getStore("cf_cur_user", null) || getUsers().find(u => u.id === curUserId);
    if (!curUser || (!curUser.isSuperAdmin && curUser.role !== 'SUPER_ADMIN')) {
      alert(isAr ? "عذراً، صلاحية حذف عناصر المعرض مقتصرة حصرياً على المشرف العام." : "Unauthorized: Super Admin only.");
      return;
    }
    if (!confirm(isAr ? "هل أنت متأكد من رغبتك في حذف هذا العنصر نهائياً من المعرض وقاعدة البيانات؟" : "Are you sure you want to permanently delete this item from the gallery and database?")) {
      return;
    }
    delGalleryItem.disabled = true;
    delGalleryItem.textContent = isAr ? 'جاري الحذف...' : 'Deleting...';
    try {
      const payload = itemUrl && !itemUrl.startsWith('data:') ? { id, url: itemUrl } : { id };
      const res = await apiFetch(`/api/gallery?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await safeJsonResponse(res);
      if (res.ok && data.success) {
        if (Array.isArray(data.items)) {
          saveGalleryItems(data.items);
        } else {
          const gal = getGalleryItems().filter(x => x.id !== id && (!itemUrl || x.url !== itemUrl) && x.url !== id);
          saveGalleryItems(gal);
        }
        if (editingGalleryItemId === id) editingGalleryItemId = "";
        if (typeof window !== "undefined") window._cfGalleryFlash = isAr ? "تم حذف العنصر وتحديث المعرض السحابي فوراً." : "Item deleted from cloud gallery.";
        render("keep");
      } else {
        alert(data.error || (isAr ? "فشل حذف العنصر." : "Failed to delete item."));
        delGalleryItem.disabled = false;
        delGalleryItem.textContent = isAr ? 'حذف من المعرض' : 'Delete';
      }
    } catch (err) {
      alert(isAr ? "حدث خطأ في الاتصال بالخادم." : "Connection failed.");
      delGalleryItem.disabled = false;
      delGalleryItem.textContent = isAr ? 'حذف من المعرض' : 'Delete';
    }
    return;
  }

  if (e.target.closest("#btn-sync-gallery-now")) {
    const btn = e.target.closest("#btn-sync-gallery-now");
    const isAr = lang === "ar";
    btn.disabled = true;
    btn.textContent = isAr ? 'جاري التحديث...' : 'Syncing...';
    await syncGalleryWithCloud(true);
    btn.disabled = false;
    btn.textContent = isAr ? 'تم التحديث' : 'Synced';
    render("keep");
    setTimeout(() => {
      const freshBtn = $("#btn-sync-gallery-now");
      if (freshBtn) freshBtn.textContent = isAr ? 'تحديث المعرض' : 'Refresh Gallery';
    }, 2000);
    return;
  }

  const evalStd = e.target.closest("[data-eval-std]");
  if (evalStd) {
    selectedEvalStudentId = evalStd.dataset.evalStd;
    curAtab = "evals";
    render("keep");
    return;
  }

  const toggleAdmin = e.target.closest("[data-toggle-admin]");
  if (toggleAdmin) {
    const sid = toggleAdmin.dataset.toggleAdmin;
    const users = getUsers();
    const s = users.find(u => u.id === sid);
    const curUserId = localStorage.getItem("cf_user_id");
    const curUser = getStore("cf_cur_user", null) || users.find(u => u.id === curUserId);
    const isAr = lang === "ar";

    if (!curUser || (!curUser.isSuperAdmin && curUser.role !== 'SUPER_ADMIN')) {
      alert(isAr ? 'عذراً، صلاحية تعيين وسحب الأدمن مقتصرة حصرياً على المشرف العام.' : 'Only the Super Admin can promote or demote admins.');
      return;
    }

    if (s) {
      const newRole = s.role === 'ADMIN' ? 'STUDENT' : 'ADMIN';
      const origLabel = toggleAdmin.textContent;
      toggleAdmin.disabled = true;
      toggleAdmin.textContent = isAr ? 'جاري التحديث...' : 'Updating...';

      try {
        const res = await apiFetch('/api/students', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: s.id, role: newRole })
        });
        const data = await safeJsonResponse(res);
        if (res.ok && data.success) {
          s.role = newRole;
          saveUsers(users);
          render("keep");
        } else {
          alert(data.error || (isAr ? 'فشل تحديث الصلاحية في قاعدة البيانات.' : 'Failed to update role in cloud.'));
          toggleAdmin.disabled = false;
          toggleAdmin.textContent = origLabel;
        }
      } catch (err) {
        alert(isAr ? 'تعذر الاتصال بالخادم.' : 'Connection failed.');
        toggleAdmin.disabled = false;
        toggleAdmin.textContent = origLabel;
      }
    }
    return;
  }

  if (e.target.closest("#btn-sync-cloud-now")) {
    const isAr = lang === "ar";
    const btn = e.target.closest("#btn-sync-cloud-now");
    btn.disabled = true;
    btn.textContent = isAr ? 'جاري المزامنة...' : 'Syncing...';
    await syncWithCloud(true);
    btn.disabled = false;
    btn.textContent = isAr ? 'تم التحديث بنجاح' : 'Synced';
    setTimeout(() => {
      if (btn) btn.textContent = isAr ? 'تحديث فوري من قاعدة البيانات' : 'Sync Live';
    }, 2000);
    return;
  }

  // Delete Member Permanently
  const delStd = e.target.closest("[data-delete-student]");
  if (delStd) {
    const sid = delStd.dataset.deleteStudent;
    const sname = delStd.dataset.studentName || 'هذا العضو';
    const snid = delStd.dataset.studentNid || '';
    const isAr = lang === "ar";

    if (!confirm(isAr 
      ? `تحذير نهائي:\nهل أنت متأكد من رغبتك في حذف العضو (${sname}) نهائياً؟\nسيتم مسح حسابه وسجلات حضوره وتقييماته من قاعدة البيانات بالكامل.` 
      : `Are you sure you want to permanently erase member (${sname})? All data will be deleted.`)) {
      return;
    }

    delStd.disabled = true;
    delStd.textContent = isAr ? 'جاري الحذف...' : 'Deleting...';

    try {
      const res = await apiFetch(`/api/students?id=${encodeURIComponent(sid)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: sid })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || (isAr ? 'فشل حذف العضو من قاعدة البيانات.' : 'Failed to delete member from cloud.'));
        delStd.disabled = false;
        delStd.textContent = isAr ? 'حذف' : 'Delete';
        return;
      }
    } catch (err) {
      alert(isAr ? 'حدث خطأ أثناء الاتصال بالسيرفر.' : 'Connection error.');
      delStd.disabled = false;
      delStd.textContent = isAr ? 'حذف' : 'Delete';
      return;
    }

    let currentUsers = getUsers().filter(u => u.id !== sid && u.nid !== snid);
    saveUsers(currentUsers);

    let currentAtts = getStore("cf_attendance", []).filter(a => a.studentId !== sid && a.nid !== snid);
    setStore("cf_attendance", currentAtts);

    let currentArchive = getStore("cf_events_archive", []);
    currentArchive.forEach(ev => {
      if (ev.attendees) {
        ev.attendees = ev.attendees.filter(a => a.studentId !== sid && a.nid !== snid);
        ev.totalAttendees = ev.attendees.length;
      }
    });
    setStore("cf_events_archive", currentArchive);

    alert(isAr ? `تم حذف العضو (${sname}) وكافة بياناته نهائياً من قاعدة البيانات.` : `Member and all records deleted permanently.`);
    render("keep");
    return;
  }

  if (e.target.closest("#btn-clear-eval-search")) {
    evalSearchQuery = "";
    selectedEvalStudentId = "";
    render("keep");
    return;
  }

  const selectEvalStd = e.target.closest("[data-select-eval-std]");
  if (selectEvalStd) {
    selectedEvalStudentId = selectEvalStd.dataset.selectEvalStd;
    render("keep");
    return;
  }

  const toggleEventArchive = e.target.closest("[data-toggle-event-archive]");
  if (toggleEventArchive) {
    const eid = toggleEventArchive.dataset.toggleEventArchive;
    openedEventArchiveId = openedEventArchiveId === eid ? "" : eid;
    render("keep");
    return;
  }

  const exportEventCsv = e.target.closest("[data-export-event-csv]");
  if (exportEventCsv) {
    exportArchivedEventCSV(exportEventCsv.dataset.exportEventCsv);
    return;
  }

  const printEvent = e.target.closest("[data-print-event]");
  if (printEvent) {
    printArchivedEventSheet(printEvent.dataset.printEvent);
    return;
  }

  const deleteEvent = e.target.closest("[data-delete-event]");
  if (deleteEvent) {
    const isAr = lang === "ar";
    if (!confirm(isAr ? "هل تريد حذف كشف هذه الفعالية نهائياً من الأرشيف السحابي؟" : "Permanently delete this event from archive?")) return;
    const eid = deleteEvent.dataset.deleteEvent;

    deleteEvent.disabled = true;
    deleteEvent.textContent = isAr ? 'جاري الحذف...' : 'Deleting...';

    let deletedIds = getStore("cf_deleted_archive_ids", []);
    if (!deletedIds.includes(eid)) {
      deletedIds.push(eid);
      setStore("cf_deleted_archive_ids", deletedIds);
    }

    try {
      await apiFetch('/api/attendance', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ archiveId: eid, id: eid })
      });
    } catch (err) {
      console.warn('Archive delete error:', err);
    }

    const archive = getStore("cf_events_archive", []);
    const updated = archive.filter(ev => ev.id !== eid);
    setStore("cf_events_archive", updated);
    if (openedEventArchiveId === eid) openedEventArchiveId = "";
    render("keep");
    return;
  }

  const clearAllAttBtn = e.target.closest("#btn-clear-all-attendance");
  if (clearAllAttBtn) {
    const isAr = lang === "ar";
    if (!confirm(isAr ? "هل أنت متأكد من تصفية وحذف كامل سجلات وأرشيف الحضور؟ لن يمكن التراجع عن هذا الإجراء." : "Are you sure you want to clear all attendance records and archives?")) return;

    clearAllAttBtn.disabled = true;
    clearAllAttBtn.textContent = isAr ? 'جاري التصفية...' : 'Clearing...';

    try {
      const res = await apiFetch('/api/attendance', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clearAll: true })
      });
      const data = await res.json();
      if (data.success) {
        setStore("cf_attendance", []);
        setStore("cf_events_archive", []);
        setStore("cf_active_qr", { active: false, title: "", image: "", sessionToken: "" });
        setStore("cf_deleted_archive_ids", []);
        alert(isAr ? "تم مسح وتصفية جميع سجلات وأرشيف الحضور بنجاح!" : "All attendance records cleared!");
        render("keep");
      } else {
        alert(data.error || (isAr ? "فشل المسح." : "Failed to clear."));
        clearAllAttBtn.disabled = false;
        clearAllAttBtn.textContent = isAr ? 'تصفية سجل الحضور بالكامل' : 'Clear All History';
      }
    } catch (err) {
      alert(isAr ? "خطأ في الاتصال بالخادم." : "Connection error.");
      clearAllAttBtn.disabled = false;
    }
    return;
  }
});

function compressAndResizeImage(file, maxDim, callback, quality = 0.80, maxChars = 0) {
  const reader = new FileReader();
  reader.onload = function(e) {
    const img = new Image();
    img.onload = function() {
      let w = img.width, h = img.height;
      if (w > h) {
        if (w > maxDim) { h = Math.round((h * maxDim) / w); w = maxDim; }
      } else {
        if (h > maxDim) { w = Math.round((w * maxDim) / h); h = maxDim; }
      }
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, w, h);
      let q = quality;
      let out = canvas.toDataURL("image/jpeg", q);
      while (maxChars > 0 && out.length > maxChars && q > 0.45) {
        q = Math.max(0.45, q - 0.12);
        out = canvas.toDataURL("image/jpeg", q);
      }
      callback(out);
    };
    img.onerror = function() { callback(null); };
    img.src = e.target.result;
  };
  reader.onerror = function() { callback(null); };
  reader.readAsDataURL(file);
}

app.addEventListener("change", e => {
  if (e.target.id === "photo-file-input") {
    const file = e.target.files && e.target.files[0];
    if (file) {
      compressAndResizeImage(file, 280, base64 => {
        if (!base64) return;
        regPhotoBase64 = base64;
        const box = $("#photo-preview-box");
        if (box) box.innerHTML = `<img src="${regPhotoBase64}" alt="Preview" style="width:100%;height:100%;object-fit:cover">`;
      }, 0.76);
    }
  }

  if (e.target.id === "edit-photo-file-input") {
    const file = e.target.files && e.target.files[0];
    if (file) {
      compressAndResizeImage(file, 280, base64 => {
        if (!base64) return;
        editPhotoBase64 = base64;
        const box = $("#edit-photo-preview-box");
        if (box) box.innerHTML = `<img src="${editPhotoBase64}" alt="Preview" style="width:100%;height:100%;object-fit:cover">`;
      }, 0.76);
    }
  }

  if (e.target.id === "gallery-media-type") {
    const val = e.target.value;
    const fileWrap = $("#gallery-file-wrap");
    const vidWrap = $("#gallery-video-wrap");
    if (fileWrap && vidWrap) {
      fileWrap.style.display = val === "IMAGE" ? "block" : "none";
      vidWrap.style.display = val === "VIDEO" ? "block" : "none";
    }
  }

  if (e.target.id === "gallery-file-input") {
    const file = e.target.files && e.target.files[0];
    const prevCont = $("#gallery-preview-container");
    const prevImg = $("#gallery-preview-img");
    if (file) {
      const reader = new FileReader();
      reader.onload = ev => {
        if (prevImg) prevImg.src = ev.target.result;
        if (prevCont) prevCont.style.display = "block";
      };
      reader.readAsDataURL(file);
    } else {
      if (prevCont) prevCont.style.display = "none";
    }
  }

  if (e.target.name === "video_source_mode") {
    const isFile = e.target.value === "file";
    const fileSub = $("#video-file-subwrap");
    const urlSub = $("#video-url-subwrap");
    if (fileSub && urlSub) {
      fileSub.style.display = isFile ? "block" : "none";
      urlSub.style.display = isFile ? "none" : "block";
    }
  }

  if (e.target.id === "gallery-video-file-input") {
    const file = e.target.files && e.target.files[0];
    const prevCont = $("#gallery-video-preview-container");
    const prevVid = $("#gallery-video-preview-el");
    const msgEl = $("#gallery-form-msg");
    if (file) {
      const maxBytes = 3.0 * 1024 * 1024;
      if (file.size > maxBytes) {
        const sizeMB = (file.size / (1024 * 1024)).toFixed(1);
        if (msgEl) {
          msgEl.innerHTML = lang === "ar"
            ? `حجم ملف الفيديو (${sizeMB} ميجا) يتجاوز الحد المسموح للرفع المباشر (3 ميجا).<br>يُرجى اختيار <b>(رابط من أي منصة)</b> ووضع رابط الفيديو من فيسبوك أو يوتيوب أو تيك توك وسيعمل بأعلى جودة وبدون أي حد للحجم!`
            : `Video size (${sizeMB}MB) exceeds the 3MB direct limit. Please use the video link option.`;
          msgEl.style.color = 'var(--low-fg)';
        }
        e.target.value = '';
        if (prevCont) prevCont.style.display = "none";
        return;
      }
      if (msgEl) msgEl.textContent = '';
      const objUrl = URL.createObjectURL(file);
      if (prevVid) prevVid.src = objUrl;
      if (prevCont) prevCont.style.display = "block";
    } else {
      if (prevCont) prevCont.style.display = "none";
    }
  }
});

// Form Submissions
app.addEventListener("submit", async e => {
  // 1. Unified Login Form
  const loginForm = e.target.closest("#unified-login-form");
  if (loginForm) {
    e.preventDefault();
    const isAr = lang === "ar";
    const msg = $("#login-msg");
    const submitBtn = loginForm.querySelector("button[type=submit]");

    if (lockoutSecondsRemaining > 0) {
      msg.className = "msg bad";
      msg.textContent = isAr 
        ? `تم قفل محاولات تسجيل الدخول مؤقتاً لحماية حسابك. يرجى الانتظار (${lockoutSecondsRemaining}) ثانية.`
        : `Too many failed attempts. Please wait (${lockoutSecondsRemaining})s before retrying.`;
      return;
    }

    const nid = normalizeDigits(loginForm.nid.value);
    const pw = loginForm.pw.value.trim();

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.classList.add("loading");
      submitBtn.innerHTML = `<span class="spinner"></span> ${isAr ? 'جاري التحقق من الهوية والصلاحيات...' : 'Authenticating...'}`;
    }
    msg.className = "msg";
    msg.textContent = isAr ? "جاري تسجيل الدخول..." : "Signing in...";

    let authenticatedUser = null;
    let authToken = "";
    let serverError = "";

    try {
      const res = await fetch('/api/auth?action=login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nid, pw })
      });
      const data = await res.json();
      if (res.ok && data.success && data.user && data.token) {
        authenticatedUser = data.user;
        authToken = data.token;
      } else {
        serverError = data.error || (isAr ? 'فشل تسجيل الدخول.' : 'Authentication failed.');
      }
    } catch (apiErr) {
      serverError = isAr ? 'تعذر الاتصال بالسيرفر، يرجى التحقق من الإنترنت.' : 'Network error. Please retry.';
    }

    if (authenticatedUser && authToken) {
      loginAttempts = 0;
      msg.className = "msg";
      msg.textContent = isAr ? "تم التحقق بنجاح! جاري الدخول للوحة التحكم..." : "Authenticated! Redirecting...";

      setAuthToken(authToken);
      const cleanUser = { ...authenticatedUser };
      delete cleanUser.pw;

      const users = getUsers();
      const existingIdx = users.findIndex(u => u.id === cleanUser.id || u.nid === cleanUser.nid);
      if (cleanUser.role !== 'SUPER_ADMIN') {
        if (existingIdx >= 0) users[existingIdx] = { ...users[existingIdx], ...cleanUser };
        else users.unshift(cleanUser);
        saveUsers(users);
      }

      setStore("cf_cur_user", cleanUser);
      localStorage.setItem("cf_role", cleanUser.role);
      localStorage.setItem("cf_user_id", cleanUser.id);
      localStorage.setItem("cf_user_name", cleanUser.name);

      statics();
      setTimeout(() => {
        const isAdmin = cleanUser.role === "ADMIN" || cleanUser.role === "SUPER_ADMIN" || cleanUser.isSuperAdmin;
        history.replaceState(null, "", isAdmin ? "/admin" : "/portal");
        render();
        syncWithCloud(true);
      }, 250);
    } else {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.classList.remove("loading");
        submitBtn.textContent = isAr ? 'تسجيل الدخول' : 'Sign In';
      }
      loginAttempts++;
      if (loginAttempts >= 5) {
        lockoutSecondsRemaining = 60;
        if (submitBtn) submitBtn.disabled = true;
        msg.className = "msg bad";
        msg.textContent = isAr 
          ? `تم قفل محاولات الدخول مؤقتاً لمدة 60 ثانية لحماية الحساب من التخمين.`
          : `Temporarily locked for 60 seconds due to repeated failed attempts.`;

        clearInterval(lockoutTimer);
        lockoutTimer = setInterval(() => {
          lockoutSecondsRemaining--;
          if (lockoutSecondsRemaining <= 0) {
            clearInterval(lockoutTimer);
            loginAttempts = 0;
            if (submitBtn) submitBtn.disabled = false;
            msg.className = "msg";
            msg.textContent = isAr ? "يمكنك الآن المحاولة مجدداً." : "You can try logging in now.";
          } else {
            msg.textContent = isAr 
              ? `متبقي (${lockoutSecondsRemaining}) ثانية لفك القفل المؤقت...`
              : `Locked. (${lockoutSecondsRemaining})s remaining...`;
          }
        }, 1000);
      } else {
        const remaining = 5 - loginAttempts;
        msg.className = "msg bad";
        msg.textContent = (serverError ? serverError + " " : (isAr ? "الرقم القومي أو كلمة المرور غير صحيحة. " : "Invalid National ID or password. ")) + (isAr 
          ? `(محاولات متبقية قبل القفل: ${remaining})`
          : `(${remaining} attempts left)`);
      }
    }
    return;
  }

  // 2. Register Form
  const regForm = e.target.closest("#unified-register-form");
  if (regForm) {
    e.preventDefault();
    const isAr = lang === "ar";
    const fullName = regForm.fullName.value.trim();
    const nid = normalizeDigits(regForm.nid.value);
    const pw = regForm.pw.value.trim();
    const pwConfirm = regForm.pwConfirm.value.trim();
    const phone = normalizeDigits(regForm.phone.value);
    const email = (regForm.email && regForm.email.value.trim()) || "";
    const college = regForm.college.value;
    const year = regForm.year.value;
    const com = regForm.com.value;
    const msg = $("#reg-msg");
    const submitBtn = regForm.querySelector("button[type=submit]");

    if (pw !== pwConfirm) {
      msg.className = "msg bad";
      msg.textContent = isAr ? "كلمة المرور وتأكيدها غير متطابقين." : "Passwords do not match.";
      return;
    }
    if (!/^[0-9]{14}$/.test(nid)) {
      msg.className = "msg bad";
      msg.textContent = isAr ? "الرقم القومي يجب أن يتكون من 14 رقماً بالضبط." : "National ID must be exactly 14 digits.";
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.classList.add("loading");
      submitBtn.innerHTML = `<span class="spinner"></span> ${isAr ? 'جاري إنشاء الحساب وتفعيل العضوية...' : 'Creating account...'}`;
    }
    msg.className = "msg";
    msg.textContent = "";

    let photoUrl = "/assets/images/logo-nobg.png?v=3";
    if (regPhotoBase64 && regPhotoBase64.startsWith("data:")) {
      photoUrl = await uploadMediaIfConfigured(regPhotoBase64, "hnu-avatars", "image");
    }

    try {
      const res = await fetch('/api/auth?action=register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: sanitize(fullName),
          nid: sanitize(nid),
          pw,
          phone: sanitize(phone),
          email: sanitize(email),
          college: sanitize(college),
          year: sanitize(year),
          com: sanitize(com),
          photo: photoUrl
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.user || !data.token) {
        msg.className = "msg bad";
        msg.textContent = data.error || (isAr ? "تعذر إنشاء الحساب، يرجى مراجعة البيانات والمحاولة مجدداً." : "Registration failed.");
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.classList.remove("loading");
          submitBtn.textContent = isAr ? 'إنشاء الحساب والانضمام للأسرة' : 'Register & Join Family';
        }
        return;
      }

      const registeredUser = { ...data.user };
      delete registeredUser.pw;
      setAuthToken(data.token);
      setStore("cf_cur_user", registeredUser);

      const users = getUsers();
      users.unshift(registeredUser);
      saveUsers(users);

      msg.className = "msg";
      msg.textContent = isAr ? "تم إنشاء الحساب بنجاح! جاري تحويلك لبوابتك..." : "Account created successfully! Redirecting...";
      localStorage.setItem("cf_role", "STUDENT");
      localStorage.setItem("cf_user_id", registeredUser.id);
      localStorage.setItem("cf_user_name", registeredUser.name);
      regPhotoBase64 = "";
      statics();

      setTimeout(() => {
        history.replaceState(null, "", "/portal");
        render();
        syncAttendanceWithCloud();
      }, 350);
    } catch (cloudErr) {
      msg.className = "msg bad";
      msg.textContent = isAr ? "تعذر الاتصال بالسيرفر لإنشاء الحساب. يرجى المحاولة مرة أخرى." : "Network error while creating account.";
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.classList.remove("loading");
        submitBtn.textContent = isAr ? 'إنشاء الحساب والانضمام للأسرة' : 'Register & Join Family';
      }
    }
    return;
  }

  // 3. Admin Upload QR Form — starts session-scoped attendance
  const qrForm = e.target.closest("#admin-upload-qr-form");
  if (qrForm) {
    e.preventDefault();
    const title = (qrForm.eventTitle.value || "").trim();
    const msg = $("#admin-qr-msg");
    const submitBtn = qrForm.querySelector("button[type=submit]");
    const isAr = lang === "ar";

    if (!title) {
      if (msg) { msg.className = "msg bad"; msg.textContent = isAr ? "يرجى كتابة عنوان الاجتماع/الفعالية." : "Please enter a meeting/event title."; }
      return;
    }

    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = isAr ? "جاري البدء..." : "Starting..."; }
    if (msg) { msg.className = "msg"; msg.textContent = ""; }

    try {
      const res = await apiFetch('/api/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SET_ACTIVE_QR',
          title
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setStore("cf_active_qr", {
          active: true,
          title,
          image: '',
          sessionToken: data.sessionToken || '',
          createdAt: new Date().toLocaleTimeString('ar-EG')
        });
        if (msg) { msg.className = "msg"; msg.textContent = isAr ? "تم بدء جلسة الحضور! كود خاص يظهر الآن لكل عضو في بوابته." : "Attendance session started! Each member now sees their personal QR."; }
        setTimeout(() => render("keep"), 350);
      } else {
        if (msg) { msg.className = "msg bad"; msg.textContent = data.error || (isAr ? "فشل بدء الجلسة." : "Failed to start session."); }
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = isAr ? "بدء جلسة الحضور" : "Start Session"; }
      }
    } catch {
      if (msg) { msg.className = "msg bad"; msg.textContent = isAr ? "حدث خطأ في الاتصال بالسيرفر." : "Connection error."; }
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = isAr ? "بدء جلسة الحضور" : "Start Session"; }
    }
    return;
  }

  // 3b. Manual Attendance Form by National ID
  const manualForm = e.target.closest("#manual-att-form");
  if (manualForm) {
    e.preventDefault();
    const isAr = lang === "ar";
    const manualInput = manualForm.manualId;
    const rawId = normalizeDigits(manualInput.value);
    const msgEl = $("#admin-manual-att-msg");
    const submitBtn = manualForm.querySelector("button[type=submit]");
    const activeQr = getStore("cf_active_qr", { active: false, title: "" });

    if (!/^[0-9]{14}$/.test(rawId)) {
      if (msgEl) { msgEl.className = "msg bad"; msgEl.textContent = isAr ? "يرجى إدخال رقم قومي صحيح مكون من 14 رقماً." : "Please enter a valid 14-digit National ID."; }
      return;
    }

    if (submitBtn) submitBtn.disabled = true;
    if (msgEl) { msgEl.className = "msg"; msgEl.textContent = isAr ? "جاري تسجيل الحضور..." : "Recording..."; }

    try {
      const res = await apiFetch('/api/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId: rawId,
          eventTitle: activeQr.title,
          manual: true
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (data.alreadyRecorded) {
          if (msgEl) { msgEl.className = "msg"; msgEl.style.color = "var(--warn-fg)"; msgEl.textContent = data.message; }
        } else {
          if (data.attendee) {
            const localAtts = getStore("cf_attendance", []);
            localAtts.unshift(data.attendee);
            setStore("cf_attendance", localAtts);
          }
          manualInput.value = "";
          if (msgEl) { msgEl.className = "msg"; msgEl.style.color = "var(--g2)"; msgEl.textContent = data.message; }
          await syncAttendanceWithCloud(true);
          render("keep");
        }
      } else {
        if (msgEl) { msgEl.className = "msg bad"; msgEl.textContent = data.error || (isAr ? "فشل التسجيل اليدوي." : "Manual check-in failed."); }
      }
    } catch {
      if (msgEl) { msgEl.className = "msg bad"; msgEl.textContent = isAr ? "خطأ في الاتصال بالخادم." : "Connection error."; }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
    return;
  }

  // 4. Admin Evaluation Form
  const evalForm = e.target.closest("#new-eval-form");
  if (evalForm) {
    e.preventDefault();
    const sid = evalForm.studentId.value;
    const rawScoreStr = normalizeDigits(evalForm.score.value).replace(/[،,]/g, '.');
    const parsedScore = parseFloat(rawScoreStr);
    const score = Number.isFinite(parsedScore) ? parsedScore : 0;
    const notes = evalForm.notes.value.trim();
    const users = getUsers();
    const s = users.find(u => u.id === sid);
    const isAr = lang === "ar";
    const m = $("#eval-msg");
    const submitBtn = evalForm.querySelector("button[type=submit]");

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = isAr ? "جاري الحفظ في السيرفر..." : "Saving to database...";
    }

    try {
      const res = await apiFetch('/api/students', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: sid,
          score,
          notes
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (s) {
          s.score = score;
          s.notes = notes;
          s.evaluated = true;
          saveUsers(users);
        }
        if (m) {
          m.className = "msg";
          m.textContent = isAr ? `تم حفظ وتحديث تقييم العضو (${s ? s.name : ''}) في قاعدة البيانات بنجاح (${score} / 10)` : `Evaluation updated in database (${score} / 10)`;
        }
        await syncStudentsOnly(true);
      } else {
        if (m) {
          m.className = "msg bad";
          m.textContent = data.error || (isAr ? "فشل حفظ التقييم في قاعدة البيانات." : "Failed to save evaluation.");
        }
      }
    } catch (err) {
      if (m) {
        m.className = "msg bad";
        m.textContent = isAr ? "حدث خطأ في الاتصال بالسيرفر." : "Connection failed.";
      }
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = isAr ? "اعتماد وحفظ التقييم" : "Save Evaluation";
      }
    }
    return;
  }

  // 5. Edit Profile Form
  const editProfForm = e.target.closest("#edit-profile-form");
  if (editProfForm) {
    e.preventDefault();
    const isAr = lang === "ar";
    const userId = localStorage.getItem("cf_user_id");
    const users = getUsers();
    const curStored = getStore("cf_cur_user", null);
    const user = users.find(u => u.id === userId) || curStored;
    const msg = $("#edit-prof-msg");
    const submitBtn = editProfForm.querySelector("button[type=submit]");
    if (!user) return;

    const phone = normalizeDigits(editProfForm.phone.value);
    const email = editProfForm.email.value.trim();
    const newPw = editProfForm.newPw.value.trim();
    const newPwConfirm = editProfForm.newPwConfirm.value.trim();

    if (newPw) {
      if (newPw !== newPwConfirm) {
        msg.className = "msg bad";
        msg.textContent = isAr ? "كلمة المرور الجديدة وتأكيدها غير متطابقين." : "New passwords do not match.";
        return;
      }
      if (newPw.length < 6) {
        msg.className = "msg bad";
        msg.textContent = isAr ? "كلمة المرور يجب أن تتكون من 6 أحرف على الأقل." : "Password must be at least 6 characters.";
        return;
      }
    }

    if (submitBtn) submitBtn.disabled = true;
    msg.className = "msg";
    msg.textContent = isAr ? "جاري حفظ التعديلات على السيرفر..." : "Saving to server...";

    let uploadedPhotoUrl = "";
    if (editPhotoBase64 && editPhotoBase64.startsWith("data:")) {
      uploadedPhotoUrl = await uploadMediaIfConfigured(editPhotoBase64, "hnu-avatars", "image");
    }

    try {
      const patchBody = {
        id: user.id,
        phone: sanitize(phone),
        email: sanitize(email)
      };
      if (uploadedPhotoUrl) patchBody.photo = uploadedPhotoUrl;
      if (newPw) patchBody.newPw = newPw;

      const res = await apiFetch('/api/students', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patchBody)
      });
      const data = await safeJsonResponse(res);
      if (!res.ok || !data.success) {
        msg.className = "msg bad";
        msg.textContent = data.error || (isAr ? "فشل تحديث البيانات على السيرفر." : "Failed to update profile.");
        if (submitBtn) submitBtn.disabled = false;
        return;
      }

      delete user.pw;
      user.phone = patchBody.phone;
      user.email = patchBody.email;
      if (uploadedPhotoUrl) user.photo = uploadedPhotoUrl;

      if (user.role !== 'SUPER_ADMIN') {
        const idx = users.findIndex(u => u.id === user.id);
        if (idx >= 0) users[idx] = { ...users[idx], ...user };
        else users.unshift(user);
        saveUsers(users);
      }
      setStore("cf_cur_user", user);

      msg.className = "msg";
      msg.textContent = isAr ? "تم تحديث بياناتك بنجاح على السيرفر!" : "Profile updated on server!";
      setTimeout(() => {
        isEditingProfile = false;
        editPhotoBase64 = "";
        render("keep");
      }, 600);
    } catch {
      msg.className = "msg bad";
      msg.textContent = isAr ? "حدث خطأ أثناء الاتصال بالسيرفر." : "Connection failed.";
      if (submitBtn) submitBtn.disabled = false;
    }
    return;
  }

  // 5b. Edit Cloud Gallery Item Title Form
  const editGalForm = e.target.closest("#edit-gallery-item-form");
  if (editGalForm) {
    e.preventDefault();
    const isAr = lang === "ar";
    const id = editGalForm.dataset.editId;
    const titleInput = editGalForm.querySelector('input[name="title"]');
    const newTitle = titleInput ? titleInput.value.trim() : "";
    const saveBtn = editGalForm.querySelector('button[type="submit"]');
    if (!id) return;
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = isAr ? 'جاري الحفظ...' : 'Saving...'; }
    try {
      const res = await apiFetch('/api/gallery', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, title: newTitle })
      });
      const data = await safeJsonResponse(res);
      if (res.ok && data.success) {
        if (Array.isArray(data.items)) {
          saveGalleryItems(data.items);
        } else {
          const updated = getGalleryItems().map(x => x.id === id ? { ...x, title: newTitle } : x);
          saveGalleryItems(updated);
        }
        editingGalleryItemId = "";
        if (typeof window !== "undefined") window._cfGalleryFlash = isAr ? "تم تعديل العنصر وحفظه في المعرض السحابي بنجاح!" : "Gallery item updated in cloud!";
        render("keep");
      } else {
        alert(data.error || (isAr ? "فشل تعديل العنصر." : "Failed to update item."));
        if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = isAr ? 'حفظ التعديل' : 'Save'; }
      }
    } catch {
      alert(isAr ? "تعذر الاتصال بالخادم." : "Server error.");
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = isAr ? 'حفظ التعديل' : 'Save'; }
    }
    return;
  }

  // 6. Admin Add Gallery Media Form
  const galForm = e.target.closest("#admin-add-gallery-form");
  if (galForm) {
    e.preventDefault();
    const isAr = lang === "ar";
    const msgEl = $("#gallery-form-msg");
    const submitBtn = $("#gallery-submit-btn");
    const mediaType = ($("#gallery-media-type") || {}).value || "IMAGE";
    const title = (($("#gallery-media-title") || {}).value || "").trim();

    const curUserId = localStorage.getItem("cf_user_id");
    const curUser = getStore("cf_cur_user", null) || getUsers().find(u => u.id === curUserId);
    if (!curUser || (!curUser.isSuperAdmin && curUser.role !== 'SUPER_ADMIN')) {
      if (msgEl) {
        msgEl.textContent = isAr ? 'غير مصرح: هذه الميزة للمشرف العام فقط.' : 'Unauthorized: Super Admin only.';
        msgEl.style.color = 'var(--low-fg)';
      }
      return;
    }

    const applyGalleryMutation = (data, fallbackUrl, fallbackType) => {
      if (Array.isArray(data.items)) {
        saveGalleryItems(data.items);
      } else {
        const currentGal = getGalleryItems();
        const newItem = data.item ? {
          id: data.item.id,
          url: data.item.url,
          type: data.item.type || fallbackType,
          title: data.item.title || title,
          createdAt: data.item.created_at ? new Date(data.item.created_at).toISOString().slice(0, 10) : ''
        } : {
          id: 'gal-' + Date.now(),
          url: fallbackUrl,
          type: fallbackType,
          title,
          createdAt: new Date().toISOString().slice(0, 10)
        };
        saveGalleryItems([newItem, ...currentGal.filter(x => x.id !== newItem.id)]);
      }
      if (typeof window !== "undefined") window._cfGalleryFlash = isAr ? "تمت إضافة العنصر ونشره في المعرض السحابي فوراً!" : "Media item added to live cloud gallery!";
      render('keep');
    };

    const failGallerySubmit = (errMsg) => {
      if (msgEl) {
        msgEl.textContent = errMsg;
        msgEl.style.color = 'var(--low-fg)';
      }
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = isAr ? 'إضافة إلى المعرض السحابي' : 'Add to Cloud Gallery'; }
    };

    if (mediaType === "IMAGE") {
      const fileInput = $("#gallery-file-input");
      const file = fileInput && fileInput.files && fileInput.files[0];
      if (!file) {
        failGallerySubmit(isAr ? 'برجاء اختيار ملف صورة أولاً.' : 'Please select an image file first.');
        return;
      }

      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = isAr ? 'جاري الضغط والرفع للسحابة...' : 'Uploading...'; }
      if (msgEl) msgEl.textContent = '';

      compressAndResizeImage(file, 960, async (base64) => {
        if (!base64) {
          failGallerySubmit(isAr ? 'تعذر قراءة أو معالجة الصورة المختارة (جرب صيغة JPG/PNG).' : 'Could not decode selected image.');
          return;
        }
        try {
          const finalUrl = await uploadMediaIfConfigured(base64, "hnu-gallery", "image");
          const res = await apiFetch('/api/gallery', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url: finalUrl,
              type: 'IMAGE',
              title
            })
          });
          const data = await safeJsonResponse(res);
          if (res.ok && data.success) {
            applyGalleryMutation(data, finalUrl, 'IMAGE');
          } else {
            const tooBig = res.status === 413;
            failGallerySubmit(tooBig
              ? (isAr ? 'حجم الصورة بعد المعالجة كبير جداً على السيرفر، جرب صورة أصغر.' : 'Image payload too large.')
              : (data.error || (isAr ? 'حدث خطأ أثناء الرفع.' : 'Upload failed.')));
          }
        } catch (err) {
          failGallerySubmit(isAr ? 'تعذر الاتصال بالخادم.' : 'Server error.');
        }
      }, 0.76, 360000);
    } else {
      const isFileMode = $("#vmode-file") ? $("#vmode-file").checked : true;

      const saveVideoToCloud = async (finalUrl) => {
        try {
          const uploadedUrl = finalUrl.startsWith("data:")
            ? await uploadMediaIfConfigured(finalUrl, "hnu-gallery", "video")
            : finalUrl;
          const res = await apiFetch('/api/gallery', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url: uploadedUrl,
              type: 'VIDEO',
              title
            })
          });
          const data = await safeJsonResponse(res);
          if (res.ok && data.success) {
            applyGalleryMutation(data, uploadedUrl, 'VIDEO');
          } else {
            const tooBig = res.status === 413;
            failGallerySubmit(tooBig
              ? (isAr ? 'حجم الفيديو يتجاوز حد السيرفر (3 ميجا). يُفضّل وضع رابط الفيديو من يوتيوب أو فيسبوك أو تيك توك.' : 'Video payload exceeds 4.5MB server limit. Please use a video link.')
              : (data.error || (isAr ? 'حدث خطأ أثناء الحفظ.' : 'Save failed.')));
          }
        } catch (err) {
          failGallerySubmit(isAr ? 'تعذر الاتصال بالخادم.' : 'Server error.');
        }
      };

      if (isFileMode) {
        const vidFileInput = $("#gallery-video-file-input");
        const file = vidFileInput && vidFileInput.files && vidFileInput.files[0];
        if (!file) {
          failGallerySubmit(isAr ? 'برجاء اختيار ملف فيديو من جهازك أولاً.' : 'Please select a video file first.');
          return;
        }

        const hasCdn = await isCloudUploadConfigured();
        const maxVideoBytes = (hasCdn ? 8 : 3.0) * 1024 * 1024;
        if (file.size > maxVideoBytes) {
          const sizeMB = (file.size / (1024 * 1024)).toFixed(1);
          failGallerySubmit(isAr
            ? `حجم ملف الفيديو (${sizeMB} ميجا) يتجاوز الحد المسموح للرفع المباشر (${hasCdn ? '8' : '3'} ميجا). يُرجى اختيار (رابط من أي منصة) لوضع رابطه من فيسبوك أو يوتيوب أو تيك توك بدون أي حد للحجم.`
            : `Video size (${sizeMB}MB) exceeds limit. Use video link option.`);
          return;
        }

        if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = isAr ? 'جاري تحويل ورفع ملف الفيديو للسحابة...' : 'Uploading video...'; }
        if (msgEl) msgEl.textContent = '';

        const reader = new FileReader();
        reader.onload = async rev => {
          await saveVideoToCloud(rev.target.result);
        };
        reader.onerror = () => {
          failGallerySubmit(isAr ? 'تعذر قراءة ملف الفيديو.' : 'Failed to read video file.');
        };
        reader.readAsDataURL(file);
      } else {
        const vidInput = $("#gallery-video-url");
        const videoUrl = vidInput ? vidInput.value.trim() : '';
        if (!videoUrl) {
          failGallerySubmit(isAr ? 'برجاء كتابة رابط الفيديو من فيسبوك، تيك توك، يوتيوب، أو أي منصة.' : 'Please enter video URL.');
          return;
        }

        if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = isAr ? 'جاري الحفظ في السحابة...' : 'Saving...'; }
        if (msgEl) msgEl.textContent = '';

        await saveVideoToCloud(videoUrl);
      }
    }
    return;
  }
});

// Live normalization of Arabic/Persian numerals inside NID fields & debounced search
app.addEventListener("input", e => {
  if (e.target.matches("#unified-register-form input[name='nid'], #manual-att-form input[name='manualId']")) {
    const normalized = normalizeDigits(e.target.value).replace(/\D/g, "").slice(0, 14);
    if (e.target.value !== normalized) e.target.value = normalized;
    return;
  }

  const evalSearch = e.target.closest("#eval-search-inp");
  if (evalSearch) {
    const val = evalSearch.value;
    const curPos = evalSearch.selectionStart;
    clearTimeout(evalSearchTimer);
    evalSearchTimer = setTimeout(() => {
      evalSearchQuery = val;
      render("keep");
      const newInp = document.getElementById("eval-search-inp");
      if (newInp) {
        newInp.focus();
        try { newInp.setSelectionRange(curPos, curPos); } catch {}
      }
    }, 250);
    return;
  }

  const search = e.target.closest("#student-search");
  if (search) {
    const val = search.value.trim();
    const curPos = search.selectionStart;
    clearTimeout(studentSearchTimer);
    studentSearchTimer = setTimeout(() => {
      studentSearchQuery = val;
      render("keep");
      const newInp = document.getElementById("student-search");
      if (newInp) {
        newInp.focus();
        try { newInp.setSelectionRange(curPos, curPos); } catch {}
      }
    }, 250);
    return;
  }
});

// Directory sort/filter controls
app.addEventListener("change", e => {
  if (e.target.id === "dir-sort-select") {
    memberSortBy = e.target.value;
    render("keep");
    return;
  }
  if (e.target.id === "dir-com-filter") {
    memberFilterCom = e.target.value;
    render("keep");
    return;
  }
  if (e.target.id === "dir-college-filter") {
    memberFilterCollege = e.target.value;
    render("keep");
    return;
  }
  if (e.target.id === "dir-tier-filter") {
    memberFilterTier = e.target.value;
    render("keep");
    return;
  }
});

async function syncSuggestionsWithCloud(forceFresh) {
  const token = getAuthToken();
  const role = localStorage.getItem("cf_role");
  if (!token || (role !== "ADMIN" && role !== "SUPER_ADMIN")) return;

  try {
    const res = await apiFetch('/api/suggestions' + (forceFresh ? '?fresh=1&t=' + Date.now() : ''));
    if (!res.ok) return;
    const data = await res.json();
    if (data.success && Array.isArray(data.suggestions)) {
      const localSugs = getStore("cf_sugs", []);
      const changed = JSON.stringify(data.suggestions) !== JSON.stringify(localSugs);
      if (changed) {
        setStore("cf_sugs", data.suggestions);
        const curPath = location.pathname;
        if (curPath === '/admin' || curPath === '/portal') {
          render('keep');
        }
      }
    }
  } catch (err) {}
}

function isGalleryEditorBusy() {
  if (typeof editingGalleryItemId !== "undefined" && editingGalleryItemId) return true;
  const form = $("#admin-add-gallery-form");
  if (!form) return false;
  const btn = $("#gallery-submit-btn");
  if (btn && btn.disabled) return true;
  const titleVal = (($("#gallery-media-title") || {}).value || "").trim();
  const urlVal = (($("#gallery-video-url") || {}).value || "").trim();
  const imgFiles = ($("#gallery-file-input") || {}).files;
  const vidFiles = ($("#gallery-video-file-input") || {}).files;
  return Boolean(titleVal || urlVal || (imgFiles && imgFiles.length) || (vidFiles && vidFiles.length));
}

async function syncGalleryWithCloud(forceFresh) {
  try {
    const res = await fetch('/api/gallery?fresh=1&t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) return;
    const data = await safeJsonResponse(res);
    if (data.success && Array.isArray(data.items)) {
      const local = getGalleryItems();
      const changed = JSON.stringify(data.items) !== JSON.stringify(local);
      if (changed) {
        saveGalleryItems(data.items);
        const curPath = location.pathname.replace(/\/+$/, "") || "/";
        if (curPath === '/' || curPath === '/admin' || curPath === '/portal') {
          if (curPath === '/admin' && isGalleryEditorBusy() && !forceFresh) return;
          render('keep');
        }
      }
    }
  } catch (err) {}
}

async function syncAttendanceWithCloud(forceFresh) {
  const token = getAuthToken();
  if (!token) return;

  try {
    const res = await apiFetch('/api/attendance' + (forceFresh ? '?t=' + Date.now() : ''));
    if (!res.ok) return;
    const data = await res.json();
    if (data.success) {
      let changed = false;

      if (data.activeQr) {
        const localQr = getStore("cf_active_qr", { active: false, title: "", image: "", sessionToken: "" });
        const qrChanged = localQr.active !== data.activeQr.active ||
                          localQr.title !== data.activeQr.title ||
                          localQr.sessionToken !== data.activeQr.sessionToken;
        if (qrChanged) {
          setStore("cf_active_qr", data.activeQr);
          changed = true;
        }
      }

      const cloudAtts = data.attendees || data.attendances || null;
      if (Array.isArray(cloudAtts)) {
        const localAtts = getStore("cf_attendance", []);
        if (JSON.stringify(cloudAtts) !== JSON.stringify(localAtts)) {
          setStore("cf_attendance", cloudAtts);
          changed = true;
        }
      }

      const cloudArchives = data.archives || data.archivedEvents || null;
      if (Array.isArray(cloudArchives)) {
        const deletedIds = getStore("cf_deleted_archive_ids", []);
        const filteredArch = cloudArchives.filter(e => !deletedIds.includes(e.id));
        const localArch = getStore("cf_events_archive", []);
        if (JSON.stringify(filteredArch) !== JSON.stringify(localArch)) {
          setStore("cf_events_archive", filteredArch);
          changed = true;
        }
      }

      if (changed) {
        const curPath = location.pathname;
        if (curPath === '/admin' || curPath === '/portal') {
          render('keep');
          if (curPath === '/portal' && localStorage.getItem('cf_role') === 'STUDENT') {
            const userId = localStorage.getItem('cf_user_id');
            const user = getStore('cf_cur_user', null) || getUsers().find(u => u.id === userId);
            const aqr = getStore('cf_active_qr', { active: false, title: '' });
            if (user && aqr.active) setTimeout(() => generateMemberQr(user), 150);
          }
        }
      }
    }
  } catch (err) {}
}

async function syncStudentsOnly(forceRender) {
  const token = getAuthToken();
  const role = localStorage.getItem("cf_role");
  if (!token || !role) return;

  try {
    const isAdmin = role === "ADMIN" || role === "SUPER_ADMIN";
    const endpoint = isAdmin
      ? ('/api/students?fresh=1&t=' + Date.now())
      : ('/api/students?self=1&t=' + Date.now());
    const res = await apiFetch(endpoint, { cache: 'no-store' });
    if (!res.ok) return;
    const data = await safeJsonResponse(res);
    if (data.success && Array.isArray(data.students)) {
      if (data.selfOnly && data.students[0]) {
        const prev = getStore("cf_cur_user", null);
        const freshSelf = data.students[0];
        if (JSON.stringify(prev) !== JSON.stringify(freshSelf) || forceRender) {
          setStore("cf_cur_user", freshSelf);
          saveUsers([freshSelf]);
          const curPath = location.pathname.replace(/\/+$/, "") || "/";
          if (curPath === '/portal') render('keep');
        }
        return;
      }

      let selfChanged = false;
      if (data.currentUser) {
        const prevCur = getStore("cf_cur_user", null);
        if (JSON.stringify(prevCur) !== JSON.stringify(data.currentUser) || localStorage.getItem("cf_role") !== data.currentUser.role) {
          setStore("cf_cur_user", data.currentUser);
          localStorage.setItem("cf_role", data.currentUser.role);
          localStorage.setItem("cf_user_id", data.currentUser.id);
          localStorage.setItem("cf_user_name", data.currentUser.name);
          if (typeof statics === "function") statics();
          selfChanged = true;
        }
      }

      const localUsers = getUsers();
      const updatedList = data.students;
      const changed = JSON.stringify(updatedList.map(u => ({ id: u.id, nid: u.nid, role: u.role, score: u.score, notes: u.notes, evaluated: u.evaluated, photo: u.photo, phone: u.phone }))) !==
                      JSON.stringify(localUsers.map(u => ({ id: u.id, nid: u.nid, role: u.role, score: u.score, notes: u.notes, evaluated: u.evaluated, photo: u.photo, phone: u.phone })));

      if (changed || selfChanged || forceRender) {
        saveUsers(updatedList);
        const curPath = location.pathname.replace(/\/+$/, "") || "/";
        if ((curPath === '/admin' || curPath === '/portal') && !isEditingProfile && !isGalleryEditorBusy()) {
          render('keep');
        } else if (selfChanged) {
          render('keep');
        }
      }
    }
  } catch (err) {}
}

async function syncWithCloud(forceRender) {
  const token = getAuthToken();
  const role = localStorage.getItem("cf_role");
  syncGalleryWithCloud(Boolean(forceRender));

  if (!token || !role) return;

  await syncStudentsOnly(forceRender);
  syncAttendanceWithCloud(forceRender);
  if (role === "ADMIN" || role === "SUPER_ADMIN") {
    syncSuggestionsWithCloud(forceRender);
  }
}

/* ---------- Bio Modal (Leader / Head Profile) ---------- */
let bioModalOpener = null;

function openBioModal(bioKey) {
  const bios = (typeof CONFIG !== 'undefined' && CONFIG.bios) || (typeof C !== 'undefined' && C.bios) || {};
  const bio = bios[bioKey];
  if (!bio) return;

  const modal = document.getElementById('bio-modal');
  if (!modal) return;

  const isAr = lang === 'ar';

  const bodyEl = document.getElementById('bio-modal-body');
  if (bodyEl) bodyEl.style.direction = isAr ? 'rtl' : 'ltr';

  const photoEl = document.getElementById('bio-modal-photo');
  if (photoEl) { photoEl.src = bio.photo || '/assets/images/logo-nobg.png?v=3'; photoEl.alt = bio.name?.[isAr ? 'ar' : 'en'] || ''; }

  const nameEl = document.getElementById('bio-modal-name');
  if (nameEl) nameEl.textContent = bio.name?.[isAr ? 'ar' : 'en'] || '';

  const titleEl = document.getElementById('bio-modal-title-el');
  if (titleEl) titleEl.textContent = bio.title?.[isAr ? 'ar' : 'en'] || '';

  const tagsEl = document.getElementById('bio-modal-tags');
  if (tagsEl) {
    const tags = bio.tags?.[isAr ? 'ar' : 'en'] || [];
    tagsEl.innerHTML = tags.map(tag => `<span>${tag}</span>`).join('');
  }

  const quoteEl = document.getElementById('bio-modal-quote');
  const quoteWrap = document.getElementById('bio-modal-quote-wrap');
  const quoteText = bio.quote?.[isAr ? 'ar' : 'en'] || '';
  if (quoteWrap) {
    if (quoteText && quoteText !== '«»' && quoteText !== '""') {
      quoteWrap.style.display = 'block';
      if (quoteEl) quoteEl.textContent = quoteText;
    } else {
      quoteWrap.style.display = 'none';
    }
  }

  const aboutLabel = document.getElementById('bio-about-label');
  if (aboutLabel) aboutLabel.textContent = isAr ? 'نبذة شخصية' : 'About';

  const aboutEl = document.getElementById('bio-modal-about');
  if (aboutEl) aboutEl.textContent = bio.about?.[isAr ? 'ar' : 'en'] || (isAr ? 'سيتم إضافة السيرة الذاتية قريباً.' : 'Bio coming soon.');

  const achLabel = document.getElementById('bio-ach-label');
  if (achLabel) achLabel.textContent = isAr ? 'الإنجازات والمسيرة' : 'Achievements & Journey';

  const achEl = document.getElementById('bio-modal-ach');
  if (achEl) {
    const achs = bio.achievements?.[isAr ? 'ar' : 'en'] || [];
    achEl.innerHTML = achs.length > 0
      ? achs.map(a => `<li>${a}</li>`).join('')
      : `<li>${isAr ? 'قريباً — سيتم إضافة الإنجازات' : 'Coming soon'}</li>`;
  }

  const closeBottomBtn = document.getElementById('bio-close-btn');
  if (closeBottomBtn) closeBottomBtn.textContent = isAr ? 'إغلاق' : 'Close';

  const closeTopBtn = document.getElementById('bio-modal-x');
  if (closeTopBtn) closeTopBtn.setAttribute('aria-label', isAr ? 'إغلاق' : 'Close');

  bioModalOpener = document.activeElement;
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => {
    requestAnimationFrame(() => { modal.style.opacity = '1'; modal.classList.add('show'); });
  });

  if (closeTopBtn) closeTopBtn.focus();
}

function closeBioModal() {
  const modal = document.getElementById('bio-modal');
  if (!modal) return;
  modal.style.opacity = '0';
  modal.classList.remove('show');
  setTimeout(() => {
    modal.hidden = true;
    document.body.style.overflow = '';
    if (bioModalOpener && typeof bioModalOpener.focus === 'function') bioModalOpener.focus();
  }, 250);
}

window.openBioModal = openBioModal;
window.closeBioModal = closeBioModal;

document.addEventListener('click', e => {
  if (e.target.closest('#bio-modal-x') || e.target.closest('[data-bio-close]') || e.target === document.getElementById('bio-modal')) {
    closeBioModal();
  }
});

addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    const modal = document.getElementById('bio-modal');
    if (modal && !modal.hidden) closeBioModal();
  }
});
