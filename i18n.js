/* ================================================================
   i18n.js -- shared translation system for insta-grup.ro
   ----------------------------------------------------------------
   Used by: index.html, proiecte.html, relatii-publice/sesizari.html
   NOT used by: admin.html (stays Romanian-only, no switcher, by design)

   How it works:
     - Default language is Romanian ("ro") on a visitor's first ever
       visit. Once someone picks a language via the RO/EN/HU switcher
       in the header, that choice is remembered in localStorage and
       used on every page and every future visit in that browser.
     - Elements are translated via data attributes, not by duplicating
       markup per language:
         data-i18n="key"             -> sets element.textContent
         data-i18n-html="key"        -> sets element.innerHTML (only
                                          use this where the translation
                                          value intentionally contains
                                          markup, e.g. the hero <em>)
         data-i18n-placeholder="key" -> sets the placeholder attribute
         data-i18n-aria="key"        -> sets the aria-label attribute
     - Call applyTranslations() once on load (done automatically below)
       and again any time a page dynamically injects new translatable
       content (e.g. after rendering ticket cards) -- see the
       "window.dispatchEvent(new CustomEvent('langchange'))" pattern:
       each page's own script can listen for 'langchange' and re-run
       whatever function builds its dynamic content.

   What is intentionally NOT translated here (see chat notes):
     - The GDPR notice and Terms & Conditions body text (legal
       documents -- left Romanian-only; a note is shown in EN/HU
       pointing back to the Romanian original instead of guessing
       at a legally-accurate translation).
     - The ~70 individual project records in proiecte.html (factual
       historical data, not UI chrome).
     - Any data a visitor or admin actually typed in (ticket names,
       addresses, descriptions, etc.) -- only ever shown as entered.
   ================================================================ */

