"""Download the standard dataset published by the national open-data portal."""
import hashlib
import json
import math
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from urllib.request import urlopen

BASE = 'https://www.data.go.kr'
DATASET = '15013117'
TARGET = Path(__file__).resolve().parents[1] / 'dist/data/facilities.json'
REGIONS = dict(zip(
    '서울 부산 대구 인천 광주 대전 울산 세종 경기 강원 충북 충남 전북 전남 경북 경남 제주'.split(),
    '서울특별시 부산광역시 대구광역시 인천광역시 광주광역시 대전광역시 울산광역시 세종특별자치시 경기도 강원특별자치도 충청북도 충청남도 전북특별자치도 전라남도 경상북도 경상남도 제주특별자치도'.split()
))
REGIONS.update({'강원도': '강원특별자치도', '전라북도': '전북특별자치도'})


def get(path, **params):
    with urlopen(f'{BASE}{path}?{urlencode(params, doseq=True)}', timeout=45) as response:
        return json.load(response)


def web_address(value):
    if not value:
        return ''
    if '://' not in value:
        value = 'https://' + value
    try:
        url = urlsplit(value)
    except ValueError:
        return ''
    return value if url.scheme in ('http', 'https') and url.hostname and '.' in url.hostname and not url.username else ''


def normalize(row):
    def field(key):
        return str(row.get(key) or '').strip()

    name = field('OPEN_FCLTY_NM')
    address = field('RDNMADR') or field('LNMADR')
    location = address.split() or field('INSTT_NM').split()
    if not name or not location or not address:
        return None
    region = REGIONS.get(location[0], location[0])
    valid_regions = set(REGIONS.values()) | {'전남광주통합특별시'}
    if region not in valid_regions:
        return None
    district = location[1] if len(location) > 1 and location[1].endswith(('시', '군', '구')) else ''
    place = field('OPEN_LC_NM')
    category = field('OPEN_FCLTY_TYPE') or '기타'
    identifier = hashlib.sha256('|'.join((name, address, place, category)).encode()).hexdigest()[:18]
    fee = field('RNTFEE')
    paid = field('PCHRG_USE_YN').upper()
    booking = field('SBSCRPTN_MTH_SE')
    has_rental_charge = re.search(r'(?:대관|예약|사용)\s*(?:시|할\s*경우).*?(?:유료|요금\s*부과|사용료\s*부과)', booking)
    cost = 'paid' if paid == 'Y' or has_rental_charge else 'unknown'
    if paid == 'N' and not has_rental_charge and fee in ('', '0', '0원', '무료'):
        cost = 'free'
    return {
        'id': identifier, 'name': name, 'place': place, 'category': category,
        'region': region, 'district': district, 'address': address, 'cost': cost,
        'fee': fee, 'feeHours': field('USE_STDR_TIME'), 'capacity': field('ACEPTNC_POSBL_CO'),
        'closed': field('RSTDE'), 'weekday': [field('WEEKDAY_OPER_OPEN_HHMM'), field('WEEKDAY_OPER_COLSE_HHMM')],
        'weekend': [field('WKEND_OPER_OPEN_HHMM'), field('WKEND_OPER_CLOSE_HHMM')],
        'booking': booking.replace('+', ' · '), 'amenities': field('ETC_FCLTY').replace('+', ' · '),
        'operator': field('INSTITUTION_NM'), 'department': field('CHRG_DEPT_NM'), 'phone': field('PHONE_NUMBER'),
        'website': web_address(field('HOMEPAGE_URL')), 'reference': field('REFERENCE_DATE'),
    }


def main():
    previous = json.loads(TARGET.read_text(encoding='utf-8')) if TARGET.exists() else {}
    header = get('/download/columList.json', pk=DATASET, ext='JSON')
    count = int(header['totalCount'])
    table = header['tableVO']
    size = 1000
    rows = []
    for page in range(1, math.ceil(count / size) + 1):
        result = get('/download/standard.json', publicDataPk=DATASET, totalCount=count,
                     colNmList=table['colNmList'], svcTableNm=table['svcTableNm'], perPage=size, page=page)
        if not isinstance(result, list) or len(result) != min(size, count - (page - 1) * size):
            raise ValueError(f'Incomplete page {page}')
        rows.extend(result)
    facilities = {}
    for row in rows:
        facility = normalize(row)
        if facility:
            latest = facilities.get(facility['id'])
            if latest is None or facility['reference'] > latest['reference']:
                facilities[facility['id']] = facility
    if len(facilities) < max(count * .75, len(previous.get('entries', [])) * .85, 1000):
        raise ValueError('Facility count check failed')
    latest = max((f['reference'] for f in facilities.values() if re.fullmatch(r'\d{4}-\d\d-\d\d', f['reference'])), default='')
    if not latest or latest < previous.get('meta', {}).get('latestReference', ''):
        raise ValueError('Reference date check failed')
    meta = {'source': f'{BASE}/data/{DATASET}/standard.do', 'sourceRows': count,
            'checkedAt': datetime.now(timezone.utc).isoformat(), 'latestReference': latest}
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    temp = TARGET.with_suffix('.tmp')
    temp.write_text(json.dumps({'meta': meta, 'entries': list(facilities.values())},
                               ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    temp.replace(TARGET)
    print(f'{len(facilities)} facilities from {count} source rows')


if __name__ == '__main__':
    main()
