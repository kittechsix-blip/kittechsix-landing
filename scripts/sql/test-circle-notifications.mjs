// Generates a transaction-isolated SQL test. Uses synthetic data only, then rolls back.
import {readFileSync,writeFileSync} from 'node:fs';
const migration=readFileSync(new URL('./2026-12-06-circle-notifications.sql',import.meta.url),'utf8')
.replace(/^begin;$/m,'').replace(/^commit;$/m,'')
.replaceAll('circle_worker','circle_test_worker').replaceAll('schema public,','schema circle_test,').replaceAll('circle_private','circle_test_private').replaceAll('public.landing_emails','circle_test.landing_emails').replaceAll('public.circle_','circle_test.circle_');
const test=`begin;
create schema circle_test;
grant usage on schema circle_test to anon;
create table circle_test.landing_emails (id uuid default gen_random_uuid() primary key,email text unique not null,source text,created_at timestamptz default now());
alter table circle_test.landing_emails enable row level security;
${migration}
insert into circle_test_private.config(secret_hash) values(sha256(convert_to(repeat('a',64),'UTF8')));
select set_config('request.headers','{}',true);
do $$ begin
 begin perform circle_test.circle_enroll('missing@example.invalid'); raise exception 'FAIL missing capability'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.headers',json_build_object('x-circle-key',repeat('b',64))::text,true);
do $$ begin
 begin perform circle_test.circle_claim(null); raise exception 'FAIL wrong capability'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.headers',json_build_object('x-circle-key',repeat('a',64))::text,true);
insert into circle_test.landing_emails(email,source) values('cross@example.invalid','other-list');
set local role anon;
select circle_test.circle_enroll(' CROSS@example.invalid ');
select circle_test.circle_enroll('cross@example.invalid');
reset role;
do $$ declare job uuid; token uuid; n integer; begin
 if (select source from circle_test.landing_emails where email='cross@example.invalid') <> 'other-list' then raise exception 'FAIL membership changed'; end if;
 if (select count(*) from circle_test_private.outbox) <> 1 then raise exception 'FAIL duplicate'; end if;
 select id,lease_token into job,token from circle_test.circle_claim(null);
 select count(*) into n from circle_test.circle_claim(null);
 if n<>0 then raise exception 'FAIL double claim'; end if;
 begin perform circle_test.circle_finish(job,gen_random_uuid(),'accepted','receipt'); raise exception 'FAIL stale token'; exception when raise_exception then if SQLERRM <> 'claim_not_current' then raise; end if; end;
 perform circle_test.circle_finish(job,token,'accepted','receipt');
 if (select state from circle_test_private.outbox where id=job)<>'accepted' then raise exception 'FAIL completion'; end if;
 job:=circle_test.circle_enroll('timeout@example.invalid');
 perform circle_test.circle_claim(job);
 update circle_test_private.outbox set started_at=now()-interval '11 minutes' where id=job;
 perform circle_test.circle_claim(null);
 if (select state from circle_test_private.outbox where id=job)<>'review' then raise exception 'FAIL stale resend'; end if;
 if has_table_privilege('circle_test_worker','circle_test.landing_emails','SELECT') or has_table_privilege('circle_test_worker','circle_test.landing_emails','UPDATE') then raise exception 'FAIL broad worker'; end if;
 if exists(select 1 from pg_roles where rolname='circle_test_worker' and (rolsuper or rolbypassrls or rolcanlogin)) then raise exception 'FAIL role'; end if;
 if has_table_privilege('anon','circle_test_private.outbox','SELECT') or has_schema_privilege('anon','circle_test_private','USAGE') then raise exception 'FAIL public read'; end if;
 if has_function_privilege('authenticated','circle_test.circle_claim(uuid)','EXECUTE') then raise exception 'FAIL unrelated role'; end if;
end $$;
insert into circle_test_private.outbox(email) select 'limit'||n||'@example.invalid' from generate_series(1,28) n;
set local role anon;
do $$ begin
 begin perform circle_test.circle_enroll('new@example.invalid'); raise exception 'FAIL new limit'; exception when sqlstate 'P0429' then null; end;
 begin perform circle_test.circle_enroll('cross@example.invalid'); raise exception 'FAIL existing limit'; exception when sqlstate 'P0429' then null; end;
end $$;
reset role;
select 'PASS: capability, cross-source, duplicate, claim, lease, uncertain delivery, privileges' as result;
rollback;`;
writeFileSync(new URL('./circle-notifications-test.generated.sql',import.meta.url),test);
