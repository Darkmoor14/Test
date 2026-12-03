/* ============================================================
     AVIZE DE AMPLASAMENT (admin view) — citizen submissions from the
     public solicitare.html wizard (submit_avize_request RPC). Read is
     gated by avize_requests' own RLS (staff_permission('proiecte') =
     'write'), the same permission as the rest of Proiecte, so there's
     no separate role to manage for this.
     ============================================================ */
  let allAvizeRequests = [];
  let allAvizeDocuments = []; // each doc_type can hold any number of files -- see avize_request_documents

  async function loadAvizeRequests(){
    const [reqRes, docsRes] = await Promise.all([
      supabaseClient.from('avize_requests').select('*').order('created_at', { ascending: false }),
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

  const AVIZE_STATUS_LABEL = {
    pending_documents: 'Așteaptă documente',
    pending_payment: 'Așteaptă plata',
    paid: 'Plătit',
  };
  const AVIZE_STATUS_PILL_CLASS = {
    pending_documents: 'status-pill-active',
    pending_payment: 'status-pill-active',
    paid: 'status-pill-done',
  };

  function formatAvizeTimestampRO(ts){
    if (!ts) return '—';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('ro-RO');
  }

  // One button per uploaded file, labeled with its slot name plus an
  // index only when there's more than one (so a single, common-case
  // file still just reads "Parte scrisă" rather than "Parte scrisă 1").
  function avizeDocButtonsHtml(docs, singleLabel, shortLabel){
    if (!docs.length) return `<span class="avize-doc-missing">${escapeHtml(singleLabel)}: —</span>`;
    return docs.map((doc, i) => {
      const label = docs.length > 1 ? `${shortLabel} ${i + 1}` : singleLabel;
      return `<button type="button" class="btn avize-view-doc-btn" data-doc-id="${escapeHtml(doc.id)}" title="${escapeHtml(doc.file_name || '')}">${escapeHtml(label)}</button>`;
    }).join(' ');
  }

  function renderAvizeRequestsTable(){
    const tbody = document.getElementById('avizeRequestsTableBody');
    if (!tbody) return;
    const countEl = document.getElementById('avizeRequestsCount');
    if (countEl) countEl.textContent = allAvizeRequests.length + (allAvizeRequests.length === 1 ? ' solicitare' : ' solicitări');
    if (!allAvizeRequests.length) { tbody.innerHTML = '<tr><td colspan="6" class="no-results">Nicio solicitare încă.</td></tr>'; return; }
    tbody.innerHTML = allAvizeRequests.map(req => {
      const writtenBtns = avizeDocButtonsHtml(avizeDocsFor(req.id, 'written'), 'Parte scrisă', 'Scris');
      const drawnBtns = avizeDocButtonsHtml(avizeDocsFor(req.id, 'drawn'), 'Parte desenată', 'Desenat');
      return `
        <tr>
          <td>${escapeHtml(req.registration_number || '—')}</td>
          <td>${formatAvizeTimestampRO(req.created_at)}</td>
          <td>${escapeHtml(req.pf_name)}</td>
          <td>${escapeHtml(req.wk_type)}</td>
          <td><span class="status-pill ${AVIZE_STATUS_PILL_CLASS[req.status] || ''}">${escapeHtml(AVIZE_STATUS_LABEL[req.status] || req.status)}</span></td>
          <td>
            <div class="avize-doc-group">${writtenBtns}</div>
            <div class="avize-doc-group">${drawnBtns}</div>
            ${req.status === 'pending_payment' ? `<button type="button" class="btn btn-primary avize-mark-paid-btn" data-id="${escapeHtml(req.id)}">Marchează ca plătit</button>` : ''}
          </td>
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
    const paidBtn = e.target.closest('.avize-mark-paid-btn');
    if (paidBtn) {
      if (!confirm('Confirmi că plata pentru această solicitare a fost primită?')) return;
      paidBtn.disabled = true;
      const { data: registrationNumber, error } = await supabaseClient.rpc('mark_avize_request_paid', { p_id: paidBtn.dataset.id });
      if (error) { console.error(error); paidBtn.disabled = false; showToast('Eroare: ' + error.message); return; }
      showToast('Solicitare marcată ca plătită — Nr: ' + registrationNumber);
      loadAvizeRequests();
    }
  });
