# 동네공간 - 우리동네 공공시설 찾기

전국 공공시설의 지역, 개방 시간, 이용료, 신청 방법을 조회하는 로컬 웹앱입니다. 무료 시설이 기본이며 유료 시설도 검색할 수 있습니다.

```powershell
python -m http.server 4174 --bind 127.0.0.1 --directory dist
```

브라우저에서 http://127.0.0.1:4174/ 를 엽니다.

## 배포와 자료 갱신

GitHub Pages 게시 소스를 GitHub Actions로 설정하면 `main`의 `dist/`를 웹으로 배포합니다. 예약 작업은 매주 월요일 오전 5시 35분(한국 시간)에 공공시설 목록을 수집하고 공유누리 간편예약 링크를 대조합니다. 자료 검증에 성공한 변경을 배포합니다. 공공데이터포털이 안내하는 원천 자료 갱신 주기는 분기입니다.

```powershell
python scripts/sync.py
```

[전국공공시설개방정보표준데이터](https://www.data.go.kr/data/15013117/standard.do)의 공개 다운로드를 이용합니다. 수집과 검사에 성공하면 `dist/data/facilities.json`을 갱신합니다. 시설별 자료 기준일은 상세 화면에 표시합니다. 주말 필터는 원본에 주말 개방 시간이 있는 시설을 대상으로 합니다. 날짜별 휴관이나 예약 가능 여부는 운영기관에서 확인할 수 있습니다.

### 공유누리 간편예약 확인

```powershell
python scripts/check_eshare.py
```

공유누리 공개 시설 목록의 간편예약 자원을 읽고, 시설명·도로명주소·시설 유형을 대조해 확인된 예약 상세 링크를 `dist/data/eshare-booking.json`에 저장합니다. 받은 페이지는 중단 시 이어서 검사할 수 있도록 `.cache/eshare`에 저장합니다. 새 목록으로 다시 조사하려면 `.cache/eshare`를 다른 이름으로 옮긴 뒤 실행합니다.