const I18N = {

ro: {
  // Nav
  nav_despre: "Despre",
  nav_servicii: "Servicii",
  nav_lucrari: "Lucrări",
  nav_produse: "Produse",
  nav_proiecte: "Proiecte",
  nav_relatii: "Iluminat public",
  produse_eyebrow: "Produse",
  produse_h2: "Componente pentru infrastructură energetică",
  produse_lede: "Fabricăm și furnizăm o gamă completă de componente pentru rețele electrice și de iluminat public.",
  prod1_title: "Cămine din beton",
  prod2_title: "Capace de cămin din beton",
  prod3_title: "Gură de vizitare din oțel zincat",
  prod4_title: "Posturi de transformare în anvelopă metalică",
  prod5_title: "Tablouri electrice",
  prod6_title: "Firide de rețea",
  prod7_title: "Console pentru linii aeriene de joasă și medie tensiune",
  prod8_title: "Plăcuțe avertizoare pentru linii subterane",
  enq_eyebrow: "Solicitare produse",
  enq_h2: "Aveți nevoie de una din aceste componente?",
  enq_lede: "Spuneți-ne de ce aveți nevoie — vă răspundem cu disponibilitate și preț în cel mai scurt timp.",
  ef_name_label: "Nume",
  ef_name_ph: "Numele dvs.",
  ef_email_label: "Email",
  ef_email_ph: "nume@companie.ro",
  ef_product_label: "Produs de interes (opțional)",
  ef_product_any: "Nu știu încă / altele",
  ef_message_label: "Detalii solicitare",
  ef_message_ph: "Cantitate, specificații, termen dorit...",
  ef_submit_btn: "Trimite solicitarea",
  ef_submit_sending: "Se trimite...",
  ef_success: "Solicitarea a fost trimisă. Vă vom contacta în curând.",
  ef_error: "A apărut o eroare. Încercați din nou sau sunați-ne direct.",
  nav_contact: "Contact",
  nav_modernizare: "Proiecte de modernizare",
  nav_cta: "Sesizări iluminat public",

  // Relații publice page
  rp_hero_eyebrow: "Relații publice",
  rp_hero_h1: "Lucrări de modernizare și sesizări de iluminat public",
  rp_hero_lede: "O privire publică asupra proiectelor de modernizare aflate în derulare și a sesizărilor de iluminat public transmise prin site — actualizate periodic de echipa noastră.",

  // Hero
  hero_eyebrow: "Insta Grup S.A. · din 1997 · Târgu-Mureș",
  hero_h1_html: "Infrastructură&nbsp;<em>pentru generații</em>",
  hero_lede: "Proiectare și execuție de instalații electrice, rețele de utilități și infrastructură industrială pentru autorități publice, utilități și clienți corporate din județul Mureș.",
  // Stats
  stat_1_label: "ani de activitate neîntreruptă în domeniu",
  stat_2_label: "proiecte finalizate în județul Mureș",
  stat_3_label: "atestări și certificări ISO / ANRE / ANRSC",
  stat_4_label: "clienți parteneri pe termen lung",

  // About
  about_eyebrow: "Despre noi",
  about_h2: "25 de ani de proiecte duse la bun sfârșit",
  about_p1: "Proiectate şi dezvoltate pentru mediul concurenţial, produsele şi serviciile firmei au reuşit să se impună pe anumite segmente ale pieţei din judeţul Mureş şi din împrejurimi. De la înfiinţarea societăţii, în 1997, am dus la bun sfârşit peste 1500 de proiecte în domeniul instalaţiilor electrice, reţelelor de utilităţi şi infrastructurii industriale.",
  about_p2: "Beneficiarii care au intrat în portofoliul firmei noastre au făcut-o ca urmare a relaţiilor pe care echipa managerială le-a promovat în timp şi a unei strategii orientate constant către parteneriate pe termen lung.",
  about_slide1_cap: "Stație de transformare electrică",
  about_slide2_cap: "Rețele electrice de înaltă tensiune",
  about_slide3_cap: "Instalații fotovoltaice",
  about_slide4_cap: "Rețele de apă și canalizare",

  // Services section head
  svc_eyebrow: "Servicii oferite",
  svc_h2: "Servicii complete, de la consultanță la mentenanță pentru infrastructura energetică",
  svc_lede: "Acoperim întregul ciclu de viață al infrastructurii electrice — de la primele decizii tehnice până la mentenanța de zi cu zi.",
  svc_hint: "Vezi detalii",

  // Service list (reused by the homepage showcase slider)
  svc1_title: "Consultanță, proiectare și servicii de asistență tehnică",
  svc2_title: "Instalare și punere în funcțiune",
  svc3_title: "Modernizare și retehnologizare",
  svc4_title: "Reparații și mentenanță",
  svc5_title: "Piese de schimb",

  // Homepage showcase (Produse / Servicii / Lucrări slider)
  showcase_h2: "Produse și servicii",
  showcase_tab_produse: "Produse",
  showcase_tab_servicii: "Servicii",
  showcase_more: "Vezi toate produsele →",
  showcase_more_produse: "Vezi toate produsele →",
  showcase_more_servicii: "Vezi toate serviciile →",
  showcase_produse_tag: "Produs",
  showcase_servicii_tag: "Serviciu",
  enq_svc_eyebrow: "Solicitare servicii",
  enq_svc_h2: "Aveți nevoie de unul din aceste servicii?",
  enq_svc_lede: "Spuneți-ne de ce aveți nevoie — vă răspundem cu disponibilitate și estimare de cost în cel mai scurt timp.",
  ef_service_label: "Serviciu de interes (opțional)",
  ef_svc_message_ph: "Descrieți pe scurt situația și termenul dorit...",

  // Projects map section
  proj_eyebrow: "Lucrări de referință",
  proj_h2: "Proiecte realizate în județul Mureș",
  proj_lede: "O selecție din lucrările noastre, poziționate geografic. Treceți cursorul peste un punct pentru detalii.",
  proj_map_full_label_html: "Județul Mureș — <strong>18 din 1500+ proiecte</strong>",
  proj_map_updated: "Actualizat 2026",
  proj_footer_note: "Toate lucrările sunt organizate și pe categorii, pentru o parcurgere mai rapidă.",
  proj_archive_btn: "Vezi arhiva completă →",

  // Current projects section ("Ce facem acum")
  current_eyebrow: "Lucrări în derulare",
  current_h2: "Ce facem acum",
  current_lede: "O privire asupra proiectelor aflate în desfășurare în acest moment, actualizată periodic de echipa noastră.",
  current_empty: "Momentan nu sunt proiecte active afișate.",
  current_status_scheduled: "Programat",
  current_status_progress: "În desfășurare",
  current_status_done: "Finalizat",
  current_progress_label: "Progres estimat",
  current_k_start: "Început",
  current_k_due: "Finalizare estimată",
  current_k_notes: "Notă",
  hub_tag: "Sediu",
  hub_title: "Insta Grup S.A.",
  hub_desc: "Str. Căminului nr. 35, Târgu-Mureș",

  mp1_tag: "Fotovoltaic", mp1_title: "Parc fotovoltaic Agrişteu", mp1_desc: "Racord electric LES 20 kV + 0,4 kV pentru parcul fotovoltaic.",
  mp2_tag: "Rețele electrice", mp2_title: "Zona Industrială Tg. Mureș", mp2_desc: "Trecere la 20 kV — 20 km de linii electrice subterane.",
  mp3_tag: "Rețele electrice", mp3_title: "Modernizare zonă centrală", mp3_desc: "Trecerea liniilor electrice aeriene în subteran, Tg. Mureș.",
  mp4_tag: "Apă-canal", mp4_title: "Reabilitare conductă Valea Rece", mp4_desc: "Înlocuirea conductei de apă potabilă pe traseul Valea Rece.",
  mp5_tag: "Rețele electrice", mp5_title: "Stația Sânpaul", mp5_desc: "Mărirea gradului de siguranță în alimentare la stația 110 kV.",
  mp6_tag: "Alimentări", mp6_title: "Hala Hirschmann TM1/TM2", mp6_desc: "Alimentare și spor de putere pentru halele de producție.",
  mp7_tag: "Iluminat public", mp7_title: "Reabilitare iluminat Cristești", mp7_desc: "Modernizarea trecerilor de pietoni și a iluminatului stradal.",
  mp8_tag: "Fibră optică", mp8_title: "Canalizații Tg. Mureș", mp8_desc: "Canalizații subterane pentru transfer de informație.",
  mp9_tag: "Alimentări", mp9_title: "Complex comercial Belrom Unu", mp9_desc: "Alimentare cu energie electrică, etapa I, Tg. Mureș.",
  mp10_tag: "Rețele electrice", mp10_title: "LEA 110 kV Fântânele–Sovata", mp10_desc: "Înlocuire izolație la traversări pe linia de înaltă tensiune.",
  mp11_tag: "Alimentări", mp11_title: "Spital Județean de Urgență", mp11_desc: "Creare stradă de legătură și alimentare electrică aferentă.",
  mp12_tag: "Rețele electrice", mp12_title: "Îmbunătățire tensiune Sânpaul", mp12_desc: "Mărire grad de siguranță prin injecție din stația Sânpaul.",
  mp13_tag: "Iluminat public", mp13_title: "Iluminat stradal Gh. Doja", mp13_desc: "Sens giratoriu și iluminat pentru complex comercial retail.",
  mp14_tag: "Alimentări", mp14_title: "Hală producție Prolemn Reghin", mp14_desc: "Instalații electrice iluminat și protecție la trăsnet, fabrica PAL/MDF.",
  mp15_tag: "Rețele electrice", mp15_title: "LEA 20 kV Râciu–Sărmaş", mp15_desc: "Înlocuire izolație pe linia electrică aeriană de medie tensiune.",
  mp16_tag: "Automatizări", mp16_title: "Depozite Kastamonu Romania", mp16_desc: "Instalație de paratrăsnet, zona depozite lemn și birouri.",
  mp17_tag: "Apă-canal", mp17_title: "Extindere irigații CASM", mp17_desc: "Extindere sistem de irigații în incinta CASM.",
  mp18_tag: "Fibră optică", mp18_title: "Rețea Vodafone", mp18_desc: "Montare canalizație pentru fibră optică.",

  // Ticket report section
  report_eyebrow: "Sesizări iluminat public",
  report_h2: "Raportează o problemă",
  report_lede: "Sesizați un defect sau un accident/urgență la rețeaua de iluminat public. Fiecare sesizare primește un număr de înregistrare.",
  report_all_btn: "Toate sesizările →",
  step1_label: "01 · Tip sesizare",
  step2_label: "02 · Detalii",
  type_func_title: "Defect",
  type_func_desc: "Bec ars, stâlp defect, cablu vizibil deteriorat sau altă problemă care nu reprezintă un pericol imediat.",
  type_accident_title: "Accident / urgență",
  type_accident_desc: "Stâlp căzut, cabluri sub tensiune expuse sau orice situație cu pericol imediat pentru siguranța publică.",
  type_card_cta: "Sesizează →",
  emergency_title: "Pericol imediat? Sunați acum",
  emergency_desc: "Pentru urgențe cu risc pentru siguranța publică, sunați direct — nu așteptați procesarea formularului.",
  f_name_label: "Nume",
  f_name_ph: "Numele dvs.",
  f_phone_label: "Telefon",
  f_phone_ph: "07xx xxx xxx",
  f_email_label_html: "Email <span class=\"opt\">(opțional)</span>",
  f_email_ph: "nume@exemplu.ro",
  f_address_label: "Adresa unde este problema",
  f_address_ph: "Stradă, număr, localitate",
  f_desc_label: "Descrierea problemei",
  f_desc_ph: "Descrieți pe scurt ce ați observat...",
  back_link: "← Înapoi",
  submit_btn: "Trimite sesizarea →",
  submit_btn_sending: "Se trimite...",
  submit_success_html: "Sesizarea a fost înregistrată cu numărul {num}. Vă mulțumim!",
  submit_error: "A apărut o eroare la trimiterea sesizării. Vă rugăm încercați din nou sau sunați la 0265 253 997.",
  select_type_error: "Selectați mai întâi tipul sesizării.",

  // Avize de amplasament (landing + 3-step request wizard — copy is a
  // placeholder throughout, pending final content)
  nav_avize: "Avize de amplasament",
  avize_eyebrow: "Avize de amplasament",
  avize_h2: "Avize de amplasament",
  avize_lede: "Avizator INSTA GRUP SA - Concesionar al serviciului de Iluminat Public al Municipiul Târgu Mureș. În vederea simplificării și eficientizării procesului de avizare, depunerea cererilor, transmiterea documentațiilor tehnice, achitarea tarifelor, transmiterea eventualelor completări și comunicarea avizelor se realizează în format electronic, prin intermediul platformei de avizare a concesionarului.",
  avize_instructions_btn: "Instrucțiuni",
  avize_cta_btn: "Adresează o solicitare →",
  avize_req_eyebrow: "Avize de amplasament",
  avize_req_h2: "Solicită un aviz de amplasament",
  avize_req_lede: "Completați formularul în trei pași pentru a depune o solicitare de aviz de amplasament.",
  avize_step1_label: "01 · Date de contact",
  avize_step2_label: "02 · Documente",
  avize_step3_label: "03 · Plată",
  avize_continue_btn: "Continuă →",
  avize_doc1_label: "Parte scrisă",
  avize_doc2_label: "Parte desenată",
  avize_doc_hint: "Format acceptat: PDF. Puteți selecta mai multe fișiere.",
  avize_choose_file_btn: "Alege fișiere",
  avize_no_file_chosen: "Niciun fișier selectat",
  avize_remove_file_label: "Șterge fișierul",
  avize_payment_title: "Plată online",
  avize_payment_pending: "Plata online pentru avizul de amplasament va fi disponibilă în curs. Vă vom contacta pentru finalizarea solicitării.",
  avize_test_continue_btn: "Continuă (testare) →",
  avize_test_payment_success: "Cererea dvs. a fost înregistrată cu numărul {number}. Vă vom contacta în curând.",
  avize_test_payment_error: "A apărut o eroare. Vă rugăm încercați din nou.",
  avize_step1_sending: "Se trimite...",
  avize_step1_error: "A apărut o eroare la trimiterea datelor. Vă rugăm încercați din nou.",
  avize_captcha_error: "Verificarea de securitate a eșuat. Vă rugăm încercați din nou.",
  avize_step2_uploading: "Se încarcă documentele...",
  avize_step2_upload_error: "A apărut o eroare la încărcarea documentelor. Vă rugăm încercați din nou.",
  avize_missing_docs_error: "Vă rugăm alegeți cel puțin un fișier pentru fiecare tip de document.",
  avize_section_personal: "Date personale",
  avize_section_lucrari: "Date despre lucrări",
  avize_pf_name_label: "Nume / Firmă",
  avize_pf_name_ph: "Numele dvs. sau denumirea firmei",
  avize_pf_cui_label_html: "CUI firmă <span class=\"opt\">(opțional)</span>",
  avize_pf_cui_ph: "Ex: RO12345678",
  avize_pf_email_label: "Email",
  avize_pf_email_ph: "nume@exemplu.ro",
  avize_pf_phone_label: "Telefon",
  avize_pf_phone_ph: "07xx xxx xxx",
  avize_wk_user_label: "Utilizator",
  avize_wk_user_ph: "Numele utilizatorului / beneficiarului lucrării",
  avize_wk_type_label: "Tipul lucrărilor",
  avize_wk_type_ph: "Ex: branșament electric, rețea de date...",
  avize_f_street_label: "Stradă și număr",
  avize_f_street_ph: "Stradă, număr",
  avize_f_zip_label_html: "Cod poștal <span class=\"opt\">(opțional)</span>",
  avize_f_zip_ph: "Cod poștal",
  avize_f_city_label: "Localitate",
  avize_f_city_ph: "Localitate",
  avize_f_county_label: "Județ",
  avize_f_county_ph: "Alegeți județul",

  // Contact section
  contact_eyebrow: "Contact",
  contact_h2: "Aveți un proiect în derulare?",
  contact_lede: "Spuneți-ne despre lucrare — răspundem cu o estimare de timp și cost în cel scurt timp posibil.",
  contact_k_sediu: "Sediu",
  contact_v_sediu: "Str. Căminului nr. 35, Târgu-Mureș, jud. Mureș",
  contact_k_telefon: "Telefon",
  contact_v_telefon: "+40 265 253 997",
  contact_k_email: "Email",
  contact_v_email: "office@insta-grup.ro",
  contact_k_program: "Program",
  contact_v_program: "Luni – Vineri, 08:00 – 16:00",
  cf_name_label: "Nume",
  cf_name_ph: "Numele dvs.",
  cf_email_label: "Email",
  cf_email_ph: "nume@companie.ro",
  cf_message_label: "Detalii proiect",
  cf_message_ph: "Descrieți pe scurt lucrarea...",
  cf_submit_btn: "Trimite solicitarea",
  cf_submit_sending: "Se trimite...",
  cf_success: "Mulțumim! Solicitarea dvs. a fost trimisă.",
  cf_error: "A apărut o eroare la trimitere. Vă rugăm încercați din nou sau sunați la 0265 253 997.",

  // Footer
  footer_copy: "© 2026 Insta Grup S.A. Toate drepturile rezervate.",
  footer_gdpr: "Politica de confidențialitate (GDPR)",
  footer_tc: "Termeni și Condiții",
  footer_cookies: "Politica de cookie-uri",
  footer_location: "Târgu-Mureș, România",
  legal_ro_only_note: "Acest document este disponibil oficial doar în limba română.",

  // Cookie consent banner
  cookie_banner_text: "Folosim cookie-uri și stocare locală strict necesare pentru funcționarea site-ului, plus un instrument de analiză a traficului configurat să nu salveze niciun cookie pe dispozitivul dumneavoastră.",
  cookie_banner_link: "Politica de cookie-uri",
  cookie_banner_accept: "Am înțeles",

  // Ticket status vocabulary (shared with relatii-publice/sesizari.html / dynamic labels)
  ticket_type_func: "Defect",
  ticket_type_accident: "Accident",
  ticket_status_active: "Activ",
  ticket_status_done: "Soluționat",

  // proiecte.html
  archive_eyebrow: "Arhivă completă",
  archive_h1: "Toate proiectele realizate în județul Mureș",
  archive_lede: "Peste 25 de ani de activitate — o listă completă a lucrărilor duse la bun sfârșit, din 1997 până astăzi. Filtrați după categorie sau căutați un proiect anume.",
  archive_back: "← Înapoi la proiecte de referință",
  archive_search_ph: "Caută un proiect (ex: Sânpaul, LEA, fibră optică)...",
  archive_search_aria: "Caută un proiect",
  archive_cat_all: "Toate",
  archive_cat_retele: "Rețele electrice",
  archive_cat_alimentari: "Alimentări",
  archive_cat_iluminat: "Iluminat public",
  archive_cat_apa: "Apă-canal",
  archive_cat_fibra: "Fibră optică",
  archive_cat_foto: "Fotovoltaic",
  archive_cat_automat: "Automatizări",
  archive_count_of: "{n} din {total} proiecte afișate",
  archive_no_results: "Niciun proiect găsit. Încercați alți termeni de căutare.",
  archive_data_note: "Descrierile proiectelor de mai jos sunt păstrate în limba română, ca înregistrări istorice originale.",

  // relatii-publice.html + relatii-publice/sesizari.html
  public_eyebrow: "Sesizări iluminat public",
  public_h1: "Situația sesizărilor curente",
  public_lede: "O listă publică a sesizărilor de iluminat public transmise prin site.",  public_back: "← Raportează o problemă nouă",
  public_view_cta: "Vezi sesizări",
  public_search_ph: "Caută după adresă sau număr tichet...",
  public_search_aria: "Caută o sesizare",
  public_chip_active: "Active",
  public_chip_done: "Soluționate",
  public_count: "{n} sesizări",
  public_no_results: "Nicio sesizare în această categorie.",
  public_load_error: "Eroare la încărcarea sesizărilor. Reîncercați.",
  public_k_date: "Data raportării",
  public_k_address: "Adresă",
  public_k_name: "Raportat de",
  public_k_resolved: "Data soluționării",
  public_k_work_done: "Ce s-a făcut",
  public_before: "Înainte",
  public_after: "După",

  // relatii-publice.html + relatii-publice/proiecte-publice.html
  projpub_eyebrow: "Lucrări de modernizare",
  projpub_h1: "Lucrări de reabilitare și modernizare",
  projpub_lede: "O prezentare publică asupra proiectelor de modernizare aflate în derulare.",
  projpub_cta: "Vezi proiectele de modernizare",
  rp_sub_back: "← Relații publice",
},

en: {
  nav_despre: "About",
  nav_servicii: "Services",
  nav_lucrari: "Works",
  nav_produse: "Products",
  nav_proiecte: "Projects",
  nav_relatii: "Public Lighting",
  produse_eyebrow: "Products",
  produse_h2: "Components for energy infrastructure",
  produse_lede: "We manufacture and supply a full range of components for electrical and public lighting networks.",
  prod1_title: "Concrete chambers",
  prod2_title: "Concrete chamber covers",
  prod3_title: "Galvanized steel manholes",
  prod4_title: "Transformer stations in metal enclosures",
  prod5_title: "Electrical panels",
  prod6_title: "Network distribution boxes",
  prod7_title: "Brackets for low and medium voltage overhead lines",
  prod8_title: "Warning plates for underground lines",
  enq_eyebrow: "Product enquiry",
  enq_h2: "Need one of these components?",
  enq_lede: "Tell us what you need — we'll get back to you with availability and pricing as soon as possible.",
  ef_name_label: "Name",
  ef_name_ph: "Your name",
  ef_email_label: "Email",
  ef_email_ph: "name@company.com",
  ef_product_label: "Product of interest (optional)",
  ef_product_any: "Not sure yet / other",
  ef_message_label: "Enquiry details",
  ef_message_ph: "Quantity, specifications, desired timeline...",
  ef_submit_btn: "Send enquiry",
  ef_submit_sending: "Sending...",
  ef_success: "Your enquiry has been sent. We'll be in touch soon.",
  ef_error: "Something went wrong. Please try again or call us directly.",
  nav_contact: "Contact",
  nav_modernizare: "Modernization projects",
  nav_cta: "Report a streetlight issue",

  // Public Relations page
  rp_hero_eyebrow: "Public Relations",
  rp_hero_h1: "Modernization projects and streetlight issue reports",
  rp_hero_lede: "A public overview of ongoing modernization projects and streetlight issue reports submitted through the site — updated periodically by our team.",

  hero_eyebrow: "Insta Grup S.A. · since 1997 · Târgu-Mureș",
  hero_h1_html: "Infrastructure&nbsp;<em>for generations</em>",
  hero_lede: "Design and execution of electrical installations, utility networks and industrial infrastructure for public authorities, utility companies and corporate clients across Mureș County.",
  stat_1_label: "years of continuous activity in the field",
  stat_2_label: "completed projects in Mureș County",
  stat_3_label: "ISO / ANRE / ANRSC attestations and certifications",
  stat_4_label: "long-term partner clients",

  about_eyebrow: "About us",
  about_h2: "25 years of projects delivered",
  about_p1: "Designed and developed for a competitive market, the company's products and services have established a strong position in certain segments of the market in Mureș County and the surrounding area. Since the company was founded in 1997, we have completed over 1500 projects in electrical installations, utility networks and industrial infrastructure.",
  about_p2: "The clients who have joined our company's portfolio have done so as a result of the relationships our management team has built over time and a strategy consistently oriented towards long-term partnerships.",
  about_slide1_cap: "Electrical substation",
  about_slide2_cap: "High-voltage electrical networks",
  about_slide3_cap: "Photovoltaic installations",
  about_slide4_cap: "Water and sewage networks",

  svc_eyebrow: "Services offered",
  svc_h2: "Full-cycle services, from consulting to maintenance, for energy infrastructure",
  svc_lede: "We cover the entire lifecycle of electrical infrastructure — from early technical decisions through day-to-day maintenance.",
  svc_hint: "See details",

  svc1_title: "Consulting, design and technical assistance services",
  svc2_title: "Installation and commissioning",
  svc3_title: "Modernisation and upgrades",
  svc4_title: "Repair and maintenance",
  svc5_title: "Spare parts",

  showcase_h2: "Products and services",
  showcase_tab_produse: "Products",
  showcase_tab_servicii: "Services",
  showcase_more: "See all products →",
  showcase_more_produse: "See all products →",
  showcase_more_servicii: "See all services →",
  showcase_produse_tag: "Product",
  showcase_servicii_tag: "Service",
  enq_svc_eyebrow: "Service enquiry",
  enq_svc_h2: "Need one of these services?",
  enq_svc_lede: "Tell us what you need — we'll get back to you with availability and a cost estimate as soon as possible.",
  ef_service_label: "Service of interest (optional)",
  ef_svc_message_ph: "Briefly describe the situation and desired timeline...",

  proj_eyebrow: "Reference works",
  proj_h2: "Projects completed in Mureș County",
  proj_lede: "A selection of our projects, shown by location. Hover over a point for details.",
  proj_map_full_label_html: "Mureș County — <strong>18 of 1500+ projects</strong>",
  proj_map_updated: "Updated 2026",
  proj_footer_note: "All our projects are also organized by category, for quicker browsing.",
  proj_archive_btn: "View the full archive →",

  // Current projects section
  current_eyebrow: "Ongoing works",
  current_h2: "What we're doing now",
  current_lede: "A look at the projects currently in progress, updated periodically by our team.",
  current_empty: "No active projects shown at the moment.",
  current_status_scheduled: "Scheduled",
  current_status_progress: "In progress",
  current_status_done: "Completed",
  current_progress_label: "Estimated progress",
  current_k_start: "Started",
  current_k_due: "Estimated completion",
  current_k_notes: "Note",
  hub_tag: "Headquarters",
  hub_title: "Insta Grup S.A.",
  hub_desc: "35 Căminului St., Târgu-Mureș",

  mp1_tag: "Photovoltaic", mp1_title: "Agrişteu solar park", mp1_desc: "20 kV + 0.4 kV LES electrical connection for the solar park.",
  mp2_tag: "Electrical networks", mp2_title: "Tg. Mureș Industrial Zone", mp2_desc: "Conversion to 20 kV — 20 km of underground power lines.",
  mp3_tag: "Electrical networks", mp3_title: "City-center modernization", mp3_desc: "Converting overhead power lines to underground, Tg. Mureș.",
  mp4_tag: "Water & sewage", mp4_title: "Valea Rece pipe rehabilitation", mp4_desc: "Replacement of the drinking-water pipe along the Valea Rece route.",
  mp5_tag: "Electrical networks", mp5_title: "Sânpaul substation", mp5_desc: "Increasing supply reliability at the 110 kV substation.",
  mp6_tag: "Power supply", mp6_title: "Hirschmann TM1/TM2 plant", mp6_desc: "Power supply and capacity increase for the production halls.",
  mp7_tag: "Public lighting", mp7_title: "Cristești lighting rehabilitation", mp7_desc: "Modernization of pedestrian crossings and street lighting.",
  mp8_tag: "Fiber optic", mp8_title: "Tg. Mureș ducting", mp8_desc: "Underground ducting for data-transfer networks.",
  mp9_tag: "Power supply", mp9_title: "Belrom Unu commercial complex", mp9_desc: "Electrical power supply, phase I, Tg. Mureș.",
  mp10_tag: "Electrical networks", mp10_title: "110 kV line Fântânele–Sovata", mp10_desc: "Insulation replacement at crossings on the high-voltage line.",
  mp11_tag: "Power supply", mp11_title: "County Emergency Hospital", mp11_desc: "New connecting street and associated power supply.",
  mp12_tag: "Electrical networks", mp12_title: "Sânpaul voltage upgrade", mp12_desc: "Increasing supply reliability via injection from Sânpaul substation.",
  mp13_tag: "Public lighting", mp13_title: "Gh. Doja street lighting", mp13_desc: "Roundabout and lighting for a retail commercial complex.",
  mp14_tag: "Power supply", mp14_title: "Prolemn Reghin production hall", mp14_desc: "Lighting and lightning-protection installations, PAL/MDF plant.",
  mp15_tag: "Electrical networks", mp15_title: "20 kV line Râciu–Sărmaş", mp15_desc: "Insulation replacement on the medium-voltage overhead line.",
  mp16_tag: "Automation", mp16_title: "Kastamonu Romania warehouses", mp16_desc: "Lightning-protection installation, timber-warehouse and office zone.",
  mp17_tag: "Water & sewage", mp17_title: "CASM irrigation extension", mp17_desc: "Extension of the irrigation system on the CASM premises.",
  mp18_tag: "Fiber optic", mp18_title: "Vodafone network", mp18_desc: "Installation of fiber-optic ducting.",

  report_eyebrow: "Report a streetlight issue",
  report_h2: "Report a problem",
  report_lede: "Report a defect or an accident/emergency on the public lighting network. Every report receives a registration number.",
  report_all_btn: "All reports →",
  step1_label: "01 · Issue type",
  step2_label: "02 · Details",
  type_func_title: "Defect",
  type_func_desc: "Burnt-out bulb, damaged pole, visibly damaged cable, or another issue that isn't an immediate danger.",
  type_accident_title: "Accident / emergency",
  type_accident_desc: "Fallen pole, exposed live cables, or any situation posing an immediate danger to public safety.",
  type_card_cta: "Report →",
  emergency_title: "Immediate danger? Call now",
  emergency_desc: "For emergencies posing a risk to public safety, call directly — don't wait for the form to be processed.",
  f_name_label: "Name",
  f_name_ph: "Your name",
  f_phone_label: "Phone",
  f_phone_ph: "07xx xxx xxx",
  f_email_label_html: "Email <span class=\"opt\">(optional)</span>",
  f_email_ph: "name@example.com",
  f_address_label: "Address of the issue",
  f_address_ph: "Street, number, town",
  f_desc_label: "Description of the issue",
  f_desc_ph: "Briefly describe what you noticed...",
  back_link: "← Back",
  submit_btn: "Submit report →",
  submit_btn_sending: "Sending...",
  submit_success_html: "Your report has been registered with number {num}. Thank you!",
  submit_error: "An error occurred while submitting your report. Please try again or call 0265 253 997.",
  select_type_error: "Please select the issue type first.",

  nav_avize: "Siting Permits",
  avize_eyebrow: "Siting Permits",
  avize_h2: "Siting Permits",
  avize_lede: "Permit issuer: INSTA GRUP SA - concessionaire of the Public Lighting service for the Municipality of Târgu Mureș. To simplify and streamline the permitting process, submitting applications, sending technical documentation, paying fees, sending any supplementary documents, and communicating permits are all carried out electronically, through the concessionaire's own permitting platform.",
  avize_instructions_btn: "Instructions",
  avize_cta_btn: "Submit a request →",
  avize_req_eyebrow: "Siting Permits",
  avize_req_h2: "Request a siting permit",
  avize_req_lede: "Complete the three-step form below to submit a siting permit request.",
  avize_step1_label: "01 · Contact details",
  avize_step2_label: "02 · Documents",
  avize_step3_label: "03 · Payment",
  avize_continue_btn: "Continue →",
  avize_doc1_label: "Written part",
  avize_doc2_label: "Drawn part",
  avize_doc_hint: "Accepted format: PDF. You can select multiple files.",
  avize_choose_file_btn: "Choose files",
  avize_no_file_chosen: "No file chosen",
  avize_remove_file_label: "Remove file",
  avize_payment_title: "Online payment",
  avize_payment_pending: "Online payment for the siting permit will be available soon. We'll contact you to finalize the request.",
  avize_test_continue_btn: "Continue (testing) →",
  avize_test_payment_success: "Your request has been registered with number {number}. We will be in touch shortly.",
  avize_test_payment_error: "An error occurred. Please try again.",
  avize_step1_sending: "Sending...",
  avize_step1_error: "An error occurred while sending your details. Please try again.",
  avize_captcha_error: "Security check failed. Please try again.",
  avize_step2_uploading: "Uploading documents...",
  avize_step2_upload_error: "An error occurred while uploading the documents. Please try again.",
  avize_missing_docs_error: "Please choose at least one file for each document type.",
  avize_section_personal: "Personal details",
  avize_section_lucrari: "Details about the works",
  avize_pf_name_label: "Name / Company",
  avize_pf_name_ph: "Your name or company name",
  avize_pf_cui_label_html: "Company VAT/Tax ID <span class=\"opt\">(optional)</span>",
  avize_pf_cui_ph: "e.g. RO12345678",
  avize_pf_email_label: "Email",
  avize_pf_email_ph: "name@example.com",
  avize_pf_phone_label: "Phone",
  avize_pf_phone_ph: "07xx xxx xxx",
  avize_wk_user_label: "User",
  avize_wk_user_ph: "Name of the user / beneficiary of the works",
  avize_wk_type_label: "Type of works",
  avize_wk_type_ph: "e.g. electrical connection, data network...",
  avize_f_street_label: "Street name and number",
  avize_f_street_ph: "Street, number",
  avize_f_zip_label_html: "Postal code <span class=\"opt\">(optional)</span>",
  avize_f_zip_ph: "Postal code",
  avize_f_city_label: "City",
  avize_f_city_ph: "City",
  avize_f_county_label: "County",
  avize_f_county_ph: "Select county",

  contact_eyebrow: "Contact",
  contact_h2: "Have a project in mind?",
  contact_lede: "Tell us about the work — we'll respond with a time and cost estimate as soon as possible.",
  contact_k_sediu: "Address",
  contact_v_sediu: "35 Căminului St., Târgu-Mureș, Mureș County",
  contact_k_telefon: "Phone",
  contact_v_telefon: "+40 265 253 997",
  contact_k_email: "Email",
  contact_v_email: "office@insta-grup.ro",
  contact_k_program: "Hours",
  contact_v_program: "Monday – Friday, 08:00 – 16:00",
  cf_name_label: "Name",
  cf_name_ph: "Your name",
  cf_email_label: "Email",
  cf_email_ph: "name@company.com",
  cf_message_label: "Project details",
  cf_message_ph: "Briefly describe the project...",
  cf_submit_btn: "Send request",
  cf_submit_sending: "Sending...",
  cf_success: "Thank you! Your request has been sent.",
  cf_error: "An error occurred while sending. Please try again or call 0265 253 997.",

  footer_copy: "© 2026 Insta Grup S.A. All rights reserved.",
  footer_gdpr: "Privacy Policy (GDPR)",
  footer_tc: "Terms & Conditions",
  footer_cookies: "Cookie Policy",
  footer_location: "Târgu-Mureș, Romania",
  legal_ro_only_note: "This document is officially available in Romanian only.",

  // Cookie consent banner
  cookie_banner_text: "We use strictly necessary cookies and local storage for the site to work, plus a traffic-analytics tool configured to never store any cookie on your device.",
  cookie_banner_link: "Cookie Policy",
  cookie_banner_accept: "Got it",

  ticket_type_func: "Defect",
  ticket_type_accident: "Accident",
  ticket_status_active: "Active",
  ticket_status_done: "Solved",

  archive_eyebrow: "Full archive",
  archive_h1: "All projects completed in Mureș County",
  archive_lede: "Over 25 years of activity — a complete list of completed works, from 1997 to today. Filter by category or search for a specific project.",
  archive_back: "← Back to reference projects",
  archive_search_ph: "Search a project (e.g. Sânpaul, LEA, fiber optic)...",
  archive_search_aria: "Search a project",
  archive_cat_all: "All",
  archive_cat_retele: "Electrical networks",
  archive_cat_alimentari: "Power supply",
  archive_cat_iluminat: "Public lighting",
  archive_cat_apa: "Water & sewage",
  archive_cat_fibra: "Fiber optic",
  archive_cat_foto: "Photovoltaic",
  archive_cat_automat: "Automation",
  archive_count_of: "{n} of {total} projects shown",
  archive_no_results: "No project found. Try different search terms.",
  archive_data_note: "Project descriptions below are kept in Romanian, as the original historical records.",

  public_eyebrow: "Streetlight reports",
  public_h1: "Current status of reports",
  public_lede: "A public list of public-lighting reports submitted through the site.",  public_back: "← Report a new problem",
  public_view_cta: "View reports",
  public_search_ph: "Search by address or report number...",
  public_search_aria: "Search a report",
  public_chip_active: "Active",
  public_chip_done: "Solved",
  public_count: "{n} reports",
  public_no_results: "No reports in this category.",
  public_load_error: "Error loading reports. Please try again.",
  public_k_date: "Reported on",
  public_k_address: "Address",
  public_k_name: "Reported by",
  public_k_resolved: "Solved on",
  public_k_work_done: "Work done",
  public_before: "Before",
  public_after: "After",

  projpub_eyebrow: "Modernization works",
  projpub_h1: "Rehabilitation and modernization works",
  projpub_lede: "A public overview of the modernization projects currently in progress.",
  projpub_cta: "View modernization projects",
  rp_sub_back: "← Public relations",
},

hu: {
  nav_despre: "Rólunk",
  nav_servicii: "Szolgáltatások",
  nav_lucrari: "Munkák",
  nav_produse: "Termékek",
  nav_proiecte: "Projektek",
  nav_relatii: "Közvilágítás",
  produse_eyebrow: "Termékek",
  produse_h2: "Energetikai infrastruktúra alkatrészei",
  produse_lede: "A villamos hálózatok és a közvilágítás teljes alkatrészválasztékát gyártjuk és szállítjuk.",
  prod1_title: "Betonaknák",
  prod2_title: "Betonakna fedlapok",
  prod3_title: "Horganyzott acél aknafedelek",
  prod4_title: "Transzformátorállomások fémburkolatban",
  prod5_title: "Elektromos kapcsolótáblák",
  prod6_title: "Hálózati elosztószekrények",
  prod7_title: "Konzolok kis- és középfeszültségű légvezetékekhez",
  prod8_title: "Figyelmeztető táblák földalatti vezetékekhez",
  enq_eyebrow: "Termék érdeklődés",
  enq_h2: "Szüksége van valamelyik alkatrészre?",
  enq_lede: "Mondja el, mire van szüksége — hamarosan válaszolunk elérhetőséggel és árral.",
  ef_name_label: "Név",
  ef_name_ph: "Az Ön neve",
  ef_email_label: "Email",
  ef_email_ph: "nev@ceg.ro",
  ef_product_label: "Érdeklődés tárgya (opcionális)",
  ef_product_any: "Még nem tudom / egyéb",
  ef_message_label: "Érdeklődés részletei",
  ef_message_ph: "Mennyiség, specifikáció, kívánt határidő...",
  ef_submit_btn: "Küldés",
  ef_submit_sending: "Küldés...",
  ef_success: "Az érdeklődését elküldtük. Hamarosan felvesszük Önnel a kapcsolatot.",
  ef_error: "Hiba történt. Próbálja újra, vagy hívjon minket közvetlenül.",
  nav_contact: "Kapcsolat",
  nav_modernizare: "Korszerűsítési projektek",
  nav_cta: "Közvilágítási hibabejelentés",

  // Közkapcsolatok oldal
  rp_hero_eyebrow: "Közkapcsolatok",
  rp_hero_h1: "Korszerűsítési projektek és közvilágítási hibabejelentések",
  rp_hero_lede: "Nyilvános áttekintés a folyamatban lévő korszerűsítési projektekről és a weboldalon keresztül beküldött közvilágítási hibabejelentésekről — csapatunk által rendszeresen frissítve.",

  hero_eyebrow: "Insta Grup S.A. · 1997 óta · Marosvásárhely",
  hero_h1_html: "Infrastruktúra&nbsp;<em>generációknak</em>",
  hero_lede: "Villamos hálózatok, közműhálózatok és ipari infrastruktúra tervezése és kivitelezése önkormányzatok, közműszolgáltatók és vállalati ügyfelek számára Maros megyében.",
  stat_1_label: "év folyamatos tevékenység a szakterületen",
  stat_2_label: "befejezett projekt Maros megyében",
  stat_3_label: "ISO / ANRE / ANRSC tanúsítvány",
  stat_4_label: "hosszú távú partner ügyfél",

  about_eyebrow: "Rólunk",
  about_h2: "25 év sikeresen lezárt projekt",
  about_p1: "A versenyképes piaci környezetre tervezett termékeink és szolgáltatásaink erős pozíciót vívtak ki Maros megye és a környező térség piacának egyes szegmenseiben. 1997-es alapításunk óta több mint 1500 projektet valósítottunk meg villamos hálózatok, közműhálózatok és ipari infrastruktúra területén.",
  about_p2: "Ügyfélportfóliónk azoknak a kapcsolatoknak köszönhetően bővült, amelyeket vezetőségünk az évek során kiépített, valamint a hosszú távú partnerségekre irányuló, következetes stratégiánknak köszönhetően.",
  about_slide1_cap: "Elektromos transzformátorállomás",
  about_slide2_cap: "Nagyfeszültségű villamos hálózatok",
  about_slide3_cap: "Napelemes rendszerek",
  about_slide4_cap: "Víz- és csatornahálózatok",

  svc_eyebrow: "Szolgáltatásaink",
  svc_h2: "Teljes körű szolgáltatások, tanácsadástól karbantartásig, energetikai infrastruktúrához",
  svc_lede: "A villamos infrastruktúra teljes életciklusát lefedjük — a korai műszaki döntésektől a napi karbantartásig.",
  svc_hint: "Részletek",

  svc1_title: "Tanácsadás, tervezés és műszaki segítségnyújtási szolgáltatások",
  svc2_title: "Telepítés és üzembe helyezés",
  svc3_title: "Korszerűsítés és fejlesztés",
  svc4_title: "Javítás és karbantartás",
  svc5_title: "Pótalkatrészek",

  showcase_h2: "Termékek és szolgáltatások",
  showcase_tab_produse: "Termékek",
  showcase_tab_servicii: "Szolgáltatások",
  showcase_more: "Összes termék →",
  showcase_more_produse: "Összes termék →",
  showcase_more_servicii: "Összes szolgáltatás →",
  showcase_produse_tag: "Termék",
  showcase_servicii_tag: "Szolgáltatás",
  enq_svc_eyebrow: "Szolgáltatás érdeklődés",
  enq_svc_h2: "Szüksége van valamelyik szolgáltatásra?",
  enq_svc_lede: "Mondja el, mire van szüksége — hamarosan válaszolunk elérhetőséggel és költségbecsléssel.",
  ef_service_label: "Érdeklődés tárgya (opcionális)",
  ef_svc_message_ph: "Írja le röviden a helyzetet és a kívánt határidőt...",

  proj_eyebrow: "Referenciamunkák",
  proj_h2: "Maros megyében megvalósított projektek",
  proj_lede: "Válogatás munkáinkból, földrajzi elhelyezkedés szerint. Vigye a kurzort egy pontra a részletekért.",
  proj_map_full_label_html: "Maros megye — <strong>18 / 1500+ projekt</strong>",
  proj_map_updated: "Frissítve 2026",
  proj_footer_note: "Minden munkánk kategóriák szerint is rendszerezve van, a gyorsabb áttekintés érdekében.",
  proj_archive_btn: "Teljes archívum megtekintése →",

  // Current projects section
  current_eyebrow: "Folyamatban lévő munkák",
  current_h2: "Mit csinálunk most",
  current_lede: "Betekintés a jelenleg folyamatban lévő projektekbe, csapatunk által rendszeresen frissítve.",
  current_empty: "Jelenleg nincs megjelenített aktív projekt.",
  current_status_scheduled: "Tervezett",
  current_status_progress: "Folyamatban",
  current_status_done: "Befejezve",
  current_progress_label: "Becsült előrehaladás",
  current_k_start: "Kezdés",
  current_k_due: "Becsült befejezés",
  current_k_notes: "Megjegyzés",
  hub_tag: "Székhely",
  hub_title: "Insta Grup S.A.",
  hub_desc: "Căminului utca 35, Marosvásárhely",

  mp1_tag: "Napelemes", mp1_title: "Agrişteu napelempark", mp1_desc: "20 kV + 0,4 kV LES villamos bekötés a napelemparkhoz.",
  mp2_tag: "Villamos hálózatok", mp2_title: "Marosvásárhelyi ipari zóna", mp2_desc: "Átállás 20 kV-ra — 20 km földalatti villamos vezeték.",
  mp3_tag: "Villamos hálózatok", mp3_title: "Városközpont korszerűsítése", mp3_desc: "Föld feletti villamos vezetékek földalattivá alakítása, Marosvásárhely.",
  mp4_tag: "Víz-csatorna", mp4_title: "Valea Rece vezeték felújítása", mp4_desc: "Ivóvízvezeték cseréje a Valea Rece nyomvonalon.",
  mp5_tag: "Villamos hálózatok", mp5_title: "Sânpaul alállomás", mp5_desc: "Ellátásbiztonság növelése a 110 kV-os alállomáson.",
  mp6_tag: "Áramellátás", mp6_title: "Hirschmann TM1/TM2 üzem", mp6_desc: "Áramellátás és teljesítménynövelés a gyártócsarnokoknak.",
  mp7_tag: "Közvilágítás", mp7_title: "Cristești közvilágítás felújítása", mp7_desc: "Gyalogátkelők és közvilágítás korszerűsítése.",
  mp8_tag: "Optikai kábel", mp8_title: "Marosvásárhelyi csatornázás", mp8_desc: "Földalatti csatornák adatátviteli hálózatokhoz.",
  mp9_tag: "Áramellátás", mp9_title: "Belrom Unu üzletközpont", mp9_desc: "Villamosenergia-ellátás, I. ütem, Marosvásárhely.",
  mp10_tag: "Villamos hálózatok", mp10_title: "110 kV-os Fântânele–Szováta vezeték", mp10_desc: "Szigetelőcsere a nagyfeszültségű vezeték kereszteződéseinél.",
  mp11_tag: "Áramellátás", mp11_title: "Megyei Sürgősségi Kórház", mp11_desc: "Új összekötő utca és a hozzá tartozó áramellátás.",
  mp12_tag: "Villamos hálózatok", mp12_title: "Sânpaul feszültségjavítás", mp12_desc: "Ellátásbiztonság növelése a Sânpaul alállomásról történő betáplálással.",
  mp13_tag: "Közvilágítás", mp13_title: "Gh. Doja utcai közvilágítás", mp13_desc: "Körforgalom és világítás egy bevásárlóközponthoz.",
  mp14_tag: "Áramellátás", mp14_title: "Prolemn Reghin gyártócsarnok", mp14_desc: "Világítási és villámvédelmi berendezések, PAL/MDF üzem.",
  mp15_tag: "Villamos hálózatok", mp15_title: "20 kV-os Râciu–Sărmaş vezeték", mp15_desc: "Szigetelőcsere a középfeszültségű légvezetéken.",
  mp16_tag: "Automatizálás", mp16_title: "Kastamonu Romania raktárak", mp16_desc: "Villámvédelmi berendezés, faraktár és irodai zóna.",
  mp17_tag: "Víz-csatorna", mp17_title: "CASM öntözésbővítés", mp17_desc: "Öntözőrendszer bővítése a CASM területén.",
  mp18_tag: "Optikai kábel", mp18_title: "Vodafone hálózat", mp18_desc: "Optikai kábel csatornázás kiépítése.",

  report_eyebrow: "Közvilágítási hibabejelentés",
  report_h2: "Probléma bejelentése",
  report_lede: "Jelentsen be egy hibát vagy baleset/vészhelyzetet a közvilágítási hálózaton. Minden bejelentés nyilvántartási számot kap.",
  report_all_btn: "Összes bejelentés →",
  step1_label: "01 · Bejelentés típusa",
  step2_label: "02 · Részletek",
  type_func_title: "Hiba",
  type_func_desc: "Kiégett izzó, sérült oszlop, láthatóan sérült kábel vagy más, nem közvetlen veszélyt jelentő probléma.",
  type_accident_title: "Baleset / vészhelyzet",
  type_accident_desc: "Ledőlt oszlop, szabadon lévő feszültség alatti kábelek vagy bármilyen, a közbiztonságot közvetlenül veszélyeztető helyzet.",
  type_card_cta: "Bejelentés →",
  emergency_title: "Közvetlen veszély? Hívjon most",
  emergency_desc: "Közbiztonságot veszélyeztető vészhelyzet esetén hívjon közvetlenül — ne várja meg az űrlap feldolgozását.",
  f_name_label: "Név",
  f_name_ph: "Az Ön neve",
  f_phone_label: "Telefonszám",
  f_phone_ph: "07xx xxx xxx",
  f_email_label_html: "Email <span class=\"opt\">(opcionális)</span>",
  f_email_ph: "nev@pelda.ro",
  f_address_label: "A probléma helyszíne",
  f_address_ph: "Utca, szám, település",
  f_desc_label: "A probléma leírása",
  f_desc_ph: "Röviden írja le, mit tapasztalt...",
  back_link: "← Vissza",
  submit_btn: "Bejelentés küldése →",
  submit_btn_sending: "Küldés...",
  submit_success_html: "A bejelentést rögzítettük, száma: {num}. Köszönjük!",
  submit_error: "Hiba történt a bejelentés küldésekor. Kérjük, próbálja újra, vagy hívja a 0265 253 997 számot.",
  select_type_error: "Előbb válassza ki a bejelentés típusát.",

  nav_avize: "Telephely-engedélyek",
  avize_eyebrow: "Telephely-engedélyek",
  avize_h2: "Telephely-engedélyek",
  avize_lede: "Engedélyező: INSTA GRUP SA - Marosvásárhely Megyei Jogú Város közvilágítási szolgáltatásának koncesszori jogosultja. Az engedélyezési folyamat egyszerűsítése és hatékonyabbá tétele érdekében a kérelmek benyújtása, a műszaki dokumentációk továbbítása, a díjak befizetése, az esetleges kiegészítések továbbítása, valamint az engedélyek közlése elektronikus formában, a koncesszor saját engedélyezési platformján keresztül történik.",
  avize_instructions_btn: "Útmutató",
  avize_cta_btn: "Kérés benyújtása →",
  avize_req_eyebrow: "Telephely-engedélyek",
  avize_req_h2: "Telephely-engedély kérése",
  avize_req_lede: "Töltse ki az alábbi háromlépéses űrlapot a telephely-engedély kéréséhez.",
  avize_step1_label: "01 · Kapcsolati adatok",
  avize_step2_label: "02 · Dokumentumok",
  avize_step3_label: "03 · Fizetés",
  avize_continue_btn: "Folytatás →",
  avize_doc1_label: "Írásos rész",
  avize_doc2_label: "Rajzos rész",
  avize_doc_hint: "Elfogadott formátum: PDF. Több fájlt is kiválaszthat.",
  avize_choose_file_btn: "Fájlok kiválasztása",
  avize_no_file_chosen: "Nincs fájl kiválasztva",
  avize_remove_file_label: "Fájl eltávolítása",
  avize_payment_title: "Online fizetés",
  avize_payment_pending: "A telephely-engedély online fizetése hamarosan elérhető lesz. Felvesszük Önnel a kapcsolatot a kérés véglegesítéséhez.",
  avize_test_continue_btn: "Folytatás (teszt) →",
  avize_test_payment_success: "Kérését {number} számon regisztráltuk. Hamarosan felvesszük Önnel a kapcsolatot.",
  avize_test_payment_error: "Hiba történt. Kérjük, próbálja újra.",
  avize_step1_sending: "Küldés...",
  avize_step1_error: "Hiba történt az adatok küldésekor. Kérjük, próbálja újra.",
  avize_captcha_error: "A biztonsági ellenőrzés sikertelen volt. Kérjük, próbálja újra.",
  avize_step2_uploading: "Dokumentumok feltöltése...",
  avize_step2_upload_error: "Hiba történt a dokumentumok feltöltésekor. Kérjük, próbálja újra.",
  avize_missing_docs_error: "Kérjük, válasszon legalább egy fájlt mindegyik dokumentumtípushoz.",
  avize_section_personal: "Személyes adatok",
  avize_section_lucrari: "A munkálatokra vonatkozó adatok",
  avize_pf_name_label: "Név / Cégnév",
  avize_pf_name_ph: "Az Ön neve vagy a cég neve",
  avize_pf_cui_label_html: "Cég adószáma <span class=\"opt\">(opcionális)</span>",
  avize_pf_cui_ph: "Pl.: RO12345678",
  avize_pf_email_label: "Email",
  avize_pf_email_ph: "nev@pelda.ro",
  avize_pf_phone_label: "Telefon",
  avize_pf_phone_ph: "07xx xxx xxx",
  avize_wk_user_label: "Felhasználó",
  avize_wk_user_ph: "A munkálat felhasználójának / kedvezményezettjének neve",
  avize_wk_type_label: "A munkálatok típusa",
  avize_wk_type_ph: "Pl.: elektromos bekötés, adathálózat...",
  avize_f_street_label: "Utca és házszám",
  avize_f_street_ph: "Utca, házszám",
  avize_f_zip_label_html: "Irányítószám <span class=\"opt\">(opcionális)</span>",
  avize_f_zip_ph: "Irányítószám",
  avize_f_city_label: "Település",
  avize_f_city_ph: "Település",
  avize_f_county_label: "Megye",
  avize_f_county_ph: "Válasszon megyét",

  contact_eyebrow: "Kapcsolat",
  contact_h2: "Van egy projektje?",
  contact_lede: "Meséljen a munkáról — a lehető legrövidebb időn belül válaszolunk időbecsléssel és árajánlattal.",
  contact_k_sediu: "Székhely",
  contact_v_sediu: "Căminului utca 35, Marosvásárhely, Maros megye",
  contact_k_telefon: "Telefon",
  contact_v_telefon: "+40 265 253 997",
  contact_k_email: "Email",
  contact_v_email: "office@insta-grup.ro",
  contact_k_program: "Nyitvatartás",
  contact_v_program: "Hétfő – Péntek, 08:00 – 16:00",
  cf_name_label: "Név",
  cf_name_ph: "Az Ön neve",
  cf_email_label: "Email",
  cf_email_ph: "nev@ceg.ro",
  cf_message_label: "Projekt részletei",
  cf_message_ph: "Röviden írja le a munkát...",
  cf_submit_btn: "Kérés elküldése",
  cf_submit_sending: "Küldés...",
  cf_success: "Köszönjük! Kérését elküldtük.",
  cf_error: "Hiba történt a küldés során. Kérjük, próbálja újra, vagy hívja a 0265 253 997 számot.",

  footer_copy: "© 2026 Insta Grup S.A. Minden jog fenntartva.",
  footer_gdpr: "Adatvédelmi tájékoztató (GDPR)",
  footer_tc: "Általános Szerződési Feltételek",
  footer_cookies: "Cookie-szabályzat",
  footer_location: "Marosvásárhely, Románia",
  legal_ro_only_note: "Ez a dokumentum hivatalosan csak román nyelven érhető el.",

  // Cookie consent banner
  cookie_banner_text: "A weboldal működéséhez feltétlenül szükséges cookie-kat és helyi tárolást használunk, valamint egy forgalomelemző eszközt, amely nem tárol cookie-t az Ön eszközén.",
  cookie_banner_link: "Cookie-szabályzat",
  cookie_banner_accept: "Rendben",

  ticket_type_func: "Hiba",
  ticket_type_accident: "Baleset",
  ticket_status_active: "Aktív",
  ticket_status_done: "Megoldva",

  archive_eyebrow: "Teljes archívum",
  archive_h1: "Minden Maros megyében megvalósított projekt",
  archive_lede: "Több mint 25 év tevékenység — a befejezett munkák teljes listája, 1997-től napjainkig. Szűrjön kategória szerint, vagy keressen egy adott projektet.",
  archive_back: "← Vissza a referenciamunkákhoz",
  archive_search_ph: "Projekt keresése (pl. Sânpaul, LEA, optikai kábel)...",
  archive_search_aria: "Projekt keresése",
  archive_cat_all: "Összes",
  archive_cat_retele: "Villamos hálózatok",
  archive_cat_alimentari: "Áramellátás",
  archive_cat_iluminat: "Közvilágítás",
  archive_cat_apa: "Víz-csatorna",
  archive_cat_fibra: "Optikai kábel",
  archive_cat_foto: "Napelemes",
  archive_cat_automat: "Automatizálás",
  archive_count_of: "{n} / {total} projekt megjelenítve",
  archive_no_results: "Nem található projekt. Próbáljon más keresési kifejezést.",
  archive_data_note: "Az alábbi projektleírások eredeti történelmi feljegyzésként román nyelven maradtak.",

  public_eyebrow: "Közvilágítási bejelentések",
  public_h1: "A bejelentések jelenlegi állapota",
  public_lede: "A weboldalon keresztül beküldött közvilágítási bejelentések nyilvános listája.",  public_back: "← Új probléma bejelentése",
  public_view_cta: "Bejelentések megtekintése",
  public_search_ph: "Keresés cím vagy bejelentési szám alapján...",
  public_search_aria: "Bejelentés keresése",
  public_chip_active: "Aktív",
  public_chip_done: "Megoldva",
  public_count: "{n} bejelentés",
  public_no_results: "Nincs bejelentés ebben a kategóriában.",
  public_load_error: "Hiba történt a bejelentések betöltésekor. Kérjük, próbálja újra.",
  public_k_date: "Bejelentés dátuma",
  public_k_address: "Cím",
  public_k_name: "Bejelentette",
  public_k_resolved: "Megoldás dátuma",
  public_k_work_done: "Elvégzett munka",
  public_before: "Előtte",
  public_after: "Utána",

  projpub_eyebrow: "Korszerűsítési munkálatok",
  projpub_h1: "Felújítási és korszerűsítési munkálatok",
  projpub_lede: "Nyilvános áttekintés a jelenleg folyamatban lévő korszerűsítési projektekről.",
  projpub_cta: "Korszerűsítési projektek megtekintése",
  rp_sub_back: "← Közkapcsolatok",
},

};

