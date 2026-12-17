-- SeMIS v2.58 — 사이드바 메뉴 재구성 (운영 자료 1회 반영)
--
-- 대상: public.semis_store 의 key = 'menus' (메뉴 구성 한 건).
-- 하는 일: 묶음(그룹) 이름 · 순서, 각 메뉴의 소속 묶음 · 순서, 숨김 2건(출입증 관리 · 보안교육 관리).
-- 하지 않는 일: 메뉴 이름 · 아이콘 · 주소 · 열람 권한(vis) · 빠른 링크 설정 변경, 메뉴 삭제(빈 묶음 2개 제외), 업무 자료 변경.
-- 안전장치: 아래 표에 없는 메뉴가 하나라도 있으면 아무것도 바꾸지 않는다(0행). 그때는 표를 고쳐 다시 실행한다.
-- 되돌리기: 바꾸기 직전 값이 semis_store_history 에 90일 남는다 — 시스템 설정 › 데이터 관리 › 변경 이력에서 복원.
-- 코드 기본값(js/app.js defaultMenus)과 같은 구조다. tests/run-tests.cjs [MR05] 가 둘을 대조한다.

with grp(id, label, seq) as (values
  ('grp-work', '파트 업무', 10),
  ('grp-rule', '규정 · 기준', 20),
  ('grp-ssi', 'SSI · 보안서약', 30),
  ('grp-inspect', '보안 점검', 40),
  ('grp-branch', '조직 · 지점', 50),
  ('grp-pass', '출입증', 60),
  ('grp-equip', '보안장비', 70),
  ('grp-abnormal', '비정상 상황', 80),
  ('grp-ref', '참고 / 링크', 90)
),
plan(id, parent, seq) as (values
  ('dashboard', null, 0),
  ('schedule', null, 1),
  ('flight', null, 2),
  ('kpi', 'grp-work', 11),
  ('minutes', 'grp-work', 12),
  ('policy', 'grp-rule', 21),
  ('regs-own', 'grp-rule', 22),
  ('regs-intl', 'grp-rule', 23),
  ('iosa', 'grp-rule', 24),
  ('seclevel', 'grp-rule', 25),
  ('ssi', 'grp-ssi', 31),
  ('ref-agreement', 'grp-ssi', 32),
  ('insp-mgmt', 'grp-inspect', 41),
  ('insp-car', 'grp-inspect', 42),
  ('branches', 'grp-branch', 51),
  ('stn-officers', 'grp-branch', 52),
  ('supervisors', 'grp-branch', 53),
  ('certs', 'grp-branch', 54),
  ('contracts-mgmt', 'grp-branch', 55),
  ('mnmrtz0ilu5qh2', 'grp-branch', 56),
  ('training', 'grp-branch', 57),
  ('pass-docs', 'grp-pass', 61),
  ('mnmrtc6z370vif', 'grp-pass', 62),
  ('mnmrtc2cuxuxk3', 'grp-pass', 63),
  ('mnmrtc4npq8ozx', 'grp-pass', 64),
  ('mnmrtbxw18cvci', 'grp-pass', 65),
  ('passes', 'grp-pass', 66),
  ('equipment', 'grp-equip', 71),
  ('council', 'grp-equip', 72),
  ('billing', 'grp-equip', 73),
  ('mnmrqiz9e1njtt', 'grp-equip', 74),
  ('contacts', 'grp-abnormal', 81),
  ('ab-munjasin', 'grp-abnormal', 82),
  ('ab-guide', 'grp-abnormal', 83),
  ('mnms2ejpsxjmis', 'grp-ref', 91),
  ('ref-drive', 'grp-ref', 92),
  ('mnmrouf2kpfifk', 'grp-ref', 93),
  ('ref-boannews', 'grp-ref', 94),
  ('ref-legacy', 'grp-ref', 95),
  ('vault', null, 100),
  ('settings', null, 101)
),
hide(id) as (values ('passes'), ('training')),
dropgrp(id) as (values ('grp-level'), ('grp-edu')),
cur as (
  select e, e->>'id' as id, e->>'type' as type
  from public.semis_store s, jsonb_array_elements(s.value) e
  where s.key = 'menus'
),
unplanned as (
  select id from cur
  where (type = 'group' and id not in (select id from grp) and id not in (select id from dropgrp))
     or (type <> 'group' and id not in (select id from plan))
),
next_items as (
  -- 묶음: 이름 · 순서만 / 항목: 소속 · 순서(+숨김)만 바꾼다
  select g.seq::numeric as seq,
         c.e || jsonb_build_object('label', g.label, 'seq', g.seq) as e
  from cur c join grp g on g.id = c.id where c.type = 'group'
  union all
  select g.seq, jsonb_build_object('id', g.id, 'seq', g.seq, 'type', 'group', 'label', g.label)
  from grp g where g.id not in (select id from cur)
  union all
  select p.seq,
         c.e || jsonb_build_object('parent', p.parent, 'seq', p.seq)
             || case when c.id in (select id from hide) then '{"hidden": true}'::jsonb else '{}'::jsonb end
  from cur c join plan p on p.id = c.id where c.type <> 'group'
)
update public.semis_store s
set value = (select jsonb_agg(e order by seq) from next_items),
    updated_at = now(),
    updated_by = 'menu-restructure-v2.58'
where s.key = 'menus'
  and not exists (select 1 from unplanned)
returning jsonb_array_length(s.value) as menus;
