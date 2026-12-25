# PLAN: Space Explorer phase 17 — 기존 기능 UI/UX 개선

- **상태:** 포커스 유지·세로 시프트·리본 일관성·속도 시작값·천왕성 고리·전환 속도 완료
- **시작:** 2026-12-25, 사용자 결정 "재개 + 첫 작업은 phase 17 문서 정의"에 이어
- **선행 결정:** `AGENTS.md` — Space Explorer 재개, "개발 중" 배지 제거(정식 페이지)

## 목표

새 콘텐츠를 추가하는 대신 **현재 있는 기능의 사용 불편을 없앤다**. 기준은 "아이가
행성을 눌러 본 뒤 본 것을 계속 볼 수 있는가"다.

## 범위

### 1. 행성 포커스 유지 (이번에 구현)

불편: 행성을 눌러 설명 카드를 열었다가 X(또는 Escape)로 닫으면 카메라가 태양
중심 전체 보기로 되돌아갔다. "이 행성을 더 자세히 보거나 기준으로 돌려보고
싶다"는 의도가 화면 전환으로 잘렸다.

변경 후 계약:

- X 버튼(`#detail-close`)은 카드만 닫는다. 추적(`followId`), 카메라 위치,
  개요 버튼, 리본 선택은 유지된다 → 행성을 드래그해 바로 돌려볼 수 있다.
- Escape는 카드가 열려 있으면 카드를 닫고, 카드가 닫힌 뒤 포커스가 있으면
  전체 보기로 간다(기존 우선순위: 도움말 → 카드 → 전체 보기).
- 전체 보기 복귀 경로는 둘로 유지: 개요 버튼(`#overview-btn`)과
  포커스 중 Escape 2번째 눌림.
- 같은 행성을 다시 누르면 카드가 다시 열린다(`focusBody`는 기존대로).

회귀 계약: `tests/test_space_explorer_phase17_detail_close_keeps_focus.py` (6건).

### 2. 세로·분할 화면 시프트 겹침 (2026-12-25 구현)

불편: 포커스 유지 변경 후 세로 화면에서 카드를 닫아도 장면이 하단 시트용으로
올라가 있던 빈 공간.

변경 후 계약: 장면 시프트는 포커스와 카드 열림이 함께 있을 때만 적용한다
(`syncViewShift`의 `!focused || !cardOpen` 조건). 카드 닫기(`closeDetail`)는
시프트를 다시 맞춘다.

회귀 계약: 같은 시험 파일의 `test_view_shift_follows_card_not_bare_focus`,
`test_close_detail_resyncs_view_shift`.

### 3. 리본 전환·리본 선택 일관성 (2026-12-25 확인, 코드 변경 없음)

확인 결과: 카드가 열린 채 리본의 다른 행성을 누르면 같은 `focusBody` 경로로
가며 카드는 swap 애니메이션으로 교체된다. 리본 선택·이름표 흐림은
`selectedBodyId`를 따르는데 `hideDetailCard`는 이를 유지하므로 포커스 유지 중
표시는 일관된다. 회귀로 고정한다.

회귀 계약: 같은 시험 파일의 `test_ribbon_click_routes_to_focus_body`,
`test_switching_planet_while_card_open_swaps_instead_of_reopening`.

### 4. 속도 시작값·천왕성 고리·전환 속도 (2026-12-25 구현, 사용자 지시 3건)

- 속도 시작값: 프리셋에 `3시간/초`(0.125일/초)를 추가하고 `DEFAULT_SPEED_ID`를
  `hour3`로 바꾼다. 배지와 속도 버튼 선택이 이 값으로 시작한다.
- 천왕성 고리: 세 개의 굵은 띠 대신 좁고 어두운 띠 10개(가장 바깥의 밝은
  띠는 ε 고리 역할)로 그린다. 색은 0x9fc4cf.
- 전환 속도: 행성 포커스 트윈 1.05초 → 1.9초, 전체 보기 트윈 1.15초 → 2.1초.
  모션 감소 설정은 그대로 0.02초.

회귀 계약: 같은 시험 파일의 `test_default_speed_is_three_hours_per_second`,
`test_uranus_rings_use_many_narrow_bands`, `test_camera_transitions_are_slower_than_one_second`,
그리고 phase10의 프리셋 목록·시작값 단언 갱신.

브라우저 증거(2026-12-25): 배지 "3시간 / 초"·버튼 선택 "3시간/초", 천왕성
포커스 스크린샷에 좁은 고리 띠 여러 개.

천왕성 고리 보완(같은 날, 웹 조사 근거): 실제 천왕성 고리는 석탄처럼 어둡고
폭 20~30km이며 ε 고리가 반사광의 약 2/3를 맡고 바깥에 먼지 고리가 있다.
이에 따라 주 고리 8개를 1.64~1.95에 몰고, ε 고리(0.45, BRIGHT)를 brightest로,
먼지 시트 2개(0.05·0.04, DUST)를 바깥에 추가했다. 스크린샷으로 고리 계로
읽히는 것 확인.

위성 설명 채움(같은 날, 웹 조사 근거): 이오·유로파·가니메데·칼리스토·타이탄·
트리톤에 highlight·overview·stats 4줄·facts 3줄을 채웠다(가니메데 최대 위성·
자기장, 타이탄 질소 대기·메탄 호수, 트리톤 역행 궤도·질소 간헐천 등).
회귀: `test_every_moon_has_a_full_description`(위성 7개 전 필드).

하단 행성 버튼 제거(같은 날, 사용자 지시): 하단 리본(`#planet-ribbon`)을
없애고 장면에서 행성·이름표를 직접 누르는 경로로 통일했다. controls의
buildRibbon·리본 선택 루프·CSS·상단 버튼 단언(phase3)을 함께 정리했다.
회귀: `test_planet_ribbon_is_removed`.

## 검증

- 회귀: `uv run pytest tests/test_space_explorer_phase17_detail_close_keeps_focus.py`
- 회귀 전체: `uv run pytest tests -k space_explorer`
- 브라우저: 행성 클릭 → X → 카메라 유지·드래그 회전 → 개요 버튼 복귀.
  - 2026-12-25 확인: 로컬 서버에서 지구 클릭 → 카드 오픈 → X → 카드 페이드,
    카메라는 지구 유지, 개요 버튼·리본 선택 유지(스크린샷) → Escape → 전체
    보기 복귀(개요 버튼 hidden). 게이트 해제는 게이트의 `auth-changed`
    이벤트 계약으로 했다.