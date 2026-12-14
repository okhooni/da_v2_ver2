const DEFAULT_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbygnHqEkcsFUXs_2CL4CyYPqMQn3zp9mL1bmvq_3y1OM_MvIayRG5shribPLrdoyoNBKg/exec';
const STORAGE_KEY_URL = 'DA_V2_SCRIPT_URL';
const STORAGE_KEY_STATE = 'DA_V2_STATE_V32';

let appState = null;
let currentScanFilter = 'all';
let currentTradeFilter = 'ALL';

document.addEventListener('DOMContentLoaded', () => {
  const savedUrl = localStorage.getItem(STORAGE_KEY_URL) || DEFAULT_SCRIPT_URL;
  localStorage.setItem(STORAGE_KEY_URL, savedUrl);
  const cached = localStorage.getItem(STORAGE_KEY_STATE);
  if (cached) {
    try {
      appState = JSON.parse(cached);
      renderAll();
    } catch (e) {}
  }
  loadState();
});

function getScriptUrl() {
  return (localStorage.getItem(STORAGE_KEY_URL) || DEFAULT_SCRIPT_URL).trim();
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 2600);
}

function switchTab(tabName) {
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  const panel = document.getElementById('tab-' + tabName);
  const btn = document.querySelector(`.nav-btn[data-tab="${tabName}"]`);
  if (panel) panel.classList.add('active');
  if (btn) btn.classList.add('active');
}

async function loadState() {
  try {
    const res = await fetch(getScriptUrl() + '?action=load');
    const data = await res.json();
    if (data && data.ok && data.state) {
      appState = data.state;
      localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify(appState));
      renderAll();
    }
  } catch (err) {
    showToast('오프라인 캐시 표시중 (네트워크 확인)');
  }
}

async function refreshMarket() {
  const btn = document.getElementById('btnRefresh');
  btn.disabled = true;
  btn.textContent = '⏳ 갱신중...';
  try {
    const res = await fetch(getScriptUrl() + '?action=refresh');
    const data = await res.json();
    if (data && data.ok && data.state) {
      appState = data.state;
      localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify(appState));
      renderAll();
      showToast('시세 · 수급 동기화 완료 (' + (appState.market?.updatedAt || '') + ')');
    } else {
      showToast('갱신 실패: ' + (data?.error || '응답 오류'));
    }
  } catch (err) {
    showToast('시세 갱신 오류: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '🔄 시세';
  }
}

async function postAction(payload) {
  const res = await fetch(getScriptUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });
  return await res.json();
}

function renderAll() {
  if (!appState) return;
  const cfg = appState.config || {};
  const m = appState.market || {};
  const trades = appState.trades || [];
  const stats = appState.stats || {};

  document.getElementById('lastUpdated').textContent =
    (m.updatedAt || '-') + (m.kisConnected ? ' · KIS연동' : '');

  renderHome(cfg, m, trades, stats);
  renderScan(cfg, m, trades);
  renderHoldings(cfg, m, trades);
  renderTrades(trades);
  renderReport(stats, appState.weekly || []);
  populateSettings(cfg);
}

