import { bookingRoute } from './booking-routes.js';

const byId = id => document.getElementById(id);
const form = byId('filters');
const region = byId('region');
const district = byId('district');
const category = byId('category');
const results = byId('results');
const dialog = byId('detail');
const pageSize = 18;
const costLabels = { free: '무료', paid: '유료', unknown: '비용 확인 필요' };
const sortText = (a, b) => a.localeCompare(b, 'ko');
let facilities = [];
let filtered = [];
let outsideCost = 0;
let limit = pageSize;
let loaded = false;
let verifiedBooking = {};

function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function hours(pair) {
  return pair.every(time => /^(?:[01]\d|2[0-4]):[0-5]\d$/.test(time)) && pair[0] !== pair[1]
    ? pair.join('–') : '';
}

function weekendHours(facility) {
  const closed = facility.closed.replace(/\s/g, '').split(/[+,/·]/);
  const allWeekend = /주말|토요일[~∼–-]일요일|토[~∼–-]일/.test(facility.closed)
    || (closed.some(day => /^토(요일)?$/.test(day)) && closed.some(day => /^일(요일)?$/.test(day)));
  return allWeekend ? '' : hours(facility.weekend);
}

function feeText(facility) {
  if (facility.cost === 'free') return '무료';
  if (facility.cost === 'unknown') return '공식 안내 확인';
  const amounts = facility.fee.match(/^([\d,]+)(?:\s*[~～–-]\s*([\d,]+))?\s*(?:원)?$/);
  const fee = amounts
    ? `${amounts.slice(1).filter(Boolean).map(value => Number(value.replaceAll(',', '')).toLocaleString('ko-KR')).join('~')}원` : facility.fee;
  if (!fee || /^(0|0원|무료)$/.test(fee)) return '유료 · 금액 확인';
  const basis = /^\d+(?:\.\d+)?$/.test(facility.feeHours) && Number(facility.feeHours) > 0
    ? `${facility.feeHours}시간 기준` : '';
  return [fee, basis].filter(Boolean).join(' · ');
}

function updateOptions(select, initial, values) {
  select.replaceChildren(new Option(initial, ''), ...[...new Set(values.filter(Boolean))].sort(sortText).map(value => new Option(value)));
}

function updateDistricts() {
  district.disabled = !region.value;
  updateOptions(district, '전체', facilities.filter(f => f.region === region.value).map(f => f.district));
}

function applyFilters() {
  if (!loaded) return;
  const query = byId('query').value.toLocaleLowerCase('ko').trim().split(/\s+/).filter(Boolean);
  const cost = byId('cost').value;
  const matches = facilities.filter(f =>
    (!region.value || f.region === region.value) &&
    (!district.value || f.district === district.value) &&
    (!category.value || f.category === category.value) &&
    (!byId('weekend').checked || weekendHours(f)) &&
    query.every(word => f.search.includes(word)));
  filtered = cost ? matches.filter(f => f.cost === cost) : matches;
  outsideCost = matches.length - filtered.length;
  limit = pageSize;
  render();
}

function render() {
  byId('status').textContent = `${filtered.length.toLocaleString('ko-KR')}곳`;
  results.innerHTML = filtered.slice(0, limit).map(f => `<article class="card">
    <div class="row"><span class="badge ${f.cost}">${costLabels[f.cost]}</span><span class="minor">${escape(f.category)}</span></div>
    <h3>${escape(f.name)}</h3>
    <p class="address">${escape(f.address)}</p>
    <p class="minor">${weekendHours(f) ? `주말 ${escape(weekendHours(f))}` : '주말 시간 확인 필요'}${f.cost === 'paid' ? ` · ${escape(feeText(f))}` : ''}</p>
    <button type="button" data-id="${escape(f.id)}" aria-label="${escape(f.name)} 상세 보기">상세 보기</button>
  </article>`).join('') || (outsideCost
    ? `<section class="card"><p>현재 이용료 조건에 맞는 시설이 없습니다. 이용료 전체에서 ${outsideCost.toLocaleString('ko-KR')}곳을 찾았습니다.</p>
      <button type="button" id="show-all-costs">이용료 전체 보기</button></section>`
    : '<p>조건에 맞는 시설을 찾지 못했습니다. 검색어나 필터를 바꿔보세요.</p>');
  byId('more').hidden = filtered.length <= limit;
}

