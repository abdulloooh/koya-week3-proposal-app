-- supabase-migration-003-client-details.sql
-- Lets a salesperson correct client details on a draft. Run ONCE, after migration 002.
--
-- WHY: the client email may be left blank on the form, but sending needs one. Without this,
-- such a proposal could never be sent.
-- WHAT CHANGES: one new function. No table, row or existing permission is changed, and Row Level
-- Security (RLS) stays exactly as it was: browsers still cannot reach any table or function.

begin;

-- update_client_details: changes only the five heading details, on a draft. Everything else in the
-- intake stays as first entered, so there is always an original to compare the proposal with.
-- It raises the revision, so an approval can never apply to details the approver did not see.
create function public.update_client_details(
  p_proposal_id uuid, p_actor_id uuid, p_expected_revision integer, p_details jsonb
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_allowed constant text[] := array['client_name', 'client_email', 'company_name',
                                     'date_of_call', 'salesperson_name'];
  v_row public.proposals;
  v_denied jsonb;
  v_new jsonb;
  v_changed text;
begin
  -- Stop here unless this person's saved role allows the action.
  v_denied := public.check_role(p_proposal_id, p_actor_id, 'edit_client_details', 'salesperson');
  if v_denied is not null then return v_denied; end if;

  -- Lock the row, so two saves at the same moment take turns.
  select * into v_row from public.proposals where id = p_proposal_id for update;
  if not found then
    return public.refuse_action(p_proposal_id, p_actor_id, 'edit_client_details', 'not_found',
      'This proposal was not found.');
  end if;
  if v_row.status <> 'draft' then
    return public.refuse_action(p_proposal_id, p_actor_id, 'edit_client_details', 'locked',
      'This proposal is locked. Only drafts can be changed.');
  end if;
  if v_row.revision is distinct from p_expected_revision then
    return public.refuse_action(p_proposal_id, p_actor_id, 'edit_client_details', 'stale',
      'This proposal changed since you opened it. Refresh the page and try again.');
  end if;

  -- Keep only the allowed details, trimmed. Anything else that was sent is ignored.
  select v_row.intake || coalesce(jsonb_object_agg(d.key, trim(d.value)), '{}'::jsonb) into v_new
    from jsonb_each_text(p_details) as d where d.key = any (v_allowed);

  if coalesce(v_new ->> 'client_name', '') = '' or coalesce(v_new ->> 'company_name', '') = '' then
    return public.refuse_action(p_proposal_id, p_actor_id, 'edit_client_details', 'invalid',
      'Client name and company name are required.');
  end if;
  if coalesce(v_new ->> 'client_email', '') <> ''
     and v_new ->> 'client_email' !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    return public.refuse_action(p_proposal_id, p_actor_id, 'edit_client_details', 'invalid',
      'Enter a valid client email, or leave it blank.');
  end if;

  -- List WHICH details changed. The values stay out of the log because they are personal data.
  select string_agg(replace(k, '_', ' '), ', ') into v_changed from unnest(v_allowed) as k
   where v_new ->> k is distinct from v_row.intake ->> k;
  if v_changed is null then
    return jsonb_build_object('ok', true, 'revision', v_row.revision); -- nothing to save
  end if;

  update public.proposals set intake = v_new, revision = revision + 1, updated_at = now()
   where id = p_proposal_id returning * into v_row;
  perform public.log_event(p_proposal_id, p_actor_id, 'edit_client_details', 'success',
    'Client details changed: ' || v_changed, null);
  return jsonb_build_object('ok', true, 'revision', v_row.revision);
end;
$$;

-- New functions are open to everyone by default, so close this one to browser roles.
revoke all on function public.update_client_details(uuid, uuid, integer, jsonb) from public, anon, authenticated;
-- Then open it to our server only.
grant execute on function public.update_client_details(uuid, uuid, integer, jsonb) to service_role;

commit;

-- Tell Supabase's API to notice the new function straight away.
notify pgrst, 'reload schema';
