// Supabase Edge Function: send-email (deployed as "bright-processor")
// ---------------------------------------------------------------
// Sends notification emails directly through the company's own
// cPanel mailboxes (mail.whmpanels.com), via SMTP — no third-party
// email service (EmailJS, etc.) involved.
//
// Notification types, hardcoded recipient(s) each — the browser (or
// trigger — see below) never gets to pick a "to" address:
//   - "ticket"         -> sesizari@insta-grup.ro
//   - "contact"        -> office@insta-grup.ro
//   - "report_needed"  -> vlasbogdan@insta-grup.ro
//   - "error"          -> vlasbogdan@insta-grup.ro
//   - "backup"         -> vlasbogdan@insta-grup.ro
//   - "avize_paid"     -> the submitter's own email (confirmation) AND
//                         avize@insta-grup.ro (internal, with every
//                         uploaded document as a signed download link)
//
// WHO CAN CALL THIS (security fix — see supabase/sql/README.md):
// this function used to accept any request carrying just the public
// anon key, trusting whatever ticket_number/name/address/description
// fields it was sent — meaning anyone could fabricate a "new ticket"
// email with made-up data, with nothing to validate or rate-limit the
// caller. It now accepts exactly two kinds of caller:
//
//   1. The database notify trigger (005_notify_triggers.sql, plus
//      notify_new_error_log() for "error"), for "ticket", "contact"
//      and "error" only — authenticated by a shared secret only the
//      trigger knows (`x-notify-secret` header). This path is only
//      ever given a row id, never raw form fields; the real row is
//      re-fetched here, server-side, with the service-role key, so
//      the email always reflects what's actually saved.
//
//   2. An authenticated staff member — admin.html's existing calls
//      already send the logged-in user's own session token as the
//      Authorization header (the Supabase JS client does this
//      automatically), so nothing changes on admin.html's side. This
//      is the only path "report_needed" ever arrives on, and it's
//      trusted with whatever payload it sends, exactly as before.
//
// A request with neither — a bare anon key, which used to be all
// that was required — is rejected outright.
//
// SMTP credentials are read from Supabase secrets (never hardcoded
// here) — see the "Set the SMTP secrets" step in the setup notes.
//
// DEPLOY:
//   supabase functions deploy bright-processor
// ---------------------------------------------------------------

import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// CORS headers: required because this function is called directly
// from the browser (a different origin than supabase.co) on the
// staff-authenticated path.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-notify-secret",
};

