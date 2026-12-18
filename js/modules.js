/* ═══════════════════════════════════════════════════════
   SeMIS v2 — Modules
   대시보드 · 일정관리 · 시스템설정
   ═══════════════════════════════════════════════════════ */
"use strict";

(() => {
  const { $, $$, esc, fmtDate, toast, openModal, closeModal, confirmModal } = SeMIS;
  const D = () => SeMIS.data;
  const todayISO = () => new Date().toISOString().slice(0, 10);
  const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  /* ════════════════ 대시보드 ════════════════ */
  /* ─── 대시보드 카드별 표시 권한 (v2.10.1) ───
     새 카드를 추가할 때는 반드시 여기에 등록하고 vis를 지정할 것(메뉴가 있는 카드는 아래 CARD_MODS 에도).
     vis: "all"(전체) | "mgr"(보안관리자 이상·열람그룹) | "hq"(항공보안HQ 이상·편집그룹) | "adm"(admin 전용) */
  const DASH_CARDS = {
    notice:   "all",  // 📢 공지사항
    equip:    "mgr",  // 🔧 보안장비 · 고장신고 (CARES) — 보안사항: 보안관리자 이상 열람
    cares:    "all",  // 🌡 CARES 환경센서
    level:    "mgr",  // 🚨 보안등급
    insp:     "mgr",  // 🕵️ 보안점검 실적
    car:      "mgr",  // 📋 부적합·시정조치 (CAR) — 보안관리자 이상 열람
    expiry:   "all",  // ⏳ 만료 · 점검 도래 (계약은 내부에서 hq 필터)
    certs:    "mgr",  // 🎖 교육 이수증 — 보안사항: 보안관리자 이상 열람 (v2.15)
    quick:    "all",  // ⚡ 바로가기
    upcoming: "mgr",  // 📅 다가오는 일정
    kpi:      "hq",   // 📈 KPI 진행현황 (v2.20 — 항공보안HQ 이상)
    news:     "all",  // 🗞 보안 뉴스 (v2.19 — guest 경량 레이아웃 전용 표시)
    insight:  "all",  // 📊 항공보안 인사이트 (v2.19 — guest 경량 레이아웃 전용 표시)
    flight:   "mgr"   // ✈️ 운항 현황 (v2.54 — 지도 + 인천 접근 중, 요약 띠 아래 전체 폭)
  };
  const cardVis = (id) => {
    const v = DASH_CARDS[id] || "all";
    const r = SeMIS.roleRank();
    return v === "all" || (v === "mgr" && r >= 2) || (v === "hq" && r >= 3) || (v === "adm" && r >= 4);
  };
  /* ─── 카드 ↔ 메뉴 (v2.58.2) ───
     메뉴를 숨기면 그 메뉴의 카드 · 요약 타일 · 집계 항목이 대시보드에서도 빠진다(권한과 별개, 관리자 포함).
     카드가 가리키는 메뉴가 여럿이면 모두 숨겼을 때 카드가 빠진다.
     여기에 없는 카드(공지 · 보안등급 · 환경센서 · 바로가기 · 뉴스 · 인사이트)는 메뉴가 없어 대상이 아니다.
     메뉴에서 여는 화면이 있는 카드를 추가하면 여기에도 등록할 것. */
  const CARD_MODS = {
    equip:    ["equipment"],
    insp:     ["inspection"],
    car:      ["carcap"],
    certs:    ["certs"],
    upcoming: ["schedule"],
    kpi:      ["kpi"],
    flight:   ["flight"],
    expiry:   ["passes", "contracts-mgmt", "equipment", "certs"]
  };
  /* 같은 모듈을 가리키는 메뉴가 하나라도 보이면 숨김이 아니다 */
  const modHidden = (mod) => {
    const ms = SeMIS.sortedMenus().filter(m => m && m.type === "module" && m.module === mod);
    return ms.length > 0 && ms.every(m => SeMIS.menuHidden(m));
  };
  const cardShown = (id) => cardVis(id) && !(CARD_MODS[id] && CARD_MODS[id].every(modHidden));
  window.SemisDash = { DASH_CARDS, CARD_MODS, cardVis, cardShown }; // 테스트/외부 참조용

  /* 만료·점검 도래 목록 (출입증/계약/장비/이수증 통합, v2.8)
     — v2.44: 상단 요약 타일과 카드가 같은 계산을 쓰도록 분리
     — v2.58 · v2.58.2: 메뉴를 숨긴 모듈의 항목은 뺀다 */
  function expiryList(d, canWrite) {
    const dl = (ds) => ds ? Math.round((new Date(ds) - new Date(todayISO())) / 86400000) : null;
    const items = [];
    if (!modHidden("passes")) (d.passes || []).forEach(x => {
      if (x.status !== "사용중" || !x.expire) return;
      const dd = dl(x.expire);
      if (dd <= 30) items.push({ d: dd, route: "passes", ico: "🪪", label: `출입증 · ${x.holder}${x.company ? " (" + x.company + ")" : ""}` });
    });
    if (canWrite && !modHidden("contracts-mgmt")) (d.contracts || []).forEach(x => { // 계약 만료는 대외비 — hq 이상(canEdit)만
      if (x.status === "해지" || !x.end) return;
      const dd = dl(x.end);
      if (dd <= 60) items.push({ d: dd, route: "contracts-mgmt", ico: "💼", label: `계약 · ${x.name}` });
    });
    if (!modHidden("equipment")) (d.equipment || []).forEach(x => {
      if (x.status === "폐기" || !window.SemisEquipment || !SemisEquipment.replaceDue) return;
      const n = SemisEquipment.replaceDue(x);
      const dd = dl(n);
      if (dd !== null && dd <= 90) items.push({ d: dd, route: "equipment", ico: "🔧", label: `장비 내용연수 · ${x.name}` });
    });
    if (!modHidden("certs")) (d.certs || []).forEach(x => { // v2.15: 교육 이수증 만료 (mgr 이상 카드지만 expiry는 all — 보안관리자 조건)
      if (!x.expire || SeMIS.roleRank() < 2) return;
      const dd = dl(x.expire);
      if (dd <= 60) items.push({ d: dd, route: "certs", ico: "🎖", label: `이수증 · ${x.name} (${x.role || "교육"})` });
    });
    return items.sort((a, b) => a.d - b.d);
  }

  /* v2.44: 상단 한 줄 요약 — 화면을 열자마자 "지금 챙길 것"이 먼저 보이도록.
     타일을 누르면 해당 메뉴로 이동한다. 일반 사용자(guest)는 표시하지 않음. */
  function briefStrip(d, canWrite, upcoming, guest) {
    if (guest) return "";
    const tiles = [];
    const wk = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const soon = (upcoming || []).filter(s => String(s.start) <= wk).length;
    if (!modHidden("schedule")) tiles.push({ n: soon, label: "7일 내 일정", tone: soon ? "tone-blue" : "tone-gray", go: "schedule" });

    const m = new Date().getMonth() + 1;
    /* v2.47: 연기 건은 완료 집계 대상에서 제외 (모듈 완료율 산식과 일치) */
    const mi = (d.inspections || []).filter(x => x.month === m && x.category !== "주요일정"
      && x.status !== "취소" && x.status !== "연기");
    const md = mi.filter(x => x.status === "완료").length;
    if (!modHidden("inspection")) tiles.push({ n: md + " / " + mi.length, label: m + "월 점검 완료", tone: mi.length && md >= mi.length ? "tone-green" : "tone-blue", go: "inspection" });

    if (window.SemisCarcap && SemisCarcap.dashStats && !modHidden("carcap")) {
      const cs = SemisCarcap.dashStats();
      tiles.push({ n: cs.overdue || 0, label: "CAR 기한 경과", tone: cs.overdue ? "tone-red" : "tone-gray", go: "carcap" });
      tiles.push({ n: cs.active || 0, label: "CAR 진행 중", tone: cs.active ? "tone-blue" : "tone-gray", go: "carcap" });
    }
    const exMods = CARD_MODS.expiry.filter(r => !modHidden(r));
    if (exMods.length) {
      const ex = expiryList(d, canWrite);
      const ex30 = ex.filter(x => x.d <= 30).length;
      tiles.push({ n: ex30, label: "30일 내 만료 도래", tone: ex30 ? "tone-amber" : "tone-gray",
        go: ex[0] ? ex[0].route : (["passes", "certs", "equipment"].concat(canWrite ? ["contracts-mgmt"] : []).find(r => exMods.includes(r)) || "dashboard") });
    }
    if (!tiles.length) return "";

    return `<div class="ds-panel ds-panel-tint ds-brief">
      <div class="ds-stats">${tiles.map(t =>
        `<div class="ds-stat ${t.tone} ds-stat-go" data-dash-go="${esc(t.go)}" title="클릭하여 이동">
          <b>${esc(String(t.n))}</b><span>${esc(t.label)}</span></div>`).join("")}</div>
    </div>`;
  }

  SeMIS.registerModule("dashboard", {
    title: "대시보드",
    render(root) {
      const d = D();
      const canWrite = SeMIS.canEdit();
      const notices = d.notices.slice().sort((a, b) =>
        (b.pinned - a.pinned) || String(b.created).localeCompare(String(a.created)));
      const upcoming = [];
      d.schedules.forEach(s => {
        // v2.37: 다른 계정의 "나에게만 보이기" 일정은 대시보드에서도 제외
        if (window.SemisCalendar && SemisCalendar.canSeePriv && !SemisCalendar.canSeePriv(s)) return;
        const rep = s.repeat && s.repeat.freq && s.repeat.freq !== "none";
        if (rep && window.SemisCalendar) {
          // v2.33: 회차별 완료 반영 — 미완료 회차 우선, 없으면 다음 회차(완료 표시)
          const open = SemisCalendar.nextOpenOccurrence
            ? SemisCalendar.nextOpenOccurrence(s, todayISO()) : null;
          const occ = open || SemisCalendar.nextOccurrence(s, todayISO());
          if (occ) upcoming.push(Object.assign({}, s, {
            start: occ.start, end: occ.end,
            done: SemisCalendar.occDone ? SemisCalendar.occDone(s, occ.start) : !!s.done
          }));
        } else if ((s.end || s.start) >= todayISO()) upcoming.push(s);
      });
      upcoming.sort((a, b) => String(a.start).localeCompare(String(b.start)));
      upcoming.length = Math.min(upcoming.length, 5);
      const quicks = SeMIS.sortedMenus().filter(m => (m.type === "link" || m.type === "module") && m.quick && SeMIS.navVisible(m));

      const cur = SeMIS.secCurrent();
      const nxt = SeMIS.secNext();
      // v2.19: guest(일반 사용자)는 카드 수가 적어 뉴스·인사이트 중심의 경량 레이아웃 표시
      const guest = SeMIS.roleRank() < 2;
      const C = {
        notice: cardVis("notice") ? `<div class="ds-panel">
              <div class="ds-hd"><span class="ds-pill ds-pill-lite"><i class="em">📢</i>공지사항</span> <span class="spacer"></span>
                ${canWrite ? '<button class="btn btn-primary btn-sm" id="btn-add-notice">+ 새 공지</button>' : ""}
              </div>
              <div id="notice-list"></div>
            </div>` : "",
        equip: cardShown("equip") && window.SemisEquipment && SemisEquipment.renderDash ? `<div class="ds-panel">
              <div class="ds-hd"><span class="ds-pill ds-pill-lite"><i class="em">🔧</i>보안장비 · 고장신고</span> <span class="spacer"></span>
                <button class="btn btn-ghost btn-sm" id="btn-go-equip">전체보기</button>
                <a class="btn btn-ghost btn-sm" href="https://airzeta-security-system.web.app" target="_blank" rel="noopener">CARES ↗</a>
              </div>
              <div id="equip-box"></div>
            </div>` : "",
        cares: cardVis("cares") && window.SemisCares ? `<div class="ds-panel">
              <div class="ds-hd"><span class="ds-pill ds-pill-lite"><i class="em">🌡</i>CARES 환경센서</span> <span class="spacer"></span>
                ${canWrite ? '<button class="btn btn-ghost btn-sm" id="btn-cares-cfg" title="연동 설정">⚙</button>' : ""}
                <a class="btn btn-ghost btn-sm" href="https://airzeta-security-system.web.app" target="_blank" rel="noopener">CARES ↗</a>
              </div>
              <div id="cares-box"></div>
            </div>` : "",
        level: cardVis("level") ? `<div class="ds-panel">
              <div class="ds-hd"><span class="ds-pill ds-pill-lite"><i class="em">🚨</i>보안등급</span> <span class="spacer"></span>
                ${canWrite ? '<button class="btn btn-ghost btn-sm" id="btn-edit-level">변경</button>' : ""}
              </div>
              <div id="level-box"></div>
            </div>` : "",
        insp: cardShown("insp") ? `<div class="ds-panel">
              <div class="ds-hd"><span class="ds-pill ds-pill-lite"><i class="em">🕵️</i>보안점검 실적</span> <span class="spacer"></span>
                <button class="btn btn-ghost btn-sm" id="btn-go-insp">전체보기</button></div>
              <div id="insp-box"></div>
            </div>` : "",
        car: cardShown("car") && window.SemisCarcap ? `<div class="ds-panel">
              <div class="ds-hd"><span class="ds-pill ds-pill-lite"><i class="em">📋</i>부적합·시정조치 (CAR)</span> <span class="spacer"></span>
                <button class="btn btn-ghost btn-sm" id="btn-go-car">전체보기</button></div>
              <div id="car-box"></div>
            </div>` : "",
        expiry: cardShown("expiry") ? `<div class="ds-panel">
              <div class="ds-hd"><span class="ds-pill ds-pill-lite"><i class="em">⏳</i>만료 · 점검 도래</span></div>
              <div id="expiry-box"></div>
            </div>` : "",
        certs: cardShown("certs") && window.SemisCerts ? `<div class="ds-panel">
              <div class="ds-hd"><span class="ds-pill ds-pill-lite"><i class="em">🎖</i>교육 이수증</span> <span class="spacer"></span>
                <button class="btn btn-ghost btn-sm" id="btn-go-certs">전체보기</button></div>
              <div id="certs-box"></div>
            </div>` : "",
        quick: cardVis("quick") ? `<div class="ds-panel">
              <div class="ds-hd"><span class="ds-pill ds-pill-lite"><i class="em">⚡</i>바로가기</span></div>
              <div class="quick-links">
                ${quicks.map(m => m.type === "module"
                  ? `<a class="quick-link" href="#/${esc(m.module)}">
                  <span>${esc(m.icon || "▪")}</span><span>${esc(m.label)}</span></a>`
                  : m.open === "frame"
                  ? `<a class="quick-link" href="#/embed/${esc(m.id)}">
                  <span>${esc(m.icon || "🔗")}</span><span>${esc(m.label)}</span></a>`
                  : `<a class="quick-link" href="${esc(m.url)}" target="_blank" rel="noopener">
                  <span>${esc(m.icon || "🔗")}</span><span>${esc(m.label)}</span></a>`).join("") ||
                  '<div class="empty">등록된 바로가기가 없습니다.</div>'}
              </div>
            </div>` : "",
        upcoming: cardShown("upcoming") ? `<div class="ds-panel">
              <div class="ds-hd"><span class="ds-pill ds-pill-lite"><i class="em">📅</i>다가오는 일정</span> <span class="spacer"></span>
                <button class="btn btn-ghost btn-sm" id="btn-go-schedule">전체보기</button></div>
              <div id="upcoming-box"></div>
            </div>` : "",
        kpi: cardShown("kpi") && window.SemisKpi ? `<div class="ds-panel">
              <div class="ds-hd"><span class="ds-pill ds-pill-lite"><i class="em">📈</i>KPI 진행현황</span> <span class="spacer"></span>
                <button class="btn btn-ghost btn-sm" id="btn-go-kpi">전체보기</button></div>
              <div id="kpi-box"></div>
            </div>` : "",
        news: guest && cardVis("news") && window.SemisNews ? `<div class="ds-panel">
              <div class="ds-hd"><span class="ds-pill ds-pill-lite"><i class="em">🗞</i>보안 뉴스</span> <span class="spacer"></span>
                <span class="news-cats">
                  <button class="news-cat on" data-news-cat="all">전체</button>
                  <button class="news-cat" data-news-cat="aviation">항공</button>
                  <button class="news-cat" data-news-cat="cargo">화물</button>
                  <button class="news-cat" data-news-cat="cyber">사이버</button>
                </span>
                <a class="btn btn-ghost btn-sm" href="https://www.boannews.com/" target="_blank" rel="noopener">보안뉴스 ↗</a>
              </div>
              <div id="news-box"></div>
            </div>` : "",
        insight: guest && cardVis("insight") && window.SemisNews ? `<div class="ds-panel">
              <div class="ds-hd"><span class="ds-pill ds-pill-lite"><i class="em">📊</i>항공보안 인사이트</span></div>
              <div id="insight-box"></div>
            </div>` : ""
      };
      /* v2.54: 운항 현황 — 메뉴를 숨기면 대시보드 칸도 빠진다(메뉴 권한도 따른다) */
      const flightMenu = SeMIS.sortedMenus().find(m => m && m.type === "module" && m.module === "flight");
      const flightCard = !guest && cardShown("flight") && window.SemisFlight && (!flightMenu || SeMIS.canSee(flightMenu))
        ? SemisFlight.dashHTML() : "";
      const colL = guest
        ? C.notice + C.news                                            // guest 좌측: 공지 → 뉴스
        : C.notice + C.cares + C.equip;                                // 좌측: 공지 → CARES 환경센서 → 고장신고
      const colR = guest
        ? C.quick + C.cares + C.insight + C.expiry                     // guest 우측: 바로가기 → 환경센서 → 인사이트 → 만료
        : C.level + C.quick + C.upcoming + C.kpi + C.insp + C.car + C.expiry + C.certs; // 우측: 등급→바로가기→일정→KPI→점검→CAR→만료→이수증
      root.innerHTML = `
        <div class="ds-head">
          <div class="ds-head-t"><i class="em">🏠</i>대시보드 <small>에어제타 보안종합정보시스템</small></div>
          <span class="spacer"></span>
          <span class="ds-head-meta">${esc(fmtDate(new Date().toISOString()))}</span>
        </div>
        ${briefStrip(d, canWrite, upcoming, guest)}
        ${flightCard}
        <div class="dash-grid">
          <div class="dash-col">${colL}</div>
          <div class="dash-col">${colR}</div>
        </div>`;

      // 상단 요약 타일 → 해당 메뉴로 이동
      $$("[data-dash-go]", root).forEach(el => el.onclick = () => SeMIS.navigate(el.dataset.dashGo));
      if (flightCard) { try { SemisFlight.mountDash(); } catch (e) { /* 지도 오류가 대시보드를 막지 않도록 */ } }

      // 보안등급 (5단계: 평시-관심-주의-경계-심각)
      if ($("#level-box")) {
      const lvColor = (l) => ({ "평시": "badge-green", "관심": "badge-blue", "주의": "badge-amber",
        "경계": "badge-orange", "심각": "badge-red" }[l] || "badge-gray");
      const hist = SeMIS.levelSorted().slice().reverse().slice(0, 6);
      const lvRange = (e2) => {
        if (!e2.date) return "";
        if (!e2.end) return e2.date + " ~";
        const sameYear = e2.end.slice(0, 4) === e2.date.slice(0, 4);
        return e2.date + " ~ " + (sameYear ? e2.end.slice(5) : e2.end);
      };
      $("#level-box").innerHTML = `
        <p style="font-size:.9rem"><b>현재 등급:</b> <span class="badge ${lvColor(cur.level)}">${esc(cur.level)}</span>
          <span style="font-size:.78rem;color:var(--text-3)">${esc(lvRange(cur))}</span></p>
        <p style="font-size:.82rem;color:var(--text-2);margin-top:5px">${esc(cur.note || "비고 없음")}</p>
        ${nxt ? `<p style="font-size:.82rem;margin-top:8px;padding:7px 10px;background:var(--primary-soft);border-radius:6px">
          ⏰ <b>변경 예약:</b> ${esc(nxt.date)}부터 <span class="badge ${lvColor(nxt.level)}">${esc(nxt.level)}</span>${nxt.end ? " (" + esc(nxt.end) + "까지)" : ""}</p>` : ""}
        <div style="margin-top:12px;border-top:1px solid var(--border);padding-top:8px">
          <div style="font-size:.74rem;font-weight:700;color:var(--text-3);margin-bottom:4px">변경 이력</div>
          ${hist.map(e => `<div class="lv-row${e.end && e.end < todayISO() ? " expired" : ""}">
            <span class="lv-range">${esc(lvRange(e))}</span>
            <span class="badge ${lvColor(e.level)} lv-badge">${esc(e.level)}</span>
            <span class="lv-note">${esc(e.note || "")}</span>
            ${canWrite && hist.length > 1 ? `<button class="mt-btn danger" data-lvdel="${esc(e.id)}" title="삭제">✕</button>` : "<span></span>"}
          </div>`).join("")}
        </div>`;
      $$("#level-box [data-lvdel]").forEach(b => b.onclick = () =>
        confirmModal("이 등급 기록을 삭제하시겠습니까?", () => {
          D().levelHistory = D().levelHistory.filter(x => x.id !== b.dataset.lvdel);
          SeMIS.save(); SeMIS.renderSecBadge(); SeMIS.renderView(); toast("삭제되었습니다.");
        }));
      }

      // 공지 리스트
      if ($("#notice-list")) {
      const nl = $("#notice-list");
      if (!notices.length) nl.innerHTML = '<div class="empty">등록된 공지가 없습니다.</div>';
      notices.forEach(n => {
        const item = document.createElement("div");
        item.className = "notice-item";
        const filesHtml = (n.files && n.files.length)
          ? `<div class="nb-files-view">${n.files.map(f =>
              `<a class="nb-file" href="${esc(f.url)}" target="_blank" rel="noopener">📎 ${esc(f.name)}</a>`).join("")}</div>` : "";
        item.innerHTML = `
          <div class="notice-title">${n.pinned ? '<span class="badge badge-red">고정</span>' : ""}${n.files && n.files.length ? "📎" : ""}<span>${esc(n.title)}</span></div>
          <div class="notice-meta">${esc(n.author)} · ${esc(fmtDate(n.created))}</div>
          <div class="notice-body">${n.bodyHtml ? `<div class="notice-html">${sanitizeHtml(n.bodyHtml)}</div>` : esc(n.body)}
            ${filesHtml}
            ${canWrite ? `<div style="margin-top:10px;display:flex;gap:6px">
              <button class="btn btn-ghost btn-sm" data-edit="${esc(n.id)}">수정</button>
              <button class="btn btn-danger btn-sm" data-del="${esc(n.id)}">삭제</button></div>` : ""}
          </div>`;
        item.querySelector(".notice-title").parentElement.addEventListener("click", (e) => {
          if (e.target.closest("button")) return;
          item.classList.toggle("open");
        });
        nl.appendChild(item);
      });
      $$("#notice-list [data-edit]").forEach(b => b.onclick = () => noticeForm(b.dataset.edit));
      $$("#notice-list [data-del]").forEach(b => b.onclick = () =>
        confirmModal("이 공지를 삭제하시겠습니까?", () => {
          D().notices = D().notices.filter(x => x.id !== b.dataset.del);
          SeMIS.save(); SeMIS.renderView(); toast("삭제되었습니다.");
        }));
      }

      // 보안점검 실적
      if ($("#insp-box")) {
      /* v2.47: 완료율 분모에서 연기 건 제외 (보안점검 모듈 summary()와 동일 산식) */
      const inspAll = (d.inspections || []).filter(x => x.category !== "주요일정" && x.status !== "취소");
      const insp = inspAll.filter(x => x.status !== "연기");
      const inspDly = inspAll.length - insp.length;
      const done = insp.filter(x => x.status === "완료").length;
      const inspPct = insp.length ? Math.round(done / insp.length * 100) : 0;
      const thisMonth = new Date().getMonth() + 1;
      const monthList = (d.inspections || []).filter(x => x.month === thisMonth && x.category !== "주요일정");
      // 점검 결과 유형별 통계 (시정조치/개선권고/현장시정/관찰사항)
      const fdCnt = {};
      (d.inspections || []).forEach(x => (x.findings || []).forEach(f => { fdCnt[f.type] = (fdCnt[f.type] || 0) + 1; }));
      const FD_ORDER = (window.SemisInspection && SemisInspection.FINDING_TYPES) || ["시정조치", "개선권고", "현장시정", "관찰사항"];
      $("#insp-box").innerHTML = `
        <div style="display:flex;align-items:baseline;gap:8px">
          <span style="font-size:1.25rem;font-weight:800">${done}<span style="font-size:.85rem;color:var(--text-3)"> / ${insp.length}건</span></span>
          <span style="font-size:.78rem;color:var(--text-2)" title="완료율 = 완료 / (완료 + 미실시). 연기·취소 건 제외">완료 (계획 대비 ${inspPct}%)</span>
          ${inspDly ? `<span style="font-size:.72rem;color:var(--text-3);margin-left:auto" title="연기 ${inspDly}건은 완료율 분모에서 제외">연기 ${inspDly}건 제외</span>` : ""}
        </div>
        <div class="insp-bar"><div class="insp-bar-fill" style="width:${inspPct}%"></div></div>
        <div class="insp-fdgrid">${FD_ORDER.map((t, i) =>
          `<div class="insp-fdcell"><b class="fd-c${i + 1}">${fdCnt[t] || 0}</b><span>${esc(t)}</span></div>`).join("")}</div>
        <div style="font-size:.74rem;font-weight:700;color:var(--text-3);margin:10px 0 4px">이번 달 (${thisMonth}월)</div>
        ${monthList.length ? monthList.map(x => `
          <div class="insp-dash-row" data-insp-open="${esc(x.id)}" title="클릭하여 세부 확인"
            style="display:flex;align-items:center;gap:6px;font-size:.8rem;padding:3px 0;cursor:pointer">
            <span class="badge ${x.status === "완료" ? "badge-green" : x.status === "연기" ? "badge-amber" : x.status === "취소" ? "badge-gray" : "badge-blue"}" style="flex-shrink:0">${esc(x.status)}</span>
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">[${esc(x.category)}] ${esc(x.target)}</span>
            ${window.SemisInspection ? `<span style="flex-shrink:0;white-space:nowrap">${SemisInspection.fdSummary(x)}</span>` : ""}
          </div>`).join("") : '<div style="font-size:.8rem;color:var(--text-3)">이번 달 예정 점검이 없습니다.</div>'}`;
      $("#btn-go-insp").onclick = () => SeMIS.navigate("inspection");
      $$("#insp-box [data-insp-open]").forEach(el => el.onclick = () => {
        if (window.SemisInspection) SemisInspection.open(el.dataset.inspOpen);
      });
      }

      // 부적합·시정조치 (CAR) — 진행/에스컬레이션 요약
      if ($("#car-box") && window.SemisCarcap) {
        const CC = window.SemisCarcap;
        const yr = new Date().getFullYear();
        const s = CC.stats(yr);
        const alarms = [];
        CC.list(yr).filter(x => x.stage !== "종결" && x.stage !== "기각").forEach(x => {
          const e = CC.escLevel(x); if (e) alarms.push({ x, e });
        });
        alarms.sort((a, b) => (b.e.over - a.e.over) || (b.e.days - a.e.days));
        const bc = { red: "badge-red", orange: "badge-orange", amber: "badge-amber", green: "badge-green", gray: "badge-gray" };
        $("#car-box").innerHTML = `
          <div class="car-dash-grid">
            <div class="car-dash-cell"><b>${s.active}</b><span>진행 중</span></div>
            <div class="car-dash-cell${s.overdue ? " alarm" : ""}"><b style="color:var(--danger)">${s.overdue}</b><span>기한 경과</span></div>
            <div class="car-dash-cell${s.soon ? " warn" : ""}"><b style="color:var(--warning)">${s.soon}</b><span>마감 임박</span></div>
            <div class="car-dash-cell"><b style="color:#ea580c">${s.extreme}</b><span>고위험</span></div>
          </div>
          <div style="font-size:.74rem;font-weight:700;color:var(--text-3);margin:10px 0 4px">⏰ 기한 알람 (에스컬레이션)</div>
          ${alarms.length ? alarms.slice(0, 5).map(({ x, e }) => `
            <div class="car-dash-row" data-car-open="${esc(x.id)}" title="클릭하여 상세 확인"
              style="display:flex;align-items:center;gap:6px;font-size:.8rem;padding:3px 0;cursor:pointer">
              <span class="badge ${bc[e.band] || "badge-gray"}" style="flex-shrink:0">${e.over ? "⚠ D+" + e.days : "D-" + e.days}</span>
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.no || "")} · ${esc(x.target || "")}</span>
              <span style="flex-shrink:0;color:var(--text-3)">${esc(e.kind)}</span>
            </div>`).join("") : '<div style="font-size:.8rem;color:var(--text-3)">기한 경과·임박 건이 없습니다. ✅</div>'}`;
        $("#btn-go-car").onclick = () => SeMIS.navigate("carcap");
        $$("#car-box [data-car-open]").forEach(el => el.onclick = () => CC.open(el.dataset.carOpen));
      }

      // 만료 · 점검 도래 (출입증/계약/장비 통합, v2.8)
      {
        const items = expiryList(d, canWrite).slice(0, 8);
        if ($("#expiry-box")) $("#expiry-box").innerHTML = items.length
          ? items.map(it => `<div class="insp-dash-row" data-exp-go="${esc(it.route)}" title="클릭하여 이동"
              style="display:flex;align-items:center;gap:6px;font-size:.8rem;padding:3px 0;cursor:pointer">
              <span class="badge ${it.d < 0 ? "badge-red" : it.d <= 30 ? "badge-amber" : "badge-gray"}" style="flex-shrink:0">${it.d < 0 ? "D+" + (-it.d) : "D-" + it.d}</span>
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${it.ico} ${esc(it.label)}</span>
            </div>`).join("")
          : '<div style="font-size:.8rem;color:var(--text-3)">30일 내 만료 예정 항목이 없습니다.</div>';
        $$("#expiry-box [data-exp-go]").forEach(el => el.onclick = () => SeMIS.navigate(el.dataset.expGo));
      }

      // 보안장비 · 고장신고 위젯 (CARES 마스터)
      if (window.SemisEquipment && SemisEquipment.renderDash && $("#equip-box")) {
        SemisEquipment.renderDash($("#equip-box"));
        if ($("#btn-go-equip")) $("#btn-go-equip").onclick = () => SeMIS.navigate("equipment");
      }

      // 교육 이수증 위젯 (v2.15)
      if (window.SemisCerts && $("#certs-box")) {
        SemisCerts.renderDash($("#certs-box"));
        if ($("#btn-go-certs")) $("#btn-go-certs").onclick = () => SeMIS.navigate("certs");
      }

      // 보안 뉴스 + 항공보안 인사이트 (v2.19, guest 경량 레이아웃)
      if (window.SemisNews) {
        if ($("#news-box")) SemisNews.renderNews($("#news-box"));
        if ($("#insight-box")) SemisNews.renderInsight($("#insight-box"));
      }

      // KPI 진행현황 위젯 (v2.20, hq 이상)
      if (window.SemisKpi && $("#kpi-box")) {
        SemisKpi.renderDash($("#kpi-box"));
        if ($("#btn-go-kpi")) $("#btn-go-kpi").onclick = () => SeMIS.navigate("kpi");
      }

      // CARES 환경센서 위젯
      if (window.SemisCares && $("#cares-box")) {
        SemisCares.renderInto($("#cares-box"), canWrite);
        if (canWrite && $("#btn-cares-cfg")) $("#btn-cares-cfg").onclick = () => SemisCares.settingsForm();
      }

      // 일정
      if ($("#upcoming-box")) {
      $("#upcoming-box").innerHTML = upcoming.length
        ? upcoming.map(s => `<div style="display:flex;align-items:center;gap:8px;padding:7px 2px;border-bottom:1px solid var(--border);font-size:.86rem">
            <span class="cal-dot ev-${esc(s.color || "blue")}"></span>
            <b style="color:var(--primary);white-space:nowrap">${esc(String(s.start).slice(5))}${s.end && s.end !== s.start ? "~" + esc(String(s.end).slice(5)) : ""}</b>
            ${!s.allDay && s.time ? `<span style="font-size:.76rem;color:var(--text-3);white-space:nowrap">${esc(s.time)}</span>` : ""}
            <span style="${s.done ? "text-decoration:line-through;color:var(--text-3);" : ""}flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${s.done ? "✓ " : ""}${s.vehicle ? "🚗" : ""}${s.room ? "🏢" : ""}${(s.reminders && s.reminders.length) ? "⏰" : ""}${esc(s.title)}</span>
            ${s.assignee ? `<span class="badge badge-gray" style="margin-left:auto;flex-shrink:0;white-space:nowrap">${esc(s.assignee)}</span>` : ""}</div>`).join("")
        : '<div class="empty">예정된 일정이 없습니다.</div>';
      $("#btn-go-schedule").onclick = () => SeMIS.navigate("schedule");
      }

      if (canWrite) {
        if ($("#btn-add-notice")) $("#btn-add-notice").onclick = () => noticeForm(null);
        if ($("#btn-edit-level")) $("#btn-edit-level").onclick = levelForm;
      }
    }
  });

  /* ───── 공지 HTML 살균 (script/이벤트핸들러/javascript: 제거) ─────
     v2.53: <template> 로 파싱해 살균 중에 이미지를 불러오거나 onerror 가 실행되지 않게 하고,
     비공개 파일의 서명 URL·임시 그림은 표준 주소로 되돌린다(저장·표시 공통). */
  function sanitizeHtml(html) {
    const FA = window.SemisFileAuth;
    const tpl = document.createElement("template");
    tpl.innerHTML = FA ? FA.canon(String(html || "")) : String(html || "");
    const box = tpl.content;
    box.querySelectorAll("script,style,iframe,object,embed,form,link,meta,base,frame,frameset,svg,math").forEach(x => x.remove());
    if (FA) FA.canonNode(box);
    box.querySelectorAll("*").forEach(el => {
      Array.from(el.attributes).forEach(a => {
        const nm = a.name.toLowerCase();
        if (nm.indexOf("on") === 0 || nm === "srcdoc" || nm === "formaction") el.removeAttribute(a.name);
        else if ((nm === "href" || nm === "src" || nm === "xlink:href" || nm === "action" || nm === "background")
          && /^\s*(javascript|vbscript|data:text\/html)/i.test(a.value.replace(/[\u0000-\u001f]/g, ""))) el.removeAttribute(a.name);
      });
    });
    return tpl.innerHTML;
  }
  /* ───── 리치 에디터 공용: 붙여넣기/드래그앤드롭 파일·이미지 삽입 ───── */
  /* 문자열이 HTML 마크업을 담고 있는지 — 실제 태그가 하나라도 있어야 참.
     "부등호 < 사용" 같은 평문이 오탐되지 않도록 태그명을 화이트리스트로 제한한다. */
  const HTML_TAG_RE = /<\/?(?:b|i|u|s|strong|em|br|p|div|span|ul|ol|li|table|thead|tbody|tr|td|th|a|img|h[1-6]|blockquote|pre|code|hr|font)\b[^>]*>/i;
  function looksLikeHtml(s) { return HTML_TAG_RE.test(String(s || "")); }

  /* 이스케이프된 채 굳어버린 본문 복구 (v2.41)
     증상: html 필드에 "&lt;b&gt;…" 가 들어 있고 실제 요소 노드는 하나도 없음
           (= HTML 소스를 일반 텍스트로 붙여넣은 뒤 저장된 상태)
     처리: 텍스트를 HTML 로 재해석. 이미 정상(요소 노드 존재)이면 손대지 않아 멱등하다.
     rec[base]=평문, rec[base+"Html"]=서식 규약을 따르는 모든 모듈에 공용. */
  function repairEscapedRich(rec, base) {
    if (!rec) return false;
    const hk = base + "Html";
    const html = String(rec[hk] || "");
    if (!html || html.indexOf("&lt;") < 0) return false;
    const probe = document.createElement("div");
    probe.innerHTML = html;
    if (probe.querySelector("*")) return false;        // 진짜 서식이 이미 있으면 대상 아님
    const src = probe.textContent || "";
    if (!looksLikeHtml(src)) return false;
    const fixed = sanitizeHtml(src);
    const t = document.createElement("div");
    t.innerHTML = fixed;
    rec[hk] = fixed;
    // 평문은 검색어 매칭에 쓰이므로 NBSP 를 일반 공백으로 정규화
    rec[base] = (t.textContent || "").replace(/\u00A0/g, " ").trim();
    return true;
  }

  function wireRichMedia(ed, prefix) {
    const insert = (html) => {
      ed.focus();
      try { if (!document.execCommand("insertHTML", false, html)) ed.innerHTML += html; }
      catch (e) { ed.innerHTML += html; }
    };
    async function addFiles(fileList) {
      for (const f of Array.from(fileList || [])) {
        try {
          if (/^image\//.test(f.type)) {
            const slim = await shrinkImage(f, 1400);
            if (window.SemisSync && typeof fetch !== "undefined") {
              const up = await SemisSync.uploadFile(slim, prefix);
              insert(`<img src="${esc(up.url)}" alt="${esc(f.name)}">`);
            } else {
              await new Promise((res) => {
                const r = new FileReader();
                r.onload = () => { insert(`<img src="${r.result}" alt="">`); res(); };
                r.onerror = () => res();
                r.readAsDataURL(slim);
              });
            }
          } else {
            if (f.size > 10 * 1024 * 1024) { toast(f.name + ": 10MB를 초과합니다.", true); continue; }
            if (!window.SemisSync || typeof fetch === "undefined") { toast("오프라인에서는 파일 첨부가 불가합니다.", true); continue; }
            const up = await SemisSync.uploadFile(f, prefix);
            insert(`<a class="nb-file" href="${esc(up.url)}" target="_blank" rel="noopener">📎 ${esc(f.name)}</a>&nbsp;`);
          }
          toast("추가되었습니다: " + f.name);
        } catch (err) { toast("업로드 실패: " + f.name, true); }
      }
    }
    ed.addEventListener("paste", (ev) => {
      const cd = ev.clipboardData;
      const files = cd && cd.files;
      if (files && files.length) { ev.preventDefault(); addFiles(files); return; }
      /* v2.41: HTML 소스가 '일반 텍스트'로 붙여넣기 되면 브라우저는 태그를 글자 그대로 넣는다.
         (그러면 화면에 <b>…</b> 가 그대로 보이고, 저장·재열기 때마다 그 상태가 굳는다)
         서식(text/html)이 함께 온 경우는 브라우저 기본 동작이 옳으므로 건드리지 않고,
         마크업이 들어간 순수 텍스트일 때만 서식으로 해석해 넣는다. */
      if (!cd || !cd.getData) return;
      let htmlFlavor = "";
      try { htmlFlavor = cd.getData("text/html") || ""; } catch (e) { /* 일부 브라우저 미지원 */ }
      if (htmlFlavor) return;
      let plain = "";
      try { plain = cd.getData("text/plain") || ""; } catch (e) { return; }
      if (!plain || !looksLikeHtml(plain)) return;
      ev.preventDefault();
      insert(sanitizeHtml(plain));
      toast("붙여넣은 HTML 서식을 적용했습니다. (되돌리기: Ctrl+Z)");
    });
    ed.addEventListener("dragover", (ev) => ev.preventDefault());
    ed.addEventListener("drop", (ev) => {
      const files = ev.dataTransfer && ev.dataTransfer.files;
      if (files && files.length) { ev.preventDefault(); addFiles(files); }
    });
    return { insert, addFiles };
  }

  window.SemisNotice = { sanitizeHtml, shrinkImage, wireRichMedia, looksLikeHtml, repairEscapedRich };

  /* ───── 이미지 축소(1400px, JPEG) — 실패 시 원본 유지 ───── */
  function shrinkImage(file, maxW) {
    return new Promise((resolve) => {
      if (!/^image\//.test(file.type) || /gif|svg/.test(file.type) || file.size < 300 * 1024) return resolve(file);
      let url;
      try { url = URL.createObjectURL(file); } catch (e) { return resolve(file); }
      const img = new Image();
      img.onload = () => {
        try {
          const scale = Math.min(1, (maxW || 1400) / img.width);
          const cv = document.createElement("canvas");
          cv.width = Math.round(img.width * scale);
          cv.height = Math.round(img.height * scale);
          cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
          URL.revokeObjectURL(url);
          cv.toBlob(b => resolve(b ? new File([b], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file), "image/jpeg", 0.82);
        } catch (e) { resolve(file); }
      };
      img.onerror = () => { try { URL.revokeObjectURL(url); } catch (e) {} resolve(file); };
      img.src = url;
    });
  }

  function noticeForm(id) {
    const n = id ? D().notices.find(x => x.id === id) : null;
    let files = n && Array.isArray(n.files) ? n.files.slice() : [];
    openModal(`
      <h3>${n ? "공지 수정" : "새 공지 작성"}</h3>
      <div class="form-row"><label>제목</label><input id="f-title" value="${esc(n ? n.title : "")}" maxlength="120"></div>
      <div class="form-row"><label>내용</label>
        <div class="nb-toolbar">
          <button type="button" data-cmd="bold" title="굵게"><b>B</b></button>
          <button type="button" data-cmd="italic" title="기울임"><i>I</i></button>
          <button type="button" data-cmd="underline" title="밑줄"><u>U</u></button>
          <button type="button" data-cmd="strikeThrough" title="취소선"><s>S</s></button>
          <span class="nb-sep"></span>
          <button type="button" data-cmd="insertUnorderedList" title="글머리 목록">•—</button>
          <button type="button" data-cmd="insertOrderedList" title="번호 목록">1.—</button>
          <span class="nb-sep"></span>
          <button type="button" id="nb-table" title="표 삽입 (3×3)">⊞ 표</button>
          <button type="button" id="nb-img" title="이미지 삽입">🖼 이미지</button>
          <button type="button" id="nb-link" title="선택 영역에 링크">🔗 링크</button>
        </div>
        <div id="nb-editor" class="nb-editor" contenteditable="true"></div>
        <input type="file" id="nb-imgfile" accept="image/*" style="display:none">
        <div class="form-hint">서식·표·이미지를 지원합니다. 이미지는 공용 저장소에 업로드되어 모든 사용자에게 표시됩니다.</div></div>
      <div class="form-row"><label>파일 첨부</label>
        <div id="nb-filelist" class="nb-files-view"></div>
        <label class="btn btn-ghost btn-sm" style="cursor:pointer">📎 파일 추가 (10MB 이하)
          <input type="file" id="nb-attach" style="display:none" multiple></label></div>
      <div class="form-row"><label style="display:flex;align-items:center;gap:8px;cursor:pointer">
        <input type="checkbox" id="f-pinned" style="width:auto" ${n && n.pinned ? "checked" : ""}> 상단 고정</label></div>
      <div class="modal-actions">
        <button class="btn btn-ghost" id="f-cancel">취소</button>
        <button class="btn btn-primary" id="f-save">저장</button>
      </div>`, { wide: true });

    const ed = $("#nb-editor");
    ed.innerHTML = n ? (n.bodyHtml || esc(n.body || "").replace(/\n/g, "<br>")) : "";
    wireRichMedia(ed, "notices"); // 붙여넣기/드래그앤드롭 이미지·파일

    const exec = (cmd, val) => { ed.focus(); try { document.execCommand(cmd, false, val); } catch (e) {} };
    const insertHTML = (h) => {
      ed.focus();
      try { if (!document.execCommand("insertHTML", false, h)) ed.innerHTML += h; }
      catch (e) { ed.innerHTML += h; }
    };
    $$(".nb-toolbar [data-cmd]").forEach(b => {
      b.onmousedown = (ev) => ev.preventDefault(); // 에디터 선택 영역 유지
      b.onclick = () => exec(b.dataset.cmd);
    });
    $("#nb-table").onclick = () => {
      const row = "<tr>" + "<td>&nbsp;</td>".repeat(3) + "</tr>";
      insertHTML(`<table class="nb-table"><tbody>${row.repeat(3)}</tbody></table><p><br></p>`);
    };
    $("#nb-link").onclick = () => {
      let url = "";
      try { url = window.prompt("링크 주소(URL)를 입력하세요", "https://") || ""; } catch (e) {}
      if (/^https?:\/\/.+/.test(url)) exec("createLink", url);
    };
    $("#nb-img").onclick = () => $("#nb-imgfile").click();
    $("#nb-imgfile").onchange = async (ev) => {
      const file = ev.target.files[0];
      ev.target.value = "";
      if (!file) return;
      toast("이미지 처리 중…");
      try {
        const slim = await shrinkImage(file, 1400);
        if (!window.SemisSync) throw new Error("no-sync");
        const up = await SemisSync.uploadFile(slim, "notices");
        insertHTML(`<img src="${esc(up.url)}" alt="${esc(file.name)}">`);
        toast("이미지가 삽입되었습니다.");
      } catch (err) {
        // 오프라인 폴백: 문서 내장 (500KB 이하만)
        try {
          const slim = await shrinkImage(file, 800);
          if (slim.size > 500 * 1024) throw new Error("too big");
          const reader = new FileReader();
          reader.onload = () => { insertHTML(`<img src="${reader.result}" alt="">`); toast("오프라인: 이미지를 문서에 내장했습니다."); };
          reader.onerror = () => toast("이미지 삽입 실패", true);
          reader.readAsDataURL(slim);
        } catch (e2) { toast("이미지 삽입 실패 — 네트워크를 확인하세요.", true); }
      }
    };

    const renderFileList = () => {
      $("#nb-filelist").innerHTML = files.map((f, i) =>
        `<span class="nb-file">📎 ${esc(f.name)} <button type="button" class="mt-btn danger" data-frm="${i}" title="첨부 삭제">✕</button></span>`).join("") ||
        '<span class="form-hint">첨부된 파일이 없습니다.</span>';
      $$("#nb-filelist [data-frm]").forEach(b => b.onclick = () => { files.splice(Number(b.dataset.frm), 1); renderFileList(); });
    };
    renderFileList();
    $("#nb-attach").onchange = async (ev) => {
      const list = Array.from(ev.target.files || []);
      ev.target.value = "";
      for (const f of list) {
        if (f.size > 10 * 1024 * 1024) { toast(f.name + ": 10MB를 초과합니다.", true); continue; }
        if (!window.SemisSync) { toast("오프라인에서는 파일을 첨부할 수 없습니다.", true); break; }
        try {
          toast("업로드 중: " + f.name);
          const up = await SemisSync.uploadFile(f, "attach");
          files.push(up); renderFileList();
          toast("첨부되었습니다: " + f.name);
        } catch (err) { toast("업로드 실패: " + f.name, true); }
      }
    };

    $("#f-cancel").onclick = closeModal;
    $("#f-save").onclick = () => {
      const title = $("#f-title").value.trim();
      if (!title) { toast("제목을 입력하세요.", true); return; }
      const bodyHtml = sanitizeHtml(ed.innerHTML);
      const tmp = document.createElement("div");
      tmp.innerHTML = bodyHtml;
      const body = (tmp.textContent || "").trim(); // 검색/구버전 호환용 텍스트 (살균 후 추출)
      const pinned = $("#f-pinned").checked;
      if (n) Object.assign(n, { title, body, bodyHtml, pinned, files });
      else D().notices.push({ id: uid("n"), title, body, bodyHtml, pinned, files,
        author: SeMIS.user.name, created: new Date().toISOString() });
      SeMIS.save(); closeModal(); SeMIS.renderView(); toast("저장되었습니다.");
    };
  }

  function levelForm() {
    const cur = SeMIS.secCurrent();
    openModal(`
      <h3>국가 항공보안등급 변경</h3>
      <div class="form-row"><label>등급 (5단계)</label>
        <select id="f-level">${SeMIS.SEC_LEVELS.map(l =>
          `<option ${cur.level === l ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      <div class="form-grid">
        <div class="form-row"><label>시작일 (적용일)</label><input type="date" id="f-date" value="${esc(todayISO())}"></div>
        <div class="form-row"><label>종료일 (선택)</label><input type="date" id="f-end"></div>
      </div>
      <div class="form-hint" style="margin:-6px 0 12px">미래 시작일을 지정하면 <b>변경 예약</b>이 됩니다.
        종료일을 지정하면 그 다음 날부터 이전의 무기한 등급으로 자동 복귀하며, 비우면 다음 변경 시까지 적용됩니다.</div>
      <div class="form-row"><label>비고 (근거 등)</label><input id="f-note" maxlength="100" placeholder="예: 국토부 지침 제2026-OO호"></div>
      <div class="modal-actions">
        <button class="btn btn-ghost" id="f-cancel">취소</button>
        <button class="btn btn-primary" id="f-save">저장</button>
      </div>`);
    $("#f-cancel").onclick = closeModal;
    $("#f-save").onclick = () => {
      const date = $("#f-date").value;
      const end = $("#f-end").value;
      if (!date) { toast("시작일을 입력하세요.", true); return; }
      if (end && end < date) { toast("종료일이 시작일보다 빠릅니다.", true); return; }
      D().levelHistory.push({
        id: uid("lv"), date, end: end || "", level: $("#f-level").value,
        note: $("#f-note").value.trim(), by: SeMIS.user.name, at: new Date().toISOString()
      });
      SeMIS.save(); closeModal(); SeMIS.renderSecBadge(); SeMIS.renderView();
      toast(date > todayISO() ? "등급 변경이 예약되었습니다." : "보안등급이 변경되었습니다.");
    };
  }

  /* ════════════════ 일정관리 ════════════════
     v2.1: 캘린더 고도화 모듈(js/calendar.js)로 이관 — "schedule" 모듈은
     calendar.js에서 SeMIS.registerModule("schedule", ...)로 등록됩니다. */

  /* ════════════════ 시스템 설정 (관리자 전용) ════════════════ */
  SeMIS.registerModule("settings", {
    title: "시스템 설정",
    render(root) {
      if (!SeMIS.isAdmin()) {
        root.innerHTML = '<div class="card"><div class="empty">🔒 시스템관리자 전용 메뉴입니다.</div></div>';
        return;
      }
      root.innerHTML = `
        <div class="page-head">
          <div class="page-title">⚙️ 시스템 설정</div>
          <div class="page-desc">메뉴 · 사용자 권한 · 데이터 · 저장소 · 보안</div>
        </div>
        <div class="tabs">
          <button class="tab active" data-tab="menus">메뉴 관리</button>
          <button class="tab" data-tab="users">사용자 / 암호</button>
          <button class="tab" data-tab="data">데이터 관리</button>
          <button class="tab" data-tab="storage">저장소 관리</button>
          <button class="tab" data-tab="security">보안</button>
        </div>
        <div id="tab-body"></div>`;
      const tabs = { menus: renderMenuTab, users: renderUserTab, data: renderDataTab, storage: renderStorageTab, security: renderSecurityTab };
      $$(".tab").forEach(t => t.onclick = () => {
        $$(".tab").forEach(x => x.classList.remove("active"));
        t.classList.add("active");
        tabs[t.dataset.tab]($("#tab-body"));
      });
      renderMenuTab($("#tab-body"));
    }
  });

  /* ───── 메뉴 관리 탭 ───── */
  function renderMenuTab(box) {
    const menus = SeMIS.sortedMenus();
    const typeBadge = (m) =>
      m.type === "group" ? '<span class="badge badge-gray mt-type">그룹</span>'
      : m.type === "link" ? (m.open === "frame"
        ? '<span class="badge badge-blue mt-type">링크 ▣ 내부</span>'
        : '<span class="badge badge-blue mt-type">링크 ↗</span>')
      : '<span class="badge badge-green mt-type">모듈</span>';

    const row = (m, isChild) => `
      <div class="menu-tree-item ${isChild ? "is-child" : ""}${m.hidden ? " is-hidden" : ""}" data-id="${esc(m.id)}">
        <span>${esc(m.icon || (m.type === "group" ? "📂" : "▪"))}</span>
        <span class="mt-label">${esc(m.label)}
          ${m.hidden ? '<span class="badge badge-gray mt-type">숨김</span>' : ""}
          ${m.quick ? '<span class="badge badge-amber mt-type">바로가기</span>' : ""}</span>
        ${m.type === "link" && m.url
          ? `<span class="mt-url col-ext" title="${esc(m.url)}">${esc(m.url)}</span>`
          : m.type === "module" && m.module
            ? `<span class="mt-url col-ext mt-url-mod" title="라우트 #/${esc(m.module)}">#/${esc(m.module)}</span>`
            : ""}
        ${typeBadge(m)}
        <span class="badge badge-gray mt-type">${esc(SeMIS.VIS_LABEL[m.vis || "all"] || "전체")}</span>
        <span class="mt-actions">
          <button class="mt-btn" data-up="${esc(m.id)}" title="위로">▲</button>
          <button class="mt-btn" data-down="${esc(m.id)}" title="아래로">▼</button>
          ${SeMIS.canHide(m)
            ? `<button class="mt-btn${m.hidden ? " on" : ""}" data-hide="${esc(m.id)}" title="${m.hidden ? "다시 표시" : "화면에서 숨기기"}">${m.hidden ? "🙈" : "👁"}</button>`
            : ""}
          <button class="mt-btn" data-edit="${esc(m.id)}" title="수정">✏️</button>
          ${m.module === "settings" || m.module === "dashboard" ? "" :
            `<button class="mt-btn danger" data-del="${esc(m.id)}" title="삭제">🗑</button>`}
        </span>
      </div>`;

    let html = `
      <div class="card">
        <div class="card-title">메뉴 구성 <span class="spacer"></span>
          <button class="btn btn-primary btn-sm" id="btn-add-menu">+ 메뉴 추가</button></div>
        <p class="form-hint" style="margin-bottom:12px">외부 웹주소를 링크 메뉴로 등록하거나, 그룹을 만들어 메뉴를 분류할 수 있습니다. ▲▼로 순서 변경.<br>
          <b>👁 숨기기</b>는 권한과 별개로 <b>모든 사용자의 화면(사이드바 · 통합검색 · 대시보드 카드 · 요약)</b>에서 해당 메뉴를 감춥니다. 기능은 그대로 남아 주소로는 접근할 수 있고, 그룹을 숨기면 하위 메뉴도 함께 숨겨집니다.</p>
        <div id="menu-tree">`;
    menus.filter(m => !m.parent || m.type === "group").forEach(m => {
      html += row(m, false);
      if (m.type === "group") menus.filter(c => c.parent === m.id).forEach(c => { html += row(c, true); });
    });
    html += `</div></div>`;
    box.innerHTML = html;

    $("#btn-add-menu").onclick = () => menuForm(null);
    $$("#menu-tree [data-edit]").forEach(b => b.onclick = () => menuForm(b.dataset.edit));
    $$("#menu-tree [data-up]").forEach(b => b.onclick = () => moveMenu(b.dataset.up, -1));
    $$("#menu-tree [data-down]").forEach(b => b.onclick = () => moveMenu(b.dataset.down, 1));
    $$("#menu-tree [data-hide]").forEach(b => b.onclick = () => {
      const m = D().menus.find(x => x.id === b.dataset.hide);
      if (!m || !SeMIS.canHide(m)) return;
      if (m.hidden) delete m.hidden; else m.hidden = true;
      SeMIS.save(); SeMIS.renderNav(); renderMenuTab($("#tab-body"));
      toast(m.hidden ? `"${m.label}" 메뉴를 화면에서 숨겼습니다.` : `"${m.label}" 메뉴를 다시 표시합니다.`);
    });
    $$("#menu-tree [data-del]").forEach(b => b.onclick = () => {
      const m = D().menus.find(x => x.id === b.dataset.del);
      const msg = m.type === "group"
        ? `그룹 "${m.label}"과 하위 메뉴가 모두 삭제됩니다. 계속하시겠습니까?`
        : `메뉴 "${m.label}"을(를) 삭제하시겠습니까?`;
      confirmModal(msg, () => {
        D().menus = D().menus.filter(x => x.id !== m.id && x.parent !== m.id);
        SeMIS.save(); SeMIS.renderNav(); renderMenuTab($("#tab-body")); toast("삭제되었습니다.");
      });
    });
  }

  function moveMenu(id, dir) {
    const menus = SeMIS.sortedMenus();
    const me = menus.find(m => m.id === id);
    // 형제 그룹: 같은 parent (최상위는 그룹+루트 항목이 하나의 형제 집합)
    const siblings = menus.filter(m =>
      me.parent ? m.parent === me.parent : (!m.parent || m.type === "group"));
    const idx = siblings.findIndex(m => m.id === id);
    const swap = siblings[idx + dir];
    if (!swap) return;
    const real1 = D().menus.find(m => m.id === me.id);
    const real2 = D().menus.find(m => m.id === swap.id);
    const t = real1.seq; real1.seq = real2.seq; real2.seq = t;
    SeMIS.save(); SeMIS.renderNav(); renderMenuTab($("#tab-body"));
  }

  function menuForm(id) {
    const m = id ? D().menus.find(x => x.id === id) : null;
    const groups = SeMIS.sortedMenus().filter(x => x.type === "group");
    const isCore = m && m.type === "module";
    const type = m ? m.type : "link";
    openModal(`
      <h3>${m ? "메뉴 수정" : "메뉴 추가"}</h3>
      ${m ? "" : `<div class="form-row"><label>유형</label>
        <select id="f-type">
          <option value="link">외부 링크 (웹주소 등록)</option>
          <option value="group">그룹 (메뉴 분류)</option>
        </select></div>`}
      <div class="form-row"><label>이름</label><input id="f-label" value="${esc(m ? m.label : "")}" maxlength="40" placeholder="메뉴 이름"></div>
      <div class="form-row" id="row-icon" ${type === "group" && m ? 'style="display:none"' : ""}>
        <label>아이콘 (이모지)</label><input id="f-icon" value="${esc(m ? m.icon || "" : "🔗")}" maxlength="4"></div>
      <div class="form-row" id="row-url" ${type !== "link" ? 'style="display:none"' : ""}>
        <label>웹주소 (URL)</label><input id="f-url" value="${esc(m && m.url ? m.url : "")}" placeholder="https://...">
        <div class="form-hint">기존 구글 문서/사이트 등 외부 주소를 그대로 연결합니다.</div></div>
      <div class="form-row" id="row-open" ${type !== "link" ? 'style="display:none"' : ""}>
        <label>열기 방식</label>
        <select id="f-open">
          <option value="tab" ${!m || m.open !== "frame" ? "selected" : ""}>새 탭(새 창)에서 열기 ↗</option>
          <option value="frame" ${m && m.open === "frame" ? "selected" : ""}>시스템 내부 화면에서 열기 ▣</option>
        </select>
        <div class="form-hint">일부 사이트는 내부 열기(iframe)를 차단합니다. 화면이 비어 보이면 새 탭 방식으로 변경하세요.</div></div>
      <div class="form-row" id="row-parent" ${type === "group" ? 'style="display:none"' : ""}>
        <label>소속 그룹</label>
        <select id="f-parent">
          <option value="">(최상위)</option>
          ${groups.map(g => `<option value="${esc(g.id)}" ${m && m.parent === g.id ? "selected" : ""}>${esc(g.label)}</option>`).join("")}
        </select></div>
      <div class="form-row" id="row-vis" ${type === "group" ? 'style="display:none"' : ""}>
        <label>접근 권한</label>
        <select id="f-vis">
          <option value="all" ${!m || m.vis === "all" ? "selected" : ""}>전체 사용자</option>
          <option value="mgr" ${m && m.vis === "mgr" ? "selected" : ""}>보안관리자 이상 (열람그룹)</option>
          <option value="hq" ${m && m.vis === "hq" ? "selected" : ""}>항공보안HQ 이상 (편집그룹)</option>
          <option value="admin" ${m && m.vis === "admin" ? "selected" : ""}>시스템관리자만</option>
        </select></div>
      <div class="form-row" id="row-quick" ${type !== "link" && type !== "module" ? 'style="display:none"' : ""}>
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
          <input type="checkbox" id="f-quick" style="width:auto" ${m && m.quick ? "checked" : ""}> 대시보드 바로가기에 표시</label></div>
      <div class="form-row" id="row-hide" ${m && !SeMIS.canHide(m) ? 'style="display:none"' : ""}>
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
          <input type="checkbox" id="f-hidden" style="width:auto" ${m && m.hidden ? "checked" : ""}> 화면에서 숨기기 (모든 권한 공통)</label>
        <div class="form-hint">권한과 별개입니다. 사이드바·통합검색·대시보드 바로가기에서 사라지며, 기능과 데이터는 그대로 유지됩니다.</div></div>
      <div class="modal-actions">
        <button class="btn btn-ghost" id="f-cancel">취소</button>
        <button class="btn btn-primary" id="f-save">저장</button>
      </div>`);

    const typeSel = $("#f-type");
    if (typeSel) typeSel.onchange = () => {
      const t = typeSel.value;
      $("#row-url").style.display = t === "link" ? "" : "none";
      $("#row-open").style.display = t === "link" ? "" : "none";
      $("#row-parent").style.display = t === "group" ? "none" : "";
      $("#row-vis").style.display = t === "group" ? "none" : "";
      $("#row-quick").style.display = t === "link" ? "" : "none";
    };
    $("#f-cancel").onclick = closeModal;
    const hiddenVal = () => !!($("#f-hidden") && $("#f-hidden").checked);
    const applyHidden = (obj) => { if (hiddenVal() && SeMIS.canHide(obj)) obj.hidden = true; else delete obj.hidden; return obj; };
    $("#f-save").onclick = () => {
      const label = $("#f-label").value.trim();
      if (!label) { toast("이름을 입력하세요.", true); return; }
      const t = m ? m.type : typeSel.value;
      const icon = $("#f-icon") ? $("#f-icon").value.trim() : "";
      if (t === "link") {
        const url = $("#f-url").value.trim();
        if (!/^https?:\/\/.+/.test(url)) { toast("올바른 웹주소(https://...)를 입력하세요.", true); return; }
        const open = $("#f-open").value === "frame" ? "frame" : "tab";
        if (m) applyHidden(Object.assign(m, { label, icon, url, open, parent: $("#f-parent").value || null, vis: $("#f-vis").value, quick: $("#f-quick").checked }));
        else D().menus.push(applyHidden({ id: uid("mn"), seq: nextSeq(), type: "link", label, icon, url, open,
          parent: $("#f-parent").value || null, vis: $("#f-vis").value, quick: $("#f-quick").checked }));
      } else if (t === "group") {
        if (m) applyHidden(Object.assign(m, { label }));
        else D().menus.push(applyHidden({ id: uid("g"), seq: nextSeq(), type: "group", label }));
      } else if (isCore) {
        // 내부 모듈: 이름/아이콘/권한/그룹/바로가기/숨김만 수정 가능
        applyHidden(Object.assign(m, { label, icon, parent: $("#f-parent").value || null, vis: $("#f-vis").value,
          quick: $("#f-quick") ? $("#f-quick").checked : !!m.quick }));
      }
      SeMIS.save(); closeModal(); SeMIS.renderNav(); renderMenuTab($("#tab-body")); toast("저장되었습니다.");
    };
  }
  function nextSeq() {
    return D().menus.reduce((mx, m) => Math.max(mx, m.seq || 0), 0) + 1;
  }

  /* ───── 사용자 / 암호 탭 (v2.11.1: admin이 전 계정 완전 관리) ───── */
  const ROLE_BADGE = { admin: "badge-red", hq: "badge-amber", manager: "badge-blue", user: "badge-gray", vendor: "badge-green" };
  const ROLE_OPTS = [
    ["user", "일반사용자 (일반·홍보 열람)"],
    ["manager", "보안관리자 (보안사항 열람 전용)"],
    ["hq", "항공보안HQ (파트원 · 편집 가능)"],
    ["vendor", "협력업체 (대금 청구 입력 + 업체별 허용 메뉴)"],
    ["admin", "시스템관리자"]];
  const VENDOR_NAMES = ["프로에스콤", "인씨스", "뉴원S&T"];
  const vendorRowHTML = (u) => `
      <div class="form-row" id="row-vendor" ${u && u.role === "vendor" ? "" : 'style="display:none"'}>
        <label>업체명 (협력업체 계정)</label>
        <input id="f-uvendor" maxlength="30" list="f-vendors" value="${esc(u && u.vendor ? u.vendor : "")}" placeholder="예: 프로에스콤">
        <datalist id="f-vendors">${VENDOR_NAMES.map(v => `<option value="${v}">`).join("")}</datalist>
        <div class="form-hint">협력업체 계정은 자기 업체의 대금 청구 화면과 업체별로 허용된 메뉴만 접근합니다. 레코드 삭제는 항상 차단(등록·수정만).${vendorScopeHint()}</div></div>`;
  /* v2.32: 업체별 허용 메뉴 안내 — app.js VENDOR_ACCESS 표에서 자동 생성 (표기 불일치 방지) */
  function vendorScopeHint() {
    const acc = SeMIS.VENDOR_ACCESS || {};
    const rows = Object.keys(acc).map(name => {
      const a = acc[name] || {};
      const names = (a.routes || []).map(r => {
        const mn = D().menus.find(m => m && m.type === "module" && m.module === r);
        return (mn && mn.label) || r;
      }).concat((a.links || []).map(l => l.label));
      return `<br>· ${esc(name)}: ${esc(names.join(" · "))} <b>${a.edit ? "[편집 가능]" : "[열람 전용]"}${a.confid === false ? " [계약·비용 비공개]" : ""}</b>`;
    });
    return rows.length ? rows.join("") + "<br>· (그 외 업체: 대금 청구 입력만)" : "";
  }
  function wireVendorRow() {
    const sel = $("#f-urole");
    if (!sel) return;
    const upd = () => { $("#row-vendor").style.display = sel.value === "vendor" ? "" : "none"; };
    sel.addEventListener("change", upd); upd();
  }
  /* ═════════════ 사용자 · 암호 (v2.53 — 서버 계정) ═════════════
     계정·암호는 서버 전용 표에만 있다. 이 화면은 시스템관리자 RPC로 읽고 바꾼다. */
  const USER_ERR = {
    forbidden: "시스템관리자만 할 수 있습니다.",
    bad_id: "계정 ID는 영문·숫자·-·_ 2~20자입니다.",
    bad_name: "이름을 입력하세요(20자 이내).",
    bad_role: "권한을 선택하세요.",
    vendor: "업체명을 입력하세요.",
    dup_id: "이미 있는 계정 ID입니다.",
    not_found: "계정을 찾을 수 없습니다.",
    self_role: "로그인 중인 본인 계정의 권한은 낮출 수 없습니다.",
    protected: "이 계정은 삭제할 수 없습니다.",
    pw_short: "암호는 8자 이상이어야 합니다.",
    pw_long: "암호는 64자 이하로 정해 주세요.",
    pw_same_as_id: "계정 ID와 같은 암호는 쓸 수 없습니다.",
    pw_six_digits: "6자리 숫자는 회의 서명 코드와 겹쳐 쓸 수 없습니다.",
    pw_in_use: "다른 계정이 쓰고 있는 암호입니다.",
    network: "서버에 연결할 수 없습니다."
  };
  const userErr = (d) => USER_ERR[(d && d.error) || "network"] || ("처리하지 못했습니다 (" + ((d && d.error) || "오류") + ")");
  async function callAdmin(name, args) {
    try { return (await SemisSync.rpc(name, args || {})) || { ok: false, error: "network" }; }
    catch (e) { return { ok: false, error: "network" }; }
  }
  function fmtStamp(t) {
    const d = new Date(t);
    if (!t || isNaN(d)) return String(t || "");
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }
  /* 본인 계정을 바꿨으면 머리글 이름 등을 새로 받는다 */
  function refreshSelf(origId) {
    const me = SeMIS.user;
    if (!me || me.origId !== origId || !window.SemisSync) return;
    SemisSync.auth.whoami(false).then(d => { if (d && d.ok) SeMIS.sessionUpdated(d); }).catch(() => {});
  }
  function renderUserTab(box) {
    box.innerHTML = `
      <div class="card">
        <div class="card-title">사용자 계정 <span class="spacer"></span>
          <button class="btn btn-primary btn-sm" id="btn-add-user">+ 사용자 추가</button></div>
        <p class="form-hint" style="margin-bottom:12px">
          <b>암호만 입력</b>해 로그인하므로 계정마다 암호가 달라야 합니다. 암호는 서버에만 bcrypt로 보관되며, 바꾸면 그 계정의 다른 접속은 끊깁니다.</p>
        <div id="user-list" class="form-hint">불러오는 중…</div>
      </div>`;
    $("#btn-add-user").onclick = () => userForm();
    loadUsers();
  }
  async function loadUsers() {
    const el = $("#user-list");
    if (!el) return;
    const d = await callAdmin("semis_v2_users");
    const box = $("#user-list");
    if (!box) return;
    if (!d.ok) { box.textContent = userErr(d); return; }
    const users = Array.isArray(d.users) ? d.users : [];
    SeMIS.setAccounts(users);
    box.className = "";
    box.innerHTML = `<div class="table-wrap"><table class="tbl">
      <thead><tr><th>계정</th><th>이름</th><th>권한</th><th>최근 로그인</th><th style="width:240px">관리</th></tr></thead>
      <tbody>${users.map((u, i) => `<tr>
        <td><b>${esc(u.id)}</b>${u.base ? ' <span style="font-size:.72rem;color:var(--text-3)">기본</span>' : ""}</td>
        <td>${esc(u.name)}${u.vendor ? ` <span class="badge badge-green">${esc(u.vendor)}</span>` : ""}</td>
        <td><span class="badge ${ROLE_BADGE[u.role] || "badge-gray"}">${esc(SeMIS.ROLE_LABEL[u.role] || u.role)}</span></td>
        <td style="white-space:nowrap">${u.lastLoginAt ? esc(fmtStamp(u.lastLoginAt)) : "-"}${Number(u.sessions) ? ` <span class="badge badge-blue">접속 ${esc(String(u.sessions))}</span>` : ""}</td>
        <td>
          <button class="btn btn-ghost btn-sm" data-edit="${i}">수정</button>
          <button class="btn btn-ghost btn-sm" data-pw="${i}">암호 변경</button>
          ${u.origId === "mark3464" || (SeMIS.user && u.origId === SeMIS.user.origId) ? "" : `<button class="btn btn-danger btn-sm" data-del="${i}">삭제</button>`}
        </td></tr>`).join("")}
      </tbody></table></div>`;
    $$("[data-edit]", box).forEach(b => b.onclick = () => editUserForm(users[Number(b.dataset.edit)]));
    $$("[data-pw]", box).forEach(b => b.onclick = () => pwForm(users[Number(b.dataset.pw)]));
    $$("[data-del]", box).forEach(b => b.onclick = () => {
      const u = users[Number(b.dataset.del)];
      confirmModal(`사용자 "${u.id}" (${u.name})을(를) 삭제하시겠습니까?`, async () => {
        const r = await callAdmin("semis_v2_user_delete", { p_orig: u.origId });
        if (!r.ok) { toast(userErr(r), true); return; }
        toast("삭제되었습니다."); loadUsers();
      });
    });
  }

  // 계정 수정 (admin): 계정명/이름/권한
  function editUserForm(u) {
    const lockRole = u.origId === "mark3464";
    openModal(`
      <h3>계정 수정 — ${esc(u.origId)}${u.base ? ' <span class="badge badge-gray">기본 계정</span>' : ""}</h3>
      <div class="form-grid">
        <div class="form-row"><label>계정 ID</label><input id="f-uid" maxlength="20" value="${esc(u.id)}"></div>
        <div class="form-row"><label>이름</label><input id="f-uname" maxlength="20" value="${esc(u.name)}"></div>
      </div>
      <div class="form-row"><label>권한${lockRole ? " (최고관리자 — 변경 불가)" : ""}</label>
        <select id="f-urole" ${lockRole ? "disabled" : ""}>
          ${ROLE_OPTS.map(([v, lb]) =>
            `<option value="${v}" ${u.role === v ? "selected" : ""}>${lb}</option>`).join("")}
        </select></div>
      ${vendorRowHTML(u)}
      <div class="modal-actions">
        <button class="btn btn-ghost" id="f-cancel">취소</button>
        <button class="btn btn-primary" id="f-save">저장</button>
      </div>`);
    wireVendorRow();
    $("#f-cancel").onclick = closeModal;
    $("#f-save").onclick = async () => {
      const id = $("#f-uid").value.trim(), name = $("#f-uname").value.trim();
      const role = lockRole ? "admin" : $("#f-urole").value;
      const vendor = role === "vendor" ? $("#f-uvendor").value.trim() : "";
      if (role === "vendor" && !vendor) { toast("업체명을 입력하세요.", true); return; }
      if (!/^[A-Za-z0-9_-]{2,20}$/.test(id)) { toast(USER_ERR.bad_id, true); return; }
      if (!name) { toast(USER_ERR.bad_name, true); return; }
      const btn = $("#f-save"); if (btn) btn.disabled = true;
      const r = await callAdmin("semis_v2_user_save", { p: { origId: u.origId, id, name, role, vendor } });
      if (btn) btn.disabled = false;
      if (!r.ok) { toast(userErr(r), true); return; }
      closeModal(); toast("계정 정보가 변경되었습니다."); loadUsers(); refreshSelf(u.origId);
    };
  }

  function pwForm(u) {
    openModal(`
      <h3>암호 변경 — ${esc(u.id)}</h3>
      <div class="form-row"><label>새 암호</label><input type="password" id="f-pw1" autocomplete="new-password" maxlength="64"></div>
      <div class="form-row"><label>새 암호 확인</label><input type="password" id="f-pw2" autocomplete="new-password" maxlength="64"></div>
      <div class="form-hint">8자 이상 · 다른 계정과 다른 암호</div>
      <div class="modal-actions">
        <button class="btn btn-ghost" id="f-cancel">취소</button>
        <button class="btn btn-primary" id="f-save">변경</button>
      </div>`);
    $("#f-cancel").onclick = closeModal;
    $("#f-save").onclick = async () => {
      const p1 = $("#f-pw1").value, p2 = $("#f-pw2").value;
      if (p1.length < 8) { toast(USER_ERR.pw_short, true); return; }
      if (p1 !== p2) { toast("암호가 일치하지 않습니다.", true); return; }
      const btn = $("#f-save"); if (btn) btn.disabled = true;
      const r = await callAdmin("semis_v2_set_password", { p_orig: u.origId, p_new: p1 });
      if (btn) btn.disabled = false;
      if (!r.ok) { toast(userErr(r), true); return; }
      closeModal();
      toast("암호가 변경되었습니다." + (Number(r.ended) ? " (다른 접속 " + r.ended + "건 종료)" : ""));
      loadUsers();
    };
  }

  function userForm() {
    openModal(`
      <h3>사용자 추가</h3>
      <div class="form-grid">
        <div class="form-row"><label>계정 ID</label><input id="f-uid" maxlength="20" placeholder="영문/숫자"></div>
        <div class="form-row"><label>이름</label><input id="f-uname" maxlength="20" placeholder="표시 이름"></div>
      </div>
      <div class="form-row"><label>권한</label>
        <select id="f-urole">
          ${ROLE_OPTS.map(([v, lb]) => `<option value="${v}">${lb}</option>`).join("")}
        </select></div>
      ${vendorRowHTML(null)}
      <div class="form-row"><label>암호</label><input type="password" id="f-upw" autocomplete="new-password" maxlength="64" placeholder="8자 이상"></div>
      <div class="modal-actions">
        <button class="btn btn-ghost" id="f-cancel">취소</button>
        <button class="btn btn-primary" id="f-save">추가</button>
      </div>`);
    wireVendorRow();
    $("#f-cancel").onclick = closeModal;
    $("#f-save").onclick = async () => {
      const id = $("#f-uid").value.trim(), name = $("#f-uname").value.trim(), pw = $("#f-upw").value;
      const role = $("#f-urole").value;
      const vendor = role === "vendor" ? $("#f-uvendor").value.trim() : "";
      if (!/^[A-Za-z0-9_-]{2,20}$/.test(id)) { toast(USER_ERR.bad_id, true); return; }
      if (!name) { toast(USER_ERR.bad_name, true); return; }
      if (role === "vendor" && !vendor) { toast("업체명을 입력하세요.", true); return; }
      if (pw.length < 8) { toast(USER_ERR.pw_short, true); return; }
      const btn = $("#f-save"); if (btn) btn.disabled = true;
      const r = await callAdmin("semis_v2_user_save", { p: { id, name, role, vendor, pw } });
      if (btn) btn.disabled = false;
      if (!r.ok) { toast(userErr(r), true); return; }
      closeModal(); toast("사용자가 추가되었습니다."); loadUsers();
    };
  }

  /* ───── 데이터 관리 탭 ───── */
  function renderDataTab(box) {
    box.innerHTML = `
      <div class="card">
        <div class="card-title">💾 백업 / 복원</div>
        <p class="form-hint" style="margin-bottom:12px">
          모든 데이터는 <b>Supabase 공용 DB</b>에 실시간 동기화됩니다. 이 탭에는 로그인한 동안만 사본이 남습니다.<br>
          백업 파일에는 민감 자료가 들어 있으니 암호가 걸린 저장소에만 보관하세요.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-primary" id="btn-export">⬇ 백업 파일 다운로드</button>
          <label class="btn btn-ghost" style="cursor:pointer">⬆ 백업 파일 복원
            <input type="file" id="btn-import" accept=".json" style="display:none"></label>
        </div>
      </div>
      <div class="card">
        <div class="card-title">🛟 변경 이력 (서버 자동 백업)</div>
        <p class="form-hint" style="margin-bottom:12px">
          공용 DB의 모든 컬렉션 변경 직전 값이 서버에 자동 보관됩니다(90일).<br>
          실수로 지운 데이터는 아래에서 그 시점으로 되돌릴 수 있습니다.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
          <select id="hist-key" class="hist-sel"></select>
          <button class="btn btn-ghost" id="btn-hist-reload">↻ 불러오기</button>
        </div>
        <div id="hist-body" class="form-hint">불러오는 중…</div>
      </div>
      <div class="card">
        <div class="card-title">🧹 초기화</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-ghost" id="btn-reset-menu">메뉴 기본값으로 재설정</button>
          <button class="btn btn-danger" id="btn-reset-all">이 탭의 데이터 사본 초기화</button>
        </div>
        <p class="form-hint" style="margin-top:10px">메뉴 재설정은 공지·일정은 유지합니다. 사본 초기화 후에는 공용 DB에서 다시 받습니다.</p>
      </div>
      <div class="card">
        <div class="card-title">ℹ️ 시스템 정보</div>
        <table class="tbl">
          <tr><td style="width:140px;color:var(--text-2)">버전</td><td>SeMIS v${esc(SeMIS.VERSION)}</td></tr>
          <tr><td style="color:var(--text-2)">저장 방식</td><td>Supabase 공용 DB(semis_store) · 권한별 서버 접근 제어 · 파일은 비공개 저장소(서명 URL)</td></tr>
          <tr><td style="color:var(--text-2)">동기화</td><td><span id="sysinfo-sync">-</span> <button class="btn btn-ghost btn-sm" id="btn-sync-now" style="margin-left:8px">지금 동기화</button></td></tr>
          <tr><td style="color:var(--text-2)">인증 방식</td><td>서버 확인(bcrypt) · 로그인 세션(탭 단위) · 접속 확인 문제(작업증명) · 로그인 시도 제한</td></tr>
          <tr><td style="color:var(--text-2)">구버전</td><td><a href="https://sites.google.com/view/kjsemis/" target="_blank" rel="noopener">sites.google.com/view/kjsemis ↗</a></td></tr>
        </table>
      </div>`;

    $("#btn-export").onclick = () => {
      const blob = new Blob([JSON.stringify(D(), null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "semis2-backup-" + todayISO().replace(/-/g, "") + ".json";
      a.click();
      URL.revokeObjectURL(a.href);
      toast("백업 파일이 다운로드되었습니다.");
    };
    $("#btn-import").onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const obj = JSON.parse(reader.result);
          if (!obj || !Array.isArray(obj.menus)) throw new Error("형식 오류");
          confirmModal("현재 데이터를 백업 파일 내용으로 교체합니다. 공용 DB에도 복원 내용이 반영됩니다. 계속하시겠습니까?", () => {
            sessionStorage.setItem(SeMIS.LS_DATA, JSON.stringify(obj));
            sessionStorage.setItem("semis2:forcePush", "1"); // 복원본을 공용 DB에 우선 반영
            toast("복원되었습니다. 새로고침합니다.");
            setTimeout(() => location.reload(), 700);
          });
        } catch (err) {
          toast("올바른 백업 파일이 아닙니다.", true);
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    };
    $("#btn-reset-menu").onclick = () =>
      confirmModal("메뉴 구성을 기본값으로 재설정합니다. (공지/일정/사용자는 유지)", () => {
        const cur = D();
        sessionStorage.setItem(SeMIS.LS_DATA, JSON.stringify(Object.assign({}, cur, { menus: null })));
        SeMIS.load();
        SeMIS.renderNav(); renderDataTab($("#tab-body")); toast("메뉴가 재설정되었습니다.");
      });
    $("#btn-reset-all").onclick = () =>
      confirmModal("이 탭의 데이터 사본을 지우고 공용 DB에서 다시 받습니다. 아직 저장되지 않은 변경은 사라집니다. 계속하시겠습니까?", () => {
        sessionStorage.removeItem(SeMIS.LS_DATA);
        sessionStorage.removeItem("semis2:pendingSync");
        sessionStorage.removeItem("semis2:forcePush");
        localStorage.removeItem(SeMIS.LS_UI);
        location.reload();
      });

    // 동기화 상태 / 수동 동기화 (sync.js 로드 시)
    {   /* 변경 이력 */
      const sel = $("#hist-key"), body = $("#hist-body");
      const KEYS = (window.SemisSync && SemisSync.SYNC_KEYS) || [];
      const LABEL = { menus: "메뉴", notices: "공지사항", schedules: "일정", minutes: "회의록",
        minuteFolders: "회의록 폴더", levelHistory: "보안등급 이력", gcal: "구글 캘린더",
        inspections: "보안점검", contacts: "비상연락망", branches: "지점", passes: "출입증",
        passOwners: "출입증 소지자", equipment: "보안장비", equipMaint: "장비 정비",
        trainings: "교육", contracts: "계약", regulations: "규정", policy: "정책", certs: "자격",
        certOpts: "자격 설정", billing: "정산", vault: "보안자료실", kpis: "KPI", council: "협의체",
        cars: "시정조치(CAR)", carCfg: "CAR 설정", supervisors: "감독자",
        stationOfficers: "지점 담당자", chatRooms: "대화방" };
      if (sel) sel.innerHTML = '<option value="">전체 컬렉션</option>'
        + KEYS.map(k => `<option value="${esc(k)}">${esc(LABEL[k] || k)} (${esc(k)})</option>`).join("");
      const fmt = (t) => {
        const d = new Date(t);
        return isNaN(d) ? String(t || "") :
          d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0")
          + " " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
      };
      const load = () => {
        if (!window.SemisSync || !SemisSync.history) { if (body) body.textContent = "동기화 모듈이 로드되지 않았습니다."; return; }
        if (body) body.textContent = "불러오는 중…";
        SemisSync.history(sel ? sel.value : "", 60).then(rows => {
          if (!body) return;
          if (!rows.length) { body.textContent = "보관된 변경 이력이 없습니다."; return; }
          body.innerHTML = `<table class="tbl"><thead><tr>
              <th style="width:130px">변경 시각</th><th>컬렉션</th>
              <th style="width:110px">건수</th><th>변경자</th><th style="width:90px"></th></tr></thead><tbody>`
            + rows.map(r => {
                const drop = Number(r.old_len) > 0 && Number(r.new_len) === 0;
                return `<tr${drop ? ' style="background:var(--danger-soft,#fef2f2)"' : ""}>
                  <td>${esc(fmt(r.changed_at))}</td>
                  <td>${esc(LABEL[r.key] || r.key)}</td>
                  <td>${r.old_len == null ? "-" : esc(String(r.old_len))} → ${r.new_len == null ? "-" : esc(String(r.new_len))}${drop ? ' <span class="badge badge-red">전량삭제</span>' : ""}</td>
                  <td style="font-size:.85rem;color:var(--text-3)">${esc(r.changed_by || "")}</td>
                  <td><button class="btn btn-ghost btn-sm" data-hist="${esc(String(r.id))}">되돌리기</button></td></tr>`;
              }).join("")
            + "</tbody></table>";
          $$("#hist-body [data-hist]").forEach(b => {
            b.onclick = () => confirmModal("이 시점의 값으로 되돌립니다. 현재 값은 다시 이력에 보관됩니다. 계속하시겠습니까?", () => {
              SemisSync.restoreHistory(b.dataset.hist)
                .then(k => { toast((LABEL[k] || k) + " 데이터를 되돌렸습니다."); load(); })
                .catch(() => toast("되돌리기에 실패했습니다.", true));
            });
          });
        }).catch(() => { if (body) body.textContent = "변경 이력을 불러오지 못했습니다."; });
      };
      if (sel) sel.onchange = load;
      const rb = $("#btn-hist-reload"); if (rb) rb.onclick = load;
      load();
    }

    const syncInfo = $("#sysinfo-sync");
    if (syncInfo) {
      const label = { online: "🟢 연결됨 (실시간)", syncing: "🟡 동기화 중", offline: "🔴 오프라인 (이 탭에 저장)", init: "⏳ 연결 중" };
      const refresh = () => { syncInfo.textContent = window.SemisSync ? (label[SemisSync.status] || SemisSync.status) : "미사용"; };
      refresh();
      $("#btn-sync-now").onclick = () => {
        if (!window.SemisSync) { toast("동기화 모듈이 로드되지 않았습니다.", true); return; }
        SemisSync.syncNow().then(() => { refresh(); toast("동기화되었습니다."); })
          .catch(() => { refresh(); toast("동기화 실패 — 네트워크를 확인하세요.", true); });
      };
    }
  }

  /* ═════════════ 보안 — 접속 중인 세션 · 접속 기록 · 자동공격 방어 (시스템관리자, v2.53) ═════════════ */
  const SEC_ACTION = {
    login: "로그인", login_fail: "로그인 실패", login_locked: "로그인 제한", logout: "로그아웃",
    sign_open: "회의 서명 접속", sign: "회의 서명", sign_info: "서명 정보 수정", sign_paused: "서명 코드 일시 중지",
    pw_change: "암호 변경", user_create: "계정 추가", user_update: "계정 수정", user_delete: "계정 삭제",
    sessions_end: "접속 일괄 종료", ics_rotate: "ICS 주소 교체"
  };
  const SEC_TONE = { login_fail: "badge-amber", login_locked: "badge-red", sign_paused: "badge-red", pw_change: "badge-blue",
    user_delete: "badge-red", sessions_end: "badge-red", ics_rotate: "badge-blue" };
  function renderSecurityTab(box) {
    box.innerHTML = `
      <div class="card">
        <div class="card-title">자동 접속 방어 <span class="spacer"></span>
          <button class="btn btn-ghost btn-sm" id="sec-reload">↻ 새로고침</button></div>
        <div id="sec-stats" class="form-hint">불러오는 중…</div>
      </div>
      <div class="card">
        <div class="card-title">접속 중 <span class="spacer"></span>
          <button class="btn btn-danger btn-sm" id="sec-end">다른 접속 모두 끊기</button></div>
        <div id="sec-sessions" class="form-hint">불러오는 중…</div>
      </div>
      <div class="card">
        <div class="card-title">접속 기록</div>
        <div id="sec-events" class="form-hint">불러오는 중…</div>
      </div>`;
    $("#sec-reload").onclick = () => loadSecurity();
    $("#sec-end").onclick = () => confirmModal("지금 이 화면을 뺀 모든 접속을 끊습니다. 계속하시겠습니까?", async () => {
      const r = await callAdmin("semis_v2_end_sessions");
      if (!r.ok) { toast(userErr(r), true); return; }
      toast("접속 " + (Number(r.ended) || 0) + "건을 끊었습니다."); loadSecurity();
    });
    loadSecurity();
  }
  async function loadSecurity() {
    const d = await callAdmin("semis_v2_security", { p_limit: 150 });
    const tb = $("#sec-stats"), sb = $("#sec-sessions"), eb = $("#sec-events");
    if (!sb || !eb || !tb) return;
    if (!d.ok) { tb.textContent = userErr(d); sb.textContent = ""; eb.textContent = ""; return; }
    const sessions = d.sessions || [], events = d.events || [], locked = d.locked || [], st = d.stats || {};
    tb.className = ""; sb.className = ""; eb.className = "";
    const raised = Number(st.powBits) > Number(st.powBase);
    const hot = Number(st.fail15) >= 50;
    tb.innerHTML = `<div class="ds-stats">
        <div class="ds-stat ${hot ? "tone-red" : "tone-gray"}"><b>${esc(String(st.fail15 || 0))}</b><span>로그인 실패 (15분 · 전체)</span></div>
        <div class="ds-stat tone-gray"><b>${esc(String(st.fail60 || 0))}</b><span>로그인 실패 (1시간)</span></div>
        <div class="ds-stat ${raised ? "tone-amber" : "tone-gray"}"><b>${esc(String(st.powBits || "-"))}</b><span>접속 확인 난이도${raised ? " (상향)" : ""}</span></div>
        <div class="ds-stat ${st.signPaused ? "tone-red" : "tone-gray"}"><b>${st.signPaused ? "중지" : "정상"}</b><span>회의 서명 코드</span></div>
      </div>
      ${locked.length ? `<div class="badge badge-red" style="margin-top:8px">로그인 제한 중 IP ${locked.map(esc).join(", ")}</div>` : ""}
      <p class="form-hint" style="margin-top:10px">같은 IP에서 15분 안에 20번 틀리면 15분 동안 제한됩니다. 전체 실패가 늘면 접속 확인 난이도가 자동으로 오르고,
        회의 서명 코드는 1시간 실패가 200회를 넘으면 15분 동안 받지 않습니다.</p>`;
    sb.innerHTML = sessions.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>계정</th><th>종류</th><th>시작</th><th>최근 확인</th><th>IP</th></tr></thead><tbody>
        ${sessions.map(s => `<tr><td style="white-space:nowrap"><b>${esc(s.account)}</b> ${esc(s.name || "")}${s.current ? ' <span class="badge badge-green">이 화면</span>' : ""}</td>
          <td style="white-space:nowrap">${s.kind === "signer" ? "회의 서명" : "로그인"}</td>
          <td style="white-space:nowrap">${esc(fmtStamp(s.created))}</td>
          <td style="white-space:nowrap">${esc(fmtStamp(s.lastSeen))}</td>
          <td class="mono">${esc(s.ip || "")}</td></tr>`).join("")}</tbody></table></div>` : '<div class="empty">접속 중인 세션이 없습니다.</div>';
    eb.innerHTML = events.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th style="width:150px">시각</th><th>내용</th><th>계정</th><th>IP</th></tr></thead><tbody>
      ${events.map(e => {
        const det = e.detail || {};
        const extra = det.id ? " · " + det.id : "";
        return `<tr><td style="white-space:nowrap">${esc(fmtStamp(e.at))}</td>
          <td><span class="badge ${SEC_TONE[e.action] || "badge-gray"}">${esc(SEC_ACTION[e.action] || e.action)}</span>${esc(extra)}${det.name ? " · " + esc(det.name) : ""}</td>
          <td style="white-space:nowrap">${esc(e.actor || "-")}</td><td class="mono">${esc(e.ip || "")}</td></tr>`;
      }).join("")}</tbody></table></div>` : '<div class="empty">기록이 없습니다.</div>';
  }

  /* ═════════════ 저장소 관리 탭 (v2.38, 시스템관리자 전용) ═════════════
     Supabase 무료 플랜 한도(파일 1GB / DB 500MB) 대비 사용량을 보여주고,
     어느 기록에도 연결되지 않은 "미참조 파일"을 골라 지울 수 있게 한다.
     안전장치: 일괄 삭제 버튼 없음 · 개별 선택 + 확인 모달 · 최근 업로드 제외 ·
     참조 스캔이 0건이면(스캔 실패 의심) 정리 기능 자체를 잠근다. */
  const STORE_LIMIT = 1024 * 1024 * 1024;   // 파일 스토리지 1 GB
  const DB_LIMIT = 500 * 1024 * 1024;       // 데이터베이스 500 MB
  const FRESH_MS = 24 * 3600 * 1000;        // 업로드 24시간 이내는 정리 대상에서 제외

  /* 업로드 prefix(폴더) → 사람이 읽는 이름 */
  const FOLDER_LABEL = {
    "regs": "보안규정 파일", "regs-diff": "규정 개정 대비표", "branch-train": "지점 교육 첨부",
    "schedules": "일정 메모 첨부", "council": "협의회 회의록", "council-sign": "협의회 서명",
    "minutes": "회의록 첨부", "minutes-sign": "회의록 서명",
    "certs": "교육 이수증", "billing": "대금 청구 증빙", "policy": "보안정책 PDF",
    "car-sign": "CAR 서명", "car-att": "CAR 첨부", "notices": "공지 이미지",
    "attach": "공지 첨부", "files": "기타", "": "(루트)"
  };
  const folderName = (f) => FOLDER_LABEL[f] || f || "(루트)";

  function fmtBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
    if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + " MB";
    return (n / 1024 / 1024 / 1024).toFixed(2) + " GB";
  }
  const pct = (used, limit) => Math.max(0, Math.min(100, (used / limit) * 100));
  const gaugeTone = (p) => (p >= 85 ? "danger" : p >= 60 ? "warn" : "ok");

  /* 컬렉션(semis_store) 키별 용량 — 로컬 DATA가 공용 DB와 동기화되어 있으므로 동일 기준 */
  function storeSizes() {
    const d = D();
    const keys = (window.SemisSync && SemisSync.SYNC_KEYS) ? SemisSync.SYNC_KEYS : Object.keys(d);
    const rows = keys.map(k => {
      let bytes = 0;
      try { bytes = JSON.stringify(d[k] === undefined ? null : d[k]).length; } catch (e) { bytes = 0; }
      const v = d[k];
      return { key: k, bytes, count: Array.isArray(v) ? v.length : (v && typeof v === "object" ? Object.keys(v).length : null) };
    }).sort((a, b) => b.bytes - a.bytes);
    return { rows, total: rows.reduce((s, r) => s + r.bytes, 0) };
  }

  /* 현재 데이터 어딘가에서 참조 중인 파일 경로 집합 */
  function referencedPaths() {
    const set = new Set();
    let json = "";
    try { json = JSON.stringify(D()); } catch (e) { return set; }
    const base = (window.SemisSync && SemisSync.PUBLIC_PREFIX) || "/object/public/semis-files/";
    const tail = base.slice(base.indexOf("/object/public/"));
    const re = new RegExp(tail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([A-Za-z0-9._\\-]+(?:/[A-Za-z0-9._\\-]+)*)", "g");
    let m;
    while ((m = re.exec(json))) set.add(m[1]);
    return set;
  }

  /* 미참조 판정 — 참조 집합이 비어 있으면(스캔 실패 의심) 아무것도 지우지 않는다 */
  function orphanFiles(files, refs, nowMs) {
    if (!refs || !refs.size) return [];
    const now = nowMs || Date.now();
    return files.filter(f => {
      if (refs.has(f.path)) return false;
      const t = Date.parse(f.updated || "");
      if (Number.isFinite(t) && now - t < FRESH_MS) return false;   // 방금 올린 파일 보호
      return true;
    });
  }

  function gaugeHTML(label, used, limit, note) {
    const p = pct(used, limit);
    return `<div class="st-gauge">
      <div class="st-gauge-head"><b>${esc(label)}</b>
        <span class="spacer"></span>
        <span class="st-gauge-num">${esc(fmtBytes(used))} <span>/ ${esc(fmtBytes(limit))}</span></span></div>
      <div class="st-bar"><div class="st-bar-fill ${gaugeTone(p)}" style="width:${p.toFixed(1)}%"></div></div>
      <div class="st-gauge-foot">${p.toFixed(1)}% 사용${note ? " · " + esc(note) : ""}</div>
    </div>`;
  }

  function renderStorageTab(box) {
    const ss = storeSizes();
    box.innerHTML = `
      <div class="card">
        <div class="card-title">📦 저장 용량 현황 <span class="spacer"></span>
          <button class="btn btn-ghost btn-sm" id="st-reload">↻ 새로고침</button></div>
        <div class="st-gauges">
          <div id="st-file-gauge">${gaugeHTML("파일 스토리지", 0, STORE_LIMIT, "불러오는 중…")}</div>
          ${gaugeHTML("데이터베이스 (semis_store)", ss.total, DB_LIMIT, ss.rows.length + "개 컬렉션")}
        </div>
        <p class="form-hint" style="margin-top:10px">Supabase 무료 플랜 기준(파일 1GB · DB 500MB)입니다.
          데이터베이스 수치는 동기화된 컬렉션 JSON 합계로, 인덱스·이력 등을 제외한 근사치입니다.</p>
      </div>
      <div class="card">
        <div class="card-title">📂 분류별 파일</div>
        <div id="st-folders" class="st-loading">파일 목록을 불러오는 중…</div>
      </div>
      <div class="card">
        <div class="card-title">📈 용량 큰 파일 TOP 10</div>
        <div id="st-big" class="st-loading">불러오는 중…</div>
      </div>
      <div class="card">
        <div class="card-title">🧹 미참조 파일 정리</div>
        <p class="form-hint" style="margin-bottom:12px">
          공지·규정·회의록 등 <b>어느 기록에서도 참조하지 않는</b> 파일입니다. 첨부를 지우거나 글을 삭제하면 원본 파일은 남기 때문에 쌓입니다.
          업로드 24시간 이내 파일은 작성 중일 수 있어 목록에서 제외합니다. <b>삭제는 되돌릴 수 없습니다.</b></p>
        <div id="st-orphans" class="st-loading">참조 관계를 확인하는 중…</div>
      </div>
      <div class="card">
        <div class="card-title">🗄 컬렉션별 데이터 용량</div>
        <table class="tbl st-tbl">
          <colgroup><col style="width:38%"><col style="width:22%"><col style="width:20%"><col style="width:20%"></colgroup>
          <thead><tr><th>컬렉션</th><th>항목 수</th><th>용량</th><th>비중</th></tr></thead>
          <tbody>${ss.rows.map(r => `<tr>
            <td>${esc(r.key)}</td>
            <td>${r.count === null ? "-" : esc(String(r.count)) + "건"}</td>
            <td>${esc(fmtBytes(r.bytes))}</td>
            <td>${ss.total ? ((r.bytes / ss.total) * 100).toFixed(1) : "0.0"}%</td></tr>`).join("")}
          </tbody>
          <tfoot><tr><th>합계</th><th></th><th>${esc(fmtBytes(ss.total))}</th><th>100%</th></tr></tfoot>
        </table>
      </div>`;

    $("#st-reload").onclick = () => renderStorageTab(box);
    loadStorage(box);
  }

  function loadStorage(box) {
    const fail = (msg) => {
      ["#st-folders", "#st-big", "#st-orphans"].forEach(sel => {
        const el = $(sel); if (el) { el.className = ""; el.innerHTML = `<div class="empty">${esc(msg)}</div>`; }
      });
      const g = $("#st-file-gauge");
      if (g) g.innerHTML = gaugeHTML("파일 스토리지", 0, STORE_LIMIT, "조회 실패");
    };
    if (!window.SemisSync || !SemisSync.listFiles) { fail("동기화 모듈이 로드되지 않아 조회할 수 없습니다."); return; }

    SemisSync.listFiles().then(files => {
      if (!$("#st-folders")) return;                       // 탭이 이미 바뀐 경우
      const total = files.reduce((s, f) => s + f.size, 0);
      $("#st-file-gauge").innerHTML =
        gaugeHTML("파일 스토리지", total, STORE_LIMIT, files.length + "개 파일");

      /* 분류별 */
      const byFolder = {};
      files.forEach(f => {
        const k = f.folder || "";
        if (!byFolder[k]) byFolder[k] = { files: 0, bytes: 0 };
        byFolder[k].files++; byFolder[k].bytes += f.size;
      });
      const folders = Object.keys(byFolder).sort((a, b) => byFolder[b].bytes - byFolder[a].bytes);
      const fb = $("#st-folders");
      fb.className = "";
      fb.innerHTML = `<table class="tbl st-tbl">
        <colgroup><col style="width:44%"><col style="width:18%"><col style="width:20%"><col style="width:18%"></colgroup>
        <thead><tr><th>분류</th><th>파일 수</th><th>용량</th><th>비중</th></tr></thead>
        <tbody>${folders.map(k => `<tr>
          <td>${esc(folderName(k))} <span class="st-dim">${esc(k || "-")}</span></td>
          <td>${byFolder[k].files}개</td>
          <td>${esc(fmtBytes(byFolder[k].bytes))}</td>
          <td>${total ? ((byFolder[k].bytes / total) * 100).toFixed(1) : "0.0"}%</td></tr>`).join("")}
        </tbody></table>`;

      /* 대용량 TOP 10 */
      const big = files.slice().sort((a, b) => b.size - a.size).slice(0, 10);
      const bb = $("#st-big");
      bb.className = "";
      bb.innerHTML = big.length ? `<table class="tbl st-tbl">
        <colgroup><col style="width:46%"><col style="width:20%"><col style="width:16%"><col style="width:18%"></colgroup>
        <thead><tr><th>파일</th><th>분류</th><th>용량</th><th>등록일</th></tr></thead>
        <tbody>${big.map(f => `<tr>
          <td><a href="${esc(f.url)}" target="_blank" rel="noopener" class="st-file">${esc(f.name)}</a></td>
          <td>${esc(folderName(f.folder))}</td>
          <td>${esc(fmtBytes(f.size))}</td>
          <td>${esc(String(f.updated).slice(0, 10))}</td></tr>`).join("")}
        </tbody></table>` : '<div class="empty">파일이 없습니다.</div>';

      paintOrphans(box, files);
    }).catch(() => fail("파일 목록을 불러오지 못했습니다. 네트워크를 확인하세요."));
  }

  function paintOrphans(box, files) {
    const ob0 = $("#st-orphans");
    if (!ob0) return;
    const local = referencedPaths();
    const call = window.SemisSync && SemisSync.rpc ? SemisSync.rpc("semis_v2_file_refs", {}) : Promise.reject(new Error("offline"));
    call.then(d => {
      if (!d || !d.ok || !Array.isArray(d.paths)) throw new Error("refs");
      const refs = new Set(local);
      d.paths.forEach(p => refs.add(String(p)));
      paintOrphanList(box, files, refs);
    }).catch(() => {
      const ob = $("#st-orphans");
      if (ob) { ob.className = ""; ob.innerHTML = '<div class="empty">⚠️ 서버에서 참조 관계를 확인하지 못해 정리 기능을 잠갔습니다. (오삭제 방지)</div>'; }
    });
  }
  function paintOrphanList(box, files, refs) {
    const ob = $("#st-orphans");
    if (!ob) return;
    ob.className = "";
    if (!refs.size) {
      ob.innerHTML = '<div class="empty">⚠️ 참조 관계를 확인하지 못해 정리 기능을 잠갔습니다. (오삭제 방지)</div>';
      return;
    }
    const orphans = orphanFiles(files, refs).sort((a, b) => b.size - a.size);
    if (!orphans.length) {
      ob.innerHTML = '<div class="empty">✅ 미참조 파일이 없습니다. 저장소가 깔끔합니다.</div>';
      return;
    }
    const sum = orphans.reduce((s, f) => s + f.size, 0);
    ob.innerHTML = `
      <div class="st-orphan-head">
        미참조 <b>${orphans.length}개</b> · 합계 <b>${esc(fmtBytes(sum))}</b>
        <span class="spacer"></span>
        <label class="st-chk"><input type="checkbox" id="st-all"> 전체 선택</label>
        <button class="btn btn-danger btn-sm" id="st-del" disabled>선택 삭제</button>
      </div>
      <table class="tbl st-tbl">
        <colgroup><col style="width:40px"><col style="width:40%"><col style="width:20%"><col style="width:14%"><col style="width:16%"></colgroup>
        <thead><tr><th></th><th>파일</th><th>분류</th><th>용량</th><th>등록일</th></tr></thead>
        <tbody>${orphans.map(f => `<tr>
          <td><input type="checkbox" class="st-o" data-path="${esc(f.path)}" data-size="${f.size}"></td>
          <td><a href="${esc(f.url)}" target="_blank" rel="noopener" class="st-file">${esc(f.name)}</a></td>
          <td>${esc(folderName(f.folder))}</td>
          <td>${esc(fmtBytes(f.size))}</td>
          <td>${esc(String(f.updated).slice(0, 10))}</td></tr>`).join("")}
        </tbody></table>`;

    const boxes = () => $$("#st-orphans .st-o");
    const picked = () => boxes().filter(c => c.checked);
    const sync = () => {
      const n = picked().length;
      const btn = $("#st-del");
      btn.disabled = !n;
      btn.textContent = n ? "선택 " + n + "개 삭제" : "선택 삭제";
    };
    boxes().forEach(c => c.onchange = sync);
    $("#st-all").onchange = (e) => { boxes().forEach(c => { c.checked = e.target.checked; }); sync(); };
    $("#st-del").onclick = () => {
      const sel = picked();
      if (!sel.length) return;
      const bytes = sel.reduce((s, c) => s + Number(c.dataset.size || 0), 0);
      confirmModal(`파일 ${sel.length}개(${fmtBytes(bytes)})를 영구 삭제합니다. 되돌릴 수 없습니다. 계속하시겠습니까?`, () => {
        const paths = sel.map(c => c.dataset.path);
        Promise.all(paths.map(p => SemisSync.deleteFile(p).then(() => 1).catch(() => 0)))
          .then(res => {
            const ok = res.reduce((a, b) => a + b, 0);
            toast(ok === paths.length ? `${ok}개 파일을 삭제했습니다.`
              : `${ok}/${paths.length}개 삭제 — 일부는 실패했습니다.`, ok !== paths.length);
            renderStorageTab(box);
          });
      });
    };
  }

  /* 테스트/외부 참조용 */
  window.SemisStorage = { fmtBytes, storeSizes, referencedPaths, orphanFiles, folderName,
    STORE_LIMIT, DB_LIMIT, FRESH_MS };
})();
