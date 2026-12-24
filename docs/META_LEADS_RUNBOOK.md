# Meta 리드 상태 전송 가이드 (META_LEADS_RUNBOOK)

관리자가 리드 상태를 바꾸면(`contacted`, `consulted`, `paid`) Meta CAPI로 단계 이벤트를 보냅니다.

Meta Lead Form 리드를 자동으로 가져오던 기능과 주소는 쓰지 않아 2026-12-24에 없앴습니다.

---

## 단계 1: Cloudflare Pages 환경 변수 설정

Cloudflare Pages 대시보드 → Settings → Environment variables

| 변수명 | 기본값 | 설명 |
|--------|---------|------|
| `META_PIXEL_ID` | `1715625702927911` | Meta Conversion Pixel ID (리드 스테이지 이벤트 전송) |
| `META_ACCESS_TOKEN` | (없음) | CAPI 전송용 토큰. 없으면 `META_LEADS_TOKEN`을 쓰고, 둘 다 없으면 보내지 않음 |
| `META_TEST_EVENT_CODE` | (없음) | 테스트 모드 코드 (개발 시에만 설정) |

---

## 단계 2: D1 마이그레이션 실행

### 2.1 DB 이름 확인

`wrangler.toml` 확인:

```toml
[[d1_databases]]
binding = "DB"
database_name = "leads-db"     # ← 이 이름 사용
database_id = "b4f91404-552b-4505-a9e9-52701d44bd78"
```

### 2.2 마이그레이션 적용

```bash
wrangler d1 migrations list leads-db --remote
wrangler d1 migrations apply leads-db --remote
```

**원칙**: prod DB는 직접 수정하지 않습니다. `wrangler.toml`의 `migrations_dir = "db/migrations"`를 사용해 Wrangler가 적용 이력을 추적하게 합니다.

---

## 단계 3: 배포

```bash
npm run build      # 빌드 검증
npm run pages:build
npm run deploy
```

---

## 단계 4: Meta Events Manager 연결

### 4.1 Conversion 퍼널 매핑

Meta Business Suite → **Events Manager** → **Conversions**

새로운 변환 단계 추가:

| 단계명 | CAPI 이벤트 | 설명 |
|--------|-----------|------|
| 처음 연락 (lead_contacted) | `lead_contacted` | 관리자가 첫 연락 시작 |
| 중간 상담 (lead_consulted) | `lead_consulted` | 깊이 있는 상담/미팅 진행 |
| 최종 성약 (lead_paid) | `lead_paid` | 계약/결제 완료 |

### 4.2 Value 설정

`lead_paid` 이벤트에 Value 추적:

- **Value**: 리드의 계약금액 (기본값: 500,000 KRW)
- **Currency**: `KRW`

### 4.3 CRM 퍼널 설정 (선택)

Meta CRM 또는 자체 DB와 연동:
1. Conversion Lead 소스: `api.lead_ads`
2. 스테이지 매핑:
   - `lead_contacted` → 중간 단계
   - `lead_consulted` → 다음 단계
   - `lead_paid` → 최종 단계

---

## 운영 가이드

### 조회

리드 목록 조회:
```bash
curl -H "x-admin-password: <ADMIN_PASSWORD>" https://hi-ob.com/api/leads
```

### 상태 업데이트

관리자 대시보드에서 리드 상태를 변경하면, 자동으로 Meta CAPI로 이벤트가 전송됩니다.

```bash
curl -X PATCH https://hi-ob.com/api/leads \
  -H "x-admin-password: <ADMIN_PASSWORD>" \
  -H "Content-Type: application/json" \
  -d '{"id":"lead-uuid","status":"consulted"}'
```

**자동 발생:**
- Status = `contacted` → Meta에 `lead_contacted` 이벤트
- Status = `consulted` → Meta에 `lead_consulted` 이벤트
- Status = `paid` → Meta에 `lead_paid` 이벤트 (value + currency 포함)

### 로깅

Cloudflare Pages Function 로그:
```bash
wrangler tail
```

---

## 검증 쿼리

### D1 직접 조회

```bash
wrangler d1 shell leads-db --remote
```

```sql
-- 예전에 자동 수집된 리드
SELECT id, name, email, source, created_at FROM leads
WHERE source = 'meta_lead_ads'
ORDER BY created_at DESC;

-- 메타 소스 ID로 메타 리드 조회
SELECT id, name, email, source_id, metadata FROM leads
WHERE source_id IS NOT NULL
LIMIT 10;

-- 상태별 리드 카운트
SELECT status, COUNT(*) as count FROM leads GROUP BY status;
```

---

## 문제 해결

### Meta API 에러 (400 / 401)

**원인**: 토큰 만료 또는 권한 부족

**해결**:
1. 토큰 재발급
2. 토큰의 픽셀 전송 권한 확인

## 추가 참고

- [Meta CAPI 설정](https://developers.facebook.com/docs/marketing-api/conversions-api)
- [Cloudflare Pages 환경 변수](https://developers.cloudflare.com/pages/functions/bindings/)
- 이 프로젝트: `/Users/surahanchoi/lead-agency-website`
