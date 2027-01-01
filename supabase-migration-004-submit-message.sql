-- supabase-migration-004-submit-message.sql — lets a salesperson send a message with a submission.
-- Run once in the Supabase SQL Editor, after migration 003. Running it twice is harmless.
--
-- What it changes: the approval function used to save a note only for approve and reject. It now
-- saves one for submit too, so the salesperson can answer a rejection. Nothing else is different.
-- Existing data: no table or row is changed or deleted.
-- Access (RLS): "create or replace" keeps the permissions already set, so only our server
-- (service_role) can call this function. The browser still cannot reach it.

begin;

create or replace function public.change_proposal_status(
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
          case when p_action in ('submit', 'approve', 'reject') then v_note end); -- changed: 'submit' added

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

comment on column public.approvals.note is
  'Message sent with a submission, or the approver note (required to reject). Internal only.';

commit;
