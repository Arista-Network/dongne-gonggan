"""Compare public Share Nuri reservation listings with the local facility inventory."""
import html
import json
import math
import re
import time
import unicodedata
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from urllib.error import URLError

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://www.eshare.go.kr'
SEARCH = '/UserPortal/adv/resources/AdvEsSearchResourcesList.do'
REFERER = BASE + '/UserPortal/adv/resources/AdvEsSearchResourcesMainView.do'
DETAIL = '/UserPortal/Upv/UprResrcFacl/index.do'
INDEX_SIZE = 500
CACHE = ROOT / '.cache/eshare'
OUTPUT = ROOT / 'dist/data/eshare-booking.json'
REQUEST_LOCK = Lock()
last_request = 0.0
TYPE_ALIASES = {'배드맨턴장': '배드민턴장', '풋살경기장': '풋살장',
                '다목적경기장': '다목적구장', '일반강의실': '강의실'}
ROOM = re.compile(r'(?:지하)?\d+층|\((?:지하)?\d+층\)')


def plain(value):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', value))).strip()


def key(value):
    return re.sub(r'[^\w]+|_', '', unicodedata.normalize('NFKC', value)).lower()


def names(value):
    result = {key(value), key(ROOM.sub('', value))}
    return {name for name in result if len(name) >= 4}


def download(path, params, post=False):
    global last_request
    query = urlencode(params)
    request = Request(BASE + path + ('' if post else '?' + query),
                      data=query.encode() if post else None,
                      headers={'Referer': REFERER, 'X-Requested-With': 'XMLHttpRequest'} if post else {})
    with REQUEST_LOCK:
        wait = .55 - (time.monotonic() - last_request)
        if wait > 0:
            time.sleep(wait)
        last_request = time.monotonic()
    with urlopen(request, timeout=25) as response:
        return response.read().decode('utf-8')


def index_page(page):
    cache = CACHE / f'list-{INDEX_SIZE}-{page}.html'
    if cache.exists():
        source = cache.read_text(encoding='utf-8')
    else:
        source = download(SEARCH, {'curr_page_no': page, 'rows_per_page': INDEX_SIZE, 'rsrcClsCd': '010000'}, post=True)
    total = int(re.search(r"id=['\"]tot_rows_cnt['\"]\s+value=\"(\d+)\"", source).group(1))
    candidates = []
    for part in re.split(r'<div class="detail rsrc-item-link"', source)[1:]:
        resource = re.search(r'data-rsrcno="([A-Z0-9]+)"', part)
        name = re.search(r'<div class="rsrcNmWrap">\s*<strong>(.*?)</strong>', part, re.S)
        region = re.search(r'<span class="ca_1">(.*?)</span>', part, re.S)
        city = re.search(r'<span class="ca_2">(.*?)</span>', part, re.S)
        method = re.search(r'<strong>예약방법</strong>(.*?)</li>', part, re.S)
        if resource and name and method and plain(method[1]) == '간편예약':
            candidates.append({'id': resource[1], 'name': plain(name[1]),
                               'region': plain(region[1]) if region else '', 'city': plain(city[1]) if city else ''})
    CACHE.mkdir(parents=True, exist_ok=True)
    if not cache.exists():
        cache.write_text(source, encoding='utf-8')
    return total, candidates


def road(value):
    match = re.search(r'([가-힣\d·]+(?:대로|로|길)(?:\s*\d+번길)?)\s+(\d+(?:-\d+)?)', value)
    return (key(match[1]), match[2]) if match else None


def detail(resource):
    cache = CACHE / f'{resource}.html'
    if cache.exists():
        content = cache.read_text(encoding='utf-8')
    else:
        content = download(DETAIL, {'rsrc_no': resource})
        if '자원 명칭' not in content or '장소/위치' not in content:
            raise ValueError(f'Incomplete facility detail: {resource}')
        CACHE.mkdir(parents=True, exist_ok=True)
        cache.write_text(content, encoding='utf-8')
    pairs = {}
    for match in re.finditer(r'<th\b[^>]*>(.*?)</th>\s*<td\b[^>]*>(.*?)</td>', content, re.S):
        pairs[plain(match[1])] = plain(match[2])
    notes = ' '.join(plain(match.group()) for match in re.finditer(
        r'<article\b[^>]*id="detail_(?:descript|attention)"[^>]*>.*?</article>', content, re.S))
    denies_online = re.search(
        r'(?:온라인|인터넷|공유누리)\s*(?:예약|신청|접수)?\s*(?:은|이|는)?\s*(?:불가|중단|미운영)'
        r'|(?:전화|방문)(?:로|으로)?\s*만\s*(?:가능|신청|예약|접수)', notes)
    easy = not denies_online and bool(re.search(r'>\s*간편예약\s*(?:<span|</a|</button)', content))
    return pairs, easy