function bookingDetails(f, phone, route) {
  const clean = f.booking.trim();
  const walkIn = /^(상시\s*개방|무료\s*개방|자유\s*이용|신청\s*불필요|예약\s*불필요)$/.test(clean);
  const byPhone = /전화|유선/.test(clean);
  const inPerson = /방문|현장/.test(clean);
  const byForm = /신청서|이메일|e-mail/i.test(clean);
  const email = route?.email || clean.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i)?.[0];
  const contact = phone.length >= 8 ? `<a class="link-button" href="tel:${escape(phone)}">${byPhone ? '전화 신청·문의' : '전화 문의'} · ${escape(route?.phone || f.phone)}</a>` : '';
  const operator = [f.operator, f.department].filter(Boolean).join(' ');
  const mail = email ? `<a class="link-button" href="mailto:${escape(email)}">담당자에게 이메일 문의</a>` : '';
  const isSearch = route?.kind === 'search';
  const listedOnPortal = /공유누리/.test(clean);
  const operatorSite = ((isSearch && !contact) || (byForm && !route && !email)) && /^https?:\/\//i.test(f.website) && !/eshare\.go\.kr/i.test(f.website)
    ? `<a class="link-button" href="${escape(f.website)}" target="_blank" rel="noopener noreferrer">운영기관 연락처 찾기</a>` : '';
  const status = isSearch ? '시설별 신청 페이지 미확인'
    : !route ? (walkIn ? '공개 자료상 개방 시설' : clean || '신청 방법 미확인') : '';
  const labels = { detail: '시설 예약 상세 열기', list: '공식 예약 목록 열기', instructions: '대관 절차·신청서 열기', search: '공유누리에서 시설 검색' };
  const routeLink = route ? `<a class="link-button" href="${escape(route.url)}" target="_blank" rel="noopener noreferrer">${route.label || labels[route.kind]}</a>` : '';
  return `<section class="booking" aria-labelledby="booking-title">
    <h3 id="booking-title">어디서 신청하나요?</h3>
    <div class="row">
      ${isSearch && !listedOnPortal ? contact + mail + operatorSite + routeLink : routeLink + contact + mail + operatorSite}
    </div>
    ${status ? `<p class="minor">${escape(status)}</p>` : ''}
    ${['list', 'search'].includes(route?.kind) ? `<p class="minor">검색할 시설명 · <strong>${escape(f.name)}</strong></p>` : ''}
    ${!route && (inPerson || byPhone || byForm) && operator ? `<p class="minor">문의처 · ${escape(operator)}</p>` : ''}
  </section>`;
}

function showDetail(f) {
  const route = bookingRoute(f, verifiedBooking);
  const info = [
    ['주소', f.address], ['이용료', feeText(f)], ['평일 개방', hours(f.weekday)],
    ['주말 개방', weekendHours(f)], ['휴관일', f.closed],
    ['수용 인원', Number(f.capacity) > 0 ? `${f.capacity}명` : ''],
    ['시설 안내', f.amenities], ['신청 안내', route?.kind !== 'search' ? route?.steps : ''],
    ['관리 기관', f.operator], ['자료 기준일', f.reference]
  ];
  const phone = (route?.phone || f.phone).replace(/[^\d+]/g, '');
  const map = 'https://map.naver.com/p/search/' + encodeURIComponent(f.address);
  byId('detail-content').innerHTML = `
    <p class="minor">${escape(f.category)}</p><h2 id="detail-title">${escape(f.name)}</h2>
    ${bookingDetails(f, phone, route)}
    <dl>${info.filter(([, value]) => value).map(([label, value]) => `<dt>${label}</dt><dd>${escape(value)}</dd>`).join('')}</dl>
    <p class="minor">휴관일, 이용 자격과 예약 가능 여부는 운영기관에서 확인하세요.</p>
    <p class="minor">자료 출처: <a href="https://www.data.go.kr/data/15013117/standard.do">공공데이터포털 전국공공시설개방정보표준데이터</a> · 예약 링크 출처: <a href="https://www.eshare.go.kr">공유누리</a>. 본 앱은 정부 기관을 대표하지 않습니다.</p>
    <div class="row links">
      <a class="link-button" href="${escape(map)}" target="_blank" rel="noopener noreferrer">지도에서 보기</a>
    </div>`;
  dialog.showModal();
}

form.addEventListener('submit', event => event.preventDefault());
form.addEventListener('input', event => {
  if (event.target === region) updateDistricts();
  applyFilters();
});
form.addEventListener('reset', () => queueMicrotask(() => {
  updateDistricts();
  applyFilters();
}));
byId('more').addEventListener('click', () => {
  const firstNew = limit;
  limit += pageSize;
  render();
  results.querySelectorAll('button')[firstNew]?.focus();
});
results.addEventListener('click', event => {
  if (event.target.closest('#show-all-costs')) {
    byId('cost').value = '';
    applyFilters();
    results.querySelector('button')?.focus();
    return;
  }
  const button = event.target.closest('[data-id]');
  if (button) showDetail(filtered.find(f => f.id === button.dataset.id));
});
dialog.addEventListener('click', event => {
  if (event.target !== dialog) return;
  const bounds = dialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
});

try {
  const [response, bookingData] = await Promise.all([
    fetch('./data/facilities.json'),
    fetch('./data/eshare-booking.json')
      .then(result => result.ok ? result.json() : null)
      .catch(() => null)
  ]);
  if (!response.ok) throw new Error('Facility data unavailable');
  const data = await response.json();
  if (!Array.isArray(data.entries) || !data.entries.length) throw new Error('Empty facility data');
  facilities = data.entries.map(f => ({
    ...f,
    category: f.category.replace('배드맨턴', '배드민턴'),
    search: [f.name, f.place, f.category, f.address, f.region, f.district].join(' ').toLocaleLowerCase('ko').replaceAll('배드맨턴', '배드민턴')
  })).sort((a, b) => sortText(a.region, b.region) || sortText(a.district, b.district) || sortText(a.name, b.name));
  updateOptions(region, '전국', facilities.map(f => f.region));
  updateOptions(category, '전체', facilities.map(f => f.category));
  verifiedBooking = bookingData?.routes || {};
  loaded = true;
  applyFilters();
} catch {
  byId('status').textContent = '시설 데이터를 불러오지 못했습니다.';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'quiet';
  retry.textContent = '다시 불러오기';
  retry.addEventListener('click', () => location.reload());
  results.replaceChildren(retry);
}