// Escapes a value coming from a document's own original filename
// (avize_request_documents.file_name, set from whatever the submitter
// named their PDF) before it goes into the internal email's HTML --
// every other field interpolated below comes from this app's own form
// fields, but a filename is pulled from the uploaded file itself.
function escapeHtml(value: unknown): string {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const NOTIFY_SHARED_SECRET = Deno.env.get("NOTIFY_SHARED_SECRET")!;

// Trigger-originated call: body is only ever {type:'ticket', ticket_id},
// {type:'contact', contact_message_id} or {type:'error', error_log_id}
// — re-fetch the real row server-side and build the same shape the
// rest of this function already expects, rather than trusting
// anything else in the request.
async function loadTrustedPayloadFromTrigger(req: Request): Promise<Record<string, unknown> | Response> {
  const body = await req.json();
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  if (body.type === "ticket" && body.ticket_id) {
    const { data, error } = await admin
      .from("tickets")
      .select("ticket_number, type, name, phone, email, address, description")
      .eq("id", body.ticket_id)
      .single();
    if (error || !data) return new Response("ticket not found", { status: 404 });
    return {
      type: "ticket",
      ticket_number: data.ticket_number,
      ticket_type: data.type === "Anunt accident" ? "Accident / urgență" : "Defect",
      name: data.name,
      phone: data.phone,
      email: data.email || "-",
      address: data.address,
      description: data.description || "-",
    };
  }

  if (body.type === "contact" && body.contact_message_id) {
    const { data, error } = await admin
      .from("contact_messages")
      .select("from_name, from_email, message")
      .eq("id", body.contact_message_id)
      .single();
    if (error || !data) return new Response("contact message not found", { status: 404 });
    return { type: "contact", from_name: data.from_name, from_email: data.from_email, message: data.message };
  }

  if (body.type === "error" && body.error_log_id) {
    const { data, error } = await admin
      .from("app_error_log")
      .select("message, stack, tab, user_email, created_at")
      .eq("id", body.error_log_id)
      .single();
    if (error || !data) return new Response("error log row not found", { status: 404 });
    return {
      type: "error",
      message: data.message,
      stack: data.stack || "-",
      tab: data.tab || "necunoscut",
      user_email: data.user_email || "-",
      created_at: data.created_at,
    };
  }

  if (body.type === "avize_paid" && body.avize_request_id) {
    const { data, error } = await admin
      .from("avize_requests")
      .select(
        "registration_number, pf_name, pf_cui, pf_street, pf_zip, pf_city, pf_county, pf_email, pf_phone, " +
        "wk_user, wk_type, wk_street, wk_zip, wk_city, wk_county, paid_at",
      )
      .eq("id", body.avize_request_id)
      .single();
    if (error || !data) return new Response("avize request not found", { status: 404 });

    // A doc_type can now hold any number of files (see avize-upload and
    // its own migration) -- fetch every row for this request rather than
    // the two fixed columns this used to read.
    const { data: docRows, error: docsError } = await admin
      .from("avize_request_documents")
      .select("doc_type, storage_path, file_name")
      .eq("request_id", body.avize_request_id)
      .order("created_at", { ascending: true });
    if (docsError) return new Response("avize documents lookup failed", { status: 500 });

    // Signed links rather than raw attachments -- keeps the email small
    // and avoids depending on the mailbox's own attachment size limit,
    // at the cost of staff needing one click to open each document.
    // 7 days is comfortably longer than this would normally sit unread.
    const expiresInSeconds = 60 * 60 * 24 * 7;
    const signedDocs = await Promise.all((docRows || []).map(async (doc) => {
      const { data: urlData } = await admin.storage
        .from("avize-documents")
        .createSignedUrl(doc.storage_path, expiresInSeconds);
      return {
        doc_type: doc.doc_type,
        file_name: doc.file_name || doc.storage_path.split("/").pop() || "document.pdf",
        url: urlData?.signedUrl || null,
      };
    }));

    return {
      type: "avize_paid",
      registration_number: data.registration_number || "-",
      pf_name: data.pf_name, pf_cui: data.pf_cui || "-", pf_street: data.pf_street, pf_zip: data.pf_zip,
      pf_city: data.pf_city, pf_county: data.pf_county, pf_email: data.pf_email, pf_phone: data.pf_phone,
      wk_user: data.wk_user, wk_type: data.wk_type, wk_street: data.wk_street, wk_zip: data.wk_zip,
      wk_city: data.wk_city, wk_county: data.wk_county,
      written_docs: signedDocs.filter((d) => d.doc_type === "written"),
      drawn_docs: signedDocs.filter((d) => d.doc_type === "drawn"),
      paid_at: data.paid_at,
    };
  }

  if (body.type === "backup" && body.backup_run_id) {
    const { data, error } = await admin
      .from("backup_runs")
      .select("success, file_size_bytes, dump_filename, error_message, host, created_at")
      .eq("id", body.backup_run_id)
      .single();
    if (error || !data) return new Response("backup run row not found", { status: 404 });
    return {
      type: "backup",
      success: data.success,
      file_size_bytes: data.file_size_bytes ?? 0,
      dump_filename: data.dump_filename || "-",
      error_message: data.error_message || "-",
      host: data.host || "-",
      created_at: data.created_at,
    };
  }

  return new Response("unrecognized notification request", { status: 400 });
}

// Staff-authenticated call (admin.html): verify the Authorization
// header really is a logged-in user's session before trusting
// whatever payload they sent — this is the only path "report_needed"
// arrives on, and the only change here is that a bare anon key with
// no real session behind it is no longer enough.
async function loadTrustedPayloadFromStaff(req: Request, authHeader: string): Promise<Record<string, unknown> | Response> {
  const caller = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user } } = await caller.auth.getUser();
  if (!user) return new Response("unauthorized", { status: 401 });
  return await req.json();
}

