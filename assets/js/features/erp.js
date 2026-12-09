/* ============================================================
     ERP — ECHIPAMENTE / MAȘINI / MATERIALE (equipment_inventory).
     One shared table and one shared add/edit sheet, split into three
     list panels (plus a Home overview) by erp_category. item_type
     stays the older echipament/material split that actually drives
     LPS reservation behaviour (date-range reservation vs quantity
     draw-down) — a "mașină" is just an echipament for that purpose
     (reserved by date range like any other piece of equipment), so
     erp_category is purely which of the three ERP tabs a row lives
     under, derived 1:1 from item_type except for the echipament/
     mașină split which has no behavioural difference.
     ============================================================ */
  let allEquipment = [];
  // ALL LPS resource assignments (every status) — loaded alongside the
  // inventory so the ERP list can show what's spoken for, and so each
  // look-ahead item's resource list can still show a row's final state
  // (Consumat/Eliberat) after it stops being active, rather than the
  // row just vanishing. Anywhere that means "currently active", filter
  // locally for status === 'reserved' (see renderEquipment,
  // updateAresHint, and the conflict check in aresSaveBtn).
  let allResourceAssignments = [];
  async function loadResourceAssignments(){
    const { data, error } = await supabaseClient
      .from('lps_resource_assignments')
      .select('*');
    if (error) { console.error(error); return; }
    allResourceAssignments = data || [];
  }
  // Month-by-month fuel data for Parc Auto's "Raport lunar consum" --
  // both loaded alongside the vehicles themselves so switching months
  // in the report, or recomputing a delta against an earlier month, is
  // just a client-side filter, no refetch per month.
  //   vehicle_fuel_logs      — one row per (vehicle, year, month):
  //                            the odometer/hour-meter READING taken
  //                            that month, not a distance.
  //   vehicle_fuel_purchases — one row per fuel bill, summed per
  //                            month for "Total alimentare" (same
  //                            append-only shape as stock_ledger).
  let allVehicleFuelLogs = [];
  let allVehicleFuelPurchases = [];
  async function loadVehicleFuelLogs(){
    const { data, error } = await supabaseClient.from('vehicle_fuel_logs').select('*');
    if (error) { console.error(error); return; }
    allVehicleFuelLogs = data || [];
  }
  async function loadVehicleFuelPurchases(){
    const { data, error } = await supabaseClient.from('vehicle_fuel_purchases').select('*').order('created_at', { ascending: false });
    if (error) { console.error(error); return; }
    allVehicleFuelPurchases = data || [];
  }
  async function loadEquipment(){
    const [eqResult] = await Promise.all([
      supabaseClient.from('equipment_inventory').select('*').order('name', { ascending: true }),
      loadResourceAssignments(),
      loadVehicleFuelLogs(),
      loadVehicleFuelPurchases(),
    ]);
    if (eqResult.error) { console.error(eqResult.error); return; }
    allEquipment = eqResult.data || [];
    renderEquipment();
  }
  function formatWoDateRO(d){
    if (!d) return '';
    const [y, m, day] = d.split('-');
    return `${day}.${m}.${y}`;
  }
  // Echipamente/Materiale/Produse (erp_category !== 'masina') CRUD, their
  // list rendering, the shared add/edit sheet, and the ERP Home stats/
  // alerts panel all now live in admin-react/'s features/erp/ -- this
  // file keeps only what Parc Auto (still vanilla/deferred) needs:
  // allEquipment itself (the full equipment_inventory table, all 4
  // categories), loadEquipment(), and everything below that only
  // concerns vehicles. EQUIPMENT_STATUS_LABEL stays -- search.js's smart
  // search still answers echipament/material status questions off it.
  const EQUIPMENT_STATUS_LABEL = { 'Disponibil': 'Disponibil', 'In folosinta': 'În folosință', 'Service': 'Service', 'Indisponibil': 'Indisponibil' };
  // Parc Auto se împarte în 4 subcategorii fixe, distribuite automat după
  // câmpul "Subcategorie" ales la adăugare — Camion are în plus
  // Licență transport/Tahograf, celelalte 3 nu. "rezervor" (rezervor de
  // motorină) e o a 5-a, deliberat separată: n-are plan/șasiu/documente/
  // km/ore, doar un nivel de litri -- vezi isReservoir() mai jos pentru
  // toate locurile unde se exclude din tabelul/cardurile/filtrele restului
  // Parc Auto (nu e o "mașină" de contorizat alături de ele).
  const VEHICLE_SUBCAT_LABEL = { masina_mica: 'Mașină mică', autoutilitara: 'Autoutilitară', camion: 'Camion', utilaj: 'Utilaj', rezervor: 'Rezervor motorină' };
  function isReservoir(eq){ return eq.category === 'rezervor'; }
  // Liters are entered/added/subtracted as plain decimals in several
  // places (reservoir quantity, fuel purchase sums) -- raw JS float
  // arithmetic on them drifts into values like 85.25999999999999, which
  // then get stored and displayed as-is. Round to 2dp at every such
  // write/aggregate so neither the DB nor the UI ever shows the noise.
  function round2(n){ return Math.round(Number(n) * 100) / 100; }
  let machinesSubcatFilter = 'Toate';
  // machinesSidebarKey tracks which sidebar sub-item is lit up, separate
  // from machinesSubcatFilter: navigating via the sidebar itself (default)
  // highlights the matching sub-item and leaves "Prezentare generală", but
  // the quick-filter cards only narrow the table in place — they keep
  // sidebarKey on 'Toate' so it doesn't look like you left the overview
  // page for a different sidebar section. The cards themselves are only
  // shown while sidebarKey is 'Toate' (see renderMachinesOverview).
  let machinesSidebarKey = 'Toate';
  function setMachinesSubcatFilter(key, opts){
    machinesSubcatFilter = key;
    machinesSidebarKey = (opts && opts.sidebarKey !== undefined) ? opts.sidebarKey : key;
    document.querySelectorAll('.erp-machines-subcat-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.subcat === machinesSidebarKey);
    });
    // The dropdown itself auto-closes on the next click anywhere outside
    // it (see lps.js), so which subcategory is open was otherwise only
    // ever visible for the instant it stayed open — same information,
    // but on the trigger button itself: its own label flips from "Parc
    // Auto" to whichever dropdown item is active (including "Prezentare
    // generală" itself), highlighted red the same way an active tab is,
    // so it stays visible on screen regardless of whether the dropdown
    // is open.
    const erpMachinesToggleLabel = document.getElementById('erpMachinesToggleLabel');
    const erpMachinesToggleBtn = document.querySelector('[data-erp-toggle="machines"]');
    if (erpMachinesToggleLabel) {
      erpMachinesToggleLabel.textContent = machinesSidebarKey === 'Toate' ? 'Prezentare generală' : (VEHICLE_SUBCAT_LABEL[machinesSidebarKey] || 'Parc Auto');
    }
    if (erpMachinesToggleBtn) erpMachinesToggleBtn.classList.add('active');
    renderEquipment();
    // Encodes which subcategory is open as a second hash segment
    // (#machines/masina_mica) -- replaceState, not pushState, so
    // switching between subcategories stays the single back-step it
    // always was, but a reload now lands back on the right one instead
    // of always resetting to Prezentare generală (see openAdminTab's
    // restore logic in lps.js).
    if (typeof history !== 'undefined') {
      history.replaceState({ adminTab: 'machines', subcat: machinesSidebarKey }, '', window.location.pathname + window.location.search + '#machines/' + machinesSidebarKey);
    }
  }

  // The stock_ledger SHEET (stockLedgerSheet) is now admin-react/'s
  // StockLedgerSheet, opened via window.openStockLedgerSheet -- Materiale/
  // Produse are React-owned and call it directly. lps.js's own stock
  // returns (on deleting an LPS look-ahead item) used to write stock_ledger
  // by hand via a logStockLedger() that lived here, but that path now goes
  // through delete_lps_resource_assignment (a DB RPC that writes its own
  // stock_ledger row atomically) instead, so nothing vanilla/deferred
  // writes stock_ledger directly here any more.

  // Licență transport/Tahograf se aplică doar subcategoriei Camion —
  // celelalte 3 subcategorii nu le au în formular, deci nu intră în
  // verificarea de expirare pentru ele.
  const VEHICLE_DOC_FIELDS = [
    { key: 'itp_expires_on', label: 'ITP' },
    { key: 'insurance_expires_on', label: 'Asigurare' },
    { key: 'parking_ticket_expires_on', label: 'Tichete parcare' },
    { key: 'vignette_expires_on', label: 'Rovinietă' },
    { key: 'transport_license_expires_on', label: 'Licență transport', camionOnly: true },
    { key: 'tachograph_expires_on', label: 'Tahograf', camionOnly: true },
  ];
  function hasExpiredDocs(eq){
    return expiredDocNames(eq).length > 0;
  }
  // Field-level diff for the activity journal -- "Mașina a fost
  // actualizată" said *that* an edit happened, never *what* changed, so
  // every save looked identical whether it was one typo fix or a full
  // rewrite of the vehicle's record.
  const VEHICLE_EDIT_FIELD_LABELS = {
    name: 'Titlu', category: 'Categorie', plate_number: 'Număr înmatriculare',
    serial_number: 'Serie șasiu', assigned_to: 'Alocat cui', notes: 'Note',
    itp_expires_on: 'ITP', insurance_expires_on: 'Asigurare',
    parking_ticket_expires_on: 'Tichete parcare', vignette_expires_on: 'Rovinietă',
    transport_license_expires_on: 'Licență transport', tachograph_expires_on: 'Tahograf',
    fuel_rated_consumption_km: 'Consum normat (km)', fuel_rated_consumption_hours: 'Consum normat (ore)',
    fuel_tank_capacity_l: 'Capacitate rezervor', fuel_initial_km: 'Km inițial',
    fuel_initial_hours: 'Ore inițiale', fuel_service_interval_km: 'Interval revizie (km)',
    fuel_service_interval_hours: 'Interval revizie (ore)', quantity: 'Litri',
    reservoir_baseline_year: 'An referință', reservoir_baseline_month: 'Lună referință',
  };
  function describeVehicleFieldChanges(before, after){
    const changes = [];
    Object.keys(VEHICLE_EDIT_FIELD_LABELS).forEach(key => {
      const oldVal = before[key], newVal = after[key];
      const oldNorm = (oldVal === null || oldVal === undefined || oldVal === '') ? '—' : String(oldVal);
      const newNorm = (newVal === null || newVal === undefined || newVal === '') ? '—' : String(newVal);
      if (oldNorm !== newNorm) changes.push(`${VEHICLE_EDIT_FIELD_LABELS[key]}: ${oldNorm} → ${newNorm}`);
    });
    return changes.join('; ');
  }
  function expiredDocNames(eq){
    if (eq.erp_category !== 'masina') return [];
    const today = dateKey(new Date());
    return VEHICLE_DOC_FIELDS.filter(f => {
      if (f.camionOnly && eq.category !== 'camion') return false;
      return eq[f.key] && eq[f.key] < today;
    }).map(f => f.label);
  }
  // Zile rămase până la o dată (negativ = deja expirată). Folosit atât
  // pentru evidențierea portocalie din tabel (≤14 zile), cât și pentru
  // cardul Notificări (≤7 zile) — praguri diferite, aceeași bază.
  function daysUntilDate(dateStr){
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
    const [year, month, day] = dateStr.split('-').map(Number);
    const [todayYear, todayMonth, todayDay] = dateKey(new Date()).split('-').map(Number);
    const targetOrdinal = Date.UTC(year, month - 1, day) / 86400000;
    const todayOrdinal = Date.UTC(todayYear, todayMonth - 1, todayDay) / 86400000;
    return targetOrdinal - todayOrdinal;
  }
  function docDateClass(dateStr){
    if (!dateStr) return '';
    const days = daysUntilDate(dateStr);
    if (days < 0) return 'mt-expired';
    if (days <= 14) return 'mt-warn';
    return '';
  }
  function vehicleHasUrgentDocs(eq){
    return VEHICLE_DOC_FIELDS.some(f => {
      if (f.camionOnly && eq.category !== 'camion') return false;
      return eq[f.key] && daysUntilDate(eq[f.key]) <= 7;
    });
  }
  const MACHINES_FILTER_CARD_DEFS = [
    { key: 'masina_mica', label: 'Mașină mică' },
    { key: 'autoutilitara', label: 'Autoutilitară' },
    { key: 'camion', label: 'Camion' },
    { key: 'utilaj', label: 'Utilaj' },
    { key: 'notificari', label: 'Notificări' },
  ];
  function machinesFilterCounts(){
    // Rezervorul nu e o "mașină" de contorizat/filtrat alături de restul
    // Parc Auto -- exclus aici o singură dată, astfel încât tabelul
    // Prezentare generală, Raport lunar consum, cardurile de filtrare și
    // Notificările (documente/service) îl ignoră automat pe toate.
    const allVehicles = allEquipment.filter(eq => eq.erp_category === 'masina' && !isReservoir(eq));
    const urgentVehicles = allVehicles.filter(eq => vehicleHasUrgentDocs(eq) || vehicleHasUrgentService(eq));
    const subcatCounts = { masina_mica: 0, autoutilitara: 0, camion: 0, utilaj: 0 };
    allVehicles.forEach(eq => { if (subcatCounts[eq.category] != null) subcatCounts[eq.category]++; });
    return { allVehicles, urgentVehicles, subcatCounts };
  }
  // Rezervorul (rezervoarele) de motorină -- rânduri simple în același
  // tabel ca restul Parc Auto (nu un card separat deasupra), cu „—"
  // pentru orice coloană care nu i se aplică (documente/service/km).
  // Apare doar pe „Toate" (nefiltrat) -- nicio subcategorie nu-l poate
  // selecta, pentru că n-are propriul card de filtrare.
  function allReservoirs(){
    return allEquipment.filter(eq => eq.erp_category === 'masina' && isReservoir(eq));
  }
  function reservoirLitersLabel(eq){
    return `${eq.quantity != null ? Number(eq.quantity).toLocaleString('ro-RO') : '0'} L`;
  }
  // Shared by the Prezentare generală cards and the Raport lunar
  // consum cards below -- same defs, same counts, same toggle-off
  // behaviour, just a different active key and a different callback
  // for what "filter changed" means on each page. urgentOverride lets
  // a page swap in its own meaning for "Notificări" -- Raport lunar
  // consum cares about over-limit fuel consumption, not expiring
  // documents, so reusing the doc-based list there would be wrong.
  // total carries what used to be the separate "45 mașini" toolbar text
  // -- folded into this same card row instead of sitting apart from it,
  // as a card that's never itself a filter (no data-subcat, no click
  // handler, never gets .active) so it reads as the fixed total the
  // other cards' counts are all out of, not one more option among them.
  // No "N afișate" sub-line for the active filter's own count -- the
  // active card itself already shows that, highlighted; repeating it
  // here too was redundant.
  function renderMachinesFilterCardsInto(cardsWrap, activeKey, onToggle, urgentOverride, total){
    if (!cardsWrap) return;
    const { urgentVehicles: docUrgentVehicles, subcatCounts } = machinesFilterCounts();
    const urgentVehicles = urgentOverride || docUrgentVehicles;
    const totalCardHtml = total != null ? `
      <div class="priority-card priority-card-static">
        <span class="k">Toate</span>
        <div class="num">${total}</div>
      </div>
    ` : '';
    cardsWrap.innerHTML = totalCardHtml + MACHINES_FILTER_CARD_DEFS.map(def => {
      const count = def.key === 'notificari' ? urgentVehicles.length : subcatCounts[def.key];
      const isActive = activeKey === def.key;
      const isWarn = def.key === 'notificari' && count > 0;
      return `
        <button type="button" class="priority-card${isWarn ? ' warn' : ''}${isActive ? ' active' : ''}" data-subcat="${def.key}">
          <span class="k">${escapeHtml(def.label)}</span>
          <div class="num">${count}</div>
        </button>
      `;
    }).join('');
    // Clicking an already-active card clears it back to "Toate" —
    // a card is a toggle, not a one-way door. Scoped off the static
    // total card above -- it has no data-subcat, so it isn't part of
    // this toggle at all.
    cardsWrap.querySelectorAll('.priority-card[data-subcat]').forEach(card => {
      card.addEventListener('click', () => {
        const nextKey = activeKey === card.dataset.subcat ? 'Toate' : card.dataset.subcat;
        onToggle(nextKey);
      });
    });
  }
  function renderMachinesOverview(){
    const cardsWrap = document.getElementById('machinesFilterCards');
    const tbody = document.getElementById('machinesTableBody');
    const tableWrap = document.getElementById('machinesTableWrap');
    const cardsList = document.getElementById('machinesCardsList');
    if (!cardsWrap || !tbody || !tableWrap || !cardsList) return;
    const { allVehicles, urgentVehicles } = machinesFilterCounts();

    const filtered = (machinesSubcatFilter === 'Toate' ? allVehicles
      : machinesSubcatFilter === 'notificari' ? urgentVehicles
      : allVehicles.filter(eq => eq.category === machinesSubcatFilter))
      .slice()
      .sort((a, b) => (a.plate_number || '').localeCompare(b.plate_number || '', 'ro'));
    // Rezervorul apare doar pe "Toate" nefiltrat -- n-are propriul card
    // de filtrare, deci orice altă subcategorie sau "Notificări" îl
    // exclude automat (allVehicles deja nu-l include).
    const reservoirRows = machinesSubcatFilter === 'Toate' ? allReservoirs() : [];
    const rowsToRender = filtered.concat(reservoirRows);

    // The cards only make sense as a quick-filter on top of "Prezentare
    // generală" — once you've navigated into a specific sidebar section
    // (Mașină mică, Camion, ...) you're already looking at just that
    // category, so re-showing the same cards there is redundant.
    const showCards = machinesSidebarKey === 'Toate';
    cardsWrap.style.display = showCards ? '' : 'none';
    if (showCards) {
      renderMachinesFilterCardsInto(cardsWrap, machinesSubcatFilter, (nextKey) => {
        setMachinesSubcatFilter(nextKey, { sidebarKey: 'Toate' });
      }, null, allVehicles.length);
    } else {
      cardsWrap.innerHTML = '';
    }

    // Prezentare generală is the browse-everything overview, kept as a
    // table with the plate number as the one entry point — click it and
    // you land straight on the car's own subcategory page, same as a
    // ticket in Sesizări Overview. A specific subcategory page is itself
    // that destination: a worklist of full cards (not a table), so every
    // field is already visible with no extra click, plus Editează/Șterge
    // icons on each card.
    const onOverview = machinesSidebarKey === 'Toate';
    tableWrap.style.display = onOverview ? '' : 'none';
    cardsList.style.display = onOverview ? 'none' : '';

    if (onOverview) {
      if (!rowsToRender.length) {
        tbody.innerHTML = `<tr><td colspan="9"><div class="machines-table-empty">Nicio mașină înregistrată.</div></td></tr>`;
        return;
      }
      function dateCell(dateStr, applicable){
        if (!applicable) return '<td class="mt-na">—</td>';
        if (!dateStr) return '<td class="mt-na">—</td>';
        const cls = docDateClass(dateStr);
        return `<td class="${cls}">${formatWoDateRO(dateStr)}${cls ? ' ⚠' : ''}</td>`;
      }
      // One cell covers every unit the vehicle tracks -- most vehicles
      // show just a km or hours countdown, Camion/Autoutilitara show
      // both side by side (same " · " join the Raport lunar consum
      // table already uses for its own dual-unit columns).
      function serviceDueCell(eq){
        const parts = vehicleUnits(eq).map(unit => {
          const c = vehicleServiceCountdownFor(eq, unit);
          if (c == null) return null;
          const cls = serviceDueClass(c.remaining, unit);
          const val = c.remaining >= 0 ? `${c.remaining} ${c.unit}` : `depășit cu ${Math.abs(c.remaining)} ${c.unit}`;
          return `<span class="${cls}">${val}${cls ? ' ⚠' : ''}</span>`;
        }).filter(Boolean);
        if (!parts.length) return '<td class="mt-na overview-wrap-cell">—</td>';
        return `<td class="overview-wrap-cell">${parts.join(' · ')}</td>`;
      }
      tbody.innerHTML = rowsToRender.map(eq => {
        if (isReservoir(eq)) {
          return `
            <tr>
              <td class="mt-name-cell"><div class="mt-name">${escapeHtml(eq.name)}</div><div class="mt-subcat">${eq.notes ? escapeHtml(eq.notes) : ''}</div></td>
              <td><a href="#" class="ticket-link${Number(eq.quantity) < 0 ? ' mt-expired' : ''}" data-vehicle-id="${escapeHtml(eq.id)}">${escapeHtml(reservoirLitersLabel(eq))}${Number(eq.quantity) < 0 ? ' ⚠' : ''}</a></td>
              <td class="mt-na">—</td>
              <td class="mt-na">—</td>
              <td class="mt-na">—</td>
              <td class="mt-na">—</td>
              <td class="mt-na">—</td>
              <td class="mt-na">—</td>
              <td class="mt-na">—</td>
            </tr>
          `;
        }
        const isCamion = eq.category === 'camion';
        return `
          <tr>
            <td class="mt-name-cell"><div class="mt-name">${escapeHtml(eq.name)}</div><div class="mt-subcat">${eq.notes ? escapeHtml(eq.notes) : ''}</div></td>
            <td><a href="#" class="ticket-link" data-vehicle-id="${escapeHtml(eq.id)}">${escapeHtml(eq.plate_number || '—')}</a></td>
            ${dateCell(eq.itp_expires_on, true)}
            ${dateCell(eq.insurance_expires_on, true)}
            ${dateCell(eq.transport_license_expires_on, isCamion)}
            ${dateCell(eq.parking_ticket_expires_on, true)}
            ${dateCell(eq.vignette_expires_on, true)}
            ${dateCell(eq.tachograph_expires_on, isCamion)}
            ${serviceDueCell(eq)}
          </tr>
        `;
      }).join('');
    } else {
      cardsList.innerHTML = filtered.length
        ? filtered.map(vehicleBigCardHtml).join('')
        : `<div class="machines-table-empty">Nicio mașină în această categorie.</div>`;
    }
  }
  const machinesTableBody = document.getElementById('machinesTableBody');
  if (machinesTableBody) machinesTableBody.addEventListener('click', (e) => {
    const link = e.target.closest('.ticket-link');
    if (!link) return;
    e.preventDefault();
    const eq = allEquipment.find(v => v.id === link.dataset.vehicleId);
    if (eq) goToVehicle(eq);
  });
  // Which metrics a vehicle is tracked by. Utilaje are stationary (no
  // odometer) so hours-only; everything else drives, so km-only --
  // except Camion/Autoutilitara, which also run stationary a lot (PTO,
  // hydraulics, a crane) and so track both at once.
  function vfSubcatTracksKm(category){
    return category !== 'utilaj';
  }
  function vfSubcatTracksHours(category){
    return category === 'utilaj' || category === 'camion' || category === 'autoutilitara';
  }
  function vehicleTracksKm(eq){
    return vfSubcatTracksKm(eq.category);
  }
  function vehicleTracksHours(eq){
    return vfSubcatTracksHours(eq.category);
  }
  function vehicleUnits(eq){
    const units = [];
    if (vehicleTracksKm(eq)) units.push('km');
    if (vehicleTracksHours(eq)) units.push('hours');
    return units;
  }
  function readingFieldFor(unit){ return unit === 'hours' ? 'fuel_odometer_hours' : 'fuel_odometer_km'; }
  function initialFieldFor(unit){ return unit === 'hours' ? 'fuel_initial_hours' : 'fuel_initial_km'; }
  function serviceIntervalFieldFor(unit){ return unit === 'hours' ? 'fuel_service_interval_hours' : 'fuel_service_interval_km'; }
  function serviceLastFieldFor(unit){ return unit === 'hours' ? 'fuel_service_last_hours' : 'fuel_service_last_km'; }
  function ratedFieldFor(unit){ return unit === 'hours' ? 'fuel_rated_consumption_hours' : 'fuel_rated_consumption_km'; }
  function unitLabel(unit){ return unit === 'hours' ? 'h' : 'km'; }
  // Baseline a month's delta is measured against: the most recent
  // EARLIER month's own reading for this vehicle, or -- for its
  // first-ever tracked month -- the one-time initial reading set on
  // the vehicle itself (purchase, or whenever tracking started).
  function previousFuelReadingFor(eq, unit, year, month){
    const field = readingFieldFor(unit);
    const earlier = allVehicleFuelLogs
      .filter(l => l.vehicle_id === eq.id && l[field] != null && (l.year < year || (l.year === year && l.month < month)))
      .sort((a, b) => (b.year - a.year) || (b.month - a.month));
    if (earlier.length) return Number(earlier[0][field]);
    const initial = eq[initialFieldFor(unit)];
    return initial != null ? Number(initial) : null;
  }
  function fuelPurchaseSum(vehicleId, year, month){
    // Rounded to 2dp -- plain floating-point addition of several
    // decimal liter amounts (e.g. 42.3 + 42.96) lands on values like
    // 85.25999999999999 rather than 85.26, and that raw sum gets
    // displayed as-is in a few places (this table, the reservoir row,
    // the Excel export) with no further formatting of its own.
    const sum = allVehicleFuelPurchases
      .filter(p => p.vehicle_id === vehicleId && p.year === year && p.month === month)
      .reduce((acc, p) => acc + Number(p.liters), 0);
    return round2(sum);
  }
  // The reservoir's end-of-month balance, for a report you can browse
  // back through month by month -- its live eq.quantity (reservoirLitersLabel,
  // Prezentare generală) only ever answers "right now", which would show
  // the same number no matter which month's report you're looking at.
  //
  // This works backward from that live total rather than summing forward
  // from an assumed starting point of 0: the reservoir's own edit form
  // (vf-reservoir-liters) can reset its level to an arbitrary absolute
  // number at any time -- e.g. its activity log recording "Litri: 1000 →
  // 91" -- and that reset isn't a row in vehicle_fuel_purchases at all,
  // so summing the purchases log alone silently drops it and every
  // month's balance comes out short by however much the reset was. The
  // live quantity already reflects every reset exactly once; undoing
  // only the events strictly AFTER the target month (the opposite sign
  // of what applying them did) lands on exactly what the balance was at
  // the end of that month, with no need to know about any reset at all.
  function reservoirBalanceAsOf(eq, year, month){
    const future = allVehicleFuelPurchases
      .filter(p => (p.vehicle_id === eq.id || p.source_reservoir_id === eq.id)
        && (p.year > year || (p.year === year && p.month > month)))
      .reduce((acc, p) => acc + (p.vehicle_id === eq.id ? Number(p.liters) : -Number(p.liters)), 0);
    return round2(Number(eq.quantity || 0) - future);
  }
  function fuelLogFor(vehicleId, year, month){
    return allVehicleFuelLogs.find(l => l.vehicle_id === vehicleId && l.year === year && l.month === month) || null;
  }
  // Most recent reading ever entered for this vehicle+unit -- whatever
  // month was last logged, independent of which month "Raport lunar
  // consum" happens to be scrolled to. Distinct from eq.fuel_initial_km
  // (the one-time purchase/start-of-tracking baseline, never updated).
  function latestFuelLogFor(eq, unit){
    const field = readingFieldFor(unit);
    const logs = allVehicleFuelLogs
      .filter(l => l.vehicle_id === eq.id && l[field] != null)
      .sort((a, b) => (b.year - a.year) || (b.month - a.month));
    return logs.length ? logs[0] : null;
  }
  // Service tracking is interval-based (fuel_service_interval_km/hours,
  // e.g. "every 10000 km") rather than a one-off target you recompute
  // by hand. The next due point is fuel_service_last_km/hours (set the
  // moment "Service efectuat" is clicked) plus that interval -- or,
  // before any service has ever been marked done, fuel_initial_km/hours
  // plus the interval, so a freshly-configured vehicle already has a
  // sensible first due point with no extra setup. Camion/Autoutilitara
  // get one of these per unit (km and hours independently) -- whichever
  // comes due first is the one that matters, same as a real engine
  // service.
  // "Current" reading for service-countdown purposes: the latest logged
  // value if one exists, or -- for a vehicle with no monthly reading at
  // all yet (either freshly configured, or because its only logged
  // value turned out to be bad data and got cleared) -- the one-time
  // initial reading, so the countdown still shows something (the full
  // interval, since baseline defaults to that same initial reading)
  // instead of silently vanishing until the next "Raport lunar consum"
  // entry.
  function currentServiceReadingFor(eq, unit){
    const log = latestFuelLogFor(eq, unit);
    const field = readingFieldFor(unit);
    if (log && log[field] != null) return Number(log[field]);
    const initial = eq[initialFieldFor(unit)];
    return initial != null ? Number(initial) : null;
  }
  function vehicleServiceCountdownFor(eq, unit){
    const interval = eq[serviceIntervalFieldFor(unit)];
    if (interval == null) return null;
    const baseline = eq[serviceLastFieldFor(unit)] ?? eq[initialFieldFor(unit)];
    if (baseline == null) return null;
    const current = currentServiceReadingFor(eq, unit);
    if (current == null) return null;
    const due = Number(baseline) + Number(interval);
    return { remaining: due - current, due, unit: unitLabel(unit) };
  }
  // Two-tier warning, same shape as docDateClass/vehicleHasUrgentDocs
  // above: an orange heads-up with no Notificări entry well before it's
  // actually due, and a red one -- which DOES count toward Notificări --
  // once it's close enough to matter. Hours get the same thresholds
  // scaled down by the km:h ratio the rest of this file already uses
  // for its single service-warning cutoff (1000km ~ 50h).
  const SERVICE_WARN_KM = 2500;
  const SERVICE_URGENT_KM = 500;
  function serviceWarnThreshold(unit){ return unit === 'hours' ? SERVICE_WARN_KM / 20 : SERVICE_WARN_KM; }
  function serviceUrgentThreshold(unit){ return unit === 'hours' ? SERVICE_URGENT_KM / 20 : SERVICE_URGENT_KM; }
  function serviceDueClass(remaining, unit){
    if (remaining <= serviceUrgentThreshold(unit)) return 'mt-expired';
    if (remaining <= serviceWarnThreshold(unit)) return 'mt-warn';
    return '';
  }
  function vehicleHasUrgentService(eq){
    return vehicleUnits(eq).some(u => {
      const c = vehicleServiceCountdownFor(eq, u);
      return c != null && c.remaining <= serviceUrgentThreshold(u);
    });
  }
  // Full picture for one vehicle+unit in one month: the reading entered
  // (if any), what it's measured against, the resulting delta, that
  // month's fuel-bill total, and the consumption that implies. A
  // Camion/Autoutilitara that both drove and ran stationary in the same
  // month gets both of these computed against the SAME fuel-bill total
  // (there's only one tank) -- each is "what this would be if all of
  // it went to that use", not a true split, since the data doesn't
  // distinguish which liters went where.
  // REPORT_MONTHS comes from excel.js (shared top-level script scope,
  // same cross-file pattern already used throughout this app) — only
  // referenced inside functions, never at load time, so file load
  // order doesn't matter.
  //
  // This month's own ratio: total liters bought THIS month, divided by
  // THIS month's own km/hours, alone -- no other month's figures ever
  // enter into it. An earlier version of this file compared each month
  // against a "theoretical burn" rate carried forward from its OWN
  // history (self-calibrated trailing average, or a manufacturer-rated
  // fallback) -- meant to catch skimming/misdeclared fill-ups, but it
  // meant one off month (a missing fill-up, a typo'd odometer reading)
  // corrupted every month that came after it, sometimes for years.
  // Keeping each month's own figure strictly self-contained is what
  // fixes that -- a bad month now stays contained to itself.
  function vehicleMonthlyRatio(eq, unit, year, month){
    const field = readingFieldFor(unit);
    const log = fuelLogFor(eq.id, year, month);
    const reading = (log && log[field] != null) ? Number(log[field]) : null;
    const baseline = previousFuelReadingFor(eq, unit, year, month);
    // >= 0 -- a real 0 (read, but no movement that month) now displays
    // as "0", not "—", which was previously indistinguishable from no
    // reading at all; only an actual decrease (bad data) falls back to
    // null delta instead.
    const delta = (reading != null && baseline != null && reading - baseline >= 0) ? (reading - baseline) : null;
    const purchased = fuelPurchaseSum(eq.id, year, month);
    // delta > 0 (not just != null) -- a 0-distance month can't have a
    // per-km/per-hour rate; dividing by that zero delta would otherwise
    // produce Infinity instead of the "—" this correctly falls back to.
    const ratio = (delta != null && delta > 0) ? purchased / delta * (unit === 'hours' ? 1 : 100) : null;
    return { delta, purchased, ratio };
  }
  // The "Notificări" column's check: this vehicle's own ratio
  // averaged over the 3 months strictly before (year, month) -- never
  // the displayed month itself -- against the manufacturer-rated
  // figure (fuel_rated_consumption_km/hours, otherwise just a display
  // value everywhere else in this file). Needs all three of those
  // months to have a computable ratio of their own -- a vehicle
  // without that much real history yet gets no notification rather
  // than a guess off partial data -- and a rated figure to compare
  // against.
  function vehicleRatedTrendFor(eq, unit, year, month){
    const rated = eq[ratedFieldFor(unit)] != null ? Number(eq[ratedFieldFor(unit)]) : null;
    if (rated == null) return null;
    let y = year, m = month;
    const ratios = [];
    for (let i = 0; i < 3; i++) {
      m -= 1;
      if (m < 1) { m = 12; y -= 1; }
      const r = vehicleMonthlyRatio(eq, unit, y, m).ratio;
      if (r == null) return null;
      ratios.push(r);
    }
    const avg = ratios.reduce((a, b) => a + b, 0) / ratios.length;
    return { avg, rated, overLimit: avg > rated * 1.5 };
  }
  function vehicleFuelConsumptionFor(eq, unit, year, month){
    const unitLbl = unitLabel(unit);
    const unitRateLabel = unit === 'hours' ? 'L/H' : 'L/100km';
    const { delta, purchased: totalAdded, ratio: actual } = vehicleMonthlyRatio(eq, unit, year, month);
    const rated = eq[ratedFieldFor(unit)] != null ? Number(eq[ratedFieldFor(unit)]) : null;
    const trend = vehicleRatedTrendFor(eq, unit, year, month);
    return {
      unit: unitLbl, unitRateLabel, delta, totalAdded, actual, rated,
      trendAvg: trend ? trend.avg : null,
      trendOverLimit: trend ? trend.overLimit : false,
    };
  }
  // Across every unit this vehicle tracks (one for most, two for
  // Camion/Autoutilitara).
  function vehicleFuelConsumptions(eq, year, month){
    return vehicleUnits(eq).map(u => vehicleFuelConsumptionFor(eq, u, year, month));
  }
  function vehicleFuelRatedTrendFlag(eq, year, month){
    return vehicleFuelConsumptions(eq, year, month).some(c => c.trendOverLimit);
  }
  const erpLoadedAt = new Date();
  // Defaults to LAST month, not the current one -- this month's fuel
  // bills are still trickling in as it goes, so the one month that's
  // actually finished and worth reviewing is always the previous one.
  // getMonth() (0-based) already equals the previous month's 1-based
  // number; only January needs to wrap to December of the prior year.
  let fuelReportYear = erpLoadedAt.getFullYear();
  let fuelReportMonth = erpLoadedAt.getMonth();
  if (fuelReportMonth < 1) { fuelReportMonth = 12; fuelReportYear -= 1; }
  // Independent of machinesSubcatFilter (Prezentare generală's own
  // quick-filter) -- the two pages can be filtered to different
  // subcategories at the same time, same as their sidebar entries are
  // independent pages.
  let fuelReportSubcatFilter = 'Toate';
  function renderMachinesFuelReport(){
    const tbody = document.getElementById('machinesFuelReportTableBody');
    const labelEl = document.getElementById('fuelReportMonthLabel');
    const cardsWrap = document.getElementById('machinesFuelReportFilterCards');
    if (!tbody) return;
    if (labelEl) labelEl.textContent = `${REPORT_MONTHS[fuelReportMonth - 1]} ${fuelReportYear}`;
    const { allVehicles } = machinesFilterCounts();
    // This page's own "Notificări" — vehicles whose own average over
    // the 3 months before the one displayed sits more than 50% over
    // the manufacturer-rated figure (vehicleRatedTrendFor, the
    // Notificări column's triangle) -- not the doc-expiry warnings
    // Prezentare generală's identical-looking card means.
    const fuelUrgentVehicles = allVehicles.filter(eq => vehicleFuelRatedTrendFlag(eq, fuelReportYear, fuelReportMonth));
    const vehicles = (fuelReportSubcatFilter === 'Toate' ? allVehicles
      : fuelReportSubcatFilter === 'notificari' ? fuelUrgentVehicles
      : allVehicles.filter(eq => eq.category === fuelReportSubcatFilter))
      .slice()
      .sort((a, b) => (a.plate_number || '').localeCompare(b.plate_number || '', 'ro'));
    renderMachinesFilterCardsInto(cardsWrap, fuelReportSubcatFilter, (nextKey) => {
      fuelReportSubcatFilter = nextKey;
      renderMachinesFuelReport();
    }, fuelUrgentVehicles, allVehicles.length);
    // Same rule as Prezentare generală: the reservoir only shows on
    // "Toate" nefiltrat. It doesn't track km/hours, Consum efectiv,
    // Consum normat, or a trend, so every one of those columns is just
    // "—" for it; its own running level is Prezentare generală's job
    // (reservoirLitersLabel), not this report's.
    const reservoirRows = fuelReportSubcatFilter === 'Toate' ? allReservoirs() : [];
    const rowsToRender = vehicles.concat(reservoirRows);
    if (!rowsToRender.length) {
      tbody.innerHTML = `<tr><td colspan="9"><div class="machines-table-empty">Nicio mașină înregistrată.</div></td></tr>`;
      return;
    }
    const na = '<span class="mt-na">—</span>';
    tbody.innerHTML = rowsToRender.map(eq => {
      if (isReservoir(eq)) {
        const reservoirAdded = fuelPurchaseSum(eq.id, fuelReportYear, fuelReportMonth);
        const reservoirLeftover = reservoirBalanceAsOf(eq, fuelReportYear, fuelReportMonth);
        const leftoverNegative = reservoirLeftover < 0;
        return `
          <tr>
            <td class="mt-name-cell"><div class="mt-name">${escapeHtml(eq.name)}</div></td>
            <td>${na}</td>
            <td>${na}</td>
            <td>${na}</td>
            <td>${reservoirAdded > 0 ? escapeHtml(String(reservoirAdded)) + ' L' : na}</td>
            <td><span class="${leftoverNegative ? 'mt-expired' : ''}">rămas: ${escapeHtml(reservoirLeftover.toLocaleString('ro-RO'))} L${leftoverNegative ? ' ⚠' : ''}</span></td>
            <td>${na}</td>
            <td>${na}</td>
            <td><button type="button" class="mt-row-icon-btn fuel-log-edit-btn" data-requires-write="erp" data-vehicle-id="${escapeHtml(eq.id)}" title="Editează" aria-label="Editează ${escapeHtml(eq.name)}">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>
            </button></td>
          </tr>
        `;
      }
      const cs = vehicleFuelConsumptions(eq, fuelReportYear, fuelReportMonth);
      const kmC = cs.find(c => c.unit === 'km');
      const hC = cs.find(c => c.unit === 'h');
      const trendFlagged = cs.some(c => c.trendOverLimit);
      const totalAdded = fuelPurchaseSum(eq.id, fuelReportYear, fuelReportMonth);
      // Camion/Autoutilitara track both -- join whichever of the two
      // have a value into one cell instead of adding more columns.
      const joinPair = (fmt) => {
        const parts = [kmC, hC].filter(Boolean).map(fmt).filter(Boolean);
        return parts.length ? parts.join(' · ') : na;
      };
      // Tooltip text for the Notificări triangle -- names which unit(s)
      // tripped the 3-month-average-vs-normat check and by how much.
      const trendTitle = [kmC, hC].filter(c => c && c.trendOverLimit)
        .map(c => `Consum mediu ultimele 3 luni: ${c.trendAvg.toFixed(1)} ${c.unitRateLabel} — normat: ${c.rated} ${c.unitRateLabel}`)
        .join(' · ');
      const notifCell = trendFlagged
        ? `<span class="mt-trend-flag" title="${escapeHtml(trendTitle)}">⚠</span>`
        : na;
      return `
        <tr class="${trendFlagged ? 'row-error' : ''}">
          <td class="mt-name-cell"><div class="mt-name">${escapeHtml(eq.name)}</div></td>
          <td><a href="#" class="ticket-link" data-vehicle-id="${escapeHtml(eq.id)}">${escapeHtml(eq.plate_number || '—')}</a></td>
          <td>${kmC && kmC.delta != null ? escapeHtml(String(kmC.delta)) + ' km' : na}</td>
          <td>${hC && hC.delta != null ? escapeHtml(String(hC.delta)) + ' h' : na}</td>
          <td>${totalAdded > 0 ? escapeHtml(String(totalAdded)) + ' L' : na}</td>
          <td>${joinPair(c => c.actual != null ? `${c.actual.toFixed(1)} ${c.unitRateLabel}` : null)}</td>
          <td>${joinPair(c => c.rated != null ? `${c.rated} ${c.unitRateLabel}` : null)}</td>
          <td>${notifCell}</td>
          <td><button type="button" class="mt-row-icon-btn fuel-log-edit-btn" data-requires-write="erp" data-vehicle-id="${escapeHtml(eq.id)}" title="Editează" aria-label="Editează ${escapeHtml(eq.name)}">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>
          </button></td>
        </tr>
      `;
    }).join('');
  }
  function shiftFuelReportMonth(delta){
    fuelReportMonth += delta;
    if (fuelReportMonth < 1) { fuelReportMonth = 12; fuelReportYear -= 1; }
    else if (fuelReportMonth > 12) { fuelReportMonth = 1; fuelReportYear += 1; }
    renderMachinesFuelReport();
  }
  const fuelReportPrevMonthBtn = document.getElementById('fuelReportPrevMonthBtn');
  const fuelReportNextMonthBtn = document.getElementById('fuelReportNextMonthBtn');
  if (fuelReportPrevMonthBtn) fuelReportPrevMonthBtn.addEventListener('click', () => shiftFuelReportMonth(-1));
  if (fuelReportNextMonthBtn) fuelReportNextMonthBtn.addEventListener('click', () => shiftFuelReportMonth(1));
  /* ============================================================
     PER-VEHICLE, PER-MONTH SHEET — two independent, immediately-
     saved actions rather than one combined Salvează: the odometer/
     hour-meter reading (one value, replaces whatever was there for
     this vehicle+month) and the fuel-bill ledger (append/remove
     individual entries, same "never silently overwritten" shape as
     stock_ledger). fuelLogSheetContext tracks which vehicle+month the
     open sheet refers to, for both halves and their handlers below.
     ============================================================ */
  let fuelLogSheetContext = null; // { vehicleId, year, month, eq, baselineKm, baselineHours }
  // One km block + one hours block, each independently filled/diffed --
  // Camion/Autoutilitara show both (a month might only move one of the
  // two, e.g. a truck that only ran stationary that month), everything
  // else shows just the one it tracks (see openVehicleFuelLogForm).
  function updateVflDiffDisplayFor(prefix, baseline, unitLbl){
    const prevEl = document.getElementById(`vfl-previous-reading-${prefix}`);
    const diffEl = document.getElementById(`vfl-diff-display-${prefix}`);
    if (prevEl) prevEl.textContent = baseline != null ? `${baseline} ${unitLbl}` : 'fără citire anterioară';
    if (!diffEl) return;
    const readingEl = document.getElementById(`vfl-reading-${prefix}`);
    const newVal = readingEl ? readingEl.value : '';
    if (newVal === '' || baseline == null) {
      diffEl.textContent = baseline == null ? 'nimic de comparat încă' : '—';
      diffEl.classList.remove('negative');
      return;
    }
    const diff = Number(newVal) - baseline;
    diffEl.textContent = `${diff >= 0 ? '+' : ''}${diff} ${unitLbl}`;
    diffEl.classList.toggle('negative', diff < 0);
  }
  function updateVflDiffDisplay(){
    if (!fuelLogSheetContext) return;
    const { baselineKm, baselineHours } = fuelLogSheetContext;
    updateVflDiffDisplayFor('km', baselineKm, 'km');
    updateVflDiffDisplayFor('hours', baselineHours, 'h');
  }
  const vflReadingKmInput = document.getElementById('vfl-reading-km');
  if (vflReadingKmInput) vflReadingKmInput.addEventListener('input', updateVflDiffDisplay);
  const vflReadingHoursInput = document.getElementById('vfl-reading-hours');
  if (vflReadingHoursInput) vflReadingHoursInput.addEventListener('input', updateVflDiffDisplay);
  const vflFromReservoirCheckbox = document.getElementById('vfl-from-reservoir');
  if (vflFromReservoirCheckbox) vflFromReservoirCheckbox.addEventListener('change', () => {
    const reservoirSelectField = document.getElementById('vfl-reservoir-select-field');
    const reservoirSelect = document.getElementById('vfl-reservoir-select');
    const showPicker = vflFromReservoirCheckbox.checked && reservoirSelect && reservoirSelect.options.length > 1;
    if (reservoirSelectField) reservoirSelectField.style.display = showPicker ? '' : 'none';
  });
  function renderFuelPurchaseList(){
    const listEl = document.getElementById('vflPurchaseList');
    const totalEl = document.getElementById('vfl-purchase-total');
    if (!listEl || !fuelLogSheetContext) return;
    const { vehicleId, year, month } = fuelLogSheetContext;
    const entries = allVehicleFuelPurchases
      .filter(p => p.vehicle_id === vehicleId && p.year === year && p.month === month)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    const total = fuelPurchaseSum(vehicleId, year, month);
    if (totalEl) totalEl.textContent = `${total} L`;
    if (!entries.length) {
      listEl.innerHTML = '<p class="status-history-empty">Nicio alimentare înregistrată încă.</p>';
      return;
    }
    listEl.innerHTML = entries.map(p => `
      <div class="fuel-purchase-item">
        <div>
          <div class="fuel-purchase-item-main">${escapeHtml(String(p.liters))} L${p.source_reservoir_id ? ' <span class="fuel-purchase-item-tag">din rezervor</span>' : ''}${p.purchase_date ? ` · ${escapeHtml(formatWoDateRO(p.purchase_date))}` : ''}</div>
          ${p.note ? `<div class="fuel-purchase-item-note">${escapeHtml(p.note)}</div>` : ''}
        </div>
        <button type="button" class="fuel-purchase-delete" data-id="${escapeHtml(p.id)}" data-requires-write="erp" aria-label="Șterge alimentarea">×</button>
      </div>
    `).join('');
  }
  // Entering a month's fuel figures for one vehicle — a small sheet
  // rather than inline table inputs, same reasoning as every other
  // add/edit flow in this file (room for labels/validation).
  function openVehicleFuelLogForm(eq){
    // The reservoir has no odometer/ore-meter and no computed
    // consumption -- vfSubcatTracksKm/Hours only make sense for the 4
    // real vehicle subcategories, so both are forced off here rather
    // than asking them to classify a 5th category they don't know
    // about. Its only use of this sheet is the "Alimentări" half below
    // (logging fuel delivered into the tank), same mechanic as a
    // vehicle's own fuel bills, just without a reading to save first.
    const isRes = isReservoir(eq);
    const log = isRes ? null : fuelLogFor(eq.id, fuelReportYear, fuelReportMonth);
    const tracksKm = isRes ? false : vehicleTracksKm(eq);
    const tracksHours = isRes ? false : vehicleTracksHours(eq);
    fuelLogSheetContext = {
      vehicleId: eq.id, year: fuelReportYear, month: fuelReportMonth, eq,
      baselineKm: tracksKm ? previousFuelReadingFor(eq, 'km', fuelReportYear, fuelReportMonth) : null,
      baselineHours: tracksHours ? previousFuelReadingFor(eq, 'hours', fuelReportYear, fuelReportMonth) : null,
    };
    document.getElementById('vfl-vehicle-id').value = eq.id;
    document.getElementById('vfl-year').value = fuelReportYear;
    document.getElementById('vfl-month').value = fuelReportMonth;
    const kmSection = document.getElementById('vfl-km-section');
    const hoursSection = document.getElementById('vfl-hours-section');
    const readingActions = document.getElementById('vfl-reading-actions');
    if (kmSection) kmSection.style.display = tracksKm ? '' : 'none';
    if (hoursSection) hoursSection.style.display = tracksHours ? '' : 'none';
    if (readingActions) readingActions.style.display = isRes ? 'none' : '';
    document.getElementById('vfl-reading-km').value = (log && log.fuel_odometer_km != null) ? log.fuel_odometer_km : '';
    document.getElementById('vfl-reading-hours').value = (log && log.fuel_odometer_hours != null) ? log.fuel_odometer_hours : '';
    updateVflDiffDisplay();
    renderFuelPurchaseList();
    document.getElementById('vfl-purchase-liters').value = '';
    document.getElementById('vfl-purchase-note').value = '';
    // Defaults to today when adding to the current real month (the
    // common case -- logging a fill-up as it happens), or to that
    // month's last day when the sheet is opened for a past month --
    // "today" would be a date outside the month being edited, which
    // the date input would reject/mislead on. Either way it's just a
    // starting point, purely informational (shown in the purchase
    // list below) -- staff should correct it to the real day when
    // entering a fill-up after the fact.
    const now = new Date();
    const isCurrentRealMonth = fuelReportYear === now.getFullYear() && fuelReportMonth === now.getMonth() + 1;
    const defaultDate = isCurrentRealMonth ? now : new Date(fuelReportYear, fuelReportMonth, 0);
    document.getElementById('vfl-purchase-date').value = defaultDate.toISOString().slice(0, 10);
    // "Din rezervorul propriu" only makes sense for a real vehicle's own
    // fill-up (the reservoir logging fuel against itself would be
    // circular) and only when there's actually a reservoir to draw
    // from. With more than one, which tank it came from is ambiguous,
    // so a picker shows up too -- with exactly one, it's assumed.
    const reservoirs = allReservoirs();
    const fromReservoirField = document.getElementById('vfl-from-reservoir-field');
    const fromReservoirCheckbox = document.getElementById('vfl-from-reservoir');
    const reservoirSelectField = document.getElementById('vfl-reservoir-select-field');
    const reservoirSelect = document.getElementById('vfl-reservoir-select');
    if (fromReservoirCheckbox) fromReservoirCheckbox.checked = false;
    if (fromReservoirField) fromReservoirField.style.display = (!isRes && reservoirs.length) ? '' : 'none';
    if (reservoirSelect) reservoirSelect.innerHTML = reservoirs.map(r => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)}</option>`).join('');
    if (reservoirSelectField) reservoirSelectField.style.display = 'none';
    const titleEl = document.getElementById('vehicleFuelLogFormSheetTitle');
    if (titleEl) titleEl.textContent = `${eq.name} — ${REPORT_MONTHS[fuelReportMonth - 1]} ${fuelReportYear}`;
    setSheetOpen('vehicleFuelLogFormSheet', true);
  }
  const vflSaveReadingBtn = document.getElementById('vflSaveReadingBtn');
  if (vflSaveReadingBtn) vflSaveReadingBtn.addEventListener('click', async () => {
    if (!fuelLogSheetContext) return;
    const { vehicleId, year, month, eq, baselineKm, baselineHours } = fuelLogSheetContext;
    const kmVal = vehicleTracksKm(eq) ? document.getElementById('vfl-reading-km').value : '';
    const hoursVal = vehicleTracksHours(eq) ? document.getElementById('vfl-reading-hours').value : '';
    if (kmVal === '' && hoursVal === '') { alert('Introduceți cel puțin o citire.'); return; }
    // Odometers/hour-meters only ever increase -- a reading below the
    // last one on record is almost always a mistyped/placeholder value
    // (the exact bug that made service countdowns show the wrong
    // number), so flag it rather than silently saving it.
    const belowBaseline = [];
    if (kmVal !== '' && baselineKm != null && Number(kmVal) < baselineKm) belowBaseline.push(`Km (${kmVal} < ${baselineKm})`);
    if (hoursVal !== '' && baselineHours != null && Number(hoursVal) < baselineHours) belowBaseline.push(`Ore (${hoursVal} < ${baselineHours})`);
    if (belowBaseline.length && !confirm(`Citirea introdusă e mai mică decât cea anterioară pentru: ${belowBaseline.join(', ')}. Continui oricum?`)) return;
    const payload = {
      vehicle_id: vehicleId, year, month,
      updated_at: new Date().toISOString(),
    };
    if (kmVal !== '') payload.fuel_odometer_km = Number(kmVal);
    if (hoursVal !== '') payload.fuel_odometer_hours = Number(hoursVal);
    vflSaveReadingBtn.disabled = true;
    const { error } = await supabaseClient.from('vehicle_fuel_logs').upsert(payload, { onConflict: 'vehicle_id,year,month' });
    vflSaveReadingBtn.disabled = false;
    if (error) { console.error(error); alert('Eroare la salvare. Încercați din nou.'); return; }
    showToast('Citirea a fost salvată.');
    await loadVehicleFuelLogs();
    renderMachinesFuelReport();
  });
  const vflPurchaseAddBtn = document.getElementById('vflPurchaseAddBtn');
  if (vflPurchaseAddBtn) vflPurchaseAddBtn.addEventListener('click', async () => {
    if (!fuelLogSheetContext) return;
    const litersInput = document.getElementById('vfl-purchase-liters');
    const noteInput = document.getElementById('vfl-purchase-note');
    const dateInput = document.getElementById('vfl-purchase-date');
    const liters = Number(litersInput.value);
    if (!liters || liters <= 0) { alert('Introduceți o cantitate validă de litri.'); return; }
    if (!dateInput.value) { alert('Introduceți data alimentării.'); return; }
    const { vehicleId, year, month } = fuelLogSheetContext;
    const eq = allEquipment.find(v => v.id === vehicleId);
    // A vehicle's own tank balance is always computed from readings/
    // rated consumption, but the reservoir's "quantity" IS its live
    // level (set directly in its own edit form) -- so for it, and only
    // it, logging fuel here has to raise that level too, or Prezentare
    // generală would never show what was actually delivered.
    const isRes = eq && isReservoir(eq);
    // "Din rezervorul propriu" is the opposite direction -- a vehicle
    // fueled from the on-site reservoir rather than an outside pump, so
    // the SAME liters logged for the vehicle also has to come OFF the
    // reservoir. Only offered for a real vehicle (see openVehicleFuelLogForm).
    const fromReservoirCheckbox = document.getElementById('vfl-from-reservoir');
    const fromReservoir = !isRes && fromReservoirCheckbox && fromReservoirCheckbox.checked;
    let sourceReservoir = null;
    if (fromReservoir) {
      const reservoirSelect = document.getElementById('vfl-reservoir-select');
      const reservoirId = reservoirSelect && reservoirSelect.value;
      sourceReservoir = allReservoirs().find(r => r.id === reservoirId) || allReservoirs()[0];
      if (!sourceReservoir) { alert('Nu există niciun rezervor de motorină configurat.'); return; }
      const available = Number(sourceReservoir.quantity || 0);
      if (liters > available) {
        const proceed = confirm(`Rezervorul are doar ${available.toLocaleString('ro-RO')} L, dar se cer ${liters} L. Continui?`);
        if (!proceed) return;
      }
    }
    vflPurchaseAddBtn.disabled = true;
    const { error } = await supabaseClient.from('vehicle_fuel_purchases').insert({
      vehicle_id: vehicleId, year, month, liters,
      purchase_date: dateInput.value,
      note: noteInput.value.trim() || null,
      user_email: currentSessionEmail || null,
      source_reservoir_id: fromReservoir ? sourceReservoir.id : null,
    });
    if (error) { console.error(error); alert('Eroare la salvare. Încercați din nou.'); vflPurchaseAddBtn.disabled = false; return; }
    if (isRes) {
      const newQuantity = round2(Number(eq.quantity || 0) + liters);
      const { error: qError } = await AppDataServices.erp.saveVehicle(supabaseClient, { quantity: newQuantity }, vehicleId);
      if (qError) console.error(qError);
      else logEntityActivity('masina', vehicleId, `S-au adăugat ${liters} L (total ${newQuantity.toLocaleString('ro-RO')} L).`);
    } else if (fromReservoir) {
      // Not clamped to 0 -- entries get logged after the fact and out of
      // the real chronological order fuel actually left the tank in, so
      // draws can legitimately outrun what's on record as delivered so
      // far. Clamping here just discarded that shortfall instead of
      // carrying it forward, so the next real delivery looked like it
      // refilled the tank to its full amount when actually some of it
      // was already owed to draws that had happened first.
      const newQuantity = round2(Number(sourceReservoir.quantity || 0) - liters);
      const { error: qError } = await AppDataServices.erp.saveVehicle(supabaseClient, { quantity: newQuantity }, sourceReservoir.id);
      if (qError) console.error(qError);
      else logEntityActivity('masina', sourceReservoir.id, `S-au scăzut ${liters} L (alimentare ${eq.name}) — total ${newQuantity.toLocaleString('ro-RO')} L.`);
      logEntityActivity('masina', vehicleId, `S-au adăugat ${liters} L din rezervorul propriu.`);
    } else {
      // The plain case -- fueled at an outside pump, no reservoir
      // involved either way -- never logged anything at all before this.
      logEntityActivity('masina', vehicleId, `S-au adăugat ${liters} L.`);
    }
    litersInput.value = '';
    noteInput.value = '';
    if (fromReservoirCheckbox) fromReservoirCheckbox.checked = false;
    const reservoirSelectField = document.getElementById('vfl-reservoir-select-field');
    if (reservoirSelectField) reservoirSelectField.style.display = 'none';
    await loadVehicleFuelPurchases();
    // Re-enabling the button only after loadEquipment() resolves (not right
    // after the insert above) matters specifically for the reservoir-balance
    // branches above: allReservoirs()/eq.quantity -- read at the very top of
    // this handler, before any of this click's own awaits -- are what a
    // second rapid click would compute its own newQuantity from. Letting
    // the button go live again before that balance has actually been
    // refreshed let a second "Adaugă alimentare" overwrite the first
    // deduction/addition instead of compounding it (CLICK-PATH-202).
    if (isRes || fromReservoir) await loadEquipment();
    else renderMachinesFuelReport();
    vflPurchaseAddBtn.disabled = false;
    renderFuelPurchaseList();
  });
  const vflPurchaseList = document.getElementById('vflPurchaseList');
  if (vflPurchaseList) vflPurchaseList.addEventListener('click', async (e) => {
    const delBtn = e.target.closest('.fuel-purchase-delete');
    if (!delBtn || !fuelLogSheetContext) return;
    if (!confirm('Ștergeți această alimentare?')) return;
    const { vehicleId } = fuelLogSheetContext;
    const eq = allEquipment.find(v => v.id === vehicleId);
    const purchase = allVehicleFuelPurchases.find(p => p.id === delBtn.dataset.id);
    const { error } = await supabaseClient.from('vehicle_fuel_purchases').delete().eq('id', delBtn.dataset.id);
    if (error) { console.error(error); alert('Eroare la ștergere. Încercați din nou.'); return; }
    // Mirrors the add handler above -- undoing a logged delivery has to
    // take the liters back off the reservoir's own level too, not just
    // remove the bill from the list. Covers both directions: the
    // reservoir's own entry (isRes), and a vehicle's entry that had
    // been marked "din rezervorul propriu" (purchase.source_reservoir_id).
    const isRes = eq && isReservoir(eq);
    const sourceReservoir = (!isRes && purchase && purchase.source_reservoir_id)
      ? allEquipment.find(e => e.id === purchase.source_reservoir_id) : null;
    if (isRes && purchase) {
      // Same reasoning as the draw-from-reservoir branch above -- not
      // clamped to 0, so undoing a delivery correctly re-exposes any
      // deficit that later draws had already been covering against it.
      const newQuantity = round2(Number(eq.quantity || 0) - Number(purchase.liters));
      const { error: qError } = await AppDataServices.erp.saveVehicle(supabaseClient, { quantity: newQuantity }, vehicleId);
      if (qError) console.error(qError);
      else logEntityActivity('masina', vehicleId, `S-a anulat o alimentare de ${purchase.liters} L (total ${newQuantity.toLocaleString('ro-RO')} L).`);
    } else if (sourceReservoir) {
      const newQuantity = round2(Number(sourceReservoir.quantity || 0) + Number(purchase.liters));
      const { error: qError } = await AppDataServices.erp.saveVehicle(supabaseClient, { quantity: newQuantity }, sourceReservoir.id);
      if (qError) console.error(qError);
      else logEntityActivity('masina', sourceReservoir.id, `S-au adăugat înapoi ${purchase.liters} L (alimentare anulată pentru ${eq ? eq.name : 'o mașină'}) — total ${newQuantity.toLocaleString('ro-RO')} L.`);
    }
    await loadVehicleFuelPurchases();
    if (isRes || sourceReservoir) await loadEquipment();
    else renderMachinesFuelReport();
    renderFuelPurchaseList();
  });
  const machinesFuelReportTableBody = document.getElementById('machinesFuelReportTableBody');
  if (machinesFuelReportTableBody) machinesFuelReportTableBody.addEventListener('click', (e) => {
    const editBtn = e.target.closest('.fuel-log-edit-btn');
    if (editBtn) {
      const eq = allEquipment.find(v => v.id === editBtn.dataset.vehicleId);
      // The reservoir has no odometer reading to save, but it still
      // opens this same sheet -- openVehicleFuelLogForm hides the
      // reading half for it and leaves just "Alimentări" (logging fuel
      // delivered into the tank). Renaming/retiring the reservoir
      // itself stays on Prezentare generală's own row link.
      if (eq) openVehicleFuelLogForm(eq);
      return;
    }
    const link = e.target.closest('.ticket-link');
    if (!link) return;
    e.preventDefault();
    const eq = allEquipment.find(v => v.id === link.dataset.vehicleId);
    if (eq) goToVehicle(eq);
  });
  // Which vehicles an export can be narrowed to -- same subcategories
  // as the filter cards, minus "Notificări" (not a real subcategory,
  // meaningless as an export scope).
  const FUEL_EXPORT_SUBCAT_OPTIONS = [
    { key: 'Toate', label: 'Toate' },
    { key: 'masina_mica', label: VEHICLE_SUBCAT_LABEL.masina_mica },
    { key: 'autoutilitara', label: VEHICLE_SUBCAT_LABEL.autoutilitara },
    { key: 'camion', label: VEHICLE_SUBCAT_LABEL.camion },
    { key: 'utilaj', label: VEHICLE_SUBCAT_LABEL.utilaj },
  ];
  function openFuelReportExportFilter(){
    const sheet = document.getElementById('fuelReportExportFilterSheet');
    const list = document.getElementById('fuelReportExportFilterList');
    const confirmBtn = document.getElementById('fuelReportExportFilterConfirmBtn');
    const cancelBtn = document.getElementById('fuelReportExportFilterCancelBtn');
    const closeBtn = document.getElementById('fuelReportExportFilterCloseBtn');
    const backdrop = sheet ? sheet.querySelector('.mobile-sheet-backdrop') : null;
    if (!sheet || !list || !confirmBtn || !cancelBtn || !closeBtn || !backdrop) {
      return Promise.resolve('Toate');
    }
    list.innerHTML = FUEL_EXPORT_SUBCAT_OPTIONS.map((opt, index) => `
      <label class="month-picker-option">
        <input type="radio" name="fuelExportFilterChoice" value="${opt.key}" ${index === 0 ? 'checked' : ''}>
        <span>${opt.label}</span>
      </label>
    `).join('');
    setSheetOpen('fuelReportExportFilterSheet', true);
    return new Promise(resolve => {
      let settled = false;
      const cleanup = (result) => {
        if (settled) return;
        settled = true;
        setSheetOpen('fuelReportExportFilterSheet', false);
        confirmBtn.removeEventListener('click', handleConfirm);
        cancelBtn.removeEventListener('click', handleCancel);
        closeBtn.removeEventListener('click', handleCancel);
        backdrop.removeEventListener('click', handleCancel);
        document.removeEventListener('keydown', handleKeydown);
        resolve(result);
      };
      const handleConfirm = () => {
        const picked = list.querySelector('input[name="fuelExportFilterChoice"]:checked');
        cleanup(picked ? picked.value : 'Toate');
      };
      const handleCancel = () => cleanup(null);
      const handleKeydown = (event) => { if (event.key === 'Escape') handleCancel(); };
      confirmBtn.addEventListener('click', handleConfirm);
      cancelBtn.addEventListener('click', handleCancel);
      closeBtn.addEventListener('click', handleCancel);
      backdrop.addEventListener('click', handleCancel);
      document.addEventListener('keydown', handleKeydown);
    });
  }
  // Years any vehicle has logged fuel data for -- drives whether the
  // year picker below is even shown (reportYearSheet skips itself for
  // a single option, same as Sesizări's own yearly export).
  function fuelReportExportYearsWithData(){
    const years = new Set();
    allVehicleFuelLogs.forEach(l => years.add(l.year));
    allVehicleFuelPurchases.forEach(p => years.add(p.year));
    return [...years].sort((a, b) => b - a);
  }
  // Summary sheet ahead of each month's own -- three fleet-wide totals
  // per exported month, not per vehicle: liters actually used (every
  // real vehicle's own fuel bills, reservoir-sourced ones included,
  // since that fuel left the tank into a vehicle either way), liters
  // delivered INTO the reservoir that month (a separate, supply-side
  // number -- refilling the tank isn't the same as a vehicle using
  // fuel), and total km driven across every km-tracking vehicle.
  // The 4 real subcategories, in the same order as the filter cards --
  // 'rezervor' excluded, same as everywhere else that lists Parc Auto's
  // actual vehicle types (it's the fuel SOURCE, not one more category
  // of vehicle using fuel).
  const VEHICLE_REPORT_CATEGORIES = Object.keys(VEHICLE_SUBCAT_LABEL).filter(k => k !== 'rezervor');
  function fuelReportCoverAoa(vehicles, year, months){
    const header = ['Lună', 'Litri folosiți (vehicule)',
      ...VEHICLE_REPORT_CATEGORIES.map(cat => `Litri – ${VEHICLE_SUBCAT_LABEL[cat]}`),
      'Litri alimentați (rezervor)', 'Km parcurși'];
    const realVehicles = vehicles.filter(eq => !isReservoir(eq));
    const reservoirs = vehicles.filter(eq => isReservoir(eq));
    const rows = months.map(m => {
      const litersByCategory = (cat) => round2(realVehicles
        .filter(eq => eq.category === cat)
        .reduce((acc, eq) => acc + fuelPurchaseSum(eq.id, year, m), 0));
      const usedLiters = round2(realVehicles.reduce((acc, eq) => acc + fuelPurchaseSum(eq.id, year, m), 0));
      const filledLiters = round2(reservoirs.reduce((acc, eq) => acc + fuelPurchaseSum(eq.id, year, m), 0));
      const kmDriven = realVehicles.reduce((acc, eq) => {
        if (!vehicleTracksKm(eq)) return acc;
        const kmC = vehicleFuelConsumptionFor(eq, 'km', year, m);
        return acc + (kmC.delta != null ? kmC.delta : 0);
      }, 0);
      return [`${REPORT_MONTHS[m - 1]} ${year}`, usedLiters,
        ...VEHICLE_REPORT_CATEGORIES.map(litersByCategory),
        filledLiters, kmDriven];
    });
    return [header, ...rows];
  }
  // Every individual fuel bill for the exported vehicles that month --
  // the summary table above only shows each vehicle's monthly total, not
  // which bills made it up or when. Flags which ones came off the
  // reservoir (either a vehicle drawing from it, or a delivery into the
  // reservoir itself) rather than an outside pump. Returns null when
  // there's nothing to show, so the caller can skip the section
  // entirely instead of appending an empty table.
  function fuelReportDetailedPurchasesAoa(vehicles, year, month){
    const vehicleIds = new Set(vehicles.map(eq => eq.id));
    const eqById = {};
    vehicles.forEach(eq => { eqById[eq.id] = eq; });
    const entries = allVehicleFuelPurchases
      .filter(p => p.year === year && p.month === month && vehicleIds.has(p.vehicle_id))
      .slice()
      .sort((a, b) => (a.purchase_date || '').localeCompare(b.purchase_date || ''));
    if (!entries.length) return null;
    const header = ['Mașină', 'Dată', 'Litri', 'Sursă'];
    const body = entries.map(p => {
      const eq = eqById[p.vehicle_id];
      const source = eq && isReservoir(eq) ? 'Livrare în rezervor'
        : p.source_reservoir_id ? 'Din rezervorul propriu'
        : 'Pompă externă';
      return [
        eq ? (eq.name || '') : '',
        p.purchase_date ? formatWoDateRO(p.purchase_date) : '',
        Number(p.liters),
        source,
      ];
    });
    return [header, ...body];
  }
  function fuelReportAoaForPeriod(vehicles, year, month){
    const header = ['Mașină', 'Nr. înmatriculare', 'Km (diferență)', 'Timp (diferență)', 'Total alimentare (L)', 'Consum efectiv', 'Consum normat', 'Notificări'];
    const rows = [header];
    vehicles.forEach(eq => {
      const cs = vehicleFuelConsumptions(eq, year, month);
      const kmC = cs.find(c => c.unit === 'km');
      const hC = cs.find(c => c.unit === 'h');
      const totalAdded = fuelPurchaseSum(eq.id, year, month);
      const joinPair = (fmt) => [kmC, hC].filter(Boolean).map(fmt).filter(Boolean).join(' · ');
      const trendFlagged = cs.some(c => c.trendOverLimit);
      rows.push([
        eq.name || '',
        eq.plate_number || '',
        kmC && kmC.delta != null ? kmC.delta : '',
        hC && hC.delta != null ? hC.delta : '',
        totalAdded > 0 ? totalAdded : '',
        joinPair(c => c.actual != null ? `${c.actual.toFixed(1)} ${c.unitRateLabel}` : ''),
        joinPair(c => c.rated != null ? `${c.rated} ${c.unitRateLabel}` : ''),
        trendFlagged ? 'Peste normat (3 luni)' : '',
      ]);
    });
    return rows;
  }
  async function exportFuelReportToExcel(){
    const btn = document.getElementById('fuelReportExportBtn');
    if (!btn) return;
    const subcat = await openFuelReportExportFilter();
    if (subcat === null) return;
    const allVehicles = allEquipment.filter(eq => eq.erp_category === 'masina');
    const vehicles = (subcat === 'Toate' ? allVehicles : allVehicles.filter(eq => eq.category === subcat))
      .slice()
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ro'));
    if (!vehicles.length) { alert('Nicio mașină înregistrată pentru acest filtru.'); return; }

    const yearsWithData = fuelReportExportYearsWithData();
    let year;
    if (yearsWithData.length > 1) {
      const pickedYear = await openReportYearSelection(yearsWithData.map(String));
      if (pickedYear === null) return;
      year = Number(pickedYear);
    } else {
      year = yearsWithData.length === 1 ? yearsWithData[0] : fuelReportYear;
    }
    const monthSelection = await openReportMonthSelection(year);
    if (monthSelection === null) return;
    const months = monthSelection === 'all'
      ? Array.from({ length: 12 }, (_, i) => i + 1)
      : monthSelection.map(i => i + 1).sort((a, b) => a - b);

    btn.disabled = true;
    try {
      const workbook = XLSX.utils.book_new();
      const coverAoa = fuelReportCoverAoa(vehicles, year, months);
      const coverWs = XLSX.utils.aoa_to_sheet(coverAoa);
      autosizeSheetJSWorksheet(coverWs, coverAoa);
      XLSX.utils.book_append_sheet(workbook, coverWs, 'Rezumat');
      months.forEach(m => {
        const summaryAoa = fuelReportAoaForPeriod(vehicles, year, m);
        const detailAoa = fuelReportDetailedPurchasesAoa(vehicles, year, m);
        // Two blank rows then its own header, right under the vehicle
        // summary on the same sheet -- same reasoning as the cover sheet
        // sitting ahead of the month sheets: the detail is one scroll
        // away from the totals it rolls up into, not off in its own tab.
        const aoa = detailAoa ? summaryAoa.concat([[], []], [['Alimentări detaliate']], detailAoa) : summaryAoa;
        const ws = XLSX.utils.aoa_to_sheet(aoa);
        autosizeSheetJSWorksheet(ws, aoa);
        XLSX.utils.book_append_sheet(workbook, ws, `${REPORT_MONTHS[m - 1]} ${year}`.slice(0, 31));
      });
      const bytes = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const subcatSuffix = subcat === 'Toate' ? '' : `-${subcat}`;
      a.download = monthSelection === 'all'
        ? `consum-carburant-${year}${subcatSuffix}.xlsx`
        : `consum-carburant-${year}-${monthSelection.map(i => String(i + 1).padStart(2, '0')).join('-')}${subcatSuffix}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Raportul Excel a fost descărcat.');
    } catch (err) {
      console.error('Fuel report Excel export failed:', err);
      alert('Eroare la generarea raportului Excel: ' + (err && err.message ? err.message : 'motiv necunoscut'));
    } finally {
      btn.disabled = false;
    }
  }
  const fuelReportExportBtn = document.getElementById('fuelReportExportBtn');
  if (fuelReportExportBtn) fuelReportExportBtn.addEventListener('click', exportFuelReportToExcel);

  /* ============================================================
     FUEL PDF IMPORT — Rompetrol's "List Transactions" export and Via
     Oil's "Fișă client" (CLIENTI CREDITORI) report are both a real
     text layer (Crystal Reports / GESTPOS2000), not a scan, so this
     reads them directly via pdf.js rather than asking staff to retype
     every line. Via Oil's OWN point-of-sale receipt (a different
     document than the fișă) is a genuine scanned image with zero
     extractable text (checked directly -- a plain text pull gets
     nothing back from it) -- that one still has to go in by hand; the
     "scanned document" check below catches it and says so rather than
     silently no-op'ing.
     Which supplier a given file is gets auto-detected by trying each
     parser in turn (see the file-input handler below) -- staff just
     pick a file, they don't need to say which company it's from.
     ============================================================ */
  if (typeof pdfjsLib !== 'undefined') {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  }
  // Reconstructs each page's visual rows from pdf.js's text items, which
  // otherwise come back in whatever order the PDF's content stream drew
  // them in -- for this Crystal Reports export that's column-by-column
  // across the whole page, not row-by-row (confirmed directly: a plain
  // in-order text pull interleaves unrelated rows). Grouping by y
  // (±2pt, same row) and sorting each group by x rebuilds the row left-
  // to-right, same result as a layout-aware text extraction would give,
  // without needing to replicate exact column spacing -- the row
  // parser below only cares about token order, not alignment.
  async function pdfFileToLines(file){
    const buf = await file.arrayBuffer();
    const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
    const lines = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const items = content.items
        .filter(it => it.str && it.str.trim() !== '')
        .map(it => ({ str: it.str, x: it.transform[4], y: it.transform[5] }));
      const rows = [];
      items.forEach(it => {
        let row = rows.find(r => Math.abs(r.y - it.y) <= 2);
        if (!row) { row = { y: it.y, items: [] }; rows.push(row); }
        row.items.push(it);
      });
      rows.sort((a, b) => b.y - a.y);
      rows.forEach(r => {
        const line = r.items.sort((a, b) => a.x - b.x).map(i => i.str.trim()).join(' ').replace(/\s+/g, ' ').trim();
        if (line) lines.push(line);
      });
    }
    return lines;
  }
  // Matches one real transaction line: idx, date, time, then a middle
  // blob (station name + plate + km -- free text, so pulled as one
  // group and split below rather than fought over in the regex itself),
  // the device type (a fixed "Pass/Tag" or "Card", the one stable
  // anchor between the free-text station/plate and the numeric tail),
  // the fuel type, and the five trailing numeric columns. "Total
  // vehicul :" subtotal lines, section headers (a plate alone), page
  // headers/footers and the final "Total alocare/general" lines all
  // simply don't match this shape, so they're skipped with no explicit
  // exclusion list needed.
  const ROMPETROL_ROW_RE = /^\d+\s+(\d{2}\/\d{2}\/\d{4})\s+\d{1,2}:\d{2}\s+(.+?)\s+(?:Pass\/Tag|Card)\s+.+?\s+([\d,]+\.\d+)\s+[\d,]+\.\d+\s+[\d,]+\.\d+\s+[\d,]+\.\d+\s+[\d,]+\s+(\d+)\s*$/;
  function parseRompetrolLines(lines){
    const rows = [];
    lines.forEach(line => {
      const m = line.match(ROMPETROL_ROW_RE);
      if (!m) return;
      const [, dateStr, middleBlob, qtyStr, nrTranz] = m;
      // The middle blob is "<station words...> <plate> <km>" -- station
      // is free text (sometimes with its own digits, e.g. "A3 Lot 2"),
      // so splitting from the RIGHT (km is always last, plate always
      // second-to-last) is the only reliable split, regardless of what
      // the station name itself contains.
      const tokens = middleBlob.trim().split(/\s+/);
      tokens.pop(); // km -- not imported (see note above the button)
      const rawPlate = tokens.pop();
      const [mm, dd, yyyy] = dateStr.split('/');
      rows.push({
        rawPlate, qty: Number(qtyStr.replace(/,/g, '')),
        date: `${yyyy}-${mm}-${dd}`, year: Number(yyyy), month: Number(mm),
        nrTranz,
        // Unprefixed already (Rompetrol's own numbering needs no
        // supplier prefix) -- same field the saved note reads for
        // both suppliers.
        docNumber: nrTranz,
      });
    });
    return rows;
  }
  // Via Oil's plate column is narrow enough that a 3-token plate like
  // "MS 42 DNV" doesn't fit on the main data line (line B) and wraps
  // instead -- the first part lands on the date line above it (line A),
  // the rest on the time line below it (line C). A short, old-style
  // plate like "MS 02975" fits with no wrap at all. Confirmed directly
  // against two real exports, one with each case -- the plate is
  // reassembled from whichever of the 3 lines actually holds a
  // fragment of it, rather than assuming it's always whole on one
  // specific line.
  function viaOilDataLineTokens(line){
    const t = line.trim().split(/\s+/);
    if (t.length < 9) return null;
    if (!/^\d+$/.test(t[0]) || t[1] !== 'Marfuri' || !/^\d+$/.test(t[2]) || !/^\d+$/.test(t[3])) return null;
    if (t[t.length - 5] !== '_' || t[t.length - 4] !== '_') return null;
    const tail = t.slice(-3);
    if (!tail.every((v) => /^[\d.]+$/.test(v))) return null;
    return { bonNr: t[2], platePart: t.slice(4, -5).join(' '), qty: Number(tail[0]) };
  }
  function viaOilDateLineTokens(line){
    const t = line.trim().split(/\s+/);
    if (t.length < 4) return null;
    const dm = t[0].match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
    if (!dm) return null;
    if (!/^\d{4}$/.test(t[t.length - 3]) || !/^\d{4}$/.test(t[t.length - 2])) return null;
    return { dd: dm[1], mm: dm[2], yyyy: dm[3], platePart: t.slice(1, -3).join(' ') };
  }
  function viaOilTimeLineTokens(line){
    const t = line.trim().split(/\s+/);
    if (t.length < 5) return null;
    if (!/^\d{2}:\d{2}:\d{2}$/.test(t[0])) return null;
    if (!/^\d{4}$/.test(t[t.length - 4]) || !/^\d{4}$/.test(t[t.length - 3])) return null;
    return { platePart: t.slice(1, -4).join(' ') };
  }
  function parseViaOilLines(lines){
    const rows = [];
    let skippedGeneratorCount = 0;
    for (let i = 0; i < lines.length; i++) {
      const data = viaOilDataLineTokens(lines[i]);
      if (!data) continue;
      const dateInfo = viaOilDateLineTokens(lines[i - 1] || '');
      if (!dateInfo) continue;
      const timeInfo = viaOilTimeLineTokens(lines[i + 1] || '');
      const rawPlate = [dateInfo.platePart, data.platePart, timeInfo ? timeInfo.platePart : '']
        .filter(Boolean).join(' ').trim();
      if (!rawPlate) continue;
      // The on-site generator shows up in this report like any other
      // "vehicle" (it still buys fuel through the same card system),
      // but it isn't a registered car and has no plate to match --
      // always left out, not just unresolved-and-skippable.
      if (/^GENERATOR\b/i.test(rawPlate)) { skippedGeneratorCount++; continue; }
      rows.push({
        rawPlate, qty: data.qty,
        date: `${dateInfo.yyyy}-${dateInfo.mm}-${dateInfo.dd}`, year: Number(dateInfo.yyyy), month: Number(dateInfo.mm),
        // Prefixed so a Via Oil bon number can never collide with a
        // Rompetrol nr. tranzacție that happens to be the same digits
        // -- they're different suppliers' own independent numbering.
        nrTranz: `VIAOIL-${data.bonNr}`,
        // Unprefixed, for showing in the saved note -- "bon VIAOIL-173501"
        // would be a confusing read next to "Import Via Oil" right before it.
        docNumber: data.bonNr,
      });
    }
    return { rows, skippedGeneratorCount };
  }
  let pendingFuelImportRows = [];
  let pendingFuelImportSupplier = 'Rompetrol';
  let pendingFuelImportSkippedGenerators = 0;
  function fuelImportVehicleOptions(selectedId){
    const vehicles = allEquipment.filter(eq => eq.erp_category === 'masina')
      .slice().sort((a, b) => (a.plate_number || a.name || '').localeCompare(b.plate_number || b.name || '', 'ro'));
    const opts = vehicles.map(eq => `<option value="${escapeHtml(eq.id)}"${eq.id === selectedId ? ' selected' : ''}>${escapeHtml(eq.plate_number ? `${eq.plate_number} — ${eq.name}` : eq.name)}</option>`);
    return `<option value=""${selectedId ? '' : ' selected'}>— alege mașina —</option>` + opts.join('');
  }
  function renderFuelImportPreview(){
    const table = document.getElementById('fuelImportPreviewTable');
    const wrap = document.getElementById('fuelImportPreview');
    const toImportCount = pendingFuelImportRows.filter(r => r.include && r.vehicleId).length;
    const dupCount = pendingFuelImportRows.filter(r => r.alreadyImported).length;
    table.innerHTML = `
      <thead><tr>
        <th></th><th>Data</th><th>Litri</th><th>Marcaj fișier</th><th>Mașină</th>
      </tr></thead>
      <tbody>
        ${pendingFuelImportRows.map((r, i) => `
          <tr class="${r.alreadyImported ? 'row-duplicate' : (r.possibleDuplicate || r.monthHasManualData) ? 'row-warning' : !r.vehicleId ? 'row-error' : ''}">
            <td><input type="checkbox" class="fuel-import-row-include" data-idx="${i}" ${r.include ? 'checked' : ''} ${(r.vehicleId && !r.alreadyImported) ? '' : 'disabled'}></td>
            <td>${formatWoDateRO(r.date)}</td>
            <td>${r.qty} L</td>
            <td>${escapeHtml(r.rawPlate)}${r.alreadyImported ? ' <strong>(deja importat)</strong>'
              : r.possibleDuplicate ? ' <strong>(posibil deja introdus manual — verificați)</strong>'
              : r.monthHasManualData ? ' <strong>(mașina are deja alimentări introduse manual luna asta — verificați să nu dublați)</strong>'
              : ''}</td>
            <td><select class="fuel-import-select" data-idx="${i}" ${r.alreadyImported ? 'disabled' : ''}>${fuelImportVehicleOptions(r.vehicleId)}</select></td>
          </tr>
        `).join('')}
      </tbody>
    `;
    document.getElementById('fuelImportPreviewNote').textContent =
      `Fișier recunoscut ca ${pendingFuelImportSupplier}. `
      + `Previzualizare — ${toImportCount} din ${pendingFuelImportRows.length} rânduri vor fi importate.`
      + (dupCount > 0 ? ` (${dupCount} deja importate anterior, omise automat.)` : '')
      + (pendingFuelImportSkippedGenerators > 0 ? ` (${pendingFuelImportSkippedGenerators} rând${pendingFuelImportSkippedGenerators > 1 ? 'uri' : ''} generator omis${pendingFuelImportSkippedGenerators > 1 ? 'e' : ''} automat, nu e mașină înregistrată.)` : '')
      + ' Alegeți mașina pentru rândurile nerecunoscute, sau debifați un rând pentru a-l exclude.';
    table.querySelectorAll('.fuel-import-row-include').forEach(cb => {
      cb.addEventListener('change', () => { pendingFuelImportRows[Number(cb.dataset.idx)].include = cb.checked; });
    });
    table.querySelectorAll('.fuel-import-select').forEach(sel => {
      sel.addEventListener('change', () => {
        const idx = Number(sel.dataset.idx);
        const row = pendingFuelImportRows[idx];
        const rawPlate = row.rawPlate;
        row.vehicleId = sel.value || null;
        row.include = !!row.vehicleId;
        // Fixing one occurrence of an unrecognized plate (e.g.
        // "KATERPIL", a fuel-card label rather than a real plate) almost
        // always means every other row with that exact same raw text
        // is the same vehicle too -- applied to the rest of them
        // automatically so a multi-fill-up month doesn't need the same
        // fix repeated by hand. Only touches rows that are themselves
        // still unresolved, never overriding a different, already-made
        // choice elsewhere.
        pendingFuelImportRows.forEach(other => {
          if (other !== row && other.rawPlate === rawPlate && !other.vehicleId && !other.alreadyImported) {
            other.vehicleId = row.vehicleId;
            other.include = true;
          }
        });
        renderFuelImportPreview();
      });
    });
    wrap.style.display = 'block';
    wrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  const fuelImportBtn = document.getElementById('fuelImportBtn');
  const fuelImportFileInput = document.getElementById('fuelImportFileInput');
  if (fuelImportBtn && fuelImportFileInput) {
    fuelImportBtn.addEventListener('click', () => fuelImportFileInput.click());
    fuelImportFileInput.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const lines = await pdfFileToLines(file);
        if (lines.join('').trim().length < 50) {
          alert('Acest fișier pare să fie un document scanat (fără text selectabil) — doar exporturile Rompetrol „List Transactions" sau fișele Via Oil pot fi importate automat. Introduceți datele din acest fișier manual.');
          return;
        }
        // Try each supplier's parser in turn rather than asking staff
        // which company the file is from -- a file that isn't either
        // format just won't match either shape, same end result as
        // before (the "couldn't recognize" alert) either way.
        let parsed = parseRompetrolLines(lines);
        let supplier = 'Rompetrol';
        let skippedGeneratorCount = 0;
        if (!parsed.length) {
          const viaOil = parseViaOilLines(lines);
          parsed = viaOil.rows;
          skippedGeneratorCount = viaOil.skippedGeneratorCount;
          supplier = 'Via Oil';
        }
        if (!parsed.length) {
          alert('Nu am recunoscut niciun rând de tranzacție în acest fișier. Verificați că e un export Rompetrol „List Transactions" sau o fișă Via Oil.');
          return;
        }
        pendingFuelImportSupplier = supplier;
        pendingFuelImportSkippedGenerators = skippedGeneratorCount;
        const plateIndex = {};
        allEquipment.filter(eq => eq.erp_category === 'masina' && eq.plate_number).forEach(eq => {
          plateIndex[eq.plate_number.trim().toUpperCase()] = eq.id;
        });
        // "REZERVIG" is Rompetrol's own fixed label for the on-site
        // diesel reservoir -- unlike a fuel-card nickname (KATERPI2/
        // KATERPIL), which could in principle move to a different
        // piece of equipment, there's only ever one reservoir and this
        // label always means it, so it's a permanent rule rather than
        // something to re-ask for on every upload.
        const reservoir = allReservoirs()[0];
        if (reservoir) plateIndex['REZERVIG'] = reservoir.id;
        const existingTranzIds = new Set(allVehicleFuelPurchases.map(p => p.external_transaction_id).filter(Boolean));
        pendingFuelImportRows = parsed.map(r => {
          // Stripped of all whitespace before matching, not just
          // trimmed at the ends -- Rompetrol's own plates never had
          // internal spaces to begin with (so this is a no-op there),
          // but Via Oil's report prints them as "MS 02 DNV" while
          // every plate_number in the system is stored solid
          // ("MS02DNV"); stripping is what actually makes those match.
          const vehicleId = plateIndex[r.rawPlate.replace(/\s+/g, '').toUpperCase()] || null;
          const alreadyImported = existingTranzIds.has(r.nrTranz);
          // Rows entered manually before this importer existed have no
          // external_transaction_id to match against at all -- this
          // catches that case by date+vehicle+amount instead, so a
          // month that's already been typed in by hand doesn't get
          // silently double-counted just because it predates this
          // feature. A real same-day, same-liters second fill-up is
          // rare enough that flagging it for a human glance is the
          // safer default over trusting it blindly either way.
          const possibleDuplicate = !alreadyImported && vehicleId && allVehicleFuelPurchases.some(p =>
            p.vehicle_id === vehicleId && p.year === r.year && p.month === r.month
            && p.purchase_date === r.date && Math.abs(Number(p.liters) - r.qty) < 0.02);
          // Broader net for the same legacy-data gap: most months
          // entered before this importer existed were typed in as ONE
          // lump sum for the whole month, not per fill-up -- which
          // possibleDuplicate above can't catch at all (different date,
          // different amount, same real fuel). Any pre-existing,
          // non-imported row at all for this vehicle+month is enough to
          // hold this one back for a manual look, since there's no way
          // to tell "additional, real fill-up" apart from "the same fuel
          // already counted" from the data alone.
          const monthHasManualData = !alreadyImported && !possibleDuplicate && vehicleId && allVehicleFuelPurchases.some(p =>
            p.vehicle_id === vehicleId && p.year === r.year && p.month === r.month && !p.external_transaction_id);
          return {
            ...r, vehicleId,
            alreadyImported,
            possibleDuplicate,
            monthHasManualData,
            include: !!vehicleId && !alreadyImported && !possibleDuplicate && !monthHasManualData,
          };
        });
        renderFuelImportPreview();
      } catch (err) {
        console.error('Fuel import PDF parse failed:', err);
        alert('Eroare la citirea fișierului PDF: ' + (err && err.message ? err.message : 'motiv necunoscut'));
      } finally {
        fuelImportFileInput.value = '';
      }
    });
  }
  const fuelImportCancelBtn = document.getElementById('fuelImportCancelBtn');
  if (fuelImportCancelBtn) fuelImportCancelBtn.addEventListener('click', () => {
    pendingFuelImportRows = [];
    document.getElementById('fuelImportPreview').style.display = 'none';
  });
  const fuelImportConfirmBtn = document.getElementById('fuelImportConfirmBtn');
  if (fuelImportConfirmBtn) fuelImportConfirmBtn.addEventListener('click', async () => {
    const toSave = pendingFuelImportRows.filter(r => r.include && r.vehicleId && !r.alreadyImported);
    if (!toSave.length) { alert('Niciun rând selectat de importat.'); return; }
    fuelImportConfirmBtn.disabled = true;
    fuelImportConfirmBtn.textContent = 'Se importă...';
    const payload = toSave.map(r => ({
      vehicle_id: r.vehicleId, year: r.year, month: r.month, liters: r.qty,
      purchase_date: r.date, note: `Import ${pendingFuelImportSupplier} (${r.rawPlate}${r.docNumber ? `, bon ${r.docNumber}` : ''})`,
      user_email: currentSessionEmail || null,
      external_transaction_id: r.nrTranz,
    }));
    const { error } = await supabaseClient.from('vehicle_fuel_purchases').insert(payload);
    fuelImportConfirmBtn.disabled = false;
    fuelImportConfirmBtn.textContent = 'Confirmă și salvează';
    if (error) {
      console.error(error);
      alert('Eroare la import: ' + (error.message || 'motiv necunoscut'));
      return;
    }
    // The reservoir's "quantity" is its own live level, not something
    // computed from readings like a real vehicle -- same rule the
    // manual "Adaugă alimentare" flow already follows, so an import
    // that resolved to the reservoir has to raise it too, in one lump
    // sum rather than per transaction.
    const reservoirTotals = {};
    toSave.forEach(r => {
      const eq = allEquipment.find(v => v.id === r.vehicleId);
      if (eq && isReservoir(eq)) reservoirTotals[eq.id] = (reservoirTotals[eq.id] || 0) + r.qty;
    });
    for (const [reservoirId, added] of Object.entries(reservoirTotals)) {
      const eq = allEquipment.find(v => v.id === reservoirId);
      const newQuantity = round2(Number(eq.quantity || 0) + added);
      const { error: qError } = await AppDataServices.erp.saveVehicle(supabaseClient, { quantity: newQuantity }, reservoirId);
      if (qError) console.error(qError);
      else logEntityActivity('masina', reservoirId, `S-au adăugat ${round2(added)} L din import ${pendingFuelImportSupplier} (total ${newQuantity.toLocaleString('ro-RO')} L).`);
    }
    // Every OTHER imported row (a real vehicle, not a reservoir) never
    // got an activity-log entry at all -- only the reservoir-balance
    // branch above did, so an import that fuels regular vehicles (the
    // normal case) silently never showed up in Activitate recentă.
    const vehicleTotals = {};
    toSave.forEach(r => {
      const eq = allEquipment.find(v => v.id === r.vehicleId);
      if (!eq || isReservoir(eq)) return;
      vehicleTotals[r.vehicleId] = (vehicleTotals[r.vehicleId] || 0) + r.qty;
    });
    for (const [vehicleId, added] of Object.entries(vehicleTotals)) {
      const eq = allEquipment.find(v => v.id === vehicleId);
      logEntityActivity('masina', vehicleId, `S-au adăugat ${round2(added)} L din import ${pendingFuelImportSupplier}${eq ? ` (${eq.name})` : ''}.`);
    }
    pendingFuelImportRows = [];
    document.getElementById('fuelImportPreview').style.display = 'none';
    showToast(`${toSave.length} alimentări importate.`);
    await loadVehicleFuelPurchases();
    if (Object.keys(reservoirTotals).length) await loadEquipment();
    else renderMachinesFuelReport();
  });
  // Echipamente/Materiale/Produse's own list rows, the ERP Home stats
  // card + alert banner, and the shared add/edit sheet (erpItemFormSheet)
  // are now admin-react/'s EquipmentRow/ErpHomePanel/EquipmentForm -- all
  // of loadEquipment()'s non-vehicle work moved there. renderEquipment()
  // itself only needs to still refresh Parc Auto's own views.
  function renderEquipment(){
    renderMachinesOverview();
    renderMachinesFuelReport();
  }

  // vehicleFormSheet is the one merged vehicle form — identity (Titlu,
  // Nr. înmatriculare, Serie șasiu, Subcategorie, Alocat la, Notițe)
  // and documents (ITP, Asigurare, ...) together, used both for
  // "+ Adaugă mașină" (vf-id blank → insert) and for "Editează" on the
  // detail card (vf-id set → update). Licență transport/Tahograf only
  // apply to Camion, and toggle live as the Subcategorie select changes.
  // Rezervor is the odd one out: it skips identity (plate/chassis/
  // assigned), the whole "Consum carburant"/"Documente" sections, and
  // shows only Nume + Litri -- a tank has none of the rest.
  function syncVehicleFormFields(){
    const subcat = document.getElementById('vf-subcat').value;
    const reservoirMode = subcat === 'rezervor';
    document.getElementById('vf-plate-field').style.display = reservoirMode ? 'none' : '';
    document.getElementById('vf-chassis-field').style.display = reservoirMode ? 'none' : '';
    document.getElementById('vf-assigned-field').style.display = reservoirMode ? 'none' : '';
    document.getElementById('vf-reservoir-liters-field').style.display = reservoirMode ? '' : 'none';
    document.getElementById('vf-reservoir-baseline-field').style.display = reservoirMode ? '' : 'none';
    document.getElementById('vf-fuel-section').style.display = reservoirMode ? 'none' : '';
    document.getElementById('vf-docs-section').style.display = reservoirMode ? 'none' : '';
    if (reservoirMode) return;
    const isCamion = subcat === 'camion';
    document.getElementById('vf-transport-license-field').style.display = isCamion ? '' : 'none';
    document.getElementById('vf-tachograph-field').style.display = isCamion ? '' : 'none';
    // Utilaje are tracked by hours worked only (there's no odometer on
    // a stationary machine); masina_mica by km only. Camion/Autoutilitara
    // track both -- they also run stationary a lot (PTO, hydraulics, a
    // crane), not just drive. Which initial-reading/interval/rated
    // fields show follows that split (the monthly readings themselves
    // live in "Raport lunar consum", not on this form — see
    // openVehicleFuelLogForm).
    const tracksKm = vfSubcatTracksKm(subcat);
    const tracksHours = vfSubcatTracksHours(subcat);
    document.getElementById('vf-fuel-rated-km-field').style.display = tracksKm ? '' : 'none';
    document.getElementById('vf-fuel-rated-hours-field').style.display = tracksHours ? '' : 'none';
    document.getElementById('vf-fuel-initial-km-field').style.display = tracksKm ? '' : 'none';
    document.getElementById('vf-fuel-initial-hours-field').style.display = tracksHours ? '' : 'none';
    document.getElementById('vf-service-due-km-field').style.display = tracksKm ? '' : 'none';
    document.getElementById('vf-service-due-hours-field').style.display = tracksHours ? '' : 'none';
  }
  const vfSubcatSelect = document.getElementById('vf-subcat');
  if (vfSubcatSelect) vfSubcatSelect.addEventListener('change', syncVehicleFormFields);
  const addMachineBtn = document.getElementById('addMachineBtn');
  if (addMachineBtn) addMachineBtn.addEventListener('click', () => {
    document.getElementById('vf-id').value = '';
    document.getElementById('vf-title').value = '';
    document.getElementById('vf-plate').value = '';
    document.getElementById('vf-chassis').value = '';
    document.getElementById('vf-subcat').value = 'masina_mica';
    document.getElementById('vf-assigned').value = '';
    document.getElementById('vf-notes').value = '';
    document.getElementById('vf-itp-expires').value = '';
    document.getElementById('vf-insurance-expires').value = '';
    document.getElementById('vf-transport-license-expires').value = '';
    document.getElementById('vf-parking-ticket-expires').value = '';
    document.getElementById('vf-vignette-expires').value = '';
    document.getElementById('vf-tachograph-expires').value = '';
    document.getElementById('vf-fuel-rated-km').value = '';
    document.getElementById('vf-fuel-rated-hours').value = '';
    document.getElementById('vf-fuel-tank-capacity').value = '';
    document.getElementById('vf-fuel-initial-km').value = '';
    document.getElementById('vf-fuel-initial-hours').value = '';
    document.getElementById('vf-service-due-km').value = '';
    document.getElementById('vf-service-due-hours').value = '';
    document.getElementById('vf-reservoir-liters').value = '';
    // Defaults to the current month -- a brand-new reservoir's own
    // liters figure is, by definition, as-of right now, same as every
    // other "current" value in this form.
    document.getElementById('vf-reservoir-baseline').value = `${erpLoadedAt.getFullYear()}-${String(erpLoadedAt.getMonth() + 1).padStart(2, '0')}`;
    syncVehicleFormFields();
    const titleEl = document.getElementById('vehicleFormSheetTitle');
    if (titleEl) titleEl.textContent = 'Adaugă mașină';
    const saveBtn = document.getElementById('vfSaveBtn');
    if (saveBtn) saveBtn.textContent = 'Adaugă';
    const deleteBtn = document.getElementById('vfDeleteBtn');
    if (deleteBtn) deleteBtn.style.display = 'none';
    setSheetOpen('vehicleFormSheet', true);
  });
  function openVehicleEdit(eq){
    document.getElementById('vf-id').value = eq.id;
    document.getElementById('vf-title').value = eq.name || '';
    document.getElementById('vf-plate').value = eq.plate_number || '';
    document.getElementById('vf-chassis').value = eq.serial_number || '';
    document.getElementById('vf-subcat').value = eq.category || 'masina_mica';
    document.getElementById('vf-assigned').value = eq.assigned_to || '';
    document.getElementById('vf-notes').value = eq.notes || '';
    document.getElementById('vf-itp-expires').value = eq.itp_expires_on || '';
    document.getElementById('vf-insurance-expires').value = eq.insurance_expires_on || '';
    document.getElementById('vf-transport-license-expires').value = eq.transport_license_expires_on || '';
    document.getElementById('vf-parking-ticket-expires').value = eq.parking_ticket_expires_on || '';
    document.getElementById('vf-vignette-expires').value = eq.vignette_expires_on || '';
    document.getElementById('vf-tachograph-expires').value = eq.tachograph_expires_on || '';
    document.getElementById('vf-fuel-rated-km').value = eq.fuel_rated_consumption_km ?? '';
    document.getElementById('vf-fuel-rated-hours').value = eq.fuel_rated_consumption_hours ?? '';
    document.getElementById('vf-fuel-tank-capacity').value = eq.fuel_tank_capacity_l ?? '';
    document.getElementById('vf-fuel-initial-km').value = eq.fuel_initial_km ?? '';
    document.getElementById('vf-fuel-initial-hours').value = eq.fuel_initial_hours ?? '';
    document.getElementById('vf-service-due-km').value = eq.fuel_service_interval_km ?? '';
    document.getElementById('vf-service-due-hours').value = eq.fuel_service_interval_hours ?? '';
    document.getElementById('vf-reservoir-liters').value = eq.quantity ?? '';
    // Falls back to the current month for a reservoir that predates
    // this field (never had a baseline recorded) -- same default as a
    // brand-new one, rather than leaving the picker blank.
    document.getElementById('vf-reservoir-baseline').value = (eq.reservoir_baseline_year != null && eq.reservoir_baseline_month != null)
      ? `${eq.reservoir_baseline_year}-${String(eq.reservoir_baseline_month).padStart(2, '0')}`
      : `${erpLoadedAt.getFullYear()}-${String(erpLoadedAt.getMonth() + 1).padStart(2, '0')}`;
    syncVehicleFormFields();
    const titleEl = document.getElementById('vehicleFormSheetTitle');
    if (titleEl) titleEl.textContent = `Editează — ${eq.name}`;
    const saveBtn = document.getElementById('vfSaveBtn');
    if (saveBtn) saveBtn.textContent = 'Salvează';
    // Real vehicles still delete from their own subcategory card page
    // (Editează/Șterge icons) -- the reservoir has no such page, so this
    // is its only delete path, shown only when editing an existing one.
    const deleteBtn = document.getElementById('vfDeleteBtn');
    if (deleteBtn) deleteBtn.style.display = isReservoir(eq) ? '' : 'none';
    setSheetOpen('vehicleFormSheet', true);
  }
  const vfDeleteBtn = document.getElementById('vfDeleteBtn');
  if (vfDeleteBtn) vfDeleteBtn.addEventListener('click', async () => {
    const id = document.getElementById('vf-id').value;
    if (!id) return;
    const ok = await deleteVehicle(id);
    if (ok) setSheetOpen('vehicleFormSheet', false);
  });
  const vfSaveBtn = document.getElementById('vfSaveBtn');
  if (vfSaveBtn) vfSaveBtn.addEventListener('click', async () => {
    const id = document.getElementById('vf-id').value;
    const title = document.getElementById('vf-title').value.trim();
    const plate = document.getElementById('vf-plate').value.trim();
    const chassis = document.getElementById('vf-chassis').value.trim();
    const subcat = document.getElementById('vf-subcat').value;
    const assigned = document.getElementById('vf-assigned').value.trim();
    const notes = document.getElementById('vf-notes').value.trim();
    if (subcat === 'rezervor') {
      const litersInput = document.getElementById('vf-reservoir-liters').value;
      if (litersInput === '') { alert('Completați litrii din rezervor.'); return; }
      const liters = Number(litersInput);
      // "YYYY-MM" from the <input type="month"> -- the month the
      // "Litri" value above is as-of.
      const baselineInput = document.getElementById('vf-reservoir-baseline').value;
      if (baselineInput === '') { alert('Completați luna de referință a rezervorului.'); return; }
      const [baselineYear, baselineMonth] = baselineInput.split('-').map(Number);
      const name = title || 'Rezervor motorină';
      const reservoirPayload = {
        name, category: subcat, quantity: liters, unit: 'L', notes: notes || null,
        reservoir_baseline_year: baselineYear, reservoir_baseline_month: baselineMonth,
        plate_number: null, serial_number: null, assigned_to: null,
        itp_expires_on: null, insurance_expires_on: null, transport_license_expires_on: null,
        parking_ticket_expires_on: null, vignette_expires_on: null, tachograph_expires_on: null,
        fuel_rated_consumption_km: null, fuel_rated_consumption_hours: null, fuel_tank_capacity_l: null,
        fuel_initial_km: null, fuel_initial_hours: null,
        fuel_service_interval_km: null, fuel_service_interval_hours: null,
      };
      if (id) {
        const original = allEquipment.find(v => v.id === id);
        const { error } = await AppDataServices.erp.saveVehicle(supabaseClient, reservoirPayload, id);
        if (error) { console.error(error); alert('Eroare la salvare. Încercați din nou.'); return; }
        const changeSummary = original ? describeVehicleFieldChanges(original, reservoirPayload) : '';
        logEntityActivity('masina', id, changeSummary ? `Rezervorul a fost actualizat — ${changeSummary}.` : 'Rezervorul a fost actualizat (fără modificări de câmp).');
        setSheetOpen('vehicleFormSheet', false);
        showToast('Rezervorul a fost actualizat.');
        loadEquipment();
      } else {
        const payload = Object.assign({ item_type: 'echipament', erp_category: 'masina', status: 'Disponibil' }, reservoirPayload);
        const { data, error } = await AppDataServices.erp.saveVehicle(supabaseClient, payload, null);
        if (error) { console.error(error); alert('Eroare la salvare. Încercați din nou.'); return; }
        if (data && data[0]) logEntityActivity('masina', data[0].id, 'Rezervor adăugat.');
        setSheetOpen('vehicleFormSheet', false);
        showToast('Rezervorul a fost adăugat.');
        loadEquipment();
      }
      return;
    }
    if (!plate) { alert('Completați numărul de înmatriculare.'); return; }
    const normalizedPlate = plate.toUpperCase().replace(/[\s-]+/g, '');
    const duplicatePlate = allEquipment.find(vehicle =>
      vehicle.id !== id && vehicle.erp_category === 'masina' &&
      (vehicle.plate_number || '').toUpperCase().replace(/[\s-]+/g, '') === normalizedPlate
    );
    if (duplicatePlate) {
      alert(`Numărul de înmatriculare „${duplicatePlate.plate_number}” este deja folosit.`);
      return;
    }
    const isCamion = subcat === 'camion';
    // Titlul e opțional — fără el, numărul de înmatriculare rămâne
    // afișat în tabel la coloana "Mașină", ca înainte.
    const name = title || plate;
    const docsPayload = {
      itp_expires_on: document.getElementById('vf-itp-expires').value || null,
      insurance_expires_on: document.getElementById('vf-insurance-expires').value || null,
      parking_ticket_expires_on: document.getElementById('vf-parking-ticket-expires').value || null,
      vignette_expires_on: document.getElementById('vf-vignette-expires').value || null,
      transport_license_expires_on: isCamion ? (document.getElementById('vf-transport-license-expires').value || null) : null,
      tachograph_expires_on: isCamion ? (document.getElementById('vf-tachograph-expires').value || null) : null,
    };
    const tracksKm = vfSubcatTracksKm(subcat);
    const tracksHours = vfSubcatTracksHours(subcat);
    const vfNumOrNull = (elId) => {
      const v = document.getElementById(elId).value;
      return v === '' ? null : Number(v);
    };
    const fuelPayload = {
      fuel_rated_consumption_km: tracksKm ? vfNumOrNull('vf-fuel-rated-km') : null,
      fuel_rated_consumption_hours: tracksHours ? vfNumOrNull('vf-fuel-rated-hours') : null,
      fuel_tank_capacity_l: vfNumOrNull('vf-fuel-tank-capacity'),
      fuel_initial_km: tracksKm ? vfNumOrNull('vf-fuel-initial-km') : null,
      fuel_initial_hours: tracksHours ? vfNumOrNull('vf-fuel-initial-hours') : null,
      fuel_service_interval_km: tracksKm ? vfNumOrNull('vf-service-due-km') : null,
      fuel_service_interval_hours: tracksHours ? vfNumOrNull('vf-service-due-hours') : null,
    };
    if (id) {
      const payload = Object.assign({
        name, category: subcat, plate_number: plate,
        serial_number: chassis || null, assigned_to: assigned || null, notes: notes || null,
      }, docsPayload, fuelPayload);
      const original = allEquipment.find(v => v.id === id);
      const { error } = await AppDataServices.erp.saveVehicle(supabaseClient, payload, id);
      if (error) { console.error(error); alert('Eroare la salvare. Încercați din nou.'); return; }
      const changeSummary = original ? describeVehicleFieldChanges(original, payload) : '';
      logEntityActivity('masina', id, changeSummary ? `Mașina a fost actualizată — ${changeSummary}.` : 'Mașina a fost actualizată (fără modificări de câmp).');
      setSheetOpen('vehicleFormSheet', false);
      showToast('Mașina a fost actualizată.');
      loadEquipment();
    } else {
      const payload = Object.assign({
        name, item_type: 'echipament', erp_category: 'masina', category: subcat,
        plate_number: plate, serial_number: chassis || null, status: 'Disponibil',
        assigned_to: assigned || null, notes: notes || null,
      }, docsPayload, fuelPayload);
      const { data, error } = await AppDataServices.erp.saveVehicle(supabaseClient, payload, null);
      if (error) { console.error(error); alert('Verificați numărul de înmatriculare și încercați din nou.'); return; }
      if (data && data[0]) logEntityActivity('masina', data[0].id, 'Mașină adăugată.');
      setSheetOpen('vehicleFormSheet', false);
      showToast('Mașina a fost adăugată.');
      loadEquipment();
    }
  });
  /* ============================================================
     CARDUL UNEI MAȘINI — folosit pe pagina unei subcategorii
     specifice (Mașină mică, Autoutilitară, Camion, Utilaj), unde
     fiecare mașină e un card complet (identitate + toate documentele),
     nu un rând de tabel. Un click pe numărul de înmatriculare din
     Prezentare generală (goToVehicle) duce direct la cardul ei acolo,
     la fel cum un click pe o sesizare din Overview duce la fișa ei
     completă din Sesizări — nu un popup intermediar.
     ============================================================ */
  function vehicleCardContentHtml(eq){
    const metaParts = [];
    if (eq.serial_number) metaParts.push(`Serie șasiu: ${escapeHtml(eq.serial_number)}`);
    if (eq.assigned_to) metaParts.push(`Alocat la: ${escapeHtml(eq.assigned_to)}`);
    if (eq.notes) metaParts.push(`Notițe: ${escapeHtml(eq.notes)}`);
    const isCamion = eq.category === 'camion';
    const docFields = VEHICLE_DOC_FIELDS.filter(f => !f.camionOnly || isCamion);
    const docsHtml = docFields.map(f => {
      const val = eq[f.key];
      const cls = docDateClass(val);
      return `
        <div class="vd-doc-item">
          <div class="vd-doc-label">${escapeHtml(f.label)}</div>
          <div class="vd-doc-value ${cls}">${val ? escapeHtml(formatWoDateRO(val)) + (cls ? ' ⚠' : '') : '—'}</div>
        </div>
      `;
    }).join('');
    // The title (set via "Titlu", falling back to the plate number) is
    // the heading — same as the table's "Mașină" column — with the
    // plate number itself shown as a tag alongside it, not duplicated
    // as the heading when a real title has been given.
    return `
      <div class="backlog-title-line">
        <span class="backlog-title">${escapeHtml(eq.name)}</span>
        <span class="backlog-tag">${escapeHtml(eq.plate_number || '—')}</span>
        <span class="backlog-tag">${escapeHtml(VEHICLE_SUBCAT_LABEL[eq.category] || '')}</span>
      </div>
      ${metaParts.length ? `<div class="backlog-meta-line">${metaParts.join(' · ')}</div>` : ''}
      <div class="vd-docs-grid" style="grid-template-columns:repeat(${docFields.length},1fr);">${docsHtml}</div>
      ${vehicleFuelReadingRowHtml(eq, docFields.length)}
    `;
  }
  // Second doc-style row, right below the ITP/Asigurare/... grid: the
  // latest odometer/hour-meter reading actually entered (never the
  // one-time initial reading from the vehicle form) and the fuel
  // consumption that reading implies for its own month — so checking a
  // vehicle's current numbers doesn't require leaving its own card.
  // Camion/Autoutilitara render this twice over (once per unit they
  // track) rather than picking one — a truck's km and hours countdowns
  // are independent, so both need their own visible row of numbers.
  function vehicleFuelReadingRowHtml(eq, columnCount){
    const items = [];
    vehicleUnits(eq).forEach(unit => {
      const unitLbl = unitLabel(unit);
      const log = latestFuelLogFor(eq, unit);
      const field = readingFieldFor(unit);
      const readingVal = log ? `${log[field]} ${unitLbl}` : '—';
      items.push({
        label: unit === 'hours' ? 'Ore actuale' : 'Km actual',
        value: readingVal,
        cls: '',
      });
      const c = log ? vehicleFuelConsumptionFor(eq, unit, log.year, log.month) : null;
      const consumptionVal = c && c.actual != null
        ? `${c.actual.toFixed(1)} ${c.unitRateLabel}${c.rated != null ? ` (normat ${c.rated} ${c.unitRateLabel})` : ''}${c.trendOverLimit ? ' ⚠' : ''}`
        : '—';
      items.push({
        label: unit === 'hours' ? 'Consum efectiv (ore)' : 'Consum efectiv',
        value: consumptionVal,
        cls: c && c.trendOverLimit ? 'mt-warn' : '',
      });
      const service = vehicleServiceCountdownFor(eq, unit);
      if (service != null) {
        const serviceCls = serviceDueClass(service.remaining, unit);
        const serviceVal = service.remaining >= 0 ? `${service.remaining} ${service.unit}`
          : `depășit cu ${Math.abs(service.remaining)} ${service.unit}`;
        items.push({
          label: unit === 'hours' ? 'Ore rămase service' : 'Km rămași service',
          value: `${serviceVal}${serviceCls ? ' ⚠' : ''}`,
          cls: serviceCls,
        });
      }
    });
    // Normally matches the docs row above so values line up in columns
    // (see vehicleCardContentHtml) -- but a dual-tracked vehicle can
    // have more items here than that row has columns, in which case
    // this row just uses its own count instead of forcing a squeeze.
    const finalColumnCount = Math.max(columnCount, items.length);
    return `
      <div class="vd-docs-grid vd-fuel-grid" style="grid-template-columns:repeat(${finalColumnCount},1fr);">
        ${items.map(it => `
        <div class="vd-doc-item">
          <div class="vd-doc-label">${escapeHtml(it.label)}</div>
          <div class="vd-doc-value ${it.cls}">${it.value}</div>
        </div>
        `).join('')}
      </div>
    `;
  }
  function vehicleBigCardHtml(eq){
    return `
      <div class="vehicle-big-card" id="vehicle-card-${escapeHtml(eq.id)}">
        <div class="vehicle-big-card-actions">
          ${vehicleDueItems(eq).length > 0 ? `
          <button type="button" class="mt-row-icon-btn mt-service-done-icon" data-requires-write="erp" data-vehicle-id="${escapeHtml(eq.id)}" title="Scadențe" aria-label="Vezi scadențele pentru ${escapeHtml(eq.name)}">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
          </button>
          ` : ''}
          <button type="button" class="mt-row-icon-btn mt-edit-icon" data-requires-write="erp" data-vehicle-id="${escapeHtml(eq.id)}" title="Editează" aria-label="Editează ${escapeHtml(eq.name)}">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>
          </button>
          <button type="button" class="mt-row-icon-btn danger mt-delete-icon" data-requires-write="erp" data-vehicle-id="${escapeHtml(eq.id)}" title="Șterge" aria-label="Șterge ${escapeHtml(eq.name)}">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
          </button>
        </div>
        ${vehicleCardContentHtml(eq)}
      </div>
    `;
  }
  // Mirrors goToTicket: switch to the vehicle's own subcategory page,
  // then scroll to and highlight its card there — a click on Prezentare
  // generală goes straight to the car, not through another popup.
  function goToVehicle(eq){
    // The reservoir has no subcategory page of its own to jump to --
    // its only row lives right on Prezentare generală, so its one-click
    // action is opening the edit form directly instead.
    if (isReservoir(eq)) { openAdminTab('machines'); setMachinesSubcatFilter('Toate', { sidebarKey: 'Toate' }); openVehicleEdit(eq); return; }
    // Unlike the in-table ticket-link (already on panel-machines), this
    // is also reached from the Home smart search and command palette —
    // it must switch to Parc Auto itself, not just update its filter.
    openAdminTab('machines');
    setMachinesSubcatFilter(eq.category);
    requestAnimationFrame(() => {
      const card = document.getElementById('vehicle-card-' + eq.id);
      if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        card.classList.add('jump-highlight');
        setTimeout(() => card.classList.remove('jump-highlight'), 1800);
      }
    });
  }
  // Shared by the row delete icon — one confirm/delete/refresh path.
  async function deleteVehicle(id){
    const eq = allEquipment.find(v => v.id === id);
    const noun = eq && isReservoir(eq) ? 'rezervorul' : 'mașina';
    if (!confirm(`Ștergeți ${noun}${eq ? ' „' + eq.name + '"' : ''}? Această acțiune nu poate fi anulată.`)) return false;
    const result = await AppDataServices.erp.deleteVehicle(supabaseClient, id);
    if (result.blockedByHistory) {
      alert('Mașina are rezervări LPS asociate. Păstrează istoricul: schimbă starea în „Indisponibil” în ERP în loc să o ștergi.');
      return false;
    }
    const { error } = result;
    if (error) { console.error(error); alert('Eroare la ștergere. Încercați din nou.'); return false; }
    logEntityActivity('masina', id, eq && isReservoir(eq) ? 'Rezervorul a fost șters.' : 'Mașina a fost ștearsă.');
    showToast(eq && isReservoir(eq) ? 'Rezervorul a fost șters.' : 'Mașina a fost ștearsă.');
    loadEquipment();
    return true;
  }
  const machinesCardsList = document.getElementById('machinesCardsList');
  // Resets the interval's baseline to whatever's currently logged, so
  // the next due point becomes current + interval -- the only way the
  // countdown is meant to move forward, instead of editing a raw target
  // by hand each time a real service happens. Takes whichever units the
  // caller hands it -- a single one from a per-item "Marchează efectuat"
  // in the due-service sheet below, or all of them at once from its
  // "Marchează toate efectuate" convenience button.
  async function markServiceDoneForUnits(eq, units){
    const readings = units
      .map(u => ({ unit: u, current: currentServiceReadingFor(eq, u) }))
      .filter(r => r.current != null);
    if (!readings.length) return false;
    const summary = readings.map(r => `${r.current} ${r.unit === 'hours' ? 'ore' : 'km'}`).join(' / ');
    if (!confirm(`Marchezi service efectuat pentru „${eq.name}” la ${summary}? Următorul service se calculează de la aceste valori.`)) return false;
    const payload = {};
    readings.forEach(r => { payload[serviceLastFieldFor(r.unit)] = r.current; });
    const { error } = await AppDataServices.erp.saveVehicle(supabaseClient, payload, eq.id);
    if (error) { console.error(error); alert('Eroare la salvare. Încercați din nou.'); return false; }
    logEntityActivity('masina', eq.id, `Service efectuat la ${summary}.`);
    showToast('Service marcat ca efectuat.');
    return true;
  }
  // Which of a vehicle's tracked units are actually due soon (orange)
  // or overdue (red) -- i.e. serviceDueClass() is non-empty, not just
  // "has a countdown at all". This is what gates the checkmark icon and
  // what the sheet below lists: a vehicle with 9000km left shouldn't
  // show either, only one that's actually worth acting on.
  function vehicleDueUnits(eq){
    return vehicleUnits(eq).map(unit => {
      const countdown = vehicleServiceCountdownFor(eq, unit);
      if (countdown == null) return null;
      const cls = serviceDueClass(countdown.remaining, unit);
      return cls ? { type: 'service', unit, countdown, cls } : null;
    }).filter(Boolean);
  }
  // Documents due soon (orange, <=14 days) or already expired (red) --
  // same docDateClass() the Prezentare generală table's own date
  // columns already use, just filtered down to the ones actually worth
  // surfacing (an empty/never-set date isn't "due", it's just unset).
  function vehicleDueDocs(eq){
    const isCamion = eq.category === 'camion';
    return VEHICLE_DOC_FIELDS.filter(f => !f.camionOnly || isCamion).map(f => {
      const dateStr = eq[f.key];
      const cls = docDateClass(dateStr);
      return cls ? { type: 'doc', key: f.key, label: f.label, dateStr, cls } : null;
    }).filter(Boolean);
  }
  // Everything currently worth surfacing on this vehicle -- due/overdue
  // service intervals AND due/expired documents together. Gates the
  // checkmark icon and populates the sheet it opens, so a km countdown
  // and an expiring ITP show up the same way instead of two different
  // UI patterns for "something needs attention on this car".
  function vehicleDueItems(eq){
    return [...vehicleDueUnits(eq), ...vehicleDueDocs(eq)];
  }
  // Which vehicle the open serviceDueSheet refers to -- re-read from
  // allEquipment (not captured once) on every render so resolving one
  // item and reloading reflects immediately, same as fuelLogSheetContext.
  let serviceDueSheetVehicleId = null;
  function renderServiceDueSheet(){
    const listEl = document.getElementById('serviceDueList');
    const markAllBtn = document.getElementById('serviceDueMarkAllBtn');
    if (!listEl || !serviceDueSheetVehicleId) return;
    const eq = allEquipment.find(v => v.id === serviceDueSheetVehicleId);
    const due = eq ? vehicleDueItems(eq) : [];
    if (!due.length) {
      // Nothing left due (the vehicle vanished, or its only due item
      // just got resolved) -- an empty sheet isn't useful, close it.
      setSheetOpen('serviceDueSheet', false);
      return;
    }
    listEl.innerHTML = due.map(d => {
      if (d.type === 'doc') {
        const statusText = d.cls === 'mt-expired' ? `Expirat pe ${formatWoDateRO(d.dateStr)}` : `Expiră pe ${formatWoDateRO(d.dateStr)}`;
        return `
          <div class="fuel-purchase-item">
            <div>
              <div class="fuel-purchase-item-main">${escapeHtml(d.label)}</div>
              <div class="fuel-purchase-item-note ${d.cls}">${statusText} ⚠</div>
            </div>
            <div class="service-due-date-edit">
              <div class="ctrl-field"><input type="date" class="service-due-date-input" data-key="${d.key}" value="${escapeHtml(d.dateStr || '')}"></div>
              <button type="button" class="btn btn-primary service-due-date-save-btn" data-requires-write="erp" data-key="${d.key}">Salvează</button>
            </div>
          </div>
        `;
      }
      const label = d.unit === 'hours' ? 'Ore rămase service' : 'Km rămași service';
      const val = d.countdown.remaining >= 0 ? `${d.countdown.remaining} ${d.countdown.unit}`
        : `depășit cu ${Math.abs(d.countdown.remaining)} ${d.countdown.unit}`;
      return `
        <div class="fuel-purchase-item">
          <div>
            <div class="fuel-purchase-item-main">${escapeHtml(label)}</div>
            <div class="fuel-purchase-item-note ${d.cls}">${val} ⚠</div>
          </div>
          <button type="button" class="btn btn-primary service-due-resolve-btn" data-requires-write="erp" data-unit="${d.unit}">Marchează efectuat</button>
        </div>
      `;
    }).join('');
    // Bulk-resolve only ever applies to service intervals -- there's no
    // automatic value for a renewed document the way there is for an
    // odometer reading, so it stays a per-document Salvează only.
    const serviceCount = due.filter(d => d.type === 'service').length;
    if (markAllBtn) markAllBtn.style.display = serviceCount > 1 ? '' : 'none';
  }
  function openServiceDueSheet(eq){
    serviceDueSheetVehicleId = eq.id;
    const titleEl = document.getElementById('serviceDueSheetTitle');
    if (titleEl) titleEl.textContent = `Scadențe — ${eq.name}`;
    renderServiceDueSheet();
    setSheetOpen('serviceDueSheet', true);
  }
  const serviceDueList = document.getElementById('serviceDueList');
  if (serviceDueList) serviceDueList.addEventListener('click', async (e) => {
    const eq = serviceDueSheetVehicleId ? allEquipment.find(v => v.id === serviceDueSheetVehicleId) : null;
    if (!eq) return;
    const resolveBtn = e.target.closest('.service-due-resolve-btn');
    if (resolveBtn) {
      const ok = await markServiceDoneForUnits(eq, [resolveBtn.dataset.unit]);
      if (ok) { await loadEquipment(); renderServiceDueSheet(); }
      return;
    }
    const dateSaveBtn = e.target.closest('.service-due-date-save-btn');
    if (dateSaveBtn) {
      const key = dateSaveBtn.dataset.key;
      const input = serviceDueList.querySelector(`.service-due-date-input[data-key="${key}"]`);
      const newVal = input ? input.value : '';
      if (!newVal) { alert('Alegeți o dată.'); return; }
      dateSaveBtn.disabled = true;
      const { error } = await AppDataServices.erp.saveVehicle(supabaseClient, { [key]: newVal }, eq.id);
      dateSaveBtn.disabled = false;
      if (error) { console.error(error); alert('Eroare la salvare. Încercați din nou.'); return; }
      const fieldDef = VEHICLE_DOC_FIELDS.find(f => f.key === key);
      logEntityActivity('masina', eq.id, `${fieldDef ? fieldDef.label : key} actualizat la ${formatWoDateRO(newVal)}.`);
      showToast('Data a fost actualizată.');
      await loadEquipment();
      renderServiceDueSheet();
    }
  });
  const serviceDueMarkAllBtn = document.getElementById('serviceDueMarkAllBtn');
  if (serviceDueMarkAllBtn) serviceDueMarkAllBtn.addEventListener('click', async () => {
    if (!serviceDueSheetVehicleId) return;
    const eq = allEquipment.find(v => v.id === serviceDueSheetVehicleId);
    if (!eq) return;
    const ok = await markServiceDoneForUnits(eq, vehicleDueUnits(eq).map(d => d.unit));
    if (ok) { await loadEquipment(); renderServiceDueSheet(); }
  });
  if (machinesCardsList) machinesCardsList.addEventListener('click', (e) => {
    const editIcon = e.target.closest('.mt-edit-icon');
    if (editIcon) {
      const eq = allEquipment.find(v => v.id === editIcon.dataset.vehicleId);
      if (eq) openVehicleEdit(eq);
      return;
    }
    const deleteIcon = e.target.closest('.mt-delete-icon');
    if (deleteIcon) { deleteVehicle(deleteIcon.dataset.vehicleId); return; }
    const serviceDoneIcon = e.target.closest('.mt-service-done-icon');
    if (serviceDoneIcon) {
      const eq = allEquipment.find(v => v.id === serviceDoneIcon.dataset.vehicleId);
      if (eq) openServiceDueSheet(eq);
    }
  });
  const erpMachinesToggle = document.querySelector('[data-erp-toggle="machines"]');
  const erpMachinesSubgroup = document.querySelector('[data-erp-subgroup="machines"]');
  if (erpMachinesToggle && erpMachinesSubgroup) {
    erpMachinesToggle.addEventListener('click', () => {
      const open = erpMachinesSubgroup.classList.toggle('open');
      erpMachinesToggle.classList.toggle('open', open);
    });
    erpMachinesSubgroup.querySelectorAll('.erp-machines-subcat-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        openAdminTab('machines');
        setMachinesSubcatFilter(btn.dataset.subcat);
        erpMachinesSubgroup.classList.remove('open');
        erpMachinesToggle.classList.remove('open');
      });
    });
  }
  // addMaterialBtn/addProductBtn/efSaveBtn (the shared Echipamente/
  // Materiale/Produse add/edit sheet) are now admin-react/'s
  // EquipmentForm, opened from CategoryPanel's own "+ Adaugă" button --
  // see useErpStore's saveItem for the equivalent insert/update +
  // logStockLedger/logEntityActivity calls.

