// Generates a single-transaction, rolled-back SQL test for 2026-12-08-circle-r2-forum.sql, in the pattern of test-circle-r1.mjs.
// Synthetic data only. Run the generated file in the SQL editor of an EMPTY scratch Supabase project or branch: it applies the Release 1
// migration and then the Release 2 migration inside the transaction, runs the checks as the real anon / authenticated roles, and rolls everything back.
// Never run it on the live Circle project or the shared project. That run is the AUTHORITY for grants: the PGlite harness
// (test-circle-r2-pglite.mjs) is a faster loop on a stubbed Supabase, not a substitute.
import {readFileSync, writeFileSync} from 'node:fs';
const strip = f => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/^begin;$/m, '').replace(/^commit;$/m, '');
const r1 = strip('./2026-12-07-circle-r1-requests-auth.sql');
const r2 = readFileSync(process.env.R2_SQL || new URL('./2026-12-08-circle-r2-forum.sql', import.meta.url), 'utf8').replace(/^begin;$/m, '').replace(/^commit;$/m, '');
const fixture = JSON.parse(readFileSync(new URL('../../tests/fixtures/identifier-screen.json', import.meta.url), 'utf8'));
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [MOD, A, B, C, NM] = [U(1), U(2), U(3), U(4), U(8)];
const as = id => `select set_config('request.jwt.claims', json_build_object('sub','${id}','role','authenticated')::text, true), set_config('request.jwt.claim.sub','${id}',true);`;
const raises = (call, code, label, msg) => `do $$ begin begin perform ${call}; raise exception 'FAIL ${label}'; exception when ${code} then ${msg ? `if sqlerrm <> '${msg}' then raise exception 'FAIL ${label}: wrong message %', sqlerrm; end if;` : 'null;'} end; end $$;`;
const arr = a => `array[${a.map(x => `'${x}'`).join(',')}]::text[]`;
// an empty dollar-quoted string would contain two adjacent dollar signs and end the enclosing DO block
const dq = t => (t === '' ? "''" : `$fx$${t}$fx$`);
const shouldFlag = fixture.should_flag.map(c => `(${dq(c.text)}, ${arr(c.flags)})`).join(',\n  ');
const shouldPass = [...fixture.should_pass, ...fixture.known_misses].map(c => `(${dq(c.text)})`).join(',\n  ');
const readFns = ['forum_state()', 'forum_boards()', 'forum_threads(text,timestamptz,uuid,integer,text,text)', 'forum_thread(uuid,timestamptz,uuid,integer)', 'forum_waiting(integer,timestamptz,uuid)'];
const writeFns = ['forum_post_thread(text,text,text,text,text,text,text)', 'forum_post_reply(uuid,text)', 'forum_vote(uuid,boolean)', 'forum_report(text,uuid,text)', 'forum_delete_own(text,uuid)',
  'forum_mod_queue(integer,timestamptz,uuid)', 'forum_mod_decide(text,uuid,text)', 'forum_mod_set_status(uuid,text)', 'forum_mod_set_review(uuid,text)'];
