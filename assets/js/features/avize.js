/* ============================================================
     AVIZE DE AMPLASAMENT (admin view) — citizen submissions from the
     public solicitare.html wizard (submit_avize_request RPC). Read is
     gated by avize_requests' own RLS (staff_permission('proiecte') =
     'write'), the same permission as the rest of Proiecte, so there's
     no separate role to manage for this.

     Shows only 'paid' requests, per explicit request -- staff only
     care about completed submissions here, not ones still sitting at
     'pending_documents' or 'pending_payment'. mark_avize_request_paid()
     still exists (the public test-payment button calls it indirectly
     via test_complete_avize_payment during this testing phase), it's
     just not driven from this table.

     Status column shows review_status (20261204120000) -- a SEPARATE
     stage from the payment status above, tracking staff's own review
     of an already-paid request: in_progress (orange, "In curs") is the
     default for every paid row; docs_missing (yellow, "Documente
     lipsă") is set automatically by "Cere documente"; approved/rejected
     (green "Aprobat" / red "Respins") are set by "Răspuns
     afirmativ"/"Răspuns negativ", both in avizeActionsSheet below.

     Documente column used to be one bordered button per file inline in
     the row, which got huge and wrapped onto several lines once a
     request had more than 2-3 files. Now it's just a compact per-type
     count (so "something's missing" is still visible at a glance)
     plus one icon button opening avizeDocsViewSheet, which lists every
     file by its real name, split into "Inițial" (uploaded_via =
     'initial', with the original request) and "Suplimentar"
     (uploaded_via = 'supplementary', added later via a "Cere
     documente" link) -- see avize_request_documents' uploaded_via
     column and avize-upload's two paths.

     Termen (due_date) is a placeholder column -- the column exists
     (20261204120000) but nothing sets a value yet.

     avizeActionsSheet is the single entry point for all three actions
     on a row ("Cere documente" / "Răspuns afirmativ" / "Răspuns
     negativ"), opened via the table's kebab-icon "Acțiuni" button per
     row. "Cere documente" re-uses request_additional_avize_documents()
     (20261204100000) exactly as before, then hands off to
     avizeDocsLinkSheet to show/copy the resulting link. The two
     response buttons share the sheet's own note textarea and call
     set_avize_review_decision() (20261204120000), which also triggers
     a confirmation email to the customer (avize-notify's
     "avize_decision" type) -- same pattern as "Cere documente"'s own
     email-on-upload, per explicit request.

     "Descarcă toate (.zip)" in avizeDocsViewSheet downloads every
     document for that request as one .zip (JSZip, loaded via CDN in
     admin-3.html) instead of staff clicking each file one at a time --
     named "{nr. înregistrare}_{nume/firmă}_{stradă}.zip", sanitized for
     filesystem-unsafe characters since registration_number itself
     contains a "/".
     ============================================================ */
  let allAvizeRequests = [];
  let allAvizeDocuments = []; // each doc_type can hold any number of files -- see avize_request_documents
  let currentAvizeActionRequestId = null;
  let currentAvizeDocsRequestId = null;

  async function loadAvizeRequests(){
    const [reqRes, docsRes] = await Promise.all([
      supabaseClient.from('avize_requests').select('*').eq('status', 'paid').order('created_at', { ascending: false }),
      supabaseClient.from('avize_request_documents').select('*').order('created_at', { ascending: true }),
    ]);
    if (reqRes.error) { console.error(reqRes.error); return; }
    allAvizeRequests = reqRes.data || [];
    allAvizeDocuments = docsRes.error ? [] : (docsRes.data || []);
    renderAvizeRequestsTable();
  }

  function avizeDocsFor(requestId, docType){
    return allAvizeDocuments.filter(d => d.request_id === requestId && d.doc_type === docType);
  }

  function formatAvizeTimestampRO(ts){
    if (!ts) return '—';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('ro-RO');
  }

  // due_date is a plain date (no time component) -- kept as its own
  // formatter rather than reusing formatAvizeTimestampRO so a future
  // "overdue" style (comparing against today) has a single obvious
  // place to go, once due_date actually gets set somewhere.
  function formatAvizeDueDate(d){
    if (!d) return '—';
    const dt = new Date(d);
    if (Number.isNaN(dt.getTime())) return '—';
    return dt.toLocaleDateString('ro-RO');
  }

  const AVIZE_STATUS_META = {
    in_progress: { label: 'In curs', cls: 'status-pill-orange' },
    docs_missing: { label: 'Documente lipsă', cls: 'status-pill-yellow' },
    approved: { label: 'Aprobat', cls: 'status-pill-green' },
    rejected: { label: 'Respins', cls: 'status-pill-red' },
  };
  function avizeStatusBadgeHtml(reviewStatus){
    const meta = AVIZE_STATUS_META[reviewStatus] || AVIZE_STATUS_META.in_progress;
    return `<span class="status-pill ${meta.cls}">${escapeHtml(meta.label)}</span>`;
  }

  // Compact per-type counts for the table cell itself -- "something's
  // missing" (an empty type) and "there's a newer batch" (a
  // supplementary count) both have to be visible without opening the
  // popup, that's the whole point of keeping anything inline at all.
  function avizeDocsSummaryHtml(writtenDocs, drawnDocs){
    const item = (docs, label) => `<span class="avize-docs-summary-item${docs.length ? '' : ' empty'}">${escapeHtml(label)}: ${docs.length || '—'}</span>`;
    const suppCount = [...writtenDocs, ...drawnDocs].filter(d => d.uploaded_via === 'supplementary').length;
    return `
      <div class="avize-docs-summary">
        ${item(writtenDocs, 'Scris')}
        ${item(drawnDocs, 'Desenat')}
        ${suppCount ? `<span class="avize-docs-summary-supp">+${suppCount} suplimentar</span>` : ''}
      </div>
    `;
  }

  const AVIZE_FILE_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>';

  // One row per file in avizeDocsViewSheet -- real file_name (CSS
  // ellipsis instead of JS truncation now that it's a proper list, not
  // squeezed into a table cell) rather than a generic "Scris N".
  function avizeDocViewRowHtml(doc){
    const name = doc.file_name || 'document.pdf';
    return `<li><button type="button" class="avize-view-doc-row" data-doc-id="${escapeHtml(doc.id)}" title="${escapeHtml(name)}">${AVIZE_FILE_ICON}<span>${escapeHtml(name)}</span></button></li>`;
  }

  function avizeDocViewGroupHtml(docs, groupLabel){
    const initial = docs.filter(d => d.uploaded_via !== 'supplementary');
    const supplementary = docs.filter(d => d.uploaded_via === 'supplementary');
    let html = `<div class="avize-docs-view-group"><div class="avize-docs-view-group-label">${escapeHtml(groupLabel)}</div>`;
    if (!docs.length) {
      html += '<p class="avize-docs-view-empty">Niciun document.</p>';
    } else {
      if (initial.length) html += `<ul class="avize-docs-view-list">${initial.map(avizeDocViewRowHtml).join('')}</ul>`;
      if (supplementary.length) {
        html += `<div class="avize-docs-view-group-label supp">Suplimentar</div><ul class="avize-docs-view-list">${supplementary.map(avizeDocViewRowHtml).join('')}</ul>`;
      }
    }
    html += '</div>';
    return html;
  }

  function renderAvizeRequestsTable(){
    const tbody = document.getElementById('avizeRequestsTableBody');
    if (!tbody) return;
    const countEl = document.getElementById('avizeRequestsCount');
    if (countEl) countEl.textContent = allAvizeRequests.length + (allAvizeRequests.length === 1 ? ' solicitare plătită' : ' solicitări plătite');
    if (!allAvizeRequests.length) { tbody.innerHTML = '<tr><td colspan="8" class="no-results">Nicio solicitare plătită încă.</td></tr>'; return; }
    tbody.innerHTML = allAvizeRequests.map(req => {
      const writtenDocs = avizeDocsFor(req.id, 'written');
      const drawnDocs = avizeDocsFor(req.id, 'drawn');
      const regNum = escapeHtml(req.registration_number || '—');
      return `
        <tr>
          <td>${avizeStatusBadgeHtml(req.review_status)}</td>
          <td>${regNum}</td>
          <td>${formatAvizeTimestampRO(req.created_at)}</td>
          <td class="overview-wrap-cell">${escapeHtml(req.pf_name)}</td>
          <td class="overview-wrap-cell">${escapeHtml(req.wk_type)}</td>
          <td>${formatAvizeDueDate(req.due_date)}</td>
          <td>
            <div class="avize-docs-cell">
              ${avizeDocsSummaryHtml(writtenDocs, drawnDocs)}
              <button type="button" class="mt-row-icon-btn avize-docs-btn" data-request-id="${escapeHtml(req.id)}" data-reg-num="${regNum}" title="Vezi documentele" aria-label="Vezi documentele pentru cererea ${regNum}">
                ${AVIZE_FILE_ICON}
              </button>
            </div>
          </td>
          <td><button type="button" class="mt-row-icon-btn avize-actions-btn" data-request-id="${escapeHtml(req.id)}" data-reg-num="${regNum}" title="Acțiuni" aria-label="Acțiuni pentru cererea ${regNum}">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>
          </button></td>
        </tr>
      `;
    }).join('');
  }

  async function openAvizeViewDoc(doc, btn){
    btn.disabled = true;
    const { data, error } = await supabaseClient.storage.from('avize-documents').createSignedUrl(doc.storage_path, 3600);
    btn.disabled = false;
    if (error || !data) { console.error(error); showToast('Nu s-a putut genera linkul documentului.'); return; }
    window.open(data.signedUrl, '_blank');
  }

  const avizeRequestsTableBody = document.getElementById('avizeRequestsTableBody');
  if (avizeRequestsTableBody) avizeRequestsTableBody.addEventListener('click', async (e) => {
    const docsBtn = e.target.closest('.avize-docs-btn');
    if (docsBtn) {
      currentAvizeDocsRequestId = docsBtn.dataset.requestId;
      document.getElementById('avizeDocsViewRegNum').textContent = docsBtn.dataset.regNum || '';
      document.getElementById('avizeDocsViewBody').innerHTML =
        avizeDocViewGroupHtml(avizeDocsFor(currentAvizeDocsRequestId, 'written'), 'Parte scrisă') +
        avizeDocViewGroupHtml(avizeDocsFor(currentAvizeDocsRequestId, 'drawn'), 'Parte desenată');
      setSheetOpen('avizeDocsViewSheet', true);
      return;
    }

    const actionsBtn = e.target.closest('.avize-actions-btn');
    if (actionsBtn) {
      currentAvizeActionRequestId = actionsBtn.dataset.requestId;
      document.getElementById('avizeActionsRegNum').textContent = actionsBtn.dataset.regNum || '';
      document.getElementById('avizeDecisionNote').value = '';
      setSheetOpen('avizeActionsSheet', true);
    }
  });

  const avizeDocsViewBody = document.getElementById('avizeDocsViewBody');
  if (avizeDocsViewBody) avizeDocsViewBody.addEventListener('click', (e) => {
    const row = e.target.closest('.avize-view-doc-row');
    if (!row) return;
    const doc = allAvizeDocuments.find(d => d.id === row.dataset.docId);
    if (doc) openAvizeViewDoc(doc, row);
  });

  // Filesystem-unsafe characters out of a zip entry/file name --
  // registration_number alone already contains a "/" (e.g.
  // "0001-A/04.12.2026"), and pf_name/pf_street are free text. Also
  // transliterates Romanian diacritics to plain ASCII: some Chromium
  // builds silently ignore a non-ASCII <a download> attribute and fall
  // back to a generic "download" filename, so ă/â/î/ș/ț must not survive
  // into the final .zip name.
  function sanitizeAvizeFilename(s){
    const ascii = String(s || '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[ȘșȚț]/g, c => ({ 'Ș': 'S', 'ș': 's', 'Ț': 'T', 'ț': 't' }[c]));
    return ascii.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'fara-nume';
  }

  // Avoids silently overwriting one file with another of the same name
  // inside the same zip folder (e.g. two submissions both named
  // "scan.pdf") -- appends " (2)", " (3)"... only when actually needed.
  function uniqueZipPath(usedNames, fileName){
    let name = fileName;
    let n = 2;
    while (usedNames.has(name)) {
      const dot = fileName.lastIndexOf('.');
      name = dot > 0 ? `${fileName.slice(0, dot)} (${n})${fileName.slice(dot)}` : `${fileName} (${n})`;
      n++;
    }
    usedNames.add(name);
    return name;
  }

  const avizeDocsDownloadAllBtn = document.getElementById('avizeDocsDownloadAllBtn');
  if (avizeDocsDownloadAllBtn) avizeDocsDownloadAllBtn.addEventListener('click', async () => {
    const req = allAvizeRequests.find(r => r.id === currentAvizeDocsRequestId);
    if (!req) return;
    const writtenDocs = avizeDocsFor(req.id, 'written');
    const drawnDocs = avizeDocsFor(req.id, 'drawn');
    const allDocs = [...writtenDocs, ...drawnDocs];
    if (!allDocs.length) { showToast('Nu există documente de descărcat.'); return; }

    const originalLabel = avizeDocsDownloadAllBtn.innerHTML;
    avizeDocsDownloadAllBtn.disabled = true;
    avizeDocsDownloadAllBtn.textContent = 'Se pregătește arhiva...';
    try {
      const zip = new JSZip();
      const groups = [
        { docs: writtenDocs, folder: 'Parte scrisa' },
        { docs: drawnDocs, folder: 'Parte desenata' },
      ];
      for (const group of groups) {
        if (!group.docs.length) continue;
        const folder = zip.folder(group.folder);
        const suppFolder = group.docs.some(d => d.uploaded_via === 'supplementary') ? folder.folder('Suplimentar') : null;
        const usedNames = new Set();
        const usedSuppNames = new Set();
        for (const doc of group.docs) {
          const { data: blob, error } = await supabaseClient.storage.from('avize-documents').download(doc.storage_path);
          if (error || !blob) throw error || new Error('download failed');
          const fileName = doc.file_name || 'document.pdf';
          if (doc.uploaded_via === 'supplementary' && suppFolder) {
            suppFolder.file(uniqueZipPath(usedSuppNames, fileName), blob);
          } else {
            folder.file(uniqueZipPath(usedNames, fileName), blob);
          }
        }
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const zipName = `${sanitizeAvizeFilename(req.registration_number)}_${sanitizeAvizeFilename(req.pf_name)}_${sanitizeAvizeFilename(req.pf_street)}.zip`;
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = zipName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // Revoking immediately races the browser's own download start for
      // a blob: URL in some cases -- it can still pick a generic
      // "download" name instead of the one just set. A short delay
      // lets the download actually begin first.
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) {
      console.error(err);
      showToast('Descărcarea arhivei a eșuat. Încercați din nou.');
    } finally {
      avizeDocsDownloadAllBtn.disabled = false;
      avizeDocsDownloadAllBtn.innerHTML = originalLabel;
    }
  });

  const avizeActionRequestDocsBtn = document.getElementById('avizeActionRequestDocsBtn');
  if (avizeActionRequestDocsBtn) avizeActionRequestDocsBtn.addEventListener('click', async () => {
    if (!currentAvizeActionRequestId) return;
    const regNum = document.getElementById('avizeActionsRegNum').textContent;
    if (!confirm(`Solicitați documente suplimentare pentru ${regNum}? Statusul cererii trece pe „Documente lipsă” și se generează un link nou de încărcare.`)) return;
    avizeActionRequestDocsBtn.disabled = true;
    const { data: token, error } = await supabaseClient.rpc('request_additional_avize_documents', { p_id: currentAvizeActionRequestId });
    avizeActionRequestDocsBtn.disabled = false;
    if (error || !token) { console.error(error); showToast('Nu s-a putut genera linkul.'); return; }
    // Resolved against admin-3.html's own URL (not location.origin
    // alone) -- a GitHub Pages project site like darkmoor14.github.io/Test/
    // serves everything under a /Test/ prefix that location.origin
    // doesn't include, so building the link from origin alone silently
    // dropped it and 404'd.
    const link = new URL(`avize-de-amplasament/documente-suplimentare.html?token=${token}`, location.href).href;
    setSheetOpen('avizeActionsSheet', false);
    document.getElementById('avizeDocsLinkRegNum').textContent = regNum;
    const linkInput = document.getElementById('avizeDocsLinkInput');
    linkInput.value = link;
    setSheetOpen('avizeDocsLinkSheet', true);
    linkInput.select();
    loadAvizeRequests();
  });

  const avizeDocsLinkCopyBtn = document.getElementById('avizeDocsLinkCopyBtn');
  if (avizeDocsLinkCopyBtn) avizeDocsLinkCopyBtn.addEventListener('click', async () => {
    const linkInput = document.getElementById('avizeDocsLinkInput');
    try {
      await navigator.clipboard.writeText(linkInput.value);
      showToast('Link copiat în clipboard.');
    } catch (err) {
      console.error(err);
      linkInput.select();
      showToast('Nu s-a putut copia automat. Linkul este selectat, copiați-l manual.');
    }
  });

  async function submitAvizeDecision(decision, btn){
    if (!currentAvizeActionRequestId) return;
    const regNum = document.getElementById('avizeActionsRegNum').textContent;
    const confirmMsg = decision === 'approved'
      ? `Confirmați răspunsul afirmativ pentru ${regNum}? Clientul va fi notificat prin email.`
      : `Confirmați răspunsul negativ pentru ${regNum}? Clientul va fi notificat prin email. Această acțiune nu poate fi anulată.`;
    if (!confirm(confirmMsg)) return;
    const note = document.getElementById('avizeDecisionNote').value.trim();
    btn.disabled = true;
    const { error } = await supabaseClient.rpc('set_avize_review_decision', {
      p_id: currentAvizeActionRequestId,
      p_decision: decision,
      p_note: note || null,
    });
    btn.disabled = false;
    if (error) { console.error(error); showToast('Acțiunea a eșuat.'); return; }
    setSheetOpen('avizeActionsSheet', false);
    showToast(decision === 'approved' ? 'Răspuns afirmativ trimis.' : 'Răspuns negativ trimis.');
    loadAvizeRequests();
  }

  const avizeActionApproveBtn = document.getElementById('avizeActionApproveBtn');
  if (avizeActionApproveBtn) avizeActionApproveBtn.addEventListener('click', () => submitAvizeDecision('approved', avizeActionApproveBtn));
  const avizeActionRejectBtn = document.getElementById('avizeActionRejectBtn');
  if (avizeActionRejectBtn) avizeActionRejectBtn.addEventListener('click', () => submitAvizeDecision('rejected', avizeActionRejectBtn));
