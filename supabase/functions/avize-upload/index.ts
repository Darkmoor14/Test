// Supabase Edge Function: avize-upload
// ---------------------------------------------------------------
// Accepts one PDF file at a time for one of the two document types
// (Parte scrisă / Parte desenată) of a public "Avize de amplasament"
// request and stores it in the private avize-documents bucket -- via
// the service role, so this is the ONLY way a document ever lands in
// that bucket (there is no anon/public storage policy on it at all;
// see the migration). Each doc_type can have any number of files --
// the client calls this once per file (see solicitare.html, which
// lets the submitter pick several files per slot) -- so every upload
// gets its own row in avize_request_documents rather than overwriting
// a single fixed path.
//
// Anonymous visitors call this directly (no session), so everything
// here is re-validated server-side rather than trusted from the
// client: the request_id has to be a real, not-yet-paid avize_requests
// row, the upload has to actually be a PDF, and it can't exceed a
// sane size limit. This mirrors the rest of the app's "never trust
// anon input, re-check server-side" pattern (create_ticket's own
// captcha+rate-limit, bright-processor's trigger-path re-fetching
// trusted rows instead of trusting the caller's payload).
//
// Two ways in, mutually exclusive:
//  - request_id: the original submission flow (solicitare.html) --
//    the id is only ever known by the person who just submitted it,
//    but it's still the row's own primary key, so uploads are blocked
//    once the request reaches 'paid' (see below).
//  - token: staff asking an already-paid customer for better/more
//    documents (admin-3's "Solicită documente" button ->
//    request_additional_avize_documents(), 20261204100000) -- a
//    separate, unguessable secret from the request's own id, resolved
//    here via docs_request_token. This path is explicitly allowed
//    for 'paid' requests, since that's the only time it's ever used.
//
// DEPLOY:
//   supabase functions deploy avize-upload
// ---------------------------------------------------------------

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const MAX_BYTES = 15 * 1024 * 1024; // 15MB -- generous for a scanned/exported PDF, small enough to stay well under typical mailbox attachment limits later if ever needed.
const DOC_TYPES = new Set(["written", "drawn"]); // written = Parte scrisă, drawn = Parte desenată

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const form = await req.formData();
    const requestId = form.get("request_id");
    const token = form.get("token");
    const docType = form.get("doc_type");
    const file = form.get("file");

    if (typeof docType !== "string" || !DOC_TYPES.has(docType)) return json({ error: "doc_type invalid." }, 400);
    if (!(file instanceof File)) return json({ error: "Lipsește fișierul." }, 400);
    if (file.size === 0) return json({ error: "Fișierul este gol." }, 400);
    if (file.size > MAX_BYTES) return json({ error: "Fișierul depășește dimensiunea maximă admisă (15MB)." }, 400);
    if (file.type && file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      return json({ error: "Doar fișiere PDF sunt acceptate." }, 400);
    }

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

    let reqRow: { id: string; status: string } | null = null;
    let uploadedVia: "initial" | "supplementary" = "initial";
    if (typeof token === "string" && token) {
      const { data, error } = await admin
        .from("avize_requests")
        .select("id, status")
        .eq("docs_request_token", token)
        .single();
      if (error || !data) return json({ error: "Link invalid sau expirat." }, 404);
      reqRow = data;
      uploadedVia = "supplementary";
      // Token path exists specifically for already-'paid' requests --
      // no status check here, unlike the request_id path below.
    } else if (typeof requestId === "string" && requestId) {
      const { data, error } = await admin
        .from("avize_requests")
        .select("id, status")
        .eq("id", requestId)
        .single();
      if (error || !data) return json({ error: "Solicitarea nu a fost găsită." }, 404);
      // Documents are only ever accepted before payment is confirmed on
      // this path -- once 'paid', the original submission (and whatever
      // it was evaluated on) is final. The token path above is the only
      // way to add documents after that point.
      if (data.status === "paid") return json({ error: "Această solicitare a fost deja plătită; documentele nu mai pot fi modificate." }, 409);
      reqRow = data;
    } else {
      return json({ error: "Lipsește request_id sau token." }, 400);
    }

    // Unique path per file (not just per doc_type) -- several files can
    // now share the same doc_type, and original filenames aren't
    // guaranteed unique or storage-safe on their own.
    const safeFileName = file.name.replace(/[^A-Za-z0-9._-]/g, "_").slice(-120) || "document.pdf";
    const path = `${reqRow.id}/${docType}/${crypto.randomUUID()}-${safeFileName}`;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { error: uploadError } = await admin.storage
      .from("avize-documents")
      .upload(path, bytes, { contentType: "application/pdf" });
    if (uploadError) {
      console.error(uploadError);
      return json({ error: "Încărcarea fișierului a eșuat. Încercați din nou." }, 500);
    }

    const { error: insertError } = await admin.from("avize_request_documents").insert({
      request_id: reqRow.id,
      doc_type: docType,
      storage_path: path,
      file_name: file.name,
      uploaded_via: uploadedVia,
    });
    if (insertError) {
      console.error(insertError);
      return json({ error: "Fișierul a fost încărcat, dar salvarea lui a eșuat. Contactați-ne." }, 500);
    }

    // Both document types now have at least one file -> ready for
    // payment. A request that's already past 'pending_documents' (e.g.
    // adding one more file to a type that already qualified) keeps
    // whatever status it already has (still 'pending_payment').
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (reqRow.status === "pending_documents") {
      const { data: docRows, error: docsError } = await admin
        .from("avize_request_documents")
        .select("doc_type")
        .eq("request_id", reqRow.id);
      if (docsError) {
        console.error(docsError);
        return json({ error: "Fișierul a fost încărcat, dar verificarea stării solicitării a eșuat. Contactați-ne." }, 500);
      }
      const docTypesPresent = new Set((docRows || []).map((d) => d.doc_type));
      if (docTypesPresent.has("written") && docTypesPresent.has("drawn")) update.status = "pending_payment";
    }

    const { error: updateError } = await admin.from("avize_requests").update(update).eq("id", reqRow.id);
    if (updateError) {
      console.error(updateError);
      return json({ error: "Fișierul a fost încărcat, dar salvarea stării solicitării a eșuat. Contactați-ne." }, 500);
    }

    return json({ success: true, status: update.status ?? reqRow.status });
  } catch (err) {
    console.error(err);
    return json({ error: String(err) }, 500);
  }
});
