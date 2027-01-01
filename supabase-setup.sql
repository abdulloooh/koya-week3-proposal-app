-- supabase-setup.sql
-- Complete database setup for the proposal app. Run it ONCE in the Supabase SQL Editor.
-- It creates five tables, the rules that protect them, and the functions the server calls.
--
-- WHAT IS ROW LEVEL SECURITY (RLS)?
-- RLS makes Postgres check access rules for every single row before showing or changing it.
-- We turn RLS on and create NO policies (rules). With no rule saying "yes", the roles a
-- browser could use ("anon" and "authenticated") cannot read or write anything at all.
-- Our Next.js server signs in with a secret key that uses the "service_role" role.
-- That role BYPASSES RLS, so RLS does not protect us from mistakes in our own server code.
-- This means the server itself must enforce approval and privacy, and the secret key
-- must never reach the browser. The functions and trigger below add a second safety net.
--
-- HOW THE FUNCTIONS REPLY
-- They return JSON: {"ok": true, ...} or {"ok": false, "code": "...", "message": "..."}.
-- A refused action returns ok=false instead of raising an error, because raising an error
-- would undo the whole transaction, including the "blocked" event we want to keep.

-- Everything runs in one transaction: if any line fails, nothing is created.
begin;

-- ============================================================================
-- TABLES
-- ============================================================================

-- proposals: one row per proposal, holding its latest content and current status.
create table public.proposals (
  -- Unique ID. The server may supply it, so retrying a request cannot create a duplicate.
  id uuid primary key default gen_random_uuid(),
  -- All 11 intake answers as JSON, exactly as the salesperson entered them.
  intake jsonb not null check (jsonb_typeof(intake) = 'object'),
  -- Optional pasted discovery notes. Internal only; never shown to the client.
  supporting_material text not null default '',
  -- Current text of the six proposal sections, keyed by section name.
  sections jsonb not null check (jsonb_typeof(sections) = 'object'),
  -- Open questions: a list of {section, field, kind, question}. Empty means nothing is missing.
  gaps jsonb not null default '[]'::jsonb check (jsonb_typeof(gaps) = 'array'),
  -- Where the proposal is in the approval flow.
  status text not null default 'draft'
    check (status in ('draft', 'pending_approval', 'approved', 'rejected', 'sent')),
  -- Goes up by 1 on every content change. Approvals are tied to it, so an approval
  -- only ever counts for the exact text the approver read.
  revision integer not null default 1 check (revision > 0),
  -- Random secret in the client's link. Empty until an approved send starts.
  public_token text unique check (public_token is null or length(public_token) >= 32),
  -- When the email provider accepted the client email.
  sent_at timestamptz,
  -- Sending lock: the delivery attempt currently in progress. Stops double sends.
  sending_delivery_id uuid,
  -- When that attempt started. A lock older than 2 minutes counts as abandoned.
  sending_started_at timestamptz,
  -- Latest unresolved failure per action, e.g. {"section:pricing": {...}}, so an error
  -- banner survives a page refresh. An entry is removed when that action succeeds.
  failures jsonb not null default '{}'::jsonb check (jsonb_typeof(failures) = 'object'),
  -- When the proposal was created (UTC; the app displays WAT).
  created_at timestamptz not null default now(),
  -- When content or status last changed. Failed attempts do not move it.
  updated_at timestamptz not null default now()
);

-- section_versions: append-only history of every successful section change.
create table public.section_versions (
  -- Unique ID of this history entry.
  id uuid primary key default gen_random_uuid(),
  -- The proposal this version belongs to.
  proposal_id uuid not null references public.proposals (id),
  -- Which of the six sections changed.
  section_key text not null check (section_key in
    ('introduction', 'proposed_solution', 'deliverables', 'timeline', 'pricing', 'next_steps')),
  -- 1, 2, 3... counted separately for each section.
  version integer not null check (version > 0),
  -- The full section text saved at that time.
  content text not null check (length(trim(content)) > 0),
  -- How it was produced: first generation, manual edit, or Claude regeneration.
  change_type text not null check (change_type in ('generated', 'edited', 'regenerated')),
  -- The salesperson's instruction to Claude, if any (regenerations only).
  instruction text,
  -- When this version was saved.
  created_at timestamptz not null default now(),
  -- The same version number cannot be used twice for one section.
  unique (proposal_id, section_key, version)
);