function renderHome(cfg, m, trades, stats) {
  const sig = m.signal || { level: 'OFF', emoji: '🔴', label: 'OFF', reason: '' };
  const kospi = m.kospi || {};
  const sigCard = document.getElementById('signalCard');
  sigCard.className = 'card signal-card ' + sig.level.toLowerCase();

  const scout = m.scoutStatus || {};
  const scoutBanner = scout.active
    ? `<div class="alert-box alert-warn" style="margin-top:8px;">🟡 <b>예외 정찰 활성화:</b> <b>${scout.pickName}</b> (75점↑ 최상위 1순위 · 한도 ${fmtNum(scout.scoutAmt)}원)</div>`
    : '';

  sigCard.innerHTML = `
    <div class="signal-title">${sig.emoji} 코스피 ${sig.label}</div>
    <div class="signal-sub">코스피 ${fmtNum(kospi.price)} (${signPct(kospi.changePct)}) · 20선 ${fmtNum(kospi.ma20)} (${signPct(kospi.dist20)}) · 60선 ${fmtNum(kospi.ma60)} (${signPct(kospi.dist60)})</div>
    <div class="signal-sub" style="margin-top:4px;">${sig.reason}</div>
    ${scoutBanner}
  `;

  const t2 = (stats.secondTest && stats.secondTest.total) || { closedCount: 0, winRate: 0, totalPnlKrw: 0 };
  const t2Reg = (stats.secondTest && stats.secondTest.regular) || { closedCount: 0, winRate: 0 };
  const t2Sct = (stats.secondTest && stats.secondTest.scout) || { closedCount: 0, winRate: 0 };
  const qualCount = (m.stocks || []).filter(s => s.qualified60).length;
  const passCount = (m.stocks || []).filter(s => s.inPullback).length;

  document.getElementById('testSummaryGrid').innerHTML = `
    <div class="kpi-box">
      <div class="kpi-label">2차 테스트 청산</div>
      <div class="kpi-val">${t2.closedCount}건</div>
      <div class="kpi-sub">정규 ${t2Reg.closedCount} · 정찰 ${t2Sct.closedCount}</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-label">추세자격 (60선↑·정배열)</div>
      <div class="kpi-val">${qualCount} / ${(m.stocks || []).length}종목</div>
      <div class="kpi-sub">4단계 통과 ${passCount}종목</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-label">2차 테스트 승률</div>
      <div class="kpi-val">${t2.winRate}%</div>
      <div class="kpi-sub">정규 ${t2Reg.winRate}% · 정찰 ${t2Sct.winRate}%</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-label">2차 누적 손익</div>
      <div class="kpi-val ${t2.totalPnlKrw >= 0 ? 'pos' : 'neg'}">${fmtSignedKrw(t2.totalPnlKrw)}</div>
      <div class="kpi-sub">비용 반영 추정</div>
    </div>
  `;

  document.getElementById('fxBadge').textContent = '환율 ₩' + (m.usdkrw || cfg.usdkrwFallback || 1430);
  const slotAmt = m.slotAmt || cfg.slotFixedAmount || 1500000;
  const scoutAmt = m.scoutAmt || cfg.scoutFixedAmount || 500000;
  const regSlotsAvail = Math.floor((Number(cfg.cashAvailable) || 0) / slotAmt);

  document.getElementById('capitalGrid').innerHTML = `
    <div class="kpi-box">
      <div class="kpi-label">운용시드</div>
      <div class="kpi-val">${fmtNum(cfg.seedMoney)}원</div>
      <div class="kpi-sub">고정 기준선</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-label">트랙A 가용현금</div>
      <div class="kpi-val">${fmtNum(cfg.cashAvailable)}원</div>
      <div class="kpi-sub">정규 ${regSlotsAvail}슬롯 가능</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-label">정규 1슬롯</div>
      <div class="kpi-val">${fmtNum(slotAmt)}원</div>
      <div class="kpi-sub">🟡/🟢 구간 가동</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-label">예외 정찰 한도</div>
      <div class="kpi-val">${fmtNum(scoutAmt)}원</div>
      <div class="kpi-sub">🔴 OFF · 75점↑ 1위</div>
    </div>
  `;

  const topList = (m.stocks || []).filter(s => s.inPullback).slice(0, 3);
  const homeTopEl = document.getElementById('homeTopCandidates');
  if (!topList.length) {
    homeTopEl.innerHTML = '<div class="muted" style="font-size:0.84rem;">현재 4단계 정밀필터 통과 종목이 없습니다.</div>';
  } else {
    homeTopEl.innerHTML = topList.map(s => `
      <div class="kpi-box" style="margin-bottom:6px; display:flex; justify-content:space-between; align-items:center;">
        <div>
          <strong>${s.rank}위 ${s.name}</strong> <span class="muted">[${s.sector}]</span>
          ${s.isScoutPick ? '<span class="badge badge-warn">🟡 예외정찰 1순위</span>' : ''}
          <div class="kpi-sub">점수 ${s.score} · 20선 ${signPct(s.dist20)} · RSI ${s.rsi14}</div>
        </div>
        <div style="text-align:right;">
          <strong>${fmtNum(s.price)}원</strong>
          <div class="kpi-sub ${s.changePct >= 0 ? 'pos' : 'neg'}">${signPct(s.changePct)}</div>
        </div>
      </div>
    `).join('');
  }
}

function setScanFilter(f, btn) {
  currentScanFilter = f;
  document.querySelectorAll('#tab-scan .chip').forEach(c => c.classList.remove('active'));
  if (btn) btn.classList.add('active');
  if (appState) renderScan(appState.config || {}, appState.market || {}, appState.trades || []);
}

