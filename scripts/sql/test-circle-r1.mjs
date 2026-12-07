// Generates a single-transaction, rolled-back SQL test for 2026-12-07-circle-r1-requests-auth.sql.
// Synthetic data only. Run the generated file on an EMPTY scratch Supabase project or branch (it applies the
// migration inside the transaction and rolls everything back). Never run it on the shared project.
import {readFileSync,writeFileSync} from 'node:fs';
const migration=readFileSync(new URL('./2026-12-07-circle-r1-requests-auth.sql',import.meta.url),'utf8').replace(/^begin;$/m,'').replace(/^commit;$/m,'');
const KEY="select set_config('request.headers',json_build_object('x-circle-key',repeat('a',64))::text,true);";
const expect=(call,code,label)=>`do $$ begin begin perform ${call}; raise exception 'FAIL ${label}'; exception when ${code} then null; end; end $$;`;
const asUser=id=>`select set_config('request.jwt.claims',json_build_object('sub','${id}','role','authenticated')::text,true), set_config('request.jwt.claim.sub','${id}',true);`;
const submit=(email,ip,name='Test Person')=>`circle_submit_request('${email}','${name}','Nurse','Test Hospital','Because.','${ip}')`;
const test=`begin;
${migration}
create temp table kv(k text primary key, v text);
insert into circle_private.config(secret_hash) values (sha256(convert_to(repeat('a',64),'UTF8')));
insert into auth.users(id,aud,role,email,email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000a1','authenticated','authenticated','stranger@example.invalid',now()),
 ('00000000-0000-0000-0000-0000000000a2','authenticated','authenticated','member@example.invalid',now());

-- 1. capability header
select set_config('request.headers','{}',true);
${expect(submit('x@example.invalid','iphash-capability-0'),'insufficient_privilege','missing capability')}
select set_config('request.headers',json_build_object('x-circle-key',repeat('b',64))::text,true);
${expect(submit('x@example.invalid','iphash-capability-0'),'insufficient_privilege','wrong capability')}
${KEY}

-- 2. anon cannot read private tables, members, or call member RPCs
set local role anon;
${expect('count(*) from circle_private.requests','insufficient_privilege','anon reads requests').replace('perform count(*) from','perform 1 from')}
do $$ begin begin perform 1 from public.members; raise exception 'FAIL anon reads members'; exception when insufficient_privilege then null; end; end $$;
do $$ begin begin perform 1 from public.moderators; raise exception 'FAIL anon reads moderators'; exception when insufficient_privilege then null; end; end $$;
${expect('circle_me()','insufficient_privilege','anon circle_me')}
${expect("circle_update_profile('A','Nurse')",'insufficient_privilege','anon update profile')}
${expect('circle_mod_requests()','insufficient_privilege','anon mod requests')}
${expect("circle_before_user_created('{}'::jsonb)",'insufficient_privilege','anon hook')}
reset role;
do $$ begin
 if has_function_privilege('anon','public.circle_before_user_created(jsonb)','EXECUTE') or has_function_privilege('authenticated','public.circle_before_user_created(jsonb)','EXECUTE')
   or not has_function_privilege('supabase_auth_admin','public.circle_before_user_created(jsonb)','EXECUTE') then raise exception 'FAIL hook grants'; end if;
 if has_function_privilege('authenticated','public.circle_submit_request(text,text,text,text,text,text)','EXECUTE') or has_function_privilege('authenticated','public.circle_claim_mail(integer,text)','EXECUTE') then raise exception 'FAIL authenticated server rpc'; end if;
 if exists (select 1 from information_schema.columns where table_schema='public' and table_name='members' and column_name ilike '%mail%') then raise exception 'FAIL members has email column'; end if;
end $$;

-- 3. submit, duplicate/cooldown, mail queued once
set local role anon;
select ${submit('Req1@Example.invalid','iphash-aaaaaaaaaaaa')};
select ${submit('req1@example.invalid','iphash-aaaaaaaaaaaa')};
reset role;
do $$ begin
 if (select count(*) from circle_private.mail where kind='confirm')<>1 then raise exception 'FAIL one confirm mail'; end if;
 if ${submit('req1@example.invalid','iphash-aaaaaaaaaaaa')} <> 'cooldown' then raise exception 'FAIL cooldown'; end if;
 if (select email::text from circle_private.requests)<>'req1@example.invalid' then raise exception 'FAIL normalized email'; end if;
end $$;

-- 4. tokens are minted at claim and stored as digests only
do $$ declare j record; begin
 select * into j from circle_claim_mail(1,'confirm');
 if j.token is null or j.kind<>'confirm' or j.recipient<>'req1@example.invalid' then raise exception 'FAIL confirm claim'; end if;
 insert into kv values ('confirm',j.token);
 if not exists (select 1 from circle_private.tokens where digest=sha256(convert_to(j.token,'UTF8')) and purpose='confirm' and expires_at between now()+interval '6 days 23 hours' and now()+interval '7 days 1 hour') then raise exception 'FAIL token digest/ttl'; end if;
 if exists (select 1 from circle_private.tokens where digest=convert_to(j.token,'UTF8')) then raise exception 'FAIL raw token stored'; end if;
 if (select count(*) from circle_claim_mail(1,'confirm'))<>0 then raise exception 'FAIL double claim'; end if;
 perform circle_finish_mail(j.id,j.lease_token,'accepted','receipt');
end $$;

-- 5. confirm: single use, bad token, expiry
do $$ declare tok text := (select v from kv where k='confirm'); begin
 if circle_confirm('short')<>'not_found' or circle_confirm(repeat('A',43))<>'not_found' then raise exception 'FAIL bad token'; end if;
 if circle_confirm(tok)<>'confirmed' then raise exception 'FAIL confirm'; end if;
 if circle_confirm(tok)<>'already_confirmed' then raise exception 'FAIL repeat confirm'; end if;
 if (select count(*) from circle_private.mail where kind='owner_request')<>1 then raise exception 'FAIL owner mail queued once'; end if;
end $$;
do $$ declare rid uuid; tok text; begin
 perform ${submit('exp@example.invalid','iphash-bbbbbbbbbbbb')};
 select id into rid from circle_private.requests where email='exp@example.invalid';
 tok := circle_private.mint_token(rid,'confirm',interval '7 days');
 update circle_private.tokens set expires_at=now()-interval '1 minute' where digest=sha256(convert_to(tok,'UTF8'));
 if circle_confirm(tok)<>'expired' then raise exception 'FAIL expired confirm'; end if;
 if (select state from circle_private.requests where id=rid)<>'unconfirmed' then raise exception 'FAIL expired moved state'; end if;
end $$;

-- 5b. confirm preview does not consume; a resubmission that rewrites the fields kills the old confirm link
do $$ declare rid uuid; tok text; p jsonb; begin
 select id into rid from circle_private.requests where email='exp@example.invalid';
 tok := circle_private.mint_token(rid,'confirm',interval '7 days');
 p := circle_confirm_preview(tok);
 if p->>'status'<>'ok' or p->>'display_name'<>'Test Person' or p->>'role_label'<>'Nurse' or p ? 'workplace' or p ? 'reason' or p ? 'email' then raise exception 'FAIL confirm preview'; end if;
 if (select used_at from circle_private.tokens where digest=sha256(convert_to(tok,'UTF8'))) is not null then raise exception 'FAIL preview consumed'; end if;
 if circle_confirm_preview('short')->>'status'<>'not_found' then raise exception 'FAIL preview bad token'; end if;
 update circle_private.mail set created_at=now()-interval '25 hours' where request_id=rid and kind='confirm';
 if ${submit('exp@example.invalid','iphash-dddddddddddd','Changed Name')} <> 'new' then raise exception 'FAIL resubmit'; end if;
 if (select display_name from circle_private.requests where id=rid)<>'Changed Name' then raise exception 'FAIL fields rewritten'; end if;
 if circle_confirm_preview(tok)->>'status'<>'not_found' then raise exception 'FAIL old preview alive'; end if;
 if circle_confirm(tok)<>'not_found' then raise exception 'FAIL old confirm link alive'; end if;
 if (select state from circle_private.requests where id=rid)<>'unconfirmed' then raise exception 'FAIL old link confirmed'; end if;
end $$;

-- 6. decision: preview does not consume; approve once; repeats and opposite action refused
do $$ declare j record; d jsonb; n0 int; begin
 select * into j from circle_claim_mail(1,'owner_request');
 if j.token is null or j.detail->>'email'<>'req1@example.invalid' then raise exception 'FAIL owner claim'; end if;
 insert into kv values ('decide',j.token);
 d := circle_decision(j.token,'preview');
 if d->>'status'<>'ok' or d->'request'->>'role_label'<>'Nurse' then raise exception 'FAIL preview'; end if;
 d := circle_decision(j.token,'preview');
 if d->>'status'<>'ok' or exists (select 1 from circle_private.tokens where used_at is not null and purpose='decide') then raise exception 'FAIL preview consumed'; end if;
 d := circle_decision(j.token,'approve');
 if d->>'status'<>'ok' or d->>'state'<>'approved' then raise exception 'FAIL approve'; end if;
 if not exists (select 1 from circle_private.approved_emails where email='req1@example.invalid') then raise exception 'FAIL approved list'; end if;
 if (select count(*) from circle_private.mail where kind='invite')<>1 then raise exception 'FAIL invite queued'; end if;
 d := circle_decision(j.token,'approve');
 if d->>'status'<>'already' or d->>'state'<>'approved' or d->>'decided_at' is null then raise exception 'FAIL repeat approve'; end if;
 d := circle_decision(j.token,'decline');
 if d->>'status'<>'already' or d->>'state'<>'approved' then raise exception 'FAIL opposite action'; end if;
 if (select count(*) from circle_private.mail where kind='invite')<>1 then raise exception 'FAIL second invite'; end if;
 if circle_decision(repeat('A',43),'preview')->>'status'<>'not_found' then raise exception 'FAIL decision bad token'; end if;
end $$;
-- decline path and expiry
do $$ declare rid uuid; tok text; d jsonb; begin
 insert into circle_private.requests(email,display_name,role_label,state,confirmed_at) values ('dec@example.invalid','Dec','Other','pending',now()) returning id into rid;
 tok := circle_private.mint_token(rid,'decide',interval '14 days');
 d := circle_decision(tok,'decline');
 if d->>'state'<>'declined' or exists (select 1 from circle_private.approved_emails where email='dec@example.invalid') or exists (select 1 from circle_private.mail where request_id=rid and kind='invite') then raise exception 'FAIL decline'; end if;
 if circle_decision(tok,'approve')->>'status'<>'already' then raise exception 'FAIL approve after decline'; end if;
 if ${submit('dec@example.invalid','iphash-cccccccccccc')} <> 'cooldown' then raise exception 'FAIL declined re-entry'; end if;
 insert into circle_private.requests(email,display_name,role_label,state,confirmed_at) values ('late@example.invalid','Late','Other','pending',now()) returning id into rid;
 tok := circle_private.mint_token(rid,'decide',interval '14 days');
 update circle_private.tokens set expires_at=now()-interval '1 second' where digest=sha256(convert_to(tok,'UTF8'));
 if circle_decision(tok,'approve')->>'status'<>'expired' then raise exception 'FAIL expired decision'; end if;
end $$;

-- 7. per-IP limit: 20/hour, another IP unaffected
do $$ declare i int; r text; begin
 for i in 1..20 loop perform ${submit("'||i||'ip@example.invalid".replace("'||i||'","' || i || '"),'iphash-limit-0000000')}; end loop;
 if ${submit('twentyfirst@example.invalid','iphash-limit-0000000')} <> 'ip_limited' then raise exception 'FAIL ip limit'; end if;
 if ${submit('other@example.invalid','iphash-limit-1111111')} <> 'new' then raise exception 'FAIL other ip blocked'; end if;
end $$;

-- 8. hook
do $$ begin
 if circle_before_user_created(jsonb_build_object('user',jsonb_build_object('email','nobody@example.invalid')))->'error'->>'http_code'<>'403' then raise exception 'FAIL hook refuse'; end if;
 if circle_before_user_created(jsonb_build_object('user',jsonb_build_object('email','Req1@Example.invalid')))<>'{}'::jsonb then raise exception 'FAIL hook allow'; end if;
 if circle_before_user_created(null)->'error'->>'http_code'<>'403' or circle_before_user_created('{}'::jsonb)->'error'->>'http_code'<>'403' then raise exception 'FAIL hook fail closed'; end if;
end $$;

-- 9. member rows: stranger gets nothing, approved user gets own row, isolation, suspended refused
update auth.users set email='req1@example.invalid' where id='00000000-0000-0000-0000-0000000000a2';
set local role authenticated;
${asUser('00000000-0000-0000-0000-0000000000a1')}
do $$ begin
 if circle_me() is not null then raise exception 'FAIL stranger got a member'; end if;
 begin perform circle_update_profile('Hacker','Nurse'); raise exception 'FAIL stranger update'; exception when insufficient_privilege then null; end;
 begin perform circle_mod_requests(); raise exception 'FAIL non-moderator'; exception when insufficient_privilege then null; end;
 begin perform 1 from circle_private.requests; raise exception 'FAIL authenticated private read'; exception when insufficient_privilege then null; end;
 begin insert into public.members(user_id,display_name,role_label) values ('00000000-0000-0000-0000-0000000000a1','X','Other'); raise exception 'FAIL direct insert'; exception when insufficient_privilege then null; end;
 null;
end $$;
${asUser('00000000-0000-0000-0000-0000000000a2')}
do $$ begin
 if circle_me()->>'display_name'<>'Test Person' then raise exception 'FAIL own row'; end if;
 if (select count(*) from public.members)<>1 then raise exception 'FAIL sees only own'; end if;
 if circle_update_profile('New Name','Educator')->>'display_name'<>'New Name' then raise exception 'FAIL profile edit'; end if;
 begin update public.members set status='active'; raise exception 'FAIL direct update'; exception when insufficient_privilege then null; end;
end $$;
${asUser('00000000-0000-0000-0000-0000000000a1')}
do $$ begin if (select count(*) from public.members)<>0 then raise exception 'FAIL other member row visible'; end if; end $$;
reset role;
update public.members set status='suspended';
set local role authenticated;
${asUser('00000000-0000-0000-0000-0000000000a2')}
${expect("circle_update_profile('Z','Nurse')",'insufficient_privilege','suspended write')}
reset role;
do $$ begin if exists (select 1 from public.public_profiles) then raise exception 'FAIL suspended in public profiles'; end if; end $$;

-- 10. owner cap and digest overflow
do $$ declare i int; rid uuid; j record; begin
 for i in 1..10 loop
   insert into circle_private.requests(email,display_name,role_label,state,confirmed_at) values ('cap'||i||'@example.invalid','Cap '||i,'Other','pending',now());
 end loop;
 delete from circle_private.mail where kind='owner_request';
 insert into circle_private.mail(kind,request_id,recipient,state,started_at) select 'owner_request',id,'owner','accepted',now() from circle_private.requests where email like 'cap%';
 insert into circle_private.requests(email,display_name,role_label,state,confirmed_at) values ('over@example.invalid','Over','Other','pending',now()) returning id into rid;
 insert into circle_private.mail(kind,request_id,recipient) values ('owner_request',rid,'owner');
 if (select count(*) from circle_claim_mail(5,'owner_request'))<>0 then raise exception 'FAIL cap not enforced'; end if;
 if (select state from circle_private.mail where request_id=rid)<>'held' then raise exception 'FAIL overflow held'; end if;
 if (circle_queue_maintenance()->>'digest')::int<>1 or (circle_queue_maintenance()->>'digest')::int<>0 then raise exception 'FAIL one digest per day'; end if;
 select * into j from circle_claim_mail(1,'owner_digest');
 if j.kind<>'owner_digest' or (j.detail->>'total')::int<>1 or jsonb_array_length(j.detail->'items')<>1 or j.detail->'items'->0->>'token' is null then raise exception 'FAIL digest'; end if;
end $$;

-- 11. purge removes exactly what the rules say
do $$ declare r jsonb; begin
 delete from circle_private.requests; delete from circle_private.tokens; delete from circle_private.mail; delete from circle_private.rate_buckets;
 insert into circle_private.requests(email,display_name,role_label,workplace,reason,state,created_at,submitted_at,decided_at,ip_hash) values
  ('u8@example.invalid','U','Other','w','r','unconfirmed',now()-interval '8 days',now()-interval '8 days',null,'h'),
  ('u1@example.invalid','U','Other','w','r','unconfirmed',now()-interval '1 day',now()-interval '1 day',null,'h'),
  ('d31@example.invalid','D','Other','w','r','declined',now()-interval '40 days',now()-interval '40 days',now()-interval '31 days','h'),
  ('d91@example.invalid','D','Other','w','r','declined',now()-interval '100 days',now()-interval '100 days',now()-interval '91 days','h'),
  ('d5@example.invalid','D','Other','w','r','declined',now()-interval '10 days',now()-interval '10 days',now()-interval '5 days','h'),
  ('a31@example.invalid','A','Other','w','r','approved',now()-interval '40 days',now()-interval '40 days',now()-interval '31 days','h'),
  ('a5@example.invalid','A','Other','w','r','approved',now()-interval '10 days',now()-interval '10 days',now()-interval '5 days','h'),
  ('u8r@example.invalid','U','Other','w','r','unconfirmed',now()-interval '8 days',now()-interval '1 day',null,'h'),
  ('p3@example.invalid','P','Other','w','r','pending',now()-interval '3 days',now()-interval '3 days',null,'h'),
  ('p1@example.invalid','P','Other','w','r','pending',now()-interval '1 day',now()-interval '1 day',null,'h');
 insert into circle_private.tokens(digest,request_id,purpose,expires_at) select sha256(convert_to('old','UTF8')),id,'confirm',now()-interval '8 days' from circle_private.requests where email='u1@example.invalid';
 insert into circle_private.tokens(digest,request_id,purpose,expires_at) select sha256(convert_to('new','UTF8')),id,'confirm',now()-interval '1 day' from circle_private.requests where email='u1@example.invalid';
 insert into circle_private.rate_buckets values ('k',now()-interval '49 hours',1),('k',now()-interval '1 hour',1);
 insert into circle_private.mail(kind,recipient,created_at) values ('confirm','a',now()-interval '91 days'),('confirm','b',now()-interval '1 day');
 r := circle_purge();
 if exists (select 1 from circle_private.requests where email in ('u8@example.invalid','d91@example.invalid')) then raise exception 'FAIL purge deletes'; end if;
 if (select count(*) from circle_private.requests)<>8 then raise exception 'FAIL purge kept'; end if;
 if exists (select 1 from circle_private.requests where email='d31@example.invalid' and (display_name is not null or workplace is not null or reason is not null or ip_hash is not null)) then raise exception 'FAIL declined nulled'; end if;
 if not exists (select 1 from circle_private.requests where email='d5@example.invalid' and reason is not null) then raise exception 'FAIL declined too early'; end if;
 if not exists (select 1 from circle_private.requests where email='a31@example.invalid' and workplace is null and reason is null and display_name='A') then raise exception 'FAIL approved nulling'; end if;
 if not exists (select 1 from circle_private.requests where email='a5@example.invalid' and reason is not null) then raise exception 'FAIL approved too early'; end if;
 if not exists (select 1 from circle_private.requests where email='u8r@example.invalid') then raise exception 'FAIL purge used created_at not submitted_at'; end if;
 if exists (select 1 from circle_private.requests where email='p3@example.invalid' and ip_hash is not null) or not exists (select 1 from circle_private.requests where email in ('p1@example.invalid','u1@example.invalid') and ip_hash is not null) then raise exception 'FAIL ip_hash 48h'; end if;
 if (select count(*) from circle_private.tokens)<>1 or (select count(*) from circle_private.rate_buckets)<>1 or (select count(*) from circle_private.mail)<>1 then raise exception 'FAIL purge tokens/buckets/mail'; end if;
end $$;
select 'PASS: circle r1 requests, auth hook, members, limits, tokens, purge' as result;
rollback;
`;
writeFileSync(new URL('./circle-r1-test.generated.sql',import.meta.url),test);
console.log('wrote scripts/sql/circle-r1-test.generated.sql');
