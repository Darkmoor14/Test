// Supabase Edge Function: avize-notify
// ---------------------------------------------------------------
// Sends the two Avize de amplasament notification emails -- the
// customer's confirmation and the internal copy -- through
// avize@insta-grup.ro's own mailbox. Kept deliberately separate from
// bright-processor (which handles every other notification type
// through a different shared mailbox), per explicit request, so the
// two never get mixed up and so this one actually authenticates as
// the real mailbox it sends from and receives its internal copy on.
//
// Only one caller: the database, via mark_avize_request_paid() and
// (temporarily, for testing) test_complete_avize_payment() -- both call
// this over net.http_post with the same shared secret bright-processor's
// own DB triggers use (`x-notify-secret`, vault's notify_shared_secret).
// There's no staff-authenticated browser path here, unlike
// bright-processor's "report_needed" case -- nothing calls this
// directly from the browser, so that whole auth branch doesn't apply.
//
// SMTP credentials: host/port/username are avize@insta-grup.ro's own,
// public-facing mail settings (not sensitive on their own), hardcoded
// below; only the mailbox password is kept as a Supabase secret
// (AVIZE_SMTP_PASS).
//
// DEPLOY:
//   supabase functions deploy avize-notify
// ---------------------------------------------------------------

import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-notify-secret",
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
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const NOTIFY_SHARED_SECRET = Deno.env.get("NOTIFY_SHARED_SECRET")!;

const AVIZE_SMTP_HOST = "mail.insta-grup.ro";
const AVIZE_SMTP_PORT = 465;
const AVIZE_SMTP_USER = "avize@insta-grup.ro";

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const sharedSecret = req.headers.get("x-notify-secret");
    if (!sharedSecret || sharedSecret !== NOTIFY_SHARED_SECRET) {
      return json({ error: "unauthorized" }, 401);
    }

    const body = await req.json();
    if (body.type !== "avize_paid" || !body.avize_request_id) {
      return json({ error: "Invalid request" }, 400);
    }

    // Re-fetch the real row server-side rather than trusting anything
    // else in the request -- same "never trust the caller's payload"
    // pattern as bright-processor's own trigger path.
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

    const { data, error } = await admin
      .from("avize_requests")
      .select(
        "registration_number, pf_name, pf_cui, pf_street, pf_zip, pf_city, pf_county, pf_email, pf_phone, " +
        "wk_user, wk_type, wk_street, wk_zip, wk_city, wk_county, paid_at",
      )
      .eq("id", body.avize_request_id)
      .single();
    if (error || !data) return json({ error: "avize request not found" }, 404);

    // A doc_type can hold any number of files (see avize-upload and its
    // own migration) -- fetch every row for this request.
    const { data: docRows, error: docsError } = await admin
      .from("avize_request_documents")
      .select("doc_type, storage_path, file_name")
      .eq("request_id", body.avize_request_id)
      .order("created_at", { ascending: true });
    if (docsError) return json({ error: "avize documents lookup failed" }, 500);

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
    const writtenDocs = signedDocs.filter((d) => d.doc_type === "written");
    const drawnDocs = signedDocs.filter((d) => d.doc_type === "drawn");

    const avizeSmtpPass = Deno.env.get("AVIZE_SMTP_PASS");
    if (!avizeSmtpPass) {
      throw new Error("AVIZE_SMTP_PASS is not configured on this function.");
    }

    const client = new SMTPClient({
      connection: {
        hostname: AVIZE_SMTP_HOST,
        port: AVIZE_SMTP_PORT,
        tls: true,
        auth: { username: AVIZE_SMTP_USER, password: avizeSmtpPass },
      },
    });

    // zip (Cod poștal) is optional -- without this, a missing one
    // rendered as the literal string "null" in the email.
    const addressLine = (street: string, zip: string | null, city: string, county: string) =>
      `${street}, ${zip ? zip + " " : ""}${city}, jud. ${county}`;
    const docsListHtml = (docs: { file_name: string; url: string | null }[]) =>
      docs.length
        ? `<ul>${docs.map((d) => `<li>${d.url ? `<a href="${d.url}">${escapeHtml(d.file_name)}</a>` : escapeHtml(d.file_name)} (link valabil 7 zile)</li>`).join("")}</ul>`
        : "<p>lipsă</p>";

    const customerHtml = `
      <p>Bună ziua,</p>
      <p>Cererea dvs. a fost înregistrată cu nr: <strong>${data.registration_number || "-"}</strong></p>
    `;
    const internalHtml = `
      <h2>Solicitare aviz de amplasament plătită — ${data.registration_number || "-"}</h2>
      <h3>Date personale</h3>
      <p><strong>Nume / Firmă:</strong> ${data.pf_name}</p>
      <p><strong>CUI firmă:</strong> ${data.pf_cui || "-"}</p>
      <p><strong>Adresă:</strong> ${addressLine(data.pf_street, data.pf_zip, data.pf_city, data.pf_county)}</p>
      <p><strong>Email:</strong> ${data.pf_email}</p>
      <p><strong>Telefon:</strong> ${data.pf_phone}</p>
      <h3>Date despre lucrări</h3>
      <p><strong>Utilizator:</strong> ${data.wk_user}</p>
      <p><strong>Tipul lucrărilor:</strong> ${data.wk_type}</p>
      <p><strong>Adresă lucrare:</strong> ${addressLine(data.wk_street, data.wk_zip, data.wk_city, data.wk_county)}</p>
      <h3>Documente</h3>
      <p><strong>Parte scrisă:</strong></p>
      ${docsListHtml(writtenDocs)}
      <p><strong>Parte desenată:</strong></p>
      ${docsListHtml(drawnDocs)}
      <h3>Plată</h3>
      <p>Plată confirmată la ${data.paid_at}.</p>
    `;

    await client.send({
      from: AVIZE_SMTP_USER,
      to: data.pf_email,
      subject: `Avize de amplasament Nr: ${data.registration_number || "-"}`,
      html: customerHtml,
    });
    await client.send({
      from: AVIZE_SMTP_USER,
      to: "avize@insta-grup.ro",
      subject: `Aviz de amplasament plătit — ${data.registration_number || "-"}`,
      html: internalHtml,
    });
    await client.close();

    return json({ success: true });
  } catch (err) {
    console.error(err);
    return json({ error: String(err) }, 500);
  }
});
