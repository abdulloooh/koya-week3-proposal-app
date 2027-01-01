-- supabase-migration-002-logins.sql
-- Adds logins, roles and "who did it" to the database. Run it ONCE, after supabase-setup.sql.
--
-- WHAT CHANGES
-- 1. A new "profiles" table says who each signed-in person is: a salesperson or an approver.
-- 2. Proposals, history, approvals, deliveries and events now record the person responsible.
-- 3. The functions now receive that person's ID and look up their role HERE, in the database.
--    So even if the server code forgets a check, a salesperson still cannot approve.
--
-- HOW THIS WORKS WITH ROW LEVEL SECURITY (RLS)
-- Signing in gives a person the "authenticated" database role. That role still has no
-- permissions and no RLS policies, so signing in does NOT let anyone read tables directly.
-- It only proves who they are. Our server checks that proof, then uses its own secret key.
-- People also cannot read or change their own row in "profiles", so nobody can promote themselves.
--
-- IS IT SAFE TO RUN? Supabase may warn about "destructive" statements because of DROP FUNCTION.
-- Those lines only replace old versions of our functions. No table or row is removed.

-- All or nothing: if any line fails, nothing changes.
begin;

-- ============================================================================
-- 1. WHO PEOPLE ARE
-- ============================================================================

-- profiles: one row per person allowed into the app. No row means no access, even if they
-- have a working password.
create table public.profiles (
  -- The same ID as the person's Supabase login, which holds their email and hashed password.
  id uuid primary key references auth.users (id),
  -- The name shown in the header, approvals and activity log.
  full_name text not null check (length(trim(full_name)) > 0),
  -- What they may do. One role each, so writing and approving stay separate.
  role text not null check (role in ('salesperson', 'approver')),
  -- When access was given (UTC).
  created_at timestamptz not null default now()
);
comment on table public.profiles is 'People allowed into the app and their role. No row means no access.';
comment on column public.profiles.id is 'Same ID as the Supabase login.';
comment on column public.profiles.full_name is 'Name shown in the app and the activity log.';
comment on column public.profiles.role is 'salesperson or approver.';
comment on column public.profiles.created_at is 'When access was given (UTC).';

-- Turn on row checks with no policies, so browser-facing roles get nothing.
alter table public.profiles enable row level security;
-- Remove Supabase's default permissions from every role first.
revoke all on table public.profiles from public, anon, authenticated, service_role;
-- The server may look people up, and the setup script may add them. It cannot change a role;
-- that takes a deliberate step in the Supabase dashboard.
grant select, insert on table public.profiles to service_role;

-- ============================================================================
-- 2. RECORD THE PERSON RESPONSIBLE
-- The tables are empty when this runs, so new required columns are safe to add.
-- ============================================================================

-- Who created the proposal. Required, so every proposal has an author.
alter table public.proposals add column created_by uuid not null references public.profiles (id);
comment on column public.proposals.created_by is 'Salesperson who created the proposal.';

-- Who wrote or regenerated this version. Also used to stop people approving their own work.
alter table public.section_versions add column changed_by uuid not null references public.profiles (id);
comment on column public.section_versions.changed_by is 'Person who made this change.';

-- Who made the decision. reviewer_name is now filled from their profile instead of typed in.
alter table public.approvals add column actor_id uuid not null references public.profiles (id);
comment on column public.approvals.actor_id is 'Signed-in person who made the decision.';
comment on column public.approvals.reviewer_name is 'Approver name copied from their profile.';

-- Who pressed Send.
alter table public.deliveries add column actor_id uuid not null references public.profiles (id);
comment on column public.deliveries.actor_id is 'Salesperson who started the delivery.';

-- Who did the logged action. Empty only when nobody with a role was involved.
alter table public.events add column actor_id uuid references public.profiles (id);
comment on column public.events.actor_id is 'Signed-in person who did this.';
-- Name at that moment. Copied, so old log lines stay true if a name changes later.
alter table public.events add column actor_name text;
comment on column public.events.actor_name is 'Their name at the time.';
-- Role at that moment, copied for the same reason.
alter table public.events add column actor_role text;
comment on column public.events.actor_role is 'Their role at the time.';

