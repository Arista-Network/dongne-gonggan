const portals = new Map([
  ['yeyak.seoul.go.kr', '서울시 공공서비스예약'],
  ['onestop.sejong.go.kr', '세종시 통합예약시스템'],
  ['rsve.gbfmc.or.kr', '북구시설관리공단 통합예약'],
  ['reserve.ansan.go.kr', '안산시 통합예약'],
  ['reserve.insiseol.or.kr', '인천시설공단 통합예약'],
  ['yeyak.seosan.go.kr', '서산시 통합예약'],
  ['yeyak.wonju.go.kr', '원주시 통합예약'],
  ['publicsports.yongin.go.kr', '용인시 공공체육시설 통합예약'],
  ['yeyak.gys.or.kr', '고양도시관리공사 통합예약'],
  ['reserve.gmuc.co.kr', '광명도시공사 통합예약']
]);

const sharedSearch = 'https://www.eshare.go.kr/UserPortal/adv/unifdSearch/UnifiedSearchMainView.do';
const seoulList = 'https://yeyak.seoul.go.kr/web/reservation/selectPageListFacilitySvc.do';
const anseongList = 'https://www.anseong.go.kr/portal/rentFacility/apiList.do?mId=0710000000';
const gangneungClassrooms = new Map([
  ['성덕반딧불작은도서관강의실', ['강중길55', 'BA10A0000063', '성덕반딧불 작은도서관 2층']],
  ['포남어울림작은도서관강의실', ['성덕포남로149번길42', 'BA10A0000064', '어울림 작은도서관 3층']],
  ['월대산작은도서관강의실', ['성덕포남로80-21', 'BA10A0000073', '월대산 작은도서관 2층']],
  ['초당작은도서관강의실', ['연당길116', 'BA10A0000079', '초당 작은도서관 2층']]
]);

function compact(value) {
  return (value || '').replace(/\s/g, '');
}