function renderScan(cfg, m, trades) {
  const sig = m.signal || { level: 'OFF', emoji: '🔴', label: 'OFF' };
  const scout = m.scoutStatus || {};
  const banner = document.getElementById('scanBanner');

  if (sig.level === 'OFF') {
    banner.innerHTML = scout.active
      ? `<div>🔴 <b>방어모드 중 예외 정찰 1순위 활성화:</b> <b>${scout.pickName}</b> (${fmtNum(scout.scoutAmt)}원 한도 · 장부 <code>[예외정찰]</code> 자동 기록)</div>`
      : `<div>🔴 <b>방어모드 (신규 진입 중단):</b> 예외 정찰 조건(비급락일 · 보유 0건 · 4단계 통과 · 75점↑) 충족 종목 없음</div>`;
  } else {
    banner.innerHTML = `<div>${sig.emoji} <b>${sig.label}:</b> 4단계 통과 후보에 정규 슬롯(${fmtNum(m.slotAmt)}원) 진입 가능</div>`;
  }

  let list = (m.stocks || []).slice();
  if (currentScanFilter === 'passed') list = list.filter(s => s.inPullback);
  if (currentScanFilter === 'qualified') list = list.filter(s => s.qualified60);

  const container = document.getElementById('scanList');
  if (!list.length) {
    container.innerHTML = '<div class="card muted">해당 조건에 맞는 종목이 없습니다.</div>';
    return;
  }

  container.innerHTML = list.map(s => {
    const kis = s.kis || {};
    const fTag = kis.flowIsPrevDay ? '(전일)' : '';
    const frgnTxt = kis.frgnNetQty != null ? `외인${fTag} ${fmtCompact(kis.frgnNetQty)}` : '외인 -';
    const orgnTxt = kis.orgnNetQty != null ? `기관${fTag} ${fmtCompact(kis.orgnNetQty)}` : '기관 -';
    const extTxt = (kis.extChangePct != null && kis.extChangePct !== 0)
      ? `시간외 ${signPct(kis.extChangePct)}${kis.extFromCache ? '(마감)' : ''}`
      : '시간외 -';
    const extClass = (kis.extChangePct > 0) ? 'badge-bad' : (kis.extChangePct < 0 ? 'badge-info' : 'badge-ext-fixed');

    let actionBtnHtml = '';
    let orderSummaryHtml = '';

    if (sig.level !== 'OFF') {
      const oc = s.orderCard || {};
      orderSummaryHtml = `정규 ${oc.qty || 0}주 (${fmtNum(oc.estAmt)}원 · 효율 ${oc.efficiency || 0}%)`;
      if (s.sectorBlocked) {
        actionBtnHtml = `<button class="btn btn-ghost btn-xs" disabled>동일섹터 보유중</button>`;
      } else if (s.inPullback) {
        actionBtnHtml = `<button class="btn btn-primary btn-xs" onclick="openStockBuyModal('${s.code}', false)">정규 매수 기록</button>`;
      } else {
        actionBtnHtml = `<button class="btn btn-ghost btn-xs" disabled>필터 미충족</button>`;
      }
    } else if (s.isScoutPick) {
      const sc = s.scoutCard || {};
      orderSummaryHtml = `🟡 예외정찰 ${sc.qty || 0}주 (${fmtNum(sc.estAmt)}원 / 한도 ${fmtNum(sc.slotAmt)}원)`;
      actionBtnHtml = `<button class="btn btn-scout btn-xs" onclick="openStockBuyModal('${s.code}', true)">🟡 예외 정찰 매수 기록</button>`;
    } else {
      const oc = s.orderCard || {};
      orderSummaryHtml = `대기 ${oc.qty || 0}주 (${fmtNum(oc.estAmt)}원)`;
      actionBtnHtml = `<button class="btn btn-ghost btn-xs" disabled>🔴 OFF 관망</button>`;
    }

    const cardCls = s.isScoutPick ? 'stock-card scout-pick' : (s.inPullback ? 'stock-card passed' : 'stock-card');
    const stageBadge = s.inPullback
      ? `<span class="badge badge-ok">4단계 통과 · ${s.score}점</span>`
      : (s.qualified60
        ? `<span class="badge badge-warn">2단계 자격 · ${s.score}점</span>`
        : `<span class="badge badge-bad">${(s.failReasons && s.failReasons[0]) || '자격미달'} · ${s.score}점</span>`);

    return `
      <div class="${cardCls}">
        <div class="stock-top">
          <div>
            <div class="stock-name">${s.rank}위 ${s.name} <span class="stock-meta">${s.code} · ${s.sector}</span></div>
            <div class="stock-meta" style="margin-top:3px;">${stageBadge} ${s.isScoutPick ? '<span class="badge badge-warn">예외정찰 1순위</span>' : ''}</div>
          </div>
          <div class="stock-price">
            <div>${fmtNum(s.price)}원</div>
            <div class="stock-meta ${s.changePct >= 0 ? 'pos' : 'neg'}">${signPct(s.changePct)}</div>
          </div>
        </div>
        <div class="badge-row">
          <span class="badge">60선 ${signPct(s.dist60)}</span>
          <span class="badge">20선 ${signPct(s.dist20)}</span>
          <span class="badge">거래량 ${s.curVolRatio}x</span>
          <span class="badge">RSI ${s.rsi14}</span>
          <span class="badge">ATR ${s.atrPct}%</span>
          <span class="badge">${frgnTxt}</span>
          <span class="badge">${orgnTxt}</span>
          <span class="badge ${extClass}">${extTxt}</span>
        </div>
        <div class="stock-footer">
          <span class="order-hint">${orderSummaryHtml}</span>
          ${actionBtnHtml}
        </div>
      </div>
    `;
  }).join('');
}