function getLang(){
  return localStorage.getItem('lang') || 'ro';
}

function t(key, vars){
  const lang = getLang();
  let str = (I18N[lang] && I18N[lang][key]) || (I18N.ro && I18N.ro[key]) || key;
  if (vars) {
    Object.keys(vars).forEach(k => { str = str.replace(`{${k}}`, vars[k]); });
  }
  return str;
}

function applyTranslations(){
  const lang = getLang();
  document.documentElement.lang = lang;

  document.querySelectorAll('[data-i18n]').forEach(el => {
    el.textContent = t(el.getAttribute('data-i18n'));
  });
  document.querySelectorAll('[data-i18n-html]').forEach(el => {
    el.innerHTML = t(el.getAttribute('data-i18n-html'));
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder')));
  });
  document.querySelectorAll('[data-i18n-aria]').forEach(el => {
    el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria')));
  });
  document.querySelectorAll('.lang-switch button').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-lang') === lang);
  });

  fitHeaderNav();
  window.dispatchEvent(new CustomEvent('langchange'));
}

function setLanguage(lang){
  localStorage.setItem('lang', lang);
  applyTranslations();
}

/* ================================================================
   HEADER NAV AUTO-FIT
   ----------------------------------------------------------------
   The desktop header (logo + nav links + lang switch + CTA button,
   all on one row) was sized with fixed gap/font-size values tuned to
   fit Romanian's text lengths. EN and especially HU translations can
   run long enough (e.g. "Telephely-engedélyek", "Közvilágítási
   hibabejelentés") that the row no longer fits -- which, combined
   with white-space:nowrap on the links/CTA (see each page's own
   <style>, added so a long label breaks the row instead of itself),
   would otherwise just overflow instead of wrapping mid-word.
   Rather than another fixed value that only happens to work for
   today's three languages, this measures the row's actual required
   width after every translation apply/resize and shrinks font-size
   and gap just enough to make it fit, down to a readable floor.
   Below the mobile breakpoint .navlinks is display:none (hamburger
   menu instead), so there's nothing to measure or fit there.
   ================================================================ */
