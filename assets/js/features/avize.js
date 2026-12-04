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

     Documente column splits each doc_type's files into "Inițial"
     (uploaded_via = 'initial', with the original request) and
     "Suplimentar" (uploaded_via = 'supplementary', added later through
     a "Cere documente" link) -- see avize_request_documents'
     uploaded_via column and avize-upload's two paths. Each file's
     button is labeled with its own file_name now, not a generic
     "Scris N"/"Desenat N" -- there's no reason to hide the real name
     when it's already stored.

     Termen (due_date) is a placeholder column -- the column exists
     (20261204120000) but nothing sets a value yet.

     avizeActionsSheet is the single entry point for all three actions
     on a row ("Cere documente" / "Răspuns afirmativ" / "Răspuns
     negativ"), opened via the table's one "Acțiuni" button per row.
     "Cere documente" re-uses request_additional_avize_documents()
     (20261204100000) exactly as before, just moved into this sheet
     instead of being its own standalone button, then hands off to
     avizeDocsLinkSheet to show/copy the resulting link. The two
     response buttons share the sheet's own note textarea and call
     set_avize_review_decision() (20261204120000), which also triggers
     a confirmation email to the customer (avize-notify's
     "avize_decision" type) -- same pattern as "Cere documente"'s own
     email-on-upload, per explicit request.
     ============================================================ */
  let allAvizeRequests = [];
  let allAvizeDocuments = []; // each doc_type can hold any number of files -- see avize_request_documents
  let currentAvizeActionRequestId = null;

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

  // Labeled with the file's own name (truncated in the middle of the
  // table cell so a long name can't blow out the row; the full name is
  // still in the title tooltip) rather than a generic "Scris N" --
  // staff asked to be able to tell files apart at a glance.
  function avizeDocFileButtonHtml(doc){
    const name = doc.file_name || 'document.pdf';
    const label = name.length > 24 ? name.slice(0, 21) + '…' : name;
    return `<button type="button" class="btn avize-view-doc-btn" data-doc-id="${escapeHtml(doc.id)}" title="${escapeHtml(name)}">${escapeHtml(label)}</button>`;
  }

  // Splits one doc_type's files into "Inițial" (the original
  // submission) and "Suplimentar" (anything added later via a "Cere
  // documente" link) so staff can tell at a glance whether what they're
  // looking at is the first batch or a later top-up.
  function avizeDocGroupHtml(docs, missingLabel){
    if (!docs.length) return `<div class="avize-doc-group"><span class="avize-doc-missing">${escapeHtml(missingLabel)}: —</span></div>`;
    const initial = docs.filter(d => d.uploaded_via !== 'supplementary');
    const supplementary = docs.filter(d => d.uploaded_via === 'supplementary');
    let html = '<div class="avize-doc-group">';
    if (initial.length) html += `<div class="avize-doc-files">${initial.map(avizeDocFileButtonHtml).join(' ')}</div>`;
    if (supplementary.length) {
      html += `<span class="avize-doc-supp-label">Suplimentar</span><div class="avize-doc-files">${supplementary.map(avizeDocFileButtonHtml).join(' ')}</div>`;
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
      const writtenGroup = avizeDocGroupHtml(avizeDocsFor(req.id, 'written'), 'Parte scrisă');
      const drawnGroup = avizeDocGroupHtml(avizeDocsFor(req.id, 'drawn'), 'Parte desenată');
      return `
        <tr>
          <td>${avizeStatusBadgeHtml(req.review_status)}</td>
          <td>${escapeHtml(req.registration_number || '—')}</td>
          <td>${formatAvizeTimestampRO(req.created_at)}</td>
          <td>${escapeHtml(req.pf_name)}</td>
          <td>${escapeHtml(req.wk_type)}</td>
          <td>${formatAvizeDueDate(req.due_date)}</td>
          <td>
            ${writtenGroup}
            ${drawnGroup}
          </td>
          <td><button type="button" class="mt-row-icon-btn avize-actions-btn" data-request-id="${escapeHtml(req.id)}" data-reg-num="${escapeHtml(req.registration_number || '—')}" title="Acțiuni" aria-label="Acțiuni pentru cererea ${escapeHtml(req.registration_number || '—')}">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>
          </button></td>
        </tr>
      `;
    }).join('');
  }

  const avizeRequestsTableBody = document.getElementById('avizeRequestsTableBody');
  if (avizeRequestsTableBody) avizeRequestsTableBody.addEventListener('click', async (e) => {
    const viewBtn = e.target.closest('.avize-view-doc-btn');
    if (viewBtn) {
      const doc = allAvizeDocuments.find(d => d.id === viewBtn.dataset.docId);
      if (!doc) return;
      viewBtn.disabled = true;
      const { data, error } = await supabaseClient.storage.from('avize-documents').createSignedUrl(doc.storage_path, 3600);
      viewBtn.disabled = false;
      if (error || !data) { console.error(error); showToast('Nu s-a putut genera linkul documentului.'); return; }
      window.open(data.signedUrl, '_blank');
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

  const avizeActionRequestDocsBtn = document.getElementById('avizeActionRequestDocsBtn');
  if (avizeActionRequestDocsBtn) avizeActionRequestDocsBtn.addEventListener('click', async () => {
    if (!currentAvizeActionRequestId) return;
    avizeActionRequestDocsBtn.disabled = true;
    const { data: token, error } = await supabaseClient.rpc('request_additional_avize_documents', { p_id: currentAvizeActionRequestId });
    avizeActionRequestDocsBtn.disabled = false;
    if (error || !token) { console.error(error); showToast('Nu s-a putut genera linkul.'); return; }
    const regNum = document.getElementById('avizeActionsRegNum').textContent;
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