-- approvals: append-only record of every approval step and who decided it.
create table public.approvals (
  -- Unique ID of this decision.
  id uuid primary key default gen_random_uuid(),
  -- Counts up with every row. Two rows can share a timestamp, but never a sequence number,
  -- so "the latest decision" always has exactly one answer.
  seq bigint generated always as identity,
  -- The proposal the decision is about.
  proposal_id uuid not null references public.proposals (id),
  -- The exact content revision the decision applies to.
  revision integer not null,
  -- What happened. The latest row for a proposal is the one that counts.
  decision text not null check (decision in
    ('submitted', 'withdrawn', 'approved', 'rejected', 'revised', 'reopened')),
  -- The approver's name. Required for approve and reject; empty for salesperson steps.
  reviewer_name text,
  -- The approver's note. Required for reject. Internal only.
  note text,
  -- When the decision was made. clock_timestamp gives the real time of the insert.
  created_at timestamptz not null default clock_timestamp()
);

-- deliveries: one row per attempt to email a proposal to the client.
create table public.deliveries (
  -- Unique ID of this attempt.
  id uuid primary key default gen_random_uuid(),
  -- The proposal being sent.
  proposal_id uuid not null references public.proposals (id),
  -- The approved revision being sent.
  revision integer not null,
  -- The client email from the intake form (who it is meant for).
  intended_recipient text not null,
  -- Where the demo really sends it (the Resend account owner's inbox).
  actual_recipient text not null,
  -- sending = in progress; accepted = provider took it; failed = provider refused it;
  -- unknown = we lost contact, so it may or may not have been sent.
  status text not null default 'sending'
    check (status in ('sending', 'accepted', 'failed', 'unknown')),
  -- The key given to Resend. Repeating the same key within 24 hours cannot send twice.
  idempotency_key text not null,
  -- Resend's ID for the accepted email, useful when tracing a delivery.
  provider_message_id text,
  -- A short, safe reason when the attempt failed.
  error_message text,
  -- When the attempt started.
  created_at timestamptz not null default clock_timestamp()
);

-- events: append-only activity log of everything that happens, including failures.
create table public.events (
  -- Unique ID of this event.
  id uuid primary key default gen_random_uuid(),
  -- Counts up with every row. Two rows can share a timestamp, but never a sequence number,
  -- so "the latest event" always has exactly one answer.
  seq bigint generated always as identity,
  -- The related proposal. Empty when creating the proposal itself failed.
  proposal_id uuid references public.proposals (id),
  -- Which step ran, e.g. generate, edit_section, approve, send_email.
  step text not null,
  -- success = it worked; failure = it broke; blocked = a rule refused it.
  status text not null check (status in ('success', 'failure', 'blocked')),
  -- Plain-language summary. Never contains client notes, emails or secrets.
  message text not null,
  -- Short technical reason for a failure or refusal, used for debugging.
  error_message text,
  -- When it happened. clock_timestamp gives the real time of the insert.
  created_at timestamptz not null default clock_timestamp()
);

-- Indexes: keep the common lookups fast (home list, history panels, activity page).
create index proposals_updated_at_idx on public.proposals (updated_at desc);
create index approvals_proposal_idx on public.approvals (proposal_id, seq desc);
create index deliveries_proposal_idx on public.deliveries (proposal_id, created_at desc);
create index events_proposal_idx on public.events (proposal_id, seq desc);
create index events_step_idx on public.events (step, created_at desc);

-- ============================================================================
-- DESCRIPTIONS SHOWN IN THE SUPABASE DASHBOARD
-- ============================================================================
comment on table public.proposals is 'One row per proposal: latest content and current status.';
comment on column public.proposals.id is 'Unique proposal ID; may be supplied by the server so retries do not duplicate.';
comment on column public.proposals.intake is 'All intake form answers as JSON.';
comment on column public.proposals.supporting_material is 'Optional discovery notes. Internal only.';
comment on column public.proposals.sections is 'Current text of the six sections, keyed by section name.';
comment on column public.proposals.gaps is 'Open questions that must be resolved before approval.';
comment on column public.proposals.status is 'draft, pending_approval, approved, rejected or sent.';
comment on column public.proposals.revision is 'Increases on every content change; approvals are tied to it.';
comment on column public.proposals.public_token is 'Random secret used in the client link; empty until sending starts.';
comment on column public.proposals.sent_at is 'When the email provider accepted the client email.';
comment on column public.proposals.sending_delivery_id is 'Delivery attempt currently holding the sending lock.';
comment on column public.proposals.sending_started_at is 'When the current sending attempt started.';
comment on column public.proposals.failures is 'Latest unresolved failure per action, so banners survive refresh.';
comment on column public.proposals.created_at is 'When the proposal was created (UTC).';
comment on column public.proposals.updated_at is 'When content or status last changed (UTC).';

comment on table public.section_versions is 'Append-only history of successful section changes.';
comment on column public.section_versions.id is 'Unique version entry ID.';
comment on column public.section_versions.proposal_id is 'Proposal this version belongs to.';
comment on column public.section_versions.section_key is 'Which of the six sections changed.';
comment on column public.section_versions.version is 'Version number within that section.';
comment on column public.section_versions.content is 'Full section text at that version.';
comment on column public.section_versions.change_type is 'generated, edited or regenerated.';
comment on column public.section_versions.instruction is 'Instruction given to Claude, if any.';
comment on column public.section_versions.created_at is 'When the version was saved (UTC).';

comment on table public.approvals is 'Append-only record of approval steps and decisions.';
comment on column public.approvals.id is 'Unique decision ID.';
comment on column public.approvals.seq is 'Strict order of decisions, even when timestamps match.';
comment on column public.approvals.proposal_id is 'Proposal the decision is about.';
comment on column public.approvals.revision is 'Exact content revision the decision applies to.';
comment on column public.approvals.decision is 'submitted, withdrawn, approved, rejected, revised or reopened.';
comment on column public.approvals.reviewer_name is 'Name of the approver, for approve and reject.';
comment on column public.approvals.note is 'Approver note; required for rejection. Internal only.';
comment on column public.approvals.created_at is 'When the decision was made (UTC).';

comment on table public.deliveries is 'One row per attempt to email a proposal.';
comment on column public.deliveries.id is 'Unique delivery attempt ID.';
comment on column public.deliveries.proposal_id is 'Proposal being sent.';
comment on column public.deliveries.revision is 'Approved revision being sent.';
comment on column public.deliveries.intended_recipient is 'Client email from the intake form.';
comment on column public.deliveries.actual_recipient is 'Demo inbox that really receives the email.';
comment on column public.deliveries.status is 'sending, accepted, failed or unknown.';
comment on column public.deliveries.idempotency_key is 'Key that stops Resend sending the same email twice.';
comment on column public.deliveries.provider_message_id is 'Resend ID of the accepted email.';
comment on column public.deliveries.error_message is 'Short, safe failure reason.';
comment on column public.deliveries.created_at is 'When the attempt started (UTC).';

comment on table public.events is 'Append-only activity log, including failures and blocked actions.';
comment on column public.events.id is 'Unique event ID.';
comment on column public.events.seq is 'Strict order of events, even when timestamps match.';
comment on column public.events.proposal_id is 'Related proposal; empty if creation failed.';
comment on column public.events.step is 'Which step ran.';
comment on column public.events.status is 'success, failure or blocked.';
comment on column public.events.message is 'Plain summary without client notes, emails or secrets.';
comment on column public.events.error_message is 'Short technical reason for a failure or refusal.';
comment on column public.events.created_at is 'When the event happened (UTC).';

-- ============================================================================
-- TABLE ACCESS
-- ============================================================================

-- Turn on row checks. With no policies, browser-facing roles get nothing.
alter table public.proposals enable row level security;
-- Same protection for the version history.
alter table public.section_versions enable row level security;
-- Same protection for approval records, which contain internal notes.
alter table public.approvals enable row level security;
-- Same protection for delivery records, which contain email addresses.
alter table public.deliveries enable row level security;
-- Same protection for the activity log.
alter table public.events enable row level security;

-- Remove Supabase's default table permissions from everyone, including our own server role,
-- so that the only permissions left are the ones listed right below.
revoke all on table public.proposals, public.section_versions, public.approvals,
  public.deliveries, public.events from public, anon, authenticated, service_role;

-- Let the server role see objects in the "public" schema.
grant usage on schema public to service_role;
-- The server can read, create and update proposals, but not delete them.
grant select, insert, update on table public.proposals to service_role;
-- History can be read and added to, never changed or deleted.
grant select, insert on table public.section_versions to service_role;
-- Decisions can be read and added to, never rewritten.
grant select, insert on table public.approvals to service_role;
-- Deliveries also need UPDATE, because an attempt starts as "sending" and is then resolved.
grant select, insert, update on table public.deliveries to service_role;
-- The activity log can be read and added to, never changed or deleted.
grant select, insert on table public.events to service_role;

-- ============================================================================
-- SAFETY NET: rules on every proposal update, whichever code makes it
-- ============================================================================

-- guard_proposal_update: refuses content changes outside "draft" and any status jump that
-- is not in the allowed list. The functions below already check this; the trigger makes
-- sure a future bug in the server code still cannot change approved text.
create function public.guard_proposal_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Content is locked as soon as a proposal leaves draft.
  if old.status <> 'draft' and (
       new.sections is distinct from old.sections
    or new.gaps is distinct from old.gaps
    or new.intake is distinct from old.intake
    or new.supporting_material is distinct from old.supporting_material
    or new.revision is distinct from old.revision) then
    raise exception 'Proposal content is locked while its status is %', old.status;
  end if;

  -- Only these status changes are possible.
  if new.status is distinct from old.status and (old.status, new.status) not in (
      ('draft', 'pending_approval'),
      ('pending_approval', 'approved'),
      ('pending_approval', 'rejected'),
      ('pending_approval', 'draft'),
      ('rejected', 'draft'),
      ('approved', 'draft'),
      ('approved', 'sent')) then
    raise exception 'Status cannot change from % to %', old.status, new.status;
  end if;

  -- A client link may only exist while a proposal is approved or sent.
  if new.public_token is not null and new.status not in ('approved', 'sent') then
    raise exception 'A client link is only allowed for approved or sent proposals';
  end if;
  return new;
end;
$$;

-- Run the guard before every update of a proposal.
create trigger guard_proposal_update before update on public.proposals
  for each row execute function public.guard_proposal_update();

-- ============================================================================
-- FUNCTIONS THE SERVER CALLS
-- Each function is one transaction: all of its changes are saved, or none are.
-- "for update" locks the proposal row, so two clicks at the same moment take turns.
-- ============================================================================

-- refuse_action: small helper that logs a "blocked" event and builds the refusal reply.
create function public.refuse_action(
  p_proposal_id uuid, p_step text, p_code text, p_message text
) returns jsonb
language plpgsql set search_path = '' as $$
begin
  insert into public.events (proposal_id, step, status, message, error_message)
  values (
    -- Use the ID only if the proposal exists; otherwise the event could not be saved.
    (select id from public.proposals where id = p_proposal_id),
    p_step, 'blocked', p_message, p_code);
  return jsonb_build_object('ok', false, 'code', p_code, 'message', p_message);
end;
$$;

-- reserve_claude_call: counts recent Claude calls and records a new one if under the limit.
-- Counting and recording happen under one lock, so parallel requests cannot slip past it.
create function public.reserve_claude_call(
  p_proposal_id uuid, p_purpose text, p_hourly_limit integer
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_used integer;
begin
  -- One app-wide lock: only one request can count at a time.
  perform pg_advisory_xact_lock(hashtext('claude_call_limit'));
  select count(*) into v_used from public.events
   where step = 'claude_call' and status = 'success'
     and created_at > now() - interval '1 hour';
  if v_used >= p_hourly_limit then
    return public.refuse_action(p_proposal_id, 'claude_call', 'rate_limited',
      'The hourly limit for Claude requests has been reached. Please try again later.');
  end if;
  insert into public.events (proposal_id, step, status, message)
  values (p_proposal_id, 'claude_call', 'success', 'Claude request started: ' || p_purpose);
  return jsonb_build_object('ok', true, 'used', v_used + 1);
end;
$$;

-- create_proposal: saves a fully generated proposal, version 1 of all six sections and the
-- success event together. Called only after Claude's whole reply has passed validation.
create function public.create_proposal(
  p_id uuid, p_intake jsonb, p_supporting_material text, p_sections jsonb, p_gaps jsonb
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_keys constant text[] := array['introduction', 'proposed_solution', 'deliverables',
                                  'timeline', 'pricing', 'next_steps'];
  v_key text;
  v_id uuid;
begin
  -- Refuse incomplete content: every section must contain text.
  foreach v_key in array v_keys loop
    if coalesce(trim(p_sections ->> v_key), '') = '' then
      return public.refuse_action(null, 'generate', 'missing_section',
        'The proposal was not saved because a section was empty: ' || v_key);
    end if;
  end loop;

  -- If this ID was already saved (a retried request), keep the first copy.
  insert into public.proposals (id, intake, supporting_material, sections, gaps)
  values (p_id, p_intake, coalesce(p_supporting_material, ''), p_sections, p_gaps)
  on conflict (id) do nothing
  returning id into v_id;
  if v_id is null then
    return jsonb_build_object('ok', true, 'id', p_id, 'already_saved', true);
  end if;

  insert into public.section_versions (proposal_id, section_key, version, content, change_type)
  select v_id, k, 1, p_sections ->> k, 'generated' from unnest(v_keys) as k;

  insert into public.events (proposal_id, step, status, message)
  values (v_id, 'generate', 'success', 'Proposal generated and saved as a draft');
  return jsonb_build_object('ok', true, 'id', v_id, 'already_saved', false);
end;
$$;

-- save_section: saves one edited or regenerated section. It adds a history version, replaces
-- only that section's gaps, raises the revision and logs the event. Other sections stay as is.
create function public.save_section(
  p_proposal_id uuid, p_expected_revision integer, p_section_key text, p_content text,
  p_change_type text, p_instruction text, p_section_gaps jsonb
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_row public.proposals;
  v_step text := case when p_change_type = 'regenerated' then 'regenerate_section' else 'edit_section' end;
  v_version integer;
  v_gaps jsonb;
begin
  select * into v_row from public.proposals where id = p_proposal_id for update;
  if not found then
    return public.refuse_action(p_proposal_id, v_step, 'not_found', 'This proposal was not found.');
  end if;
  if v_row.status <> 'draft' then
    return public.refuse_action(p_proposal_id, v_step, 'locked',
      'This proposal is locked. Only drafts can be changed.');
  end if;
  -- Stale tab check: the page must have been showing the latest revision.
  if v_row.revision is distinct from p_expected_revision then
    return public.refuse_action(p_proposal_id, v_step, 'stale',
      'This proposal changed since you opened it. Refresh the page and try again.');
  end if;
  if p_change_type not in ('edited', 'regenerated') or not (v_row.sections ? p_section_key) then
    return public.refuse_action(p_proposal_id, v_step, 'invalid', 'That section change is not valid.');
  end if;
  if coalesce(trim(p_content), '') = '' then
    return public.refuse_action(p_proposal_id, v_step, 'empty', 'A section cannot be empty.');
  end if;

  select coalesce(max(version), 0) + 1 into v_version from public.section_versions
   where proposal_id = p_proposal_id and section_key = p_section_key;

  -- Keep gaps from other sections and swap in the new list for this one.
  select coalesce(jsonb_agg(g), '[]'::jsonb) into v_gaps
    from jsonb_array_elements(v_row.gaps) as g where g ->> 'section' <> p_section_key;

  insert into public.section_versions
    (proposal_id, section_key, version, content, change_type, instruction)
  values (p_proposal_id, p_section_key, v_version, p_content, p_change_type,
          nullif(trim(p_instruction), ''));

  update public.proposals set
    sections = jsonb_set(sections, array[p_section_key], to_jsonb(p_content)),
    gaps = v_gaps || coalesce(p_section_gaps, '[]'::jsonb),
    revision = revision + 1,
    -- This section now has a good new version, so its old error banner can go.
    failures = failures - ('section:' || p_section_key),
    updated_at = now()
  where id = p_proposal_id returning * into v_row;

  insert into public.events (proposal_id, step, status, message)
  values (p_proposal_id, v_step, 'success',
          'Section ' || p_change_type || ': ' || p_section_key || ' (version ' || v_version || ')');
  return jsonb_build_object('ok', true, 'revision', v_row.revision, 'updated_at', v_row.updated_at);
end;
$$;

-- change_proposal_status: the only way through the approval flow. It checks the current status,
-- the revision, gaps, and the approver's name and note, then records the decision and event.
create function public.change_proposal_status(
  p_proposal_id uuid, p_expected_revision integer, p_action text,
  p_reviewer_name text default null, p_note text default null
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_row public.proposals;
  v_from text;
  v_to text;
  v_decision text;
  v_name text := nullif(trim(p_reviewer_name), '');
  v_note text := nullif(trim(p_note), '');
begin
  -- Translate the button that was clicked into: required status, new status, recorded decision.
  case p_action
    when 'submit'   then v_from := 'draft';            v_to := 'pending_approval'; v_decision := 'submitted';
    when 'withdraw' then v_from := 'pending_approval'; v_to := 'draft';            v_decision := 'withdrawn';
    when 'approve'  then v_from := 'pending_approval'; v_to := 'approved';         v_decision := 'approved';
    when 'reject'   then v_from := 'pending_approval'; v_to := 'rejected';         v_decision := 'rejected';
    when 'revise'   then v_from := 'rejected';         v_to := 'draft';            v_decision := 'revised';
    when 'reopen'   then v_from := 'approved';         v_to := 'draft';            v_decision := 'reopened';
    else return public.refuse_action(p_proposal_id, 'change_status', 'invalid', 'Unknown action.');
  end case;

  select * into v_row from public.proposals where id = p_proposal_id for update;
  if not found then
    return public.refuse_action(p_proposal_id, p_action, 'not_found', 'This proposal was not found.');
  end if;
  if v_row.status <> v_from then
    return public.refuse_action(p_proposal_id, p_action, 'wrong_status',
      'This action is not allowed while the proposal is "' || replace(v_row.status, '_', ' ') || '".');
  end if;
  if v_row.revision is distinct from p_expected_revision then
    return public.refuse_action(p_proposal_id, p_action, 'stale',
      'This proposal changed since you opened it. Refresh the page and try again.');
  end if;

  -- Nothing incomplete may be submitted or approved.
  if p_action in ('submit', 'approve') and (
       jsonb_array_length(v_row.gaps) > 0
    or exists (select 1 from jsonb_each_text(v_row.sections) as s
                where s.value like '%[NEEDS INPUT]%' or trim(s.value) = '')) then
    return public.refuse_action(p_proposal_id, p_action, 'has_gaps',
      'Fill in every [NEEDS INPUT] marker and resolve all gaps first.');
  end if;
  if p_action in ('approve', 'reject') and v_name is null then
    return public.refuse_action(p_proposal_id, p_action, 'name_required', 'Enter the approver''s name.');
  end if;
  if p_action = 'reject' and v_note is null then
    return public.refuse_action(p_proposal_id, p_action, 'note_required',
      'Add a note explaining why the proposal is rejected.');
  end if;

  -- Do not reopen while an email may be on its way: the client could hold a dead link.
  -- After 24 hours the block lifts, so a lost attempt cannot trap the proposal forever.
  if p_action = 'reopen' and exists (
       select 1 from public.deliveries where proposal_id = p_proposal_id
         and status in ('sending', 'unknown') and created_at > now() - interval '24 hours') then
    return public.refuse_action(p_proposal_id, p_action, 'delivery_unresolved',
      'An email may already be on its way. Use Retry sending to confirm the result first.');
  end if;

  insert into public.approvals (proposal_id, revision, decision, reviewer_name, note)
  values (p_proposal_id, v_row.revision, v_decision,
          case when p_action in ('approve', 'reject') then v_name end,
          case when p_action in ('approve', 'reject') then v_note end);

  update public.proposals set
    status = v_to,
    -- Going back to draft cancels any client link and any half-finished send.
    public_token = case when v_to = 'draft' then null else public_token end,
    sending_delivery_id = case when v_to = 'draft' then null else sending_delivery_id end,
    sending_started_at = case when v_to = 'draft' then null else sending_started_at end,
    -- A successful step clears old approval errors; returning to draft clears send errors too.
    failures = case when v_to = 'draft' then failures - 'approval' - 'send' - 'pdf'
                    else failures - 'approval' end,
    updated_at = now()
  where id = p_proposal_id returning * into v_row;

  -- The note itself stays in approvals; the event only says what happened.
  insert into public.events (proposal_id, step, status, message)
  values (p_proposal_id, p_action, 'success',
          'Proposal ' || v_decision || ' at revision ' || v_row.revision
          || case when p_action in ('approve', 'reject') then ' by ' || v_name else '' end);
  return jsonb_build_object('ok', true, 'status', v_row.status, 'updated_at', v_row.updated_at);
end;
$$;

-- begin_delivery: the final check before any email. It confirms the approval, takes the sending
-- lock, creates the client link and records the attempt. The server emails only if this says ok.
create function public.begin_delivery(
  p_proposal_id uuid, p_new_token text, p_actual_recipient text
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_row public.proposals;
  v_approval public.approvals;
  v_client_email text;
  v_key text;
  v_delivery_id uuid;
begin
  select * into v_row from public.proposals where id = p_proposal_id for update;
  if not found then
    return public.refuse_action(p_proposal_id, 'send_email', 'not_found', 'This proposal was not found.');
  end if;
  -- Already sent is a calm "nothing to do", never a second email.
  if v_row.status = 'sent' then
    return jsonb_build_object('ok', true, 'already_sent', true, 'token', v_row.public_token);
  end if;
  if v_row.status <> 'approved' then
    return public.refuse_action(p_proposal_id, 'send_email', 'not_approved',
      'This proposal must be approved before it can be sent.');
  end if;

  -- The most recent decision must be an approval of exactly this revision.
  select * into v_approval from public.approvals
   where proposal_id = p_proposal_id order by seq desc limit 1;
  if not found or v_approval.decision <> 'approved' or v_approval.revision <> v_row.revision then
    return public.refuse_action(p_proposal_id, 'send_email', 'approval_mismatch',
      'The current version of this proposal has not been approved.');
  end if;
  if jsonb_array_length(v_row.gaps) > 0 or v_row.sections::text like '%[NEEDS INPUT]%' then
    return public.refuse_action(p_proposal_id, 'send_email', 'has_gaps',
      'This proposal still has missing information.');
  end if;
  v_client_email := trim(coalesce(v_row.intake ->> 'client_email', ''));
  if v_client_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    return public.refuse_action(p_proposal_id, 'send_email', 'invalid_client_email',
      'This proposal has no valid client email address.');
  end if;
  if coalesce(trim(p_actual_recipient), '') = '' then
    return public.refuse_action(p_proposal_id, 'send_email', 'no_demo_recipient',
      'The demo recipient email is not configured.');
  end if;

  -- Sending lock: a second click within 2 minutes is refused.
  if v_row.sending_delivery_id is not null
     and v_row.sending_started_at > now() - interval '2 minutes' then
    return public.refuse_action(p_proposal_id, 'send_email', 'in_progress',
      'This proposal is already being sent. Please wait a moment.');
  end if;

  -- The key stays the same for every retry of one approval, so Resend ignores repeats.
  v_key := 'proposal-' || p_proposal_id || '-r' || v_row.revision || '-' || v_approval.id;

  -- Resend remembers keys for 24 hours. If an unresolved attempt is older than 23 hours, a
  -- retry might send a second email, so stop and ask a person to check instead.
  if exists (select 1 from public.deliveries where idempotency_key = v_key
              and status in ('sending', 'unknown') and created_at < now() - interval '23 hours') then
    return public.refuse_action(p_proposal_id, 'send_email', 'needs_manual_check',
      'An earlier attempt has an unknown result. Check the Resend dashboard, then reopen the proposal if it was not sent.');
  end if;

  -- An abandoned attempt never reported back, so its result is unknown.
  update public.deliveries set status = 'unknown', error_message = 'No result was recorded'
   where proposal_id = p_proposal_id and status = 'sending';

  insert into public.deliveries
    (proposal_id, revision, intended_recipient, actual_recipient, idempotency_key)
  values (p_proposal_id, v_row.revision, v_client_email, trim(p_actual_recipient), v_key)
  returning id into v_delivery_id;

  -- Reuse an existing token on retries, so the link in the email never changes.
  update public.proposals set
    public_token = coalesce(public_token, p_new_token),
    sending_delivery_id = v_delivery_id,
    sending_started_at = now()
  where id = p_proposal_id returning * into v_row;

  insert into public.events (proposal_id, step, status, message)
  values (p_proposal_id, 'send_start', 'success', 'Delivery started and client link created');
  return jsonb_build_object('ok', true, 'already_sent', false, 'delivery_id', v_delivery_id,
    'token', v_row.public_token, 'idempotency_key', v_key, 'intended_recipient', v_client_email);
end;
$$;

-- finish_delivery: records what the email provider said and releases the lock. The proposal
-- becomes "sent" only when the provider accepted the email.
create function public.finish_delivery(
  p_delivery_id uuid, p_status text, p_provider_message_id text, p_error_message text
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_delivery public.deliveries;
  v_row public.proposals;
begin
  if p_status not in ('accepted', 'failed', 'unknown') then
    return public.refuse_action(null, 'send_email', 'invalid', 'Unknown delivery result.');
  end if;
  select * into v_delivery from public.deliveries where id = p_delivery_id;
  if not found then
    return public.refuse_action(null, 'send_email', 'not_found', 'This delivery was not found.');
  end if;
  select * into v_row from public.proposals where id = v_delivery.proposal_id for update;

  update public.deliveries set status = p_status,
    provider_message_id = p_provider_message_id, error_message = p_error_message
   where id = p_delivery_id;

  if p_status = 'accepted' then
    -- The same key means the same single email, so older unknown attempts are settled too.
    update public.deliveries set status = 'accepted', provider_message_id = p_provider_message_id
     where idempotency_key = v_delivery.idempotency_key and status in ('sending', 'unknown');
    if v_row.status = 'approved' then
      update public.proposals set status = 'sent', sent_at = now(), updated_at = now(),
        sending_delivery_id = null, sending_started_at = null,
        failures = failures - 'send' - 'pdf'
      where id = v_row.id;
    end if;
    insert into public.events (proposal_id, step, status, message)
    values (v_row.id, 'send_email', 'success', 'Email accepted by the provider; proposal marked as sent');
  else
    update public.proposals set
      -- Release the lock only if this attempt still holds it.
      sending_delivery_id = case when sending_delivery_id = p_delivery_id then null else sending_delivery_id end,
      sending_started_at = case when sending_delivery_id = p_delivery_id then null else sending_started_at end,
      failures = case when status = 'approved' then failures || jsonb_build_object('send',
        jsonb_build_object('message', 'The email was not confirmed as sent. The proposal is still approved.',
          'error', p_error_message, 'at', now())) else failures end
    where id = v_row.id;
    insert into public.events (proposal_id, step, status, message, error_message)
    values (v_row.id, 'send_email', 'failure',
      case when p_status = 'failed' then 'The email provider did not accept the email'
           else 'Contact with the email provider was lost; the result is unknown' end,
      p_error_message);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- record_failure: logs a failed action and saves the banner that keeps showing it after a
-- refresh. p_key names the action, e.g. "section:pricing", "approval", "pdf" or "send".
-- p_retry holds what Retry needs, such as the earlier regeneration instruction.
create function public.record_failure(
  p_proposal_id uuid, p_step text, p_key text, p_message text, p_error_message text,
  p_retry jsonb default null
) returns jsonb
language plpgsql set search_path = '' as $$
begin
  update public.proposals set failures = failures || jsonb_build_object(p_key,
    jsonb_build_object('message', p_message, 'error', p_error_message, 'at', now(), 'retry', p_retry))
  where id = p_proposal_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found', 'message', 'This proposal was not found.');
  end if;
  insert into public.events (proposal_id, step, status, message, error_message)
  values (p_proposal_id, p_step, 'failure', p_message, p_error_message);
  return jsonb_build_object('ok', true);
end;
$$;

-- record_success: logs a successful step that changes no content (such as creating a PDF)
-- and removes that action's failure banner.
create function public.record_success(
  p_proposal_id uuid, p_step text, p_key text, p_message text
) returns jsonb
language plpgsql set search_path = '' as $$
begin
  insert into public.events (proposal_id, step, status, message)
  values (p_proposal_id, p_step, 'success', p_message);
  update public.proposals set failures = failures - p_key
   where id = p_proposal_id and failures ? p_key;
  return jsonb_build_object('ok', true);
end;
$$;

-- ============================================================================
-- FUNCTION ACCESS
-- Postgres lets everyone run new functions by default, so each one is closed to browser
-- roles and opened only to the server role.
-- ============================================================================

-- Trigger function: Postgres runs it automatically, so nobody needs to call it directly.
revoke all on function public.guard_proposal_update() from public, anon, authenticated, service_role;

-- Refusal helper: closed to browsers.
revoke all on function public.refuse_action(uuid, text, text, text) from public, anon, authenticated;
-- Needed by the server because the functions below call it, and to log blocked requests.
grant execute on function public.refuse_action(uuid, text, text, text) to service_role;

-- Claude call limit: closed to browsers, so nobody outside can use up the allowance.
revoke all on function public.reserve_claude_call(uuid, text, integer) from public, anon, authenticated;
-- The server reserves a call before each Claude request.
grant execute on function public.reserve_claude_call(uuid, text, integer) to service_role;

-- Creating proposals: closed to browsers.
revoke all on function public.create_proposal(uuid, jsonb, text, jsonb, jsonb) from public, anon, authenticated;
-- The server saves a generated proposal after validating it.
grant execute on function public.create_proposal(uuid, jsonb, text, jsonb, jsonb) to service_role;

-- Changing sections: closed to browsers.
revoke all on function public.save_section(uuid, integer, text, text, text, text, jsonb) from public, anon, authenticated;
-- The server saves edits and regenerations.
grant execute on function public.save_section(uuid, integer, text, text, text, text, jsonb) to service_role;

-- Approval steps: closed to browsers, so approval cannot be faked with a direct call.
revoke all on function public.change_proposal_status(uuid, integer, text, text, text) from public, anon, authenticated;
-- The server submits, approves, rejects, withdraws, revises and reopens.
grant execute on function public.change_proposal_status(uuid, integer, text, text, text) to service_role;

-- Starting a delivery: closed to browsers, because it creates the client link.
revoke all on function public.begin_delivery(uuid, text, text) from public, anon, authenticated;
-- The server starts a delivery after creating the PDF.
grant execute on function public.begin_delivery(uuid, text, text) to service_role;

-- Finishing a delivery: closed to browsers, because it marks a proposal as sent.
revoke all on function public.finish_delivery(uuid, text, text, text) from public, anon, authenticated;
-- The server records the provider's answer.
grant execute on function public.finish_delivery(uuid, text, text, text) to service_role;

-- Failure banners: closed to browsers.
revoke all on function public.record_failure(uuid, text, text, text, text, jsonb) from public, anon, authenticated;
-- The server records failed actions.
grant execute on function public.record_failure(uuid, text, text, text, text, jsonb) to service_role;

-- Success log: closed to browsers.
revoke all on function public.record_success(uuid, text, text, text) from public, anon, authenticated;
-- The server records successful steps and clears banners.
grant execute on function public.record_success(uuid, text, text, text) to service_role;

commit;

-- Tell Supabase's API to notice the new tables and functions straight away.
notify pgrst, 'reload schema';