function renderHoldings(cfg, m, trades) {
  const openPrices = m.openPrices || {};
  const trackA = trades.filter(t => t.status === 'OPEN' && t.track === '트랙A');
  const others = trades.filter(t => t.status === 'OPEN' && t.track !== '트랙A');

  const elA = document.getElementById('holdingsTrackA');
  if (!trackA.length) {
    elA.innerHTML = '<div class="muted" style="font-size:0.84rem;">현재 보유 중인 트랙 A 포지션이 없습니다.</div>';
  } else {
    elA.innerHTML = trackA.map(t => renderHoldingCard(t, openPrices, m.usdkrw)).join('');
  }

  const elO = document.getElementById('holdingsOther');
  if (!others.length) {
    elO.innerHTML = '<div class="muted" style="font-size:0.84rem;">미국 ETF 또는 격리 보유 내역이 없습니다.</div>';
  } else {
    elO.innerHTML = others.map(t => renderHoldingCard(t, openPrices, m.usdkrw)).join('');
  }
}

function renderHoldingCard(t, openPrices, usdkrw) {
  const q = openPrices[t.code] || openPrices[String(t.code).padStart(6, '0')];
  const curPrice = q && q.price > 0 ? q.price : t.buyPrice;
  const retPct = t.buyPrice > 0 ? ((curPrice - t.buyPrice) / t.buyPrice) * 100 : 0;
  const tp = t.tpPct || 6.75;
  const sl = t.slPct || -4.5;
  const tpPrice = Math.round(t.buyPrice * (1 + tp / 100));
  const slPrice = Math.round(t.buyPrice * (1 + sl / 100));
  const scoutBadge = t.entryType === 'SCOUT' ? '<span class="badge badge-warn">예외정찰</span>' : '';

  return `
    <div class="kpi-box" style="margin-bottom:8px;">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <div>
          <strong>${t.name}</strong> <span class="badge">${t.track}</span> ${scoutBadge}
          <div class="kpi-sub">매수 ${fmtNum(t.buyPrice)} × ${t.qty}주 (${t.buyDate})</div>
        </div>
        <div style="text-align:right;">
          <strong class="${retPct >= 0 ? 'pos' : 'neg'}">${signPct(retPct)}</strong>
          <div class="kpi-sub">현재 ${fmtNum(curPrice)}</div>
        </div>
      </div>
      ${t.track === '트랙A' ? `<div class="kpi-sub" style="margin-top:6px;">목표익절 ${fmtNum(tpPrice)}원 (+${tp}%) · 손절 ${fmtNum(slPrice)}원 (${sl}%)</div>` : ''}
      <div style="margin-top:8px; display:flex; justify-content:flex-end;">
        <button class="btn btn-primary btn-xs" onclick="openCloseModal('${t.id}', '${t.name}', ${curPrice})">청산 기록</button>
      </div>
    </div>
  `;
}

