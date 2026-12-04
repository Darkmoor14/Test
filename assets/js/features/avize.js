/* ============================================================
     AVIZE DE AMPLASAMENT (admin view) — citizen submissions from the
     public solicitare.html wizard (submit_avize_request RPC). Read is
     gated by avize_requests' own RLS (staff_permission('proiecte') =
     'write'), the same permission as the rest of Proiecte, so there's
     no separate role to manage for this.

     Shows only 'paid' requests, per explicit request -- staff only
     care about completed submissions here, not ones still sitting at
     'pending_documents' or 'pending_payment'. That also means every
     row here is always 'paid', so there's no Status column and no
     "Marchează ca plătit" action -- mark_avize_request_paid() still
     exists (the public test-payment button calls it indirectly via
     test_complete_avize_payment during this testing phase), it's just
     not driven from this table.

     "Solicită documente" generates (or re-reveals, if one already
     exists) a per-request upload link via
     request_additional_avize_documents() (20261204100000) and shows
     it in avizeDocsLinkSheet for staff to copy and send however they
     like -- no automated email. The link itself
     (avize-de-amplasament/documente-suplimentare.html?token=...) is
     gated purely by its own unguessable token, separate from the
     request's own id, and works even though the request is already
     'paid' (avize-upload's token path exists specifically for this).
     ============================================================ */
  let allAvizeRequests = [];
  let allAvizeDocuments = []; // each doc_type can hold any number of files -- see avize_request_documents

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
    if (countEl) countEl.textContent = allAvizeRequests.length + (allAvizeRequests.length === 1 ? ' solicitare plătită' : ' solicitări plătite');
    if (!allAvizeRequests.length) { tbody.innerHTML = '<tr><td colspan="6" class="no-results">Nicio solicitare plătită încă.</td></tr>'; return; }
    tbody.innerHTML = allAvizeRequests.map(req => {
      const writtenBtns = avizeDocButtonsHtml(avizeDocsFor(req.id, 'written'), 'Parte scrisă', 'Scris');
      const drawnBtns = avizeDocButtonsHtml(avizeDocsFor(req.id, 'drawn'), 'Parte desenată', 'Desenat');
      return `
        <tr>
          <td>${escapeHtml(req.registration_number || '—')}</td>
          <td>${formatAvizeTimestampRO(req.created_at)}</td>
          <td>${escapeHtml(req.pf_name)}</td>
          <td>${escapeHtml(req.wk_type)}</td>
          <td>
            <div class="avize-doc-group">${writtenBtns}</div>
            <div class="avize-doc-group">${drawnBtns}</div>
          </td>
          <td><button type="button" class="btn avize-request-docs-btn" data-request-id="${escapeHtml(req.id)}" data-reg-num="${escapeHtml(req.registration_number || '—')}">Solicită documente</button></td>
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

    const requestDocsBtn = e.target.closest('.avize-request-docs-btn');
    if (requestDocsBtn) {
      requestDocsBtn.disabled = true;
      const { data: token, error } = await supabaseClient.rpc('request_additional_avize_documents', { p_id: requestDocsBtn.dataset.requestId });
      requestDocsBtn.disabled = false;
      if (error || !token) { console.error(error); showToast('Nu s-a putut genera linkul.'); return; }
      // Resolved against admin-3.html's own URL (not location.origin
      // alone) -- a GitHub Pages project site like
      // darkmoor14.github.io/Test/ serves everything under a /Test/
      // prefix that location.origin doesn't include, so building the
      // link from origin alone silently dropped it and 404'd.
      const link = new URL(`avize-de-amplasament/documente-suplimentare.html?token=${token}`, location.href).href;
      document.getElementById('avizeDocsLinkRegNum').textContent = requestDocsBtn.dataset.regNum || '';
      const linkInput = document.getElementById('avizeDocsLinkInput');
      linkInput.value = link;
      setSheetOpen('avizeDocsLinkSheet', true);
      linkInput.select();
    }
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
