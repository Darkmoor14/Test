/* ============================================================
     AVIZE DE AMPLASAMENT (admin view) — citizen submissions from the
     public solicitare.html wizard (submit_avize_request RPC). Read is
     gated by avize_requests' own RLS (staff_permission('proiecte') =
     'write'), the same permission as the rest of Proiecte, so there's
     no separate role to manage for this.
     ============================================================ */
  let allAvizeRequests = [];

  async function loadAvizeRequests(){
    const { data, error } = await supabaseClient.from('avize_requests').select('*').order('created_at', { ascending: false });
    if (error) { console.error(error); return; }
    allAvizeRequests = data || [];
    renderAvizeRequestsTable();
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

  function renderAvizeRequestsTable(){
    const tbody = document.getElementById('avizeRequestsTableBody');
    if (!tbody) return;
    const countEl = document.getElementById('avizeRequestsCount');
    if (countEl) countEl.textContent = allAvizeRequests.length + (allAvizeRequests.length === 1 ? ' solicitare' : ' solicitări');
    if (!allAvizeRequests.length) { tbody.innerHTML = '<tr><td colspan="6" class="no-results">Nicio solicitare încă.</td></tr>'; return; }
    tbody.innerHTML = allAvizeRequests.map(req => `
      <tr>
        <td>${escapeHtml(req.registration_number || '—')}</td>
        <td>${formatAvizeTimestampRO(req.created_at)}</td>
        <td>${escapeHtml(req.pf_name)}</td>
        <td>${escapeHtml(req.wk_type)}</td>
        <td><span class="status-pill ${AVIZE_STATUS_PILL_CLASS[req.status] || ''}">${escapeHtml(AVIZE_STATUS_LABEL[req.status] || req.status)}</span></td>
        <td>
          <button type="button" class="btn avize-view-doc-btn" data-id="${escapeHtml(req.id)}" data-doc="written" ${req.doc_written_path ? '' : 'disabled'}>Parte scrisă</button>
          <button type="button" class="btn avize-view-doc-btn" data-id="${escapeHtml(req.id)}" data-doc="drawn" ${req.doc_drawn_path ? '' : 'disabled'}>Parte desenată</button>
          ${req.status === 'pending_payment' ? `<button type="button" class="btn btn-primary avize-mark-paid-btn" data-id="${escapeHtml(req.id)}">Marchează ca plătit</button>` : ''}
        </td>
      </tr>
    `).join('');
  }

  const avizeRequestsTableBody = document.getElementById('avizeRequestsTableBody');
  if (avizeRequestsTableBody) avizeRequestsTableBody.addEventListener('click', async (e) => {
    const viewBtn = e.target.closest('.avize-view-doc-btn');
    if (viewBtn) {
      const req = allAvizeRequests.find(r => r.id === viewBtn.dataset.id);
      const path = req && (viewBtn.dataset.doc === 'written' ? req.doc_written_path : req.doc_drawn_path);
      if (!path) return;
      viewBtn.disabled = true;
      const { data, error } = await supabaseClient.storage.from('avize-documents').createSignedUrl(path, 3600);
      viewBtn.disabled = false;
      if (error || !data) { console.error(error); showToast('Nu s-a putut genera linkul documentului.'); return; }
      window.open(data.signedUrl, '_blank');
      return;
    }
    const paidBtn = e.target.closest('.avize-mark-paid-btn');
    if (paidBtn) {
      if (!confirm('Confirmi că plata pentru această solicitare a fost primită?')) return;
      paidBtn.disabled = true;
      const { error } = await supabaseClient.rpc('mark_avize_request_paid', { p_id: paidBtn.dataset.id });
      if (error) { console.error(error); paidBtn.disabled = false; showToast('Eroare: ' + error.message); return; }
      showToast('Solicitare marcată ca plătită.');
      loadAvizeRequests();
    }
  });
