-- Allow multiple files per document type (Parte scrisa / Parte desenata)
-- instead of exactly one each -- avize_requests.doc_written_path/
-- doc_drawn_path assumed a single file per type, which doesn't fit a
-- submission split across several scanned PDFs. Replaced by a child
-- table, one row per uploaded file.
alter table public.avize_requests drop column if exists doc_written_path;
alter table public.avize_requests drop column if exists doc_drawn_path;

create table public.avize_request_documents (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.avize_requests(id) on delete cascade,
  doc_type text not null check (doc_type in ('written', 'drawn')),
  storage_path text not null,
  file_name text,
  created_at timestamptz not null default now()
);

create index avize_request_documents_request_id_idx on public.avize_request_documents (request_id);

alter table public.avize_request_documents enable row level security;

-- Same read gate as avize_requests itself -- no anon policy at all;
-- avize-upload (service role) is the only writer.
create policy "Staff with proiecte permission can read avize_request_documents"
  on public.avize_request_documents for select
  to authenticated
  using (is_staff() and staff_permission('proiecte') = 'write');