const post = (title, body = 'A fine body.', board = 'ideas') => `public.forum_post_thread('${board}','discussion','mymedkitt',null,null,'${title}','${body}')`;
const test = `begin;
${r1}
${r2}
create temp table kv(k text primary key, v text);
grant all on kv to anon, authenticated;
insert into circle_private.config(secret_hash) values (sha256(convert_to(repeat('a',64),'UTF8')));
insert into auth.users(id,aud,role,email,email_confirmed_at) values
 ('${MOD}','authenticated','authenticated','mod@example.invalid',now()), ('${A}','authenticated','authenticated','a@example.invalid',now()),
 ('${B}','authenticated','authenticated','b@example.invalid',now()), ('${C}','authenticated','authenticated','c@example.invalid',now()),
 ('${NM}','authenticated','authenticated','nm@example.invalid',now());
insert into public.members(user_id,display_name,role_label,first_post_approved) values
 ('${MOD}','Mod Person','Physician',false), ('${A}','Member A','Nurse',false), ('${B}','Member B','Pharmacist',true), ('${C}','Member C','Student',true);
insert into public.moderators(user_id) values ('${MOD}');
insert into circle_private.threads(id,board_slug,author_id,app_tag,title,body,state,status,created_at) values
 ('${U(101)}','ideas','${B}','mymedkitt','Seed idea','Seed body.','live','open',now()-interval '2 days'),
 ('${U(102)}','cases-and-medicine','${C}','my-vertigo-app','Seed case','Seed body.','live',null,now()-interval '2 days');
insert into circle_private.replies(thread_id,author_id,body,state,created_at) values ('${U(101)}','${C}','Seed reply.','live',now()-interval '2 days');
insert into circle_private.votes(thread_id,user_id) values ('${U(101)}','${C}');
insert into circle_private.reports(target_kind,target_id,reporter_id,reason) values ('thread','${U(102)}','${B}','seed');
insert into circle_private.mod_log(moderator_id,action,target_kind,target_id) values ('${MOD}','approve','thread','${U(101)}');

-- 1. screen fixture (the same file the browser screen is tested with)
do $$ declare r record; begin
 for r in select * from (values
  ${shouldFlag}
 ) as v(t, f) loop
   if circle_private.screen_text(r.t) is distinct from r.f then raise exception 'FAIL screen flag: % got % want %', r.t, circle_private.screen_text(r.t), r.f; end if;
 end loop;
 for r in select * from (values
  ${shouldPass}
 ) as v(t) loop
   if cardinality(circle_private.screen_text(r.t)) <> 0 then raise exception 'FAIL screen pass: % got %', r.t, circle_private.screen_text(r.t); end if;
 end loop;
end $$;

-- 2. grants (the authority: run on the real Supabase default privileges)
do $$ declare f text; begin
 foreach f in array ${arr(readFns)} loop
   if not has_function_privilege('anon', 'public.' || f, 'EXECUTE') or not has_function_privilege('authenticated', 'public.' || f, 'EXECUTE') then raise exception 'FAIL read fn grant %', f; end if;
 end loop;
 foreach f in array ${arr(writeFns)} loop
   if has_function_privilege('anon', 'public.' || f, 'EXECUTE') or not has_function_privilege('authenticated', 'public.' || f, 'EXECUTE') then raise exception 'FAIL write fn grant %', f; end if;
 end loop;
 if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'circle_private' and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE'))) then raise exception 'FAIL circle_private function reachable'; end if;
 if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname in ('circle_private') and c.relkind in ('r','v','S')
              and (has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))) then raise exception 'FAIL circle_private table reachable'; end if;
 if has_table_privilege('anon', 'public.public_profiles', 'SELECT') or has_table_privilege('authenticated', 'public.public_profiles', 'SELECT') then raise exception 'FAIL public_profiles still granted'; end if;
 -- any function in public that anon or authenticated can execute must be one this suite knows about
 if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'forum\\_%' and p.prokind = 'f'
              and has_function_privilege('anon', p.oid, 'EXECUTE') and p.proname not in ('forum_state','forum_boards','forum_threads','forum_thread','forum_waiting')) then raise exception 'FAIL unlisted forum function reachable by anon'; end if;
 if (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'forum\\_%') <> ${readFns.length + writeFns.length} then raise exception 'FAIL forum function count changed: add the new function to this test'; end if;
end $$;
set local role anon;
do $$ begin begin perform 1 from public.public_profiles; raise exception 'FAIL anon reads public_profiles'; exception when insufficient_privilege then null; end; end $$;
${['boards', 'threads', 'replies', 'votes', 'reports', 'mod_log'].map(t => `do $$ begin begin perform 1 from circle_private.${t}; raise exception 'FAIL anon reads ${t}'; exception when insufficient_privilege then null; end; end $$;`).join('\n')}
reset role;
set local role authenticated;
${as(B)}
${['boards', 'threads', 'replies', 'votes', 'reports', 'mod_log'].map(t => `do $$ begin begin perform 1 from circle_private.${t}; raise exception 'FAIL member reads ${t}'; exception when insufficient_privilege then null; end; begin insert into circle_private.${t} default values; raise exception 'FAIL member inserts ${t}'; exception when insufficient_privilege then null; end; end $$;`).join('\n')}
reset role;

-- 3. closed gate: rows exist in every table, and nothing leaks to anon or to an approved member who is not a tester
set local role anon;
do $$ declare closed jsonb := '{"open": false, "items": [], "next": null}'; begin
 if public.forum_boards() <> closed or public.forum_threads(null,null,null,20,null,null) <> closed or public.forum_waiting(20,null,null) <> closed
    or public.forum_thread('${U(101)}',null,null,50) <> closed or public.forum_thread('${U(777)}',null,null,50) <> closed then raise exception 'FAIL anon closed reads'; end if;
 if public.forum_state() <> '{"open": false, "can_post": false, "is_moderator": false}' then raise exception 'FAIL anon state'; end if;
end $$;
reset role;
set local role authenticated;
${as(B)}
do $$ declare closed jsonb := '{"open": false, "items": [], "next": null}'; begin
 if public.forum_boards() <> closed or public.forum_threads(null,null,null,20,null,null) <> closed or public.forum_waiting(20,null,null) <> closed
    or public.forum_thread('${U(101)}',null,null,50) <> closed then raise exception 'FAIL member closed reads'; end if;
end $$;
${raises(post('Closed'), 'insufficient_privilege', 'member closed post', 'forum_closed')}
${raises(`public.forum_post_reply('${U(101)}','x')`, 'insufficient_privilege', 'member closed reply (real id)', 'forum_closed')}
${raises(`public.forum_post_reply('${U(777)}','x')`, 'insufficient_privilege', 'member closed reply (missing id)', 'forum_closed')}
${raises(`public.forum_vote('${U(101)}',true)`, 'insufficient_privilege', 'member closed vote', 'forum_closed')}
${raises(`public.forum_report('thread','${U(102)}','x')`, 'insufficient_privilege', 'member closed report', 'forum_closed')}
${raises(`public.forum_delete_own('thread','${U(101)}')`, 'insufficient_privilege', 'member closed delete', 'forum_closed')}
${raises(`public.forum_mod_queue(10,null,null)`, 'insufficient_privilege', 'member mod queue', 'unauthorized')}
${as(NM)}
${raises(post('Closed'), 'insufficient_privilege', 'non-member closed post', 'forum_closed')}
${as(MOD)}
do $$ begin
 if (public.forum_threads(null,null,null,20,null,null)->>'open') <> 'true' or jsonb_array_length(public.forum_threads(null,null,null,20,null,null)->'items') <> 2 then raise exception 'FAIL moderator reads while closed'; end if;
end $$;
reset role;
update circle_private.config set forum_testers = array['${A}']::uuid[];
set local role authenticated;
${as(A)}
do $$ begin if public.forum_state() <> '{"open": true, "can_post": true, "is_moderator": false}' then raise exception 'FAIL tester state'; end if; end $$;
${as(B)}
do $$ begin if (public.forum_state()->>'open') <> 'false' then raise exception 'FAIL non-tester state'; end if; end $$;
reset role;
update circle_private.config set forum_testers = '{}';

-- 4. open the gate: first post held, approval flips the flag, later posts live, screen holds, moderator skips the first-post hold
update circle_private.config set forum_open = true;
set local role authenticated;
${as(A)}
do $$ declare r jsonb; begin
 r := ${post('First idea from A')};
 if r->>'state' <> 'pending' or r->>'hold_reason_plain' not like '%waits for the owner%' then raise exception 'FAIL first post held: %', r; end if;
 insert into kv values ('first', r->>'id');
end $$;
${raises(post('Second too soon'), 'raise_exception', 'burst limit') .replace("raise_exception", "SQLSTATE '54000'")}
${as(MOD)}
do $$ declare r jsonb; begin
 r := public.forum_mod_decide('thread', (select v::uuid from kv where k='first'), 'approve');
 if r->>'state' <> 'live' then raise exception 'FAIL approve'; end if;
 r := ${post('Moderator thread')};
 if r->>'state' <> 'live' then raise exception 'FAIL moderator skips the first-post hold'; end if;
 begin perform public.forum_mod_decide('thread', (select v::uuid from kv where k='first'), 'approve'); raise exception 'FAIL approve twice';
 exception when sqlstate '55000' then null; end;
 begin perform public.forum_mod_decide('thread', '${U(101)}', 'restore'); raise exception 'FAIL restore a live post with no reports';
 exception when sqlstate '55000' then null; end;
end $$;
reset role;
update circle_private.threads set created_at = created_at - interval '1 minute' where author_id = '${MOD}';
set local role authenticated;
${as(MOD)}
do $$ declare r jsonb; begin
 r := ${post('Moderator thread with an id', 'MRN 1234567 written down.')};
 if r->>'state' <> 'pending' then raise exception 'FAIL moderator is still screened'; end if;
end $$;
reset role;
do $$ begin if not (select first_post_approved from public.members where user_id = '${A}') then raise exception 'FAIL approval did not flip first_post_approved'; end if; end $$;
update circle_private.threads set created_at = created_at - interval '1 minute' where author_id in ('${A}','${MOD}');
set local role authenticated;
${as(A)}
do $$ declare r jsonb; begin
 r := ${post('Later idea from A')};
 if r->>'state' <> 'live' or r->'hold_reason_plain' <> 'null'::jsonb then raise exception 'FAIL later post live: %', r; end if;
 insert into kv values ('later', r->>'id');
end $$;

-- 5. replies, counts, votes, reports, removal
${as(C)}
do $$ declare r jsonb; t jsonb; begin
 r := public.forum_post_reply((select v::uuid from kv where k='later'), 'A reply from C.');
 if r->>'state' <> 'live' then raise exception 'FAIL reply live'; end if;
 insert into kv values ('reply', r->>'id');
 t := public.forum_thread((select v::uuid from kv where k='later'), null, null, 50)->'items'->0;
 if (t->>'reply_count')::int <> 1 or t->>'first_reply_at' is null then raise exception 'FAIL counts after reply: %', t; end if;
 if exists (select 1 from jsonb_array_elements(public.forum_waiting(50,null,null)->'items') i where i->>'id' = (select v from kv where k='later')) then raise exception 'FAIL waiting after reply'; end if;
 r := public.forum_vote((select v::uuid from kv where k='later'), true);
 if (r->>'vote_count')::int <> 1 then raise exception 'FAIL vote'; end if;
 r := public.forum_vote((select v::uuid from kv where k='later'), false);
 if (r->>'vote_count')::int <> 0 then raise exception 'FAIL unvote'; end if;
end $$;
${raises(`public.forum_vote('${U(102)}', true)`, 'no_data_found', 'vote on a board without status').replace('no_data_found', "SQLSTATE 'P0002'")}
${as(B)}
do $$ declare r jsonb; t jsonb; begin
 r := public.forum_report('reply', (select v::uuid from kv where k='reply'), 'off topic');
 if r <> '{"state": "received", "hold_reason_plain": null}' then raise exception 'FAIL report reply'; end if;
 t := public.forum_thread((select v::uuid from kv where k='later'), null, null, 50)->'items'->0;
 if (t->>'reply_count')::int <> 0 or jsonb_array_length(t->'replies') <> 0 then raise exception 'FAIL hidden reply still counted: %', t; end if;
end $$;
${raises(`public.forum_report('reply', (select v::uuid from kv where k='reply'), 'again')`, 'no_data_found', 'report a hidden reply').replace('no_data_found', "SQLSTATE 'P0002'")}
${raises(`public.forum_report('thread', (select v::uuid from kv where k='later'), 'call 512-555-0142')`, 'invalid_parameter_value', 'report reason screened')}
${as(MOD)}
do $$ declare t jsonb; q jsonb; begin
 q := public.forum_mod_queue(50, null, null);
 if not exists (select 1 from jsonb_array_elements(q->'items') i where i->>'id' = (select v from kv where k='reply') and i->>'held_because' = 'report') then raise exception 'FAIL queue shows hidden reply'; end if;
 perform public.forum_mod_decide('reply', (select v::uuid from kv where k='reply'), 'restore');
 t := public.forum_thread((select v::uuid from kv where k='later'), null, null, 50)->'items'->0;
 if (t->>'reply_count')::int <> 1 then raise exception 'FAIL restore recount'; end if;
 perform public.forum_mod_decide('reply', (select v::uuid from kv where k='reply'), 'remove');
 t := public.forum_thread((select v::uuid from kv where k='later'), null, null, 50)->'items'->0;
 if (t->>'reply_count')::int <> 0 then raise exception 'FAIL removed reply still counted'; end if;
 begin perform public.forum_mod_decide('reply', (select v::uuid from kv where k='reply'), 'restore'); raise exception 'FAIL removed is terminal'; exception when sqlstate '55000' then null; end;
 perform public.forum_mod_decide('thread', (select v::uuid from kv where k='later'), 'remove');
 if public.forum_thread((select v::uuid from kv where k='later'), null, null, 50) <> '{"open": true, "items": [], "next": null}' then raise exception 'FAIL removed thread readable'; end if;
end $$;
reset role;
do $$ begin
 if exists (select 1 from circle_private.threads where state = 'removed' and (title is not null or body is not null or source_ref is not null or consult_ref is not null)) then raise exception 'FAIL removal left text'; end if;
 if exists (select 1 from circle_private.replies where state = 'removed' and body is not null) then raise exception 'FAIL removal left reply text'; end if;
 if exists (select 1 from circle_private.reports where resolved_at is not null and reason is not null) then raise exception 'FAIL resolved report kept its reason'; end if;
 begin update circle_private.mod_log set action = 'x'; raise exception 'FAIL mod_log updatable'; exception when sqlstate '55000' then null; end;
end $$;

-- 6. a reader never sees an identifier key or a member id
do $$ declare t text; begin
 t := coalesce((select string_agg(public.forum_threads(null,null,null,50,null,null)::text || public.forum_waiting(50,null,null)::text, ' ') ), '');
 if t ~* '"(user_id|author_id|email|hold_reason|reporter[a-z_]*)"' or t like '%${MOD}%' or t like '%${A}%' or t like '%${B}%' or t like '%${C}%' then raise exception 'FAIL reader output carries an identifier'; end if;
end $$;

select 'PASS: circle r2 forum gate, grants, screen fixture, holds, transitions, counts, reports' as result;
rollback;
`;
writeFileSync(new URL('./circle-r2-test.generated.sql', import.meta.url), test);
console.log('wrote scripts/sql/circle-r2-test.generated.sql');
