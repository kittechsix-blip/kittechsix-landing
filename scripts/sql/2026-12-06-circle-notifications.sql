-- Future requests only. No historical subscriber reads or backfill.
-- Apply after synthetic integration tests. Provision a SHA-256 capability digest separately.
begin;
create role circle_worker nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create schema if not exists circle_private;
revoke all on schema circle_private from public, anon, authenticated;
create table circle_private.config (singleton boolean primary key default true check(singleton), secret_hash bytea not null);
create table circle_private.outbox (
 id uuid primary key default gen_random_uuid(), email text not null unique,
 created_at timestamptz not null default now(),
 state text not null default 'pending' check(state in ('pending','sending','accepted','review','bounced','suppressed')),
 lease_token uuid, started_at timestamptz, provider_receipt text, finished_at timestamptz
);
alter table circle_private.config enable row level security;
alter table circle_private.outbox enable row level security;
revoke all on all tables in schema circle_private from public, anon, authenticated;

create function circle_private.authorize() returns void language plpgsql security definer set search_path='' as $$
declare supplied text; expected bytea;
begin
 supplied := coalesce(current_setting('request.headers',true),'{}')::jsonb ->> 'x-circle-key';
 select secret_hash into expected from circle_private.config where singleton;
 if supplied is null or length(supplied) < 43 or expected is null or sha256(convert_to(supplied,'UTF8')) <> expected then
   raise exception 'unauthorized' using errcode='42501';
 end if;
end $$;
revoke all on function circle_private.authorize() from public, anon, authenticated;

create function public.circle_enroll(address text) returns uuid language plpgsql security definer set search_path='' as $$
declare normalized text := lower(btrim(address)); job uuid;
begin
 perform circle_private.authorize();
 if normalized is null or length(normalized)>254 or normalized !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'invalid_address'; end if;
 -- Serialize only this small signup queue, ensuring repeats cannot consume the budget.
 perform pg_advisory_xact_lock(680416221);
 if (select count(*) from circle_private.outbox where created_at > now()-interval '1 hour') >= 30 then raise exception 'request_limit' using errcode='P0429'; end if;
 if exists(select 1 from circle_private.outbox where email=normalized) then return null; end if;
 insert into public.landing_emails(email,source) values(normalized,'educator-circle') on conflict do nothing;
 insert into circle_private.outbox(email) values(normalized) returning id into job;
 return job;
end $$;
revoke all on function public.circle_enroll(text) from public, anon, authenticated;
grant execute on function public.circle_enroll(text) to anon;

create function public.circle_claim(target_id uuid default null) returns table(id uuid,email text,created_at timestamptz,lease_token uuid)
language plpgsql security definer set search_path='' as $$
begin
 perform circle_private.authorize();
 update circle_private.outbox q set state='review' where q.state='sending' and q.started_at < now()-interval '10 minutes';
 return query
 with ready as (
   select q.id from circle_private.outbox q where q.state='pending' and (target_id is null or q.id=target_id)
   order by q.created_at for update skip locked limit 1
 )
 update circle_private.outbox q set state='sending',started_at=now(),lease_token=gen_random_uuid()
 from ready where q.id=ready.id returning q.id,q.email,q.created_at,q.lease_token;
end $$;
revoke all on function public.circle_claim(uuid) from public, anon, authenticated;
grant execute on function public.circle_claim(uuid) to anon;

create function public.circle_finish(job_id uuid,claim_token uuid,outcome text,receipt text default null) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform circle_private.authorize();
 if outcome is null or outcome not in ('accepted','review','bounced','suppressed') then raise exception 'invalid_outcome'; end if;
 if outcome='accepted' and (receipt is null or length(receipt)=0) then raise exception 'missing_receipt'; end if;
 update circle_private.outbox q set state=outcome,provider_receipt=left(receipt,512),finished_at=now()
 where q.id=job_id and q.lease_token=claim_token and q.state='sending';
 if not found then raise exception 'claim_not_current'; end if;
end $$;
revoke all on function public.circle_finish(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.circle_finish(uuid,uuid,text,text) to anon;
create function public.circle_status() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform circle_private.authorize();
 return (select jsonb_build_object('pending',count(*) filter(where state='pending'),'review',count(*) filter(where state in ('review','bounced','suppressed')),'sending',count(*) filter(where state='sending')) from circle_private.outbox);
end $$;
revoke all on function public.circle_status() from public, anon, authenticated;
grant execute on function public.circle_status() to anon;
-- Dedicated owner cannot read the existing subscriber table or any unrelated app data.
grant usage on schema public, circle_private to circle_worker;
grant select on circle_private.config to circle_worker;
grant select,insert,update on circle_private.outbox to circle_worker;
create policy circle_config_read on circle_private.config for select to circle_worker using(true);
create policy circle_queue_access on circle_private.outbox to circle_worker using(true) with check(true);
grant insert(email,source) on public.landing_emails to circle_worker;
create policy circle_membership_insert on public.landing_emails for insert to circle_worker with check(source='educator-circle');
grant circle_worker to current_user;
grant create on schema public,circle_private to circle_worker;
do $diagnose$ begin alter function circle_private.authorize() owner to circle_worker; exception when others then raise exception 'ownership failure: alter function circle_private.authorize() owner to circle_worker; executor %; original %',current_user,SQLERRM; end $diagnose$;
do $diagnose$ begin alter function public.circle_enroll(text) owner to circle_worker; exception when others then raise exception 'ownership failure: alter function public.circle_enroll(text) owner to circle_worker; executor %; original %',current_user,SQLERRM; end $diagnose$;
do $diagnose$ begin alter function public.circle_claim(uuid) owner to circle_worker; exception when others then raise exception 'ownership failure: alter function public.circle_claim(uuid) owner to circle_worker; executor %; original %',current_user,SQLERRM; end $diagnose$;
do $diagnose$ begin alter function public.circle_finish(uuid,uuid,text,text) owner to circle_worker; exception when others then raise exception 'ownership failure: alter function public.circle_finish(uuid,uuid,text,text) owner to circle_worker; executor %; original %',current_user,SQLERRM; end $diagnose$;
do $diagnose$ begin alter function public.circle_status() owner to circle_worker; exception when others then raise exception 'ownership failure: alter function public.circle_status() owner to circle_worker; executor %; original %',current_user,SQLERRM; end $diagnose$;
revoke create on schema public,circle_private from circle_worker;
revoke circle_worker from current_user;
commit;