const NAV_FIT_BASE_GAP = 30;         // px -- matches .navlinks{gap:...} in every page's own CSS
const NAV_FIT_MIN_GAP = 12;
const NAV_FIT_BASE_FONT = 15;        // px -- matches .navlinks{font-size:...}
const NAV_FIT_MIN_FONT = 11.5;
const NAV_FIT_BASE_CTA_FONT = 14;    // px -- matches .nav-cta{font-size:...}
const NAV_FIT_MIN_CTA_FONT = 11;
const NAV_FIT_BASE_CTA_PAD_X = 20;   // px -- matches .nav-cta{padding:10px 20px}
const NAV_FIT_MIN_CTA_PAD_X = 10;
const NAV_FIT_BASE_RIGHT_GAP = 14;   // px -- matches .nav-right{gap:...}
const NAV_FIT_MIN_RIGHT_GAP = 8;

function fitHeaderNav(){
  const nav = document.querySelector('header nav');
  if (!nav) return;
  const navlinks = nav.querySelector('.navlinks');
  const navRight = nav.querySelector('.nav-right');
  const logo = nav.querySelector('.logo');
  const cta = nav.querySelector('.nav-cta');
  const langButtons = nav.querySelectorAll('.lang-switch button');
  if (!navlinks || !navRight || !logo) return;

  navlinks.style.gap = '';
  navlinks.style.fontSize = '';
  navRight.style.gap = '';
  if (cta) { cta.style.fontSize = ''; cta.style.paddingLeft = ''; cta.style.paddingRight = ''; }
  langButtons.forEach(b => { b.style.paddingLeft = ''; b.style.paddingRight = ''; });

  // Mobile layout hides .navlinks entirely (hamburger menu instead) --
  // nothing to fit, and measuring a hidden element would be meaningless.
  if (getComputedStyle(navlinks).display === 'none') return;

  const navStyle = getComputedStyle(nav);
  const available = nav.clientWidth - parseFloat(navStyle.paddingLeft || 0) - parseFloat(navStyle.paddingRight || 0);
  // nav itself reserves a minimum gap between its 3 children (logo /
  // navlinks / nav-right) -- without accounting for it here, the loop
  // below could decide things already fit when they'd really end up
  // touching edge-to-edge once that reserved gap claims its share too.
  const navGap = parseFloat(navStyle.columnGap || navStyle.gap || 0) || 0;

  let gap = NAV_FIT_BASE_GAP;
  let font = NAV_FIT_BASE_FONT;
  let ctaFont = NAV_FIT_BASE_CTA_FONT;
  let ctaPadX = NAV_FIT_BASE_CTA_PAD_X;
  let rightGap = NAV_FIT_BASE_RIGHT_GAP;
  let langPadX = 9; // px -- matches .lang-switch button{padding:5px 9px}

  for (let i = 0; i < 40; i++) {
    navlinks.style.gap = gap + 'px';
    navlinks.style.fontSize = font + 'px';
    navRight.style.gap = rightGap + 'px';
    if (cta) { cta.style.fontSize = ctaFont + 'px'; cta.style.paddingLeft = cta.style.paddingRight = ctaPadX + 'px'; }
    langButtons.forEach(b => { b.style.paddingLeft = b.style.paddingRight = langPadX + 'px'; });

    const required = logo.offsetWidth + navlinks.scrollWidth + navRight.scrollWidth + navGap * 2;
    const atFloor = gap <= NAV_FIT_MIN_GAP && font <= NAV_FIT_MIN_FONT
      && (!cta || (ctaFont <= NAV_FIT_MIN_CTA_FONT && ctaPadX <= NAV_FIT_MIN_CTA_PAD_X))
      && rightGap <= NAV_FIT_MIN_RIGHT_GAP && langPadX <= 6;
    if (required <= available || atFloor) break;

    if (gap > NAV_FIT_MIN_GAP) gap -= 1;
    if (font > NAV_FIT_MIN_FONT) font -= 0.5;
    if (cta && ctaFont > NAV_FIT_MIN_CTA_FONT) ctaFont -= 0.5;
    if (cta && ctaPadX > NAV_FIT_MIN_CTA_PAD_X) ctaPadX -= 1;
    if (rightGap > NAV_FIT_MIN_RIGHT_GAP) rightGap -= 1;
    if (langPadX > 6) langPadX -= 1;
  }
}

let navFitResizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(navFitResizeTimer);
  navFitResizeTimer = setTimeout(fitHeaderNav, 120);
});

document.addEventListener('DOMContentLoaded', applyTranslations);