-- ============================================================================
-- 3. UPDATED RULES AND FUNCTIONS
-- The old functions did not know who was acting, so they are removed and replaced.
-- ============================================================================

-- Old version of: refusal helper.
drop function public.refuse_action(uuid, text, text, text);
-- Old version of: claude call limit.
drop function public.reserve_claude_call(uuid, text, integer);
-- Old version of: creating proposals.
drop function public.create_proposal(uuid, jsonb, text, jsonb, jsonb);
-- Old version of: changing sections.
drop function public.save_section(uuid, integer, text, text, text, text, jsonb);
-- Old version of: approval steps.
drop function public.change_proposal_status(uuid, integer, text, text, text);
-- Old version of: starting a delivery.
drop function public.begin_delivery(uuid, text, text);
-- Old version of: failure banners.
drop function public.record_failure(uuid, text, text, text, text, jsonb);
-- Old version of: success log.
drop function public.record_success(uuid, text, text, text);

-- guard_proposal_update: refuses content changes outside "draft" and any status jump that
-- is not in the allowed list. The functions below already check this; the trigger makes
-- sure a future bug in the server code still cannot change approved text.
create or replace function public.guard_proposal_update() returns trigger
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

  -- The author on record can never be swapped.
  if new.created_by is distinct from old.created_by then
    raise exception 'The author of a proposal cannot be changed';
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

-- log_event: writes one activity line and copies the person's name and role into it.
create function public.log_event(
  p_proposal_id uuid, p_actor_id uuid, p_step text, p_status text, p_message text,
  p_error_message text
) returns void
language plpgsql set search_path = '' as $$
declare
  v_person public.profiles;
begin
  select * into v_person from public.profiles where id = p_actor_id;
  insert into public.events
    (proposal_id, actor_id, actor_name, actor_role, step, status, message, error_message)
  values (
    -- Use the proposal ID only if it exists; otherwise the event could not be saved.
    (select id from public.proposals where id = p_proposal_id),
    v_person.id, v_person.full_name, v_person.role, p_step, p_status, p_message, p_error_message);
end;
$$;

-- refuse_action: logs a "blocked" event naming the person, and builds the refusal reply.
create function public.refuse_action(
  p_proposal_id uuid, p_actor_id uuid, p_step text, p_code text, p_message text
) returns jsonb
language plpgsql set search_path = '' as $$
begin
  perform public.log_event(p_proposal_id, p_actor_id, p_step, 'blocked', p_message, p_code);
  return jsonb_build_object('ok', false, 'code', p_code, 'message', p_message);
end;
$$;

-- check_role: returns nothing if the person has the needed role, or a logged refusal if not.
create function public.check_role(
  p_proposal_id uuid, p_actor_id uuid, p_step text, p_needed_role text
) returns jsonb
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.profiles where id = p_actor_id and role = p_needed_role) then
    return null;
  end if;
  return public.refuse_action(p_proposal_id, p_actor_id, p_step, 'no_permission',
    'You don''t have permission to do this. It needs the ' || p_needed_role || ' role.');
end;
$$;