Deno.serve(async (req) => {
  // Handle the browser's CORS preflight request.
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const sharedSecret = req.headers.get("x-notify-secret");

    let body: Record<string, unknown>;

    if (sharedSecret && sharedSecret === NOTIFY_SHARED_SECRET) {
      const result = await loadTrustedPayloadFromTrigger(req);
      if (result instanceof Response) return result;
      body = result;
    } else if (authHeader.startsWith("Bearer ")) {
      const result = await loadTrustedPayloadFromStaff(req, authHeader);
      if (result instanceof Response) return result;
      body = result;
    } else {
      return new Response(
        JSON.stringify({ error: "unauthorized" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const { type } = body as { type?: string };

    if (type !== "ticket" && type !== "contact" && type !== "report_needed" && type !== "error" && type !== "backup" && type !== "avize_paid") {
      return new Response(
        JSON.stringify({ error: "Invalid type" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const smtpHost = Deno.env.get("SMTP_HOST");
    const smtpPort = Number(Deno.env.get("SMTP_PORT") ?? "465");
    const smtpUser = Deno.env.get("SMTP_USER"); // e.g. sesizari@insta-grup.ro
    const smtpPass = Deno.env.get("SMTP_PASS");

    if (!smtpHost || !smtpUser || !smtpPass) {
      throw new Error("SMTP secrets are not configured on this function.");
    }

    const client = new SMTPClient({
      connection: {
        hostname: smtpHost,
        port: smtpPort,
        tls: true,
        auth: { username: smtpUser, password: smtpPass },
      },
    });

    // avize_paid sends two different emails (customer confirmation +
    // internal notification) in one call, unlike every other type here
    // which sends exactly one -- handled as its own early-return branch
    // rather than reshaping the single to/subject/html flow below for
    // every type just to fit this one case.
    if (type === "avize_paid") {
      const p = body as Record<string, string> & {
        written_docs: { file_name: string; url: string | null }[];
        drawn_docs: { file_name: string; url: string | null }[];
      };
      const addressLine = (street: string, zip: string, city: string, county: string) =>
        `${street}, ${zip} ${city}, jud. ${county}`;
      const docsListHtml = (docs: { file_name: string; url: string | null }[]) =>
        docs.length
          ? `<ul>${docs.map((d) => `<li>${d.url ? `<a href="${d.url}">${escapeHtml(d.file_name)}</a>` : escapeHtml(d.file_name)} (link valabil 7 zile)</li>`).join("")}</ul>`
          : "<p>lipsă</p>";

      const customerHtml = `
        <p>Bună ziua,</p>
        <p>Cererea dvs. a fost înregistrată cu nr: <strong>${p.registration_number}</strong></p>
      `;
      const internalHtml = `
        <h2>Solicitare aviz de amplasament plătită — ${p.registration_number}</h2>
        <h3>Date personale</h3>
        <p><strong>Nume / Firmă:</strong> ${p.pf_name}</p>
        <p><strong>CUI firmă:</strong> ${p.pf_cui}</p>
        <p><strong>Adresă:</strong> ${addressLine(p.pf_street, p.pf_zip, p.pf_city, p.pf_county)}</p>
        <p><strong>Email:</strong> ${p.pf_email}</p>
        <p><strong>Telefon:</strong> ${p.pf_phone}</p>
        <h3>Date despre lucrări</h3>
        <p><strong>Utilizator:</strong> ${p.wk_user}</p>
        <p><strong>Tipul lucrărilor:</strong> ${p.wk_type}</p>
        <p><strong>Adresă lucrare:</strong> ${addressLine(p.wk_street, p.wk_zip, p.wk_city, p.wk_county)}</p>
        <h3>Documente</h3>
        <p><strong>Parte scrisă:</strong></p>
        ${docsListHtml(p.written_docs || [])}
        <p><strong>Parte desenată:</strong></p>
        ${docsListHtml(p.drawn_docs || [])}
        <h3>Plată</h3>
        <p>Plată confirmată la ${p.paid_at}.</p>
      `;

      // Sent as avize@insta-grup.ro specifically -- unlike every other
      // notification type here, which sends as whatever mailbox
      // SMTP_USER authenticates with (e.g. sesizari@insta-grup.ro).
      // The mail server still authenticates the connection with
      // smtpUser/smtpPass; only the From header on these two messages
      // differs.
      const avizeFrom = "avize@insta-grup.ro";
      await client.send({ from: avizeFrom, to: p.pf_email, subject: `Avize de amplasament Nr: ${p.registration_number}`, html: customerHtml });
      await client.send({ from: avizeFrom, to: "avize@insta-grup.ro", subject: `Aviz de amplasament plătit — ${p.registration_number}`, html: internalHtml });
      await client.close();

      return new Response(
        JSON.stringify({ success: true }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    let to: string, subject: string, html: string;

    if (type === "ticket") {
      const { ticket_number, ticket_type, name, phone, email, address, description } = body as Record<string, string>;
      to = "sesizari@insta-grup.ro";
      subject = `Sesizare nouă — ${ticket_number}`;
      html = `
        <h2>Sesizare nouă: ${ticket_number}</h2>
        <p><strong>Tip:</strong> ${ticket_type}</p>
        <p><strong>Nume:</strong> ${name}</p>
        <p><strong>Telefon:</strong> ${phone}</p>
        <p><strong>Email:</strong> ${email || "-"}</p>
        <p><strong>Adresă:</strong> ${address}</p>
        <p><strong>Descriere:</strong> ${description || "-"}</p>
      `;
    } else if (type === "contact") {
      const { from_name, from_email, message } = body as Record<string, string>;
      to = "office@insta-grup.ro";
      subject = `Solicitare de contact — ${from_name}`;
      html = `
        <h2>Solicitare nouă de pe site</h2>
        <p><strong>Nume:</strong> ${from_name}</p>
        <p><strong>Email:</strong> ${from_email}</p>
        <p><strong>Mesaj:</strong></p>
        <p>${message}</p>
      `;
    } else if (type === "error") {
      // A new, distinct client-side JS error was just logged (see
      // logAppError() in system-status.js and the notify_new_error_log
      // DB trigger) — same hardcoded-recipient pattern as the other
      // three cases, so this can't be used to email arbitrary content
      // to an arbitrary address even though the trigger path is the
      // only one that ever sends "error".
      const { message, stack, tab, user_email, created_at } = body as Record<string, string>;
      to = "vlasbogdan@insta-grup.ro";
      subject = `Eroare nouă — ${tab}`;
      html = `
        <h2>Eroare nouă în admin-3.html</h2>
        <p><strong>Pagină:</strong> ${tab}</p>
        <p><strong>Mesaj:</strong> ${message}</p>
        <p><strong>Utilizator:</strong> ${user_email}</p>
        <p><strong>Data/ora:</strong> ${created_at}</p>
        <p><strong>Stack:</strong></p>
        <pre style="white-space:pre-wrap;font-size:12px;">${stack}</pre>
        <p>Detalii complete și istoricul erorilor: Stare sistem → Auto-îmbunătățire.</p>
      `;
    } else if (type === "backup") {
      // The daily local pg_dump backup (run outside this platform, on
      // Bogdan's own machine — see report_backup_status() and
      // notify_backup_failure()) reported a failed run: an empty/missing
      // dump file, or pg_dump itself erroring out (e.g. a bad password).
      const { file_size_bytes, dump_filename, error_message, host, created_at } = body as Record<string, string | number>;
      const sizeKb = Math.round(Number(file_size_bytes || 0) / 1024);
      to = "vlasbogdan@insta-grup.ro";
      subject = `Backup local eșuat — ${dump_filename}`;
      html = `
        <h2>Backup local eșuat: ${dump_filename}</h2>
        <p><strong>Dimensiune fișier:</strong> ${sizeKb} KB${sizeKb === 0 ? ' (gol)' : ''}</p>
        <p><strong>Mașină:</strong> ${host}</p>
        <p><strong>Data/ora:</strong> ${created_at}</p>
        <p><strong>Detalii:</strong> ${error_message}</p>
        <p>Backup-ul de azi de pe calculatorul local nu a reușit — vezi backup.log pe mașina respectivă pentru traseul complet, sau Stare sistem → Backup local pentru istoricul rulărilor.</p>
      `;
    } else {
      // type === "report_needed" — a ticket was just closed (status
      // set to Terminat) without its "Ce s-a făcut" field filled in.
      // Recipient is hardcoded here, same pattern as the other cases
      // above, rather than trusting a client-supplied "to" field —
      // admin.html does send one, but it's deliberately ignored, since
      // the whole point of hardcoding recipients in this function is
      // that the caller can't be trusted to decide who receives what.
      const { ticket_number, address, closed_by, closed_on } = body as Record<string, string>;
      to = "vlasbogdan@insta-grup.ro";
      subject = `Raport de completat — ${ticket_number}`;
      html = `
        <h2>Tichet închis, raport de completat: ${ticket_number}</h2>
        <p><strong>Adresă:</strong> ${address}</p>
        <p><strong>Închis de:</strong> ${closed_by || "-"}</p>
        <p><strong>Data închiderii:</strong> ${closed_on || "-"}</p>
        <p>Acest tichet a fost marcat ca soluționat, dar câmpul "Ce s-a făcut" nu a fost completat încă.</p>
      `;
    }

    await client.send({
      from: smtpUser,
      to,
      subject,
      html,
    });
    await client.close();

    return new Response(
      JSON.stringify({ success: true }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error(err);
    return new Response(
      JSON.stringify({ error: String(err) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
