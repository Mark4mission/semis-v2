-- SeMIS v2.58.1 — '회의록 게시판' 메뉴 숨김 (운영 자료 1회 반영)
--
-- 대상: public.semis_store 의 key = 'menus' 에서 id = 'minutes' 한 줄.
-- 하는 일: hidden = true. 사이드바 · 통합 검색 · 대시보드 바로가기에서 빠진다.
-- 하지 않는 일: 회의록 자료 · 주소(#minutes) · QR 서명 · 다른 메뉴 변경.
-- 되살리기: 시스템 설정 › 메뉴 관리에서 👁 를 누르거나, 아래 문장의 'true' 를 'false' 로 바꿔 실행.
-- 직전 값은 semis_store_history 에 90일 남는다.

update public.semis_store s
set value = (
      select jsonb_agg(
               case when m->>'id' = 'minutes' then m || '{"hidden": true}'::jsonb else m end
               order by ord)
      from jsonb_array_elements(s.value) with ordinality as t(m, ord)
    ),
    updated_at = now(),
    updated_by = 'menu-minutes-hide-v2.58.1'
where s.key = 'menus'
  and exists (select 1 from jsonb_array_elements(s.value) m where m->>'id' = 'minutes');