export function bookingRoute(facility, verified = {}) {
  const site = URL.canParse(facility.website) ? new URL(facility.website) : null;
  const name = compact(facility.name);
  const city = facility.district;
  const method = facility.booking || '';
  const online = /인터넷|온라인|홈페이지|예약\s*(?:관리)?\s*시스템|공유누리|https?:/i.test(method);
  const list = (url, portal, steps) => ({ url, kind: 'list', portal, steps });
  const detail = (url, portal, steps) => ({ url, kind: 'detail', portal, steps });

  if (city === '충주시' && compact(facility.place) === '서충주생활체육공원' && compact(facility.address).includes('기업도시3로150')) {
    return {
      kind: 'list',
      url: 'https://www.cjfmc.or.kr/westpark/index.do?center_id=CENTER0032&menu_id=0007',
      label: '서충주생활체육공원 대관 신청',
      phone: '043-830-9288',
      steps: '충주시시설관리공단 예약 화면에 로그인한 뒤 이용할 종목과 날짜를 선택하세요. 종목·시간대별 최신 요금은 공식 안내에서 확인하세요.'
    };
  }

  if (name === '판교도서관시청각실' && compact(facility.address).includes('성남시분당구판교공원로4길27')) {
    return {
      kind: 'detail',
      url: 'https://www.eshare.go.kr/UserPortal/Upv/UprResrcFacl/index.do?rsrc_no=BA10A0001993',
      label: '공유누리 간편예약',
      email: 'yyg1025@korea.kr'
    };
  }

  const classroom = city === '강릉시' && facility.category === '강의실' ? gangneungClassrooms.get(name) : null;
  if (classroom && compact(facility.address).split('(')[0].endsWith(classroom[0])) {
    const [, resourceNumber, registeredName] = classroom;
    return detail(`https://www.eshare.go.kr/UserPortal/Upv/UprResrcFacl/index.do?rsrc_no=${resourceNumber}`, '공유누리',
      `공유누리 등록명은 “${registeredName}”입니다. 달력에서 날짜와 시간대를 선택하고 로그인 후 신청하세요. 강릉시립도서관 등록 동아리만 대관할 수 있으며, 관리자 승인 방식입니다. 예약 문의 033-660-3244.`);
  }
  const match = verified[facility.id];
  if (match?.name === facility.name && match.address === facility.address && /^[A-Z0-9]{9,18}$/.test(match.resourceId)) {
    return {
      kind: 'detail',
      url: `https://www.eshare.go.kr/UserPortal/Upv/UprResrcFacl/index.do?rsrc_no=${match.resourceId}`,
      label: '공유누리 간편예약',
      email: /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(match.email) ? match.email : '',
      phone: /^[0-9 -]{8,16}$/.test(match.phone) ? match.phone : ''
    };
  }
  if (city === '고양시' && name === '고양리틀야구장') {
    return detail('https://share.gg.go.kr/facilityListO/view?eshare=1&facilityId=F0010&instiCode=1020003', '경기공유서비스', '고양리틀야구장 대관 화면에서 이용 조건과 가능한 날짜를 확인한 뒤 신청하세요.');
  }
  if (city === '경주시' && name === '경주국민체육센터수영장') {
    return detail('https://www.gyeongju.go.kr/reserve/rental_facilities/rental_view.jsp?item_id=T0000033&mem_id=B0000012', '경주공공서비스예약', '경주국민체육센터 수영장 화면에서 이용·강습 접수 항목과 기간을 확인하세요.');
  }
  if (city === '양산시' && name.startsWith('양산시립박물관') && /대강당|기획전시실/.test(name)) {
    return { url: 'https://www.yangsan.go.kr/museum/contents.do?mid=0103020000', kind: 'instructions',
      portal: '양산시립박물관', steps: '박물관의 시설대관 안내에서 대관 절차와 사용허가 신청서를 확인하세요.' };
  }
  if (city === '안성시' && name === '보개도서관동아리실') {
    return list(anseongList, '안성시청 시설대관', '“보개도서관 동아리실”을 선택한 뒤 상세 화면에서 “신청하기”를 누르세요.');
  }
  if (site && ['https:', 'http:'].includes(site.protocol)) {
    const { hostname, pathname, href, searchParams } = site;
    if (hostname === 'yeyak.seoul.go.kr' && pathname.endsWith('/selectReservView.do') && searchParams.has('rsv_svc_id')) {
      return detail(href, '서울시 공공서비스예약', '이 시설의 접수 기간과 이용 조건을 확인한 뒤 신청하세요.');
    }
    if (hostname === 'www.changwon.go.kr' && pathname.startsWith('/booking/') && searchParams.get('amode') === 'view' && searchParams.has('expId')) {
      return detail(href, '창원시 통합예약', '시설별 접수 기간과 신청 조건을 확인하세요.');
    }
    const portal = portals.get(hostname)
      || (hostname === 'www.chungju.go.kr' && pathname.startsWith('/rev/reserve/') ? '충주시 통합예약' : '')
      || (hostname === 'library.cheongju.go.kr' && pathname.startsWith('/lib/booking/') ? '청주시 도서관 시설예약' : '')
      || (hostname === 'www.jinju.go.kr' && pathname.startsWith('/yeyak/') ? '진주시 통합예약' : '')
      || (hostname === 'www.2000fmc.or.kr' && pathname.startsWith('/reservation3/') ? '이천시시설관리공단 시설예약' : '')
      || (hostname === 'www.gjcity.go.kr' && pathname.startsWith('/portal/sports/facility/') ? '광주시 체육시설 목록' : '');
    if (portal) {
      const seoulHome = hostname === 'yeyak.seoul.go.kr' && ['/', '/web/main.do'].includes(pathname);
      return list(seoulHome ? seoulList : href, portal);
    }
  }
  if (facility.region === '서울특별시' && /공공서비스\s*예약/.test(method)) return list(seoulList, '서울시 공공서비스예약');
  if (city === '안성시' && /경기공유서비스/.test(method)) return list(anseongList, '안성시청 시설대관');
  if (city === '용인시' && name.includes('포곡대교하부테니스장')) {
    return list('https://publicsports.yongin.go.kr/publicsports/sports/index.do', '용인시 공공체육시설 통합예약', '시설 검색에서 “포곡대교하부”를 검색한 뒤 예약하려는 코트와 이용 월을 고르세요.');
  }
  if (city === '충주시' && online && /충주시시설관리공단/.test(compact(facility.operator))) {
    return list('https://www.cjfmc.or.kr/sports/fmcs/1', '충주시시설관리공단 체육·문화시설 예약');
  }
  if (city === '양산시' && online && /양산시시설관리공단/.test(compact(facility.operator))) {
    return list('https://www.yssisul.or.kr/rent', '양산시시설관리공단 대관');
  }
  if (city === '남양주시' && /남양주시청.*인터넷|남양주시청.*예약|남양주시.*통합예약/.test(method)) {
    return list('https://www.nyj.go.kr/rent', '남양주시 인터넷예약시스템');
  }
  if (facility.region === '세종특별자치시' && /통합\s*예약/.test(method)) {
    return list('https://onestop.sejong.go.kr/', '세종시 통합예약시스템', '시설대관 또는 체육시설 메뉴에서 시설명을 찾으세요.');
  }
  if (/공유누리/.test(method)) {
    return { url: sharedSearch, kind: 'search', portal: '공유누리',
      steps: '공개 자료에 공유누리로 신청한다고 적혀 있습니다. 아래 시설명과 지역으로 검색해 주세요. 결과가 없으면 담당자에게 신청 방법을 확인하세요.' };
  }
  if (online || !method) {
    return { url: sharedSearch, kind: 'search', portal: '공유누리',
      steps: '시설별 신청 페이지는 아직 확인되지 않았습니다. 공유누리는 등록 여부를 확인할 수 있는 검색 경로입니다.' };
  }
  return null;
}