-- reserve_claude_call: counts recent Claude calls and records a new one if under the limit.
-- Counting and recording happen under one lock, so parallel requests cannot slip past it.
create function public.reserve_claude_call(
  p_proposal_id uuid, p_actor_id uuid, p_purpose text, p_hourly_limit integer
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_used integer;
  v_denied jsonb;
begin
  -- Stop here unless this person's saved role allows the action.
  v_denied := public.check_role(p_proposal_id, p_actor_id, 'claude_call', 'salesperson');
  if v_denied is not null then return v_denied; end if;

  -- One app-wide lock: only one request can count at a time.
  perform pg_advisory_xact_lock(hashtext('claude_call_limit'));
  select count(*) into v_used from public.events
   where step = 'claude_call' and status = 'success'
     and created_at > now() - interval '1 hour';
  if v_used >= p_hourly_limit then
    return public.refuse_action(p_proposal_id, p_actor_id, 'claude_call', 'rate_limited',
      'The hourly limit for Claude requests has been reached. Please try again later.');
  end if;
  perform public.log_event(p_proposal_id, p_actor_id, 'claude_call', 'success',
    'Claude request started: ' || p_purpose, null);
  return jsonb_build_object('ok', true, 'used', v_used + 1);
end;
$$;

-- create_proposal: saves a fully generated proposal, version 1 of all six sections and the
-- success event together. Called only after Claude's whole reply has passed validation.
create function public.create_proposal(
  p_id uuid, p_actor_id uuid, p_intake jsonb, p_supporting_material text, p_sections jsonb, p_gaps jsonb
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_keys constant text[] := array['introduction', 'proposed_solution', 'deliverables',
                                  'timeline', 'pricing', 'next_steps'];
  v_key text;
  v_id uuid;
  v_denied jsonb;
begin
  -- Stop here unless this person's saved role allows the action.
  v_denied := public.check_role(null, p_actor_id, 'generate', 'salesperson');
  if v_denied is not null then return v_denied; end if;

  -- Refuse incomplete content: every section must contain text.
  foreach v_key in array v_keys loop
    if coalesce(trim(p_sections ->> v_key), '') = '' then
      return public.refuse_action(null, p_actor_id, 'generate', 'missing_section',
        'The proposal was not saved because a section was empty: ' || v_key);
    end if;
  end loop;

  -- If this ID was already saved (a retried request), keep the first copy.
  insert into public.proposals (id, created_by, intake, supporting_material, sections, gaps)
  values (p_id, p_actor_id, p_intake, coalesce(p_supporting_material, ''), p_sections, p_gaps)
  on conflict (id) do nothing
  returning id into v_id;
  if v_id is null then
    return jsonb_build_object('ok', true, 'id', p_id, 'already_saved', true);
  end if;

  insert into public.section_versions (proposal_id, changed_by, section_key, version, content, change_type)
  select v_id, p_actor_id, k, 1, p_sections ->> k, 'generated' from unnest(v_keys) as k;

  perform public.log_event(v_id, p_actor_id, 'generate', 'success',
    'Proposal generated and saved as a draft', null);
  return jsonb_build_object('ok', true, 'id', v_id, 'already_saved', false);
end;
$$;

-- save_section: saves one edited or regenerated section. It adds a history version, replaces
-- only that section's gaps, raises the revision and logs the event. Other sections stay as is.
create function public.save_section(
  p_proposal_id uuid, p_actor_id uuid, p_expected_revision integer, p_section_key text, p_content text,
  p_change_type text, p_instruction text, p_section_gaps jsonb
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_row public.proposals;
  v_step text := case when p_change_type = 'regenerated' then 'regenerate_section' else 'edit_section' end;
  v_version integer;
  v_gaps jsonb;
  v_denied jsonb;
begin
  -- Stop here unless this person's saved role allows the action.
  v_denied := public.check_role(p_proposal_id, p_actor_id, v_step, 'salesperson');
  if v_denied is not null then return v_denied; end if;

  select * into v_row from public.proposals where id = p_proposal_id for update;
  if not found then
    return public.refuse_action(p_proposal_id, p_actor_id, v_step, 'not_found', 'This proposal was not found.');
  end if;
  if v_row.status <> 'draft' then
    return public.refuse_action(p_proposal_id, p_actor_id, v_step, 'locked',
      'This proposal is locked. Only drafts can be changed.');
  end if;
  -- Stale tab check: the page must have been showing the latest revision.
  if v_row.revision is distinct from p_expected_revision then
    return public.refuse_action(p_proposal_id, p_actor_id, v_step, 'stale',
      'This proposal changed since you opened it. Refresh the page and try again.');
  end if;
  if p_change_type not in ('edited', 'regenerated') or not (v_row.sections ? p_section_key) then
    return public.refuse_action(p_proposal_id, p_actor_id, v_step, 'invalid', 'That section change is not valid.');
  end if;
  if coalesce(trim(p_content), '') = '' then
    return public.refuse_action(p_proposal_id, p_actor_id, v_step, 'empty', 'A section cannot be empty.');
  end if;

  select coalesce(max(version), 0) + 1 into v_version from public.section_versions
   where proposal_id = p_proposal_id and section_key = p_section_key;

  -- Keep gaps from other sections and swap in the new list for this one.
  select coalesce(jsonb_agg(g), '[]'::jsonb) into v_gaps
    from jsonb_array_elements(v_row.gaps) as g where g ->> 'section' <> p_section_key;

  insert into public.section_versions
    (proposal_id, changed_by, section_key, version, content, change_type, instruction)
  values (p_proposal_id, p_actor_id, p_section_key, v_version, p_content, p_change_type,
          nullif(trim(p_instruction), ''));

  update public.proposals set
    sections = jsonb_set(sections, array[p_section_key], to_jsonb(p_content)),
    gaps = v_gaps || coalesce(p_section_gaps, '[]'::jsonb),
    revision = revision + 1,
    -- This section now has a good new version, so its old error banner can go.
    failures = failures - ('section:' || p_section_key),
    updated_at = now()
  where id = p_proposal_id returning * into v_row;

  perform public.log_event(p_proposal_id, p_actor_id, v_step, 'success',
    'Section ' || p_change_type || ': ' || p_section_key || ' (version ' || v_version || ')', null);
  return jsonb_build_object('ok', true, 'revision', v_row.revision, 'updated_at', v_row.updated_at);
end;
$$;

-- change_proposal_status: the only way through the approval flow. It checks the current status,
-- the revision, gaps, role and note, then records the decision and event.
create function public.change_proposal_status(
  p_proposal_id uuid, p_actor_id uuid, p_expected_revision integer, p_action text,
  p_note text default null
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_row public.proposals;
  v_from text;
  v_to text;
  v_decision text;
  v_name text;
  v_denied jsonb;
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
    else return public.refuse_action(p_proposal_id, p_actor_id, 'change_status', 'invalid', 'Unknown action.');
  end case;

  -- Approving and rejecting need an approver; every other step needs a salesperson.
  v_denied := public.check_role(p_proposal_id, p_actor_id, p_action,
    case when p_action in ('approve', 'reject') then 'approver' else 'salesperson' end);
  if v_denied is not null then return v_denied; end if;
  -- The name comes from the signed-in person's profile, so it cannot be typed in or faked.
  select full_name into v_name from public.profiles where id = p_actor_id;

  select * into v_row from public.proposals where id = p_proposal_id for update;
  if not found then
    return public.refuse_action(p_proposal_id, p_actor_id, p_action, 'not_found', 'This proposal was not found.');
  end if;
  if v_row.status <> v_from then
    return public.refuse_action(p_proposal_id, p_actor_id, p_action, 'wrong_status',
      'This action is not allowed while the proposal is "' || replace(v_row.status, '_', ' ') || '".');
  end if;
  if v_row.revision is distinct from p_expected_revision then
    return public.refuse_action(p_proposal_id, p_actor_id, p_action, 'stale',
      'This proposal changed since you opened it. Refresh the page and try again.');
  end if;

  -- Nothing incomplete may be submitted or approved.
  if p_action in ('submit', 'approve') and (
       jsonb_array_length(v_row.gaps) > 0
    or exists (select 1 from jsonb_each_text(v_row.sections) as s
                where s.value like '%[NEEDS INPUT]%' or trim(s.value) = '')) then
    return public.refuse_action(p_proposal_id, p_actor_id, p_action, 'has_gaps',
      'Fill in every [NEEDS INPUT] marker and resolve all gaps first.');
  end if;
  -- Nobody may judge their own work. Roles already prevent this day to day, but a salesperson
  -- who is later made an approver would otherwise be able to approve what they wrote.
  if p_action in ('approve', 'reject') and exists (
       select 1 from public.section_versions
        where proposal_id = p_proposal_id and changed_by = p_actor_id) then
    return public.refuse_action(p_proposal_id, p_actor_id, p_action, 'own_work',
      'You wrote part of this proposal, so someone else must review it.');
  end if;
  if p_action = 'reject' and v_note is null then
    return public.refuse_action(p_proposal_id, p_actor_id, p_action, 'note_required',
      'Add a note explaining why the proposal is rejected.');
  end if;

  -- Do not reopen while an email may be on its way: the client could hold a dead link.
  -- After 24 hours the block lifts, so a lost attempt cannot trap the proposal forever.
  if p_action = 'reopen' and exists (
       select 1 from public.deliveries where proposal_id = p_proposal_id
         and status in ('sending', 'unknown') and created_at > now() - interval '24 hours') then
    return public.refuse_action(p_proposal_id, p_actor_id, p_action, 'delivery_unresolved',
      'An email may already be on its way. Use Retry sending to confirm the result first.');
  end if;

  insert into public.approvals (proposal_id, actor_id, revision, decision, reviewer_name, note)
  values (p_proposal_id, p_actor_id, v_row.revision, v_decision,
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
  perform public.log_event(p_proposal_id, p_actor_id, p_action, 'success',
    'Proposal ' || v_decision || ' at revision ' || v_row.revision, null);
  return jsonb_build_object('ok', true, 'status', v_row.status, 'updated_at', v_row.updated_at);
end;
$$;

-- begin_delivery: the final check before any email. It confirms the approval, takes the sending
-- lock, creates the client link and records the attempt. The server emails only if this says ok.
create function public.begin_delivery(
  p_proposal_id uuid, p_actor_id uuid, p_new_token text, p_actual_recipient text
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_row public.proposals;
  v_approval public.approvals;
  v_client_email text;
  v_key text;
  v_delivery_id uuid;
  v_denied jsonb;
begin
  -- Stop here unless this person's saved role allows the action.
  v_denied := public.check_role(p_proposal_id, p_actor_id, 'send_email', 'salesperson');
  if v_denied is not null then return v_denied; end if;

  select * into v_row from public.proposals where id = p_proposal_id for update;
  if not found then
    return public.refuse_action(p_proposal_id, p_actor_id, 'send_email', 'not_found', 'This proposal was not found.');
  end if;
  -- Already sent is a calm "nothing to do", never a second email.
  if v_row.status = 'sent' then
    return jsonb_build_object('ok', true, 'already_sent', true, 'token', v_row.public_token);
  end if;
  if v_row.status <> 'approved' then
    return public.refuse_action(p_proposal_id, p_actor_id, 'send_email', 'not_approved',
      'This proposal must be approved before it can be sent.');
  end if;

  -- The most recent decision must be an approval of exactly this revision.
  select * into v_approval from public.approvals
   where proposal_id = p_proposal_id order by seq desc limit 1;
  if not found or v_approval.decision <> 'approved' or v_approval.revision <> v_row.revision then
    return public.refuse_action(p_proposal_id, p_actor_id, 'send_email', 'approval_mismatch',
      'The current version of this proposal has not been approved.');
  end if;
  if jsonb_array_length(v_row.gaps) > 0 or v_row.sections::text like '%[NEEDS INPUT]%' then
    return public.refuse_action(p_proposal_id, p_actor_id, 'send_email', 'has_gaps',
      'This proposal still has missing information.');
  end if;
  v_client_email := trim(coalesce(v_row.intake ->> 'client_email', ''));
  if v_client_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    return public.refuse_action(p_proposal_id, p_actor_id, 'send_email', 'invalid_client_email',
      'This proposal has no valid client email address.');
  end if;
  if coalesce(trim(p_actual_recipient), '') = '' then
    return public.refuse_action(p_proposal_id, p_actor_id, 'send_email', 'no_demo_recipient',
      'The demo recipient email is not configured.');
  end if;

  -- Sending lock: a second click within 2 minutes is refused.
  if v_row.sending_delivery_id is not null
     and v_row.sending_started_at > now() - interval '2 minutes' then
    return public.refuse_action(p_proposal_id, p_actor_id, 'send_email', 'in_progress',
      'This proposal is already being sent. Please wait a moment.');
  end if;

  -- The key stays the same for every retry of one approval, so Resend ignores repeats.
  v_key := 'proposal-' || p_proposal_id || '-r' || v_row.revision || '-' || v_approval.id;

  -- Resend remembers keys for 24 hours. If an unresolved attempt is older than 23 hours, a
  -- retry might send a second email, so stop and ask a person to check instead.
  if exists (select 1 from public.deliveries where idempotency_key = v_key
              and status in ('sending', 'unknown') and created_at < now() - interval '23 hours') then
    return public.refuse_action(p_proposal_id, p_actor_id, 'send_email', 'needs_manual_check',
      'An earlier attempt has an unknown result. Check the Resend dashboard, then reopen the proposal if it was not sent.');
  end if;

  -- An abandoned attempt never reported back, so its result is unknown.
  update public.deliveries set status = 'unknown', error_message = 'No result was recorded'
   where proposal_id = p_proposal_id and status = 'sending';

  insert into public.deliveries
    (proposal_id, actor_id, revision, intended_recipient, actual_recipient, idempotency_key)
  values (p_proposal_id, p_actor_id, v_row.revision, v_client_email, trim(p_actual_recipient), v_key)
  returning id into v_delivery_id;

  -- Reuse an existing token on retries, so the link in the email never changes.
  update public.proposals set
    public_token = coalesce(public_token, p_new_token),
    sending_delivery_id = v_delivery_id,
    sending_started_at = now()
  where id = p_proposal_id returning * into v_row;

  perform public.log_event(p_proposal_id, p_actor_id, 'send_start', 'success',
    'Delivery started and client link created', null);
  return jsonb_build_object('ok', true, 'already_sent', false, 'delivery_id', v_delivery_id,
    'token', v_row.public_token, 'idempotency_key', v_key, 'intended_recipient', v_client_email);
end;
$$;

-- finish_delivery: records what the email provider said and releases the lock. The proposal
-- becomes "sent" only when the provider accepted the email.
create or replace function public.finish_delivery(
  p_delivery_id uuid, p_status text, p_provider_message_id text, p_error_message text
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_delivery public.deliveries;
  v_row public.proposals;
begin
  if p_status not in ('accepted', 'failed', 'unknown') then
    return public.refuse_action(null, null, 'send_email', 'invalid', 'Unknown delivery result.');
  end if;
  select * into v_delivery from public.deliveries where id = p_delivery_id;
  if not found then
    return public.refuse_action(null, null, 'send_email', 'not_found', 'This delivery was not found.');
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
    perform public.log_event(v_row.id, v_delivery.actor_id, 'send_email', 'success',
    'Email accepted by the provider; proposal marked as sent', null);
  else
    update public.proposals set
      -- Release the lock only if this attempt still holds it.
      sending_delivery_id = case when sending_delivery_id = p_delivery_id then null else sending_delivery_id end,
      sending_started_at = case when sending_delivery_id = p_delivery_id then null else sending_started_at end,
      failures = case when status = 'approved' then failures || jsonb_build_object('send',
        jsonb_build_object('message', 'The email was not confirmed as sent. The proposal is still approved.',
          'error', p_error_message, 'at', now())) else failures end
    where id = v_row.id;
    perform public.log_event(v_row.id, v_delivery.actor_id, 'send_email', 'failure',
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
  p_proposal_id uuid, p_actor_id uuid, p_step text, p_key text, p_message text, p_error_message text,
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
  perform public.log_event(p_proposal_id, p_actor_id, p_step, 'failure', p_message, p_error_message);
  return jsonb_build_object('ok', true);
end;
$$;

-- record_success: logs a successful step that changes no content (such as creating a PDF)
-- and removes that action's failure banner.
create function public.record_success(
  p_proposal_id uuid, p_actor_id uuid, p_step text, p_key text, p_message text
) returns jsonb
language plpgsql set search_path = '' as $$
begin
  perform public.log_event(p_proposal_id, p_actor_id, p_step, 'success',
    p_message, null);
  update public.proposals set failures = failures - p_key
   where id = p_proposal_id and failures ? p_key;
  return jsonb_build_object('ok', true);
end;
$$;

-- ============================================================================
-- 4. FUNCTION ACCESS
-- New functions are open to everyone by default, so close each one, then open it to the server.
-- finish_delivery kept its old signature, so its permissions carry over unchanged.
-- ============================================================================

-- Activity log writer: closed to browser roles.
revoke all on function public.log_event(uuid, uuid, text, text, text, text) from public, anon, authenticated;
-- Activity log writer: the server may use it.
grant execute on function public.log_event(uuid, uuid, text, text, text, text) to service_role;
-- Role check: closed to browser roles.
revoke all on function public.check_role(uuid, uuid, text, text) from public, anon, authenticated;
-- Role check: the server may use it.
grant execute on function public.check_role(uuid, uuid, text, text) to service_role;
-- Refusal helper: closed to browser roles.
revoke all on function public.refuse_action(uuid, uuid, text, text, text) from public, anon, authenticated;
-- Refusal helper: the server may use it.
grant execute on function public.refuse_action(uuid, uuid, text, text, text) to service_role;
-- Claude call limit: closed to browser roles.
revoke all on function public.reserve_claude_call(uuid, uuid, text, integer) from public, anon, authenticated;
-- Claude call limit: the server may use it.
grant execute on function public.reserve_claude_call(uuid, uuid, text, integer) to service_role;
-- Creating proposals: closed to browser roles.
revoke all on function public.create_proposal(uuid, uuid, jsonb, text, jsonb, jsonb) from public, anon, authenticated;
-- Creating proposals: the server may use it.
grant execute on function public.create_proposal(uuid, uuid, jsonb, text, jsonb, jsonb) to service_role;
-- Changing sections: closed to browser roles.
revoke all on function public.save_section(uuid, uuid, integer, text, text, text, text, jsonb) from public, anon, authenticated;
-- Changing sections: the server may use it.
grant execute on function public.save_section(uuid, uuid, integer, text, text, text, text, jsonb) to service_role;
-- Approval steps: closed to browser roles.
revoke all on function public.change_proposal_status(uuid, uuid, integer, text, text) from public, anon, authenticated;
-- Approval steps: the server may use it.
grant execute on function public.change_proposal_status(uuid, uuid, integer, text, text) to service_role;
-- Starting a delivery: closed to browser roles.
revoke all on function public.begin_delivery(uuid, uuid, text, text) from public, anon, authenticated;
-- Starting a delivery: the server may use it.
grant execute on function public.begin_delivery(uuid, uuid, text, text) to service_role;
-- Failure banners: closed to browser roles.
revoke all on function public.record_failure(uuid, uuid, text, text, text, text, jsonb) from public, anon, authenticated;
-- Failure banners: the server may use it.
grant execute on function public.record_failure(uuid, uuid, text, text, text, text, jsonb) to service_role;
-- Success log: closed to browser roles.
revoke all on function public.record_success(uuid, uuid, text, text, text) from public, anon, authenticated;
-- Success log: the server may use it.
grant execute on function public.record_success(uuid, uuid, text, text, text) to service_role;

commit;

-- Tell Supabase's API to notice the changes straight away.
notify pgrst, 'reload schema';