function setTradeFilter(f, btn) {
  currentTradeFilter = f;
  document.querySelectorAll('#tab-trades .chip').forEach(c => c.classList.remove('active'));
  if (btn) btn.classList.add('active');
  if (appState) renderTrades(appState.trades || []);
}

function renderTrades(trades) {
  let list = trades.slice().reverse();
  if (currentTradeFilter === 'REGULAR') list = list.filter(t => t.track === '트랙A' && t.entryType !== 'SCOUT');
  if (currentTradeFilter === 'SCOUT') list = list.filter(t => t.track === '트랙A' && t.entryType === 'SCOUT');
  if (currentTradeFilter === 'OTHER') list = list.filter(t => t.track !== '트랙A');

  const container = document.getElementById('tradesList');
  if (!list.length) {
    container.innerHTML = '<div class="muted" style="font-size:0.84rem;">해당 조건의 거래 내역이 없습니다.</div>';
    return;
  }

  container.innerHTML = list.map(t => {
    const isClosed = t.status === 'CLOSED' && t.sellPrice != null;
    const retPct = isClosed && t.buyPrice > 0 ? ((t.sellPrice - t.buyPrice) / t.buyPrice) * 100 : null;
    const tag = t.entryType === 'SCOUT' ? '<span class="badge badge-warn">예외정찰</span>' : `<span class="badge">${t.track}</span>`;
    return `
      <div class="kpi-box" style="margin-bottom:8px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <div>
            <strong>${t.name}</strong> ${tag} <span class="badge ${isClosed ? 'badge-info' : 'badge-ok'}">${t.status}</span>
            <div class="kpi-sub">${t.buyDate} 매수 ${fmtNum(t.buyPrice)} × ${t.qty}주 ${isClosed ? `→ ${t.sellDate} 청산 ${fmtNum(t.sellPrice)}` : ''}</div>
            ${t.memo ? `<div class="kpi-sub">메모: ${t.memo}</div>` : ''}
          </div>
          <div style="text-align:right;">
            ${retPct !== null ? `<strong class="${retPct >= 0 ? 'pos' : 'neg'}">${signPct(retPct)}</strong>` : '<span class="muted">보유중</span>'}
            <div style="margin-top:4px;">
              <button class="btn btn-ghost btn-xs" onclick="removeTrade('${t.id}')">삭제</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function renderReport(stats, weekly) {
  const s2 = stats.secondTest || {};
  const blocks = [
    { title: '전체 트랙 A (2차 테스트)', d: s2.total || {} },
    { title: '정규 매매 (🟡/🟢 · 150만)', d: s2.regular || {} },
    { title: '예외 정찰 (🔴 OFF · 50만)', d: s2.scout || {} }
  ];

  document.getElementById('separatedStatsView').innerHTML = `
    <div class="kpi-grid" style="grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));">
      ${blocks.map(b => `
        <div class="kpi-box">
          <div class="kpi-label">${b.title}</div>
          <div class="kpi-val">${b.d.closedCount || 0}건 청산 (보유 ${b.d.openCount || 0}건)</div>
          <div class="kpi-sub">승률 ${b.d.winRate || 0}% · 평균 ${signPct(b.d.avgReturnPct || 0)}</div>
          <div class="kpi-sub">누적손익 ${fmtSignedKrw(b.d.totalPnlKrw || 0)} · 규율 ${b.d.ruleCompliancePct ?? 100}%</div>
        </div>
      `).join('')}
    </div>
  `;

  const wList = document.getElementById('weeklyLogsList');
  if (!weekly.length) {
    wList.innerHTML = '<div class="muted" style="font-size:0.82rem;">저장된 주간 점검 기록이 없습니다.</div>';
  } else {
    wList.innerHTML = weekly.map(w => `
      <div class="weekly-item">
        <div><strong>${w.date}</strong> · ${w.kospiSignal} · 추세자격 ${w.qualifiedCount}종목</div>
        <div class="muted" style="margin-top:4px;">${w.notes}</div>
      </div>
    `).join('');
  }
}

function populateSettings(cfg) {
  document.getElementById('cfgScriptUrl').value = cfg.scriptUrl || getScriptUrl();
  document.getElementById('cfgSeedMoney').value = cfg.seedMoney || 10000000;
  document.getElementById('cfgCashAvailable').value = cfg.cashAvailable || 2070929;
  document.getElementById('cfgSlotFixed').value = cfg.slotFixedAmount || 1500000;
  document.getElementById('cfgScoutFixed').value = cfg.scoutFixedAmount || 500000;
  document.getElementById('cfgTestStart').value = cfg.testStartDate || '2026-12-15';
  document.getElementById('cfgTestEnd').value = cfg.testEndDate || '2027-01-29';
}

async function saveSettings(e) {
  e.preventDefault();
  const url = document.getElementById('cfgScriptUrl').value.trim();
  localStorage.setItem(STORAGE_KEY_URL, url);
  const config = {
    scriptUrl: url,
    seedMoney: Number(document.getElementById('cfgSeedMoney').value),
    cashAvailable: Number(document.getElementById('cfgCashAvailable').value),
    slotFixedAmount: Number(document.getElementById('cfgSlotFixed').value),
    scoutFixedAmount: Number(document.getElementById('cfgScoutFixed').value),
    testStartDate: document.getElementById('cfgTestStart').value,
    testEndDate: document.getElementById('cfgTestEnd').value
  };
  const res = await postAction({ action: 'saveConfig', config: config });
  if (res && res.ok) {
    appState = res.state;
    localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify(appState));
    renderAll();
    showToast('설정이 저장되었습니다.');
  }
}

async function testEndpoint(action) {
  showToast('연동 테스트 중...');
  const res = await fetch(getScriptUrl() + '?action=' + action);
  const data = await res.json();
  showToast((data && data.message) || (data && data.error) || '테스트 완료');
}

function openStockBuyModal(code, isScout) {
  const m = appState?.market || {};
  const stock = (m.stocks || []).find(s => s.code === code);
  if (!stock) return;
  const card = isScout ? stock.scoutCard : stock.orderCard;

  document.getElementById('buyModalTitle').textContent = isScout
    ? `🟡 예외 정찰 매수 기록 — ${stock.name}`
    : `정규 매수 기록 — ${stock.name}`;
  document.getElementById('buyIsScout').value = isScout ? 'true' : 'false';
  document.getElementById('buyTrack').value = '트랙A';
  document.getElementById('buyCode').value = stock.code;
  document.getElementById('buyName').value = stock.name;
  document.getElementById('buySector').value = stock.sector;
  document.getElementById('buyPrice').value = stock.price;
  document.getElementById('buyQty').value = card?.qty || 1;
  document.getElementById('buyTpPct').value = card?.tpPct || 6.75;
  document.getElementById('buySlPct').value = card?.slPct || -4.5;
  document.getElementById('buyMemo').value = isScout
    ? `점수 ${stock.score} · 한도 ${fmtNum(m.scoutAmt)}원 정찰 진입`
    : `점수 ${stock.score} · 4단계 통과 진입`;

  document.getElementById('scoutNoticeBox').classList.toggle('hidden', !isScout);
  document.getElementById('offWarningBox').classList.add('hidden');
  recalcBuyTotal();
  document.getElementById('buyModal').classList.remove('hidden');
}

function openManualBuyModal(defaultTrack) {
  const sigLevel = appState?.market?.signal?.level || 'OFF';
  const track = defaultTrack || '트랙A';
  document.getElementById('buyModalTitle').textContent = '수동 매수 기록';
  document.getElementById('buyIsScout').value = 'false';
  document.getElementById('buyTrack').value = track;
  document.getElementById('buyCode').value = '';
  document.getElementById('buyName').value = '';
  document.getElementById('buySector').value = track === '미국ETF' ? '미국지수' : '';
  document.getElementById('buyPrice').value = '';
  document.getElementById('buyQty').value = '';
  document.getElementById('buyMemo').value = '';
  document.getElementById('scoutNoticeBox').classList.add('hidden');
  document.getElementById('offWarningBox').classList.toggle('hidden', !(track === '트랙A' && sigLevel === 'OFF'));
  recalcBuyTotal();
  document.getElementById('buyModal').classList.remove('hidden');
}

function recalcBuyTotal() {
  const p = Number(document.getElementById('buyPrice').value) || 0;
  const q = Number(document.getElementById('buyQty').value) || 0;
  const total = Math.round(p * q);
  document.getElementById('buyCalcSummary').textContent = `예상 매수금액: ${fmtNum(total)}원`;
}

async function submitBuyTrade(e) {
  e.preventDefault();
  const isScout = document.getElementById('buyIsScout').value === 'true';
  const track = document.getElementById('buyTrack').value;
  const trade = {
    isScout: isScout,
    track: track,
    code: document.getElementById('buyCode').value.trim(),
    name: document.getElementById('buyName').value.trim(),
    sector: document.getElementById('buySector').value.trim(),
    buyPrice: Number(document.getElementById('buyPrice').value),
    qty: Number(document.getElementById('buyQty').value),
    tpPct: Number(document.getElementById('buyTpPct').value),
    slPct: Number(document.getElementById('buySlPct').value),
    currency: track === '미국ETF' ? 'USD' : 'KRW',
    fxRate: track === '미국ETF' ? (appState?.market?.usdkrw || 1430) : 1,
    memo: document.getElementById('buyMemo').value.trim()
  };
  const res = await postAction({ action: 'addTrade', trade: trade });
  if (res && res.ok) {
    appState = res.state;
    localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify(appState));
    closeModal('buyModal');
    renderAll();
    showToast(isScout ? '🟡 예외 정찰 매수 기록 완료!' : '매수 기록 저장 완료!');
  }
}

function openCloseModal(id, name, curPrice) {
  document.getElementById('closeModalTitle').textContent = `청산 기록 — ${name}`;
  document.getElementById('closeTradeId').value = id;
  document.getElementById('closeDate').value = new Date().toISOString().slice(0, 10);
  document.getElementById('closePrice').value = curPrice;
  document.getElementById('closeMemo').value = '';
  document.getElementById('closeModal').classList.remove('hidden');
}

async function submitCloseTrade(e) {
  e.preventDefault();
  const closeData = {
    id: document.getElementById('closeTradeId').value,
    sellDate: document.getElementById('closeDate').value,
    sellPrice: Number(document.getElementById('closePrice').value),
    exitReason: document.getElementById('closeReason').value,
    ruleFollowed: document.getElementById('closeRuleFollowed').value === 'true',
    memo: document.getElementById('closeMemo').value.trim()
  };
  const res = await postAction({ action: 'closeTrade', closeData: closeData });
  if (res && res.ok) {
    appState = res.state;
    localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify(appState));
    closeModal('closeModal');
    renderAll();
    showToast('청산 기록 및 현금 정산 완료');
  }
}

async function removeTrade(id) {
  if (!confirm('이 거래 기록을 삭제할까요? (현금 잔액은 자동 복구되지 않습니다)')) return;
  const res = await postAction({ action: 'deleteTrade', id: id });
  if (res && res.ok) {
    appState = res.state;
    localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify(appState));
    renderAll();
    showToast('기록 삭제 완료');
  }
}

async function submitWeeklyLog() {
  const notes = document.getElementById('weeklyNotesInput').value.trim();
  if (!notes) return showToast('주간 점검 메모를 입력하세요.');
  const m = appState?.market || {};
  const qualCount = (m.stocks || []).filter(s => s.qualified60).length;
  const res = await postAction({
    action: 'saveWeekly',
    weekly: {
      kospiSignal: `${m.signal?.emoji || '🔴'} ${m.signal?.level || 'OFF'}`,
      qualifiedCount: qualCount,
      notes: notes
    }
  });
  if (res && res.ok) {
    appState = res.state;
    localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify(appState));
    document.getElementById('weeklyNotesInput').value = '';
    renderAll();
    showToast('주간 점검 저장 완료');
  }
}

function openLiziaModal() {
  if (!appState) return;
  const cfg = appState.config || {};
  const m = appState.market || {};
  const trades = appState.trades || [];
  const stats = appState.stats || {};
  const sig = m.signal || {};
  const openTrackA = trades.filter(t => t.status === 'OPEN' && t.track === '트랙A');
  const passed = (m.stocks || []).filter(s => s.inPullback);
  const qualCount = (m.stocks || []).filter(s => s.qualified60).length;
  const t2 = stats.secondTest?.total || {};
  const t2Reg = stats.secondTest?.regular || {};
  const t2Sct = stats.secondTest?.scout || {};

  const lines = [];
  lines.push('[DA_V2 v3.2 실전 리지아 브리핑 요청]');
  lines.push(`• 기준시각: ${m.updatedAt || '-'} | 환율: ₩${m.usdkrw || cfg.usdkrwFallback}`);
  lines.push(`• 코스피 신호등: ${sig.emoji || '🔴'} ${sig.label || 'OFF'}`);
  lines.push(`• 운용시드: ${fmtNum(cfg.seedMoney)}원 | 가용현금: ${fmtNum(cfg.cashAvailable)}원 | 정규슬롯: ${fmtNum(m.slotAmt)}원 | 예외정찰: ${fmtNum(m.scoutAmt)}원`);
  lines.push(`• 2차 테스트(12/15~1/29): 총 ${t2.closedCount || 0}건 (정규 ${t2Reg.closedCount || 0} · 정찰 ${t2Sct.closedCount || 0}) | 16종목 중 추세자격(정배열·60선↑): ${qualCount}/${(m.stocks || []).length}종목`);
  lines.push('');
  lines.push('[트랙A 현재 보유 (1섹터 1슬롯)]');
  if (!openTrackA.length) {
    lines.push('- 현재 트랙A 보유 없음');
  } else {
    openTrackA.forEach(t => {
      const q = m.openPrices?.[t.code]?.price || t.buyPrice;
      const ret = t.buyPrice > 0 ? ((q - t.buyPrice) / t.buyPrice) * 100 : 0;
      const tag = t.entryType === 'SCOUT' ? '[예외정찰] ' : '';
      lines.push(`- ${tag}${t.name}[${t.sector}] 매수 ${fmtNum(t.buyPrice)}원 × ${t.qty}주 (${signPct(ret)})`);
    });
  }
  lines.push('');
  lines.push('[4단계 정밀필터 통과 우선순위 후보]');
  if (!passed.length) {
    lines.push('- 통과 종목 없음');
  } else {
    passed.forEach((s, i) => {
      const kis = s.kis || {};
      const fTag = kis.flowIsPrevDay ? '(전일)' : '';
      const flowTxt = kis.frgnNetQty != null ? ` | 외인${fTag} ${fmtCompact(kis.frgnNetQty)}/기관${fTag} ${fmtCompact(kis.orgnNetQty)}` : '';
      const extTxt = (kis.extChangePct != null && kis.extChangePct !== 0) ? ` | 시간외 ${signPct(kis.extChangePct)}` : '';
      const scoutTxt = s.isScoutPick ? ` | 🟡예외정찰 1순위(${fmtNum(m.scoutAmt)}원 한도)` : '';
      lines.push(`${i + 1}위 ${s.name}[${s.sector}] ${fmtNum(s.price)}원(${signPct(s.changePct)}) | 점수 ${s.score} | 20선 ${signPct(s.dist20)} | RSI ${s.rsi14} | ATR ${s.atrPct}% (익절+${s.orderCard?.tpPct}%/손절${s.orderCard?.slPct}%)${flowTxt}${extTxt}${scoutTxt}`);
    });
  }
  lines.push('');
  lines.push('위 데이터를 바탕으로 ① 오늘 1순위 진입/예외정찰/관망 판단, ② 보유 건 ATR 익절/손절/10일 만기 점검, ③ 핵심 주의 리스크를 업무 모드(DIAKW·담백한 팩트 중심)로 브리핑해 줘.');

  document.getElementById('liziaPromptText').value = lines.join('\n');
  document.getElementById('liziaModal').classList.remove('hidden');
}

function copyLiziaPrompt() {
  const ta = document.getElementById('liziaPromptText');
  ta.select();
  navigator.clipboard.writeText(ta.value).then(() => {
    showToast('채팅방용 브리핑 텍스트 복사 완료!');
  });
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

function fmtNum(n) {
  return Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
function fmtSignedKrw(n) {
  const v = Math.round(Number(n) || 0);
  return (v >= 0 ? '+' : '-') + fmtNum(Math.abs(v)) + '원';
}
function signPct(n) {
  const v = Number(n) || 0;
  return (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
}
function fmtCompact(n) {
  const v = Number(n) || 0;
  const s = v > 0 ? '+' : (v < 0 ? '-' : '');
  const a = Math.abs(v);
  if (a >= 10000) return s + (a / 10000).toFixed(1) + '만';
  if (a >= 1000) return s + (a / 1000).toFixed(1) + '천';
  return s + a;
}