def category_matches(category, label):
    expected = key(TYPE_ALIASES.get(category, category))
    return bool(expected and expected != '기타' and (expected in key(label) or
                any(expected == key(TYPE_ALIASES.get(part.strip(), part.strip())) for part in label.split('>'))))


def same_region(region, location):
    province = location.split()[0] if location.split() else ''
    aliases = ('전남', '광주') if region == '전남광주통합특별시' else ('전남', '전라남도') if region == '전라남도' else ('전북', '전라북도') if region == '전북특별자치도' else ()
    return bool(province and (province.startswith(region[:2]) or province.startswith(aliases)))


def link(facility, options, details=None):
    address = road(facility['address'])
    if not address:
        return None
    results = []
    for candidate in options.values():
        record = detail(candidate['id']) if details is None else details.get(candidate['id'])
        if record is None:
            return None
        pairs, easy = record
        official_address = pairs.get('장소/위치', '')
        local_city = facility['district']
        if (not easy or not same_region(facility['region'], official_address)
                or (local_city and local_city not in official_address) or road(official_address) != address
                or not category_matches(facility['category'], pairs.get('자원 분류', ''))):
            continue
        email = re.search(r'[\w.+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}', pairs.get('담당자 정보', ''))
        results.append({'resourceId': candidate['id'], 'officialName': candidate['name'],
                        'name': facility['name'], 'address': facility['address'],
                        'email': email[0] if email else '',
                        'phone': pairs.get('예약 문의', '').strip()})
    return results[0] if len(results) == 1 else None


def save(payload):
    temp = OUTPUT.with_suffix('.tmp')
    temp.write_text(json.dumps(payload, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    temp.replace(OUTPUT)


def main():
    facilities = json.loads((ROOT / 'dist/data/facilities.json').read_text(encoding='utf-8'))['entries']
    by_name = defaultdict(dict)
    total, first = index_page(0)
    pages = math.ceil(total / INDEX_SIZE)
    for page in range(pages):
        _, entries = index_page(page) if page else (total, first)
        for entry in entries:
            for name in names(entry['name']):
                by_name[name][entry['id']] = entry
        if page % 25 == 0:
            print(f'Public index pages: {page + 1}/{pages}', flush=True)
    by_building = defaultdict(list)
    for facility in facilities:
        by_building[facility['address']].append(facility)
    queue = []
    for facility in facilities:
        options = {}
        keys = names(facility['name'])
        room_count = sum(f['category'] == facility['category'] for f in by_building[facility['address']])
        if room_count == 1:
            keys |= names(facility['place'])
        for name in keys:
            options.update(by_name.get(name, {}))
        options = {identifier: candidate for identifier, candidate in options.items()
                   if not candidate['city'] or facility['district'] == candidate['city']}
        if options:
            queue.append((facility, options))

    def fetch_detail(resource):
        try:
            return resource, detail(resource)
        except (URLError, ValueError, TimeoutError):
            return resource, None

    resources = sorted({resource for _, options in queue for resource in options})
    details = {}
    failures = 0
    with ThreadPoolExecutor(max_workers=3) as pool:
        for index, (resource, record) in enumerate(pool.map(fetch_detail, resources), 1):
            details[resource] = record
            failures += record is None
            if index % 25 == 0:
                print(f'Official booking details: {index}/{len(resources)}', flush=True)
    if failures > max(15, len(resources) * .1):
        raise ValueError('Too many booking detail requests failed')

    verified = {}
    for facility, options in queue:
        match = link(facility, options, details)
        if match:
            verified[facility['id']] = match
    owners = defaultdict(list)
    for facility_id, record in verified.items():
        owners[record['resourceId']].append(facility_id)
    verified = {fid: rec for fid, rec in verified.items() if len(owners[rec['resourceId']]) == 1}
    payload = {'meta': {'checkedAt': datetime.now(timezone.utc).isoformat(), 'source': REFERER,
                        'facilities': len(facilities), 'sourceListings': total, 'candidates': len(queue),
                        'detailFailures': failures},
               'routes': verified}
    save(payload)
    print(f'{len(facilities)} evaluated facilities; {len(queue)} candidates; {len(verified)} direct matches')


if __name__ == '__main__':
    main()
