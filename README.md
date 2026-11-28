# 우리집 🏠

부부가 함께 쓰는 **신혼집 예산·생활 관리** 웹앱이에요.
GitHub(무료) · Vercel Hobby(무료) · Supabase Free(무료)만 써서 **월 운영비 0원**으로 운영해요.

---

## 지금 쓸 수 있는 기능 (1차)

| 기능 | 상태 |
|---|---|
| 이메일 회원가입·로그인·비밀번호 찾기 | ✅ 완료 |
| 부부 공간(워크스페이스) 만들기, 초대 코드(6자리, 7일, 1회용)로 배우자 참여 | ✅ 완료 |
| 예산 관리: 전체 + 분야별(가구·가전·생활용품·시공) 하위 메뉴 | ✅ 완료 |
| 항목 추가·수정·삭제, 상태(고민 중 → 결정 → 구매 완료), 공간(거실·침실…) 필터 | ✅ 완료 |
| 분야별 할인, 정가 → 할인 → 최종 합계, 남은 예산 | ✅ 완료 |
| 분야 추가·이름 변경·삭제, 분야별 예산(소진율) | ✅ 완료 |
| 항목 사진(썸네일, 480px로 줄여서 저장) | ✅ 완료 |
| 배우자가 고치면 내 화면에 바로 반영 (실시간, 반복 조회 없음) | ✅ 완료 |
| 홈 대시보드: 신혼집 예산 카드, 분야별 소진율 카드 | ✅ 완료 |
| 금액 숨기기 (기기마다 따로 기억) | ✅ 완료 |
| 백업 파일 저장 · 복원 (복원은 전부 성공하거나 전부 취소) | ✅ 완료 |
| PC 왼쪽 메뉴 / 모바일 아래쪽 메뉴, 반응형, 다크 모드 | ✅ 완료 |
| PWA (홈 화면에 앱으로 설치) | ✅ 완료 |

### 아직 없는 것 (다음 업데이트)

- **2차**: 공유 캘린더, 수입·지출, 자산·부채 관리
- **3차**: 자산 분석·차트, 재정 목표, 반복 거래·일정

홈의 자산·수입·일정 카드와 수입·지출 / 자산 / 캘린더 메뉴는 **“준비 중” 안내만** 보여요. 가짜 숫자는 넣지 않았어요.
claude.ai 예산표에 있던 **링크로 옵션 가격 자동 불러오기**는 유료 AI API가 필요해서 이 앱에서는 빠졌어요. 구매처 링크는 직접 붙여 넣을 수 있어요.

---

## 처음 설치하기 (약 30분)

> 코드는 몰라도 괜찮아요. 순서대로 따라 하면 돼요.
> 필요한 것: GitHub 계정, 이메일 하나. (Vercel·Supabase는 GitHub 계정으로 가입할 수 있어요)

### 1. GitHub에 코드 올리기

1. [github.com](https://github.com) 로그인 → 오른쪽 위 **+** → **New repository**
2. Repository name: `woorijip` / **Private** 선택 → **Create repository**
3. 만들어진 페이지에서 **uploading an existing file** 링크를 눌러요.
4. 이 폴더(압축을 푼 `woorijip`) **안의 파일과 폴더를 전부** 끌어다 놓아요.
   - `node_modules`, `dist` 폴더가 있다면 올리지 마세요. (없으면 신경 쓰지 않아도 돼요)
   - `.env.local` 파일은 **절대 올리지 마세요.** (비밀 값이 들어가요)
5. 아래쪽 **Commit changes** 클릭

### 2. Supabase 준비 (데이터베이스)

1. [supabase.com](https://supabase.com) → **Start your project** → GitHub로 가입
2. **New project**
   - Name: `woorijip`
   - Database Password: **Generate a password** (어딘가에 적어 두세요)
   - Region: **Northeast Asia (Seoul)**
   - Plan: **Free**
3. 프로젝트가 만들어지면(1~2분) 왼쪽 메뉴 **SQL Editor** → **New query**
4. `supabase/migrations/20261128000001_init_budget.sql` 파일을 메모장으로 열어 **전부 복사** → 붙여넣기 → 오른쪽 아래 **Run**
   - 아래에 `Success. No rows returned` 가 나오면 성공이에요.
   - 여러 번 실행해도 기존 데이터는 지워지지 않아요.
5. 왼쪽 **Authentication** → **URL Configuration**
   - **Site URL**: 3단계에서 받을 Vercel 주소(예: `https://woorijip.vercel.app`)를 넣어요. 지금 모르면 3단계 뒤에 돌아와서 넣어요.
   - **Redirect URLs**: 같은 주소를 **Add URL** 로 추가 (`http://localhost:5173` 도 추가하면 내 컴퓨터에서 테스트할 때 편해요)
6. 왼쪽 **Project Settings**(톱니바퀴) → **API** (또는 **Data API / API Keys**)
   - `Project URL` → 이게 `VITE_SUPABASE_URL`
   - `anon` `public` 키 → 이게 `VITE_SUPABASE_ANON_KEY`
   - ⚠️ `service_role` 키는 **절대** 쓰지 마세요. 모든 보안 규칙을 무시하는 관리자 키예요.

> **이메일 인증 메일**: Supabase 무료 플랜의 기본 메일 발송은 **시간당 몇 통**으로 제한돼요. 부부 두 명이 가입하는 데는 충분해요. 메일이 안 오면 스팸함을 확인하고 1시간 뒤 다시 시도하세요.

### 3. Vercel로 배포하기 (인터넷 주소 만들기)

1. [vercel.com](https://vercel.com) → **Sign Up** → **Hobby** → GitHub로 가입
2. **Add New… → Project** → `woorijip` 저장소 옆 **Import**
3. Framework Preset이 **Vite** 로 잡혔는지 확인
4. **Environment Variables** 를 펼쳐 두 개를 넣어요.
   | Key | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | 2-6에서 복사한 Project URL |
   | `VITE_SUPABASE_ANON_KEY` | 2-6에서 복사한 anon 키 |
5. **Deploy** → 1~2분 뒤 `https://woorijip-xxxx.vercel.app` 같은 주소가 생겨요.
6. 이 주소를 **2-5단계(Site URL, Redirect URLs)** 에 넣어요.

### 4. 처음 쓰기

1. 배포 주소로 들어가 **회원가입** → 메일함의 인증 링크 클릭 → **로그인**
2. **새로 시작하기** → 공간 이름, 내 이름 입력 → **우리집 만들기**
3. **설정 › 우리집 › 배우자 초대 코드 만들기** → 6자리 코드를 배우자에게 보내요.
4. 배우자는 같은 주소에서 자기 이메일로 회원가입·로그인 → **초대 코드로 참여** → 코드 입력
5. 휴대폰에서 브라우저 메뉴 → **홈 화면에 추가** 하면 앱처럼 쓸 수 있어요.

### 5. 기존 ‘입주 가구 예산표’ 데이터 옮기기

claude.ai에서 쓰던 데이터(항목 17개, 예산 2,900만 원, 가전 할인 85만 원)를 `data/migration-from-claude.json` 에 담아 두었어요.

1. 로그인 → **설정 › 데이터 백업·복원 › 백업 파일로 복원**
2. `data/migration-from-claude.json` 선택
3. 확인 칸에 `복원` 입력 → **복원하기**

> 복원은 **지금 예산 데이터를 지우고** 파일 내용으로 바꿔요. 처음 한 번만 하면 돼요.
> 사진(썸네일)은 옮겨지지 않아요. 기존 예산표에도 사진은 없었어요.

---

## 사용 방법

- **예산 관리**: 위쪽 탭(전체·가구·가전…)으로 분야를 고르고, 칩(거실·침실…)으로 공간을 골라요.
  - 상태 버튼을 누를 때마다 `고민 중 → 결정 → 구매 완료` 로 바뀌어요.
  - 왼쪽 사진 칸을 누르면 사진을 올릴 수 있어요.
  - 분야 제목 아래 칸에 **분야 전체 할인**(예: 혼수 패키지)을 적어요.
- **금액 숨기기**: 눈 모양 버튼. 다른 사람 앞에서 앱을 열 때 써요. 기기마다 따로 기억해요.
- **분야 관리**: 설정 › 예산 › 분야 관리에서 이름을 바꾸거나(예: 시공 → 집), 분야 예산을 정해요. 항목이 남은 분야는 삭제할 수 없어요.
- **백업**: 설정 › 데이터 백업·복원 › **백업 파일 저장**. 한 달에 한 번쯤 저장해 두세요.

---

## 무료로 유지하는 방법

| 서비스 | 무료 한도(대략) | 이 앱 사용량 |
|---|---|---|
| Supabase Free | DB 500MB, 파일 1GB, 월 활성 사용자 5만 명 | 부부 2명, 사진은 한 장에 50KB 안팎 |
| Vercel Hobby | 월 전송량 100GB | 개인 사용엔 충분 |
| GitHub Free | 비공개 저장소 무제한 | — |

- 데이터는 **변경이 있을 때만** 실시간 알림으로 다시 불러와요. 주기적으로 계속 조회(polling)하지 않아요.
- 유료 API, 유료 알림 서비스는 쓰지 않아요.
- ⚠️ **Supabase 무료 프로젝트는 1주일 동안 아무도 접속하지 않으면 일시 정지돼요.** 정지되면 Supabase 대시보드에서 **Restore project** 를 누르면 데이터 그대로 다시 켜져요. 일주일에 한 번만 앱을 열어도 정지되지 않아요.

---

## 개발자용

```bash
npm install
cp .env.example .env.local   # 값 채우기
npm run dev                  # http://localhost:5173
npm run build                # dist/ 생성
npm test                     # 계산 테스트 + DB 테스트
npm run dev:mock             # Supabase 없이 가짜 데이터로 화면 확인 (테스트 전용)
```

### 폴더 구조

```
supabase/migrations/   DB 구조·보안 규칙(RLS)·함수. 새 기능은 새 파일로 추가해요(기존 파일 수정 X)
data/                  기존 데이터 옮기기용 백업 파일
src/lib/               Supabase 연결, 데이터 관리(store), 계산(calc)
src/pages/             화면: 로그인, 홈, 예산, 설정, 준비 중
src/components/        화면 틀(메뉴), 공통 부품
scripts/               테스트 (test-db: PGlite로 SQL·RLS 검사, test-calc, mock/: 화면 테스트)
```

### DB 테이블 (1차)

| 테이블 | 내용 |
|---|---|
| `workspaces` | 부부 공간 |
| `workspace_members` | 구성원(최대 2명), 표시 이름 |
| `workspace_invites` | 초대 코드 |
| `budget_settings` | 총 예산 |
| `budget_categories` | 분야, 분야 예산, 분야 할인 |
| `budget_items` | 예산 항목 |
| Storage `thumbnails` | 항목 사진 (비공개, `워크스페이스id/파일` 경로) |

모든 테이블에 RLS를 켜서 **같은 공간의 구성원만** 읽고 쓸 수 있어요. 공간 만들기·초대·참여·분야 삭제·복원은 DB 함수(`create_workspace`, `create_invite`, `join_workspace`, `delete_category`, `restore_budget`)가 한 번에 처리해서 일부만 저장되는 일이 없어요.

2차에서 추가할 테이블: `assets`, `asset_holdings`, `transactions`, `transaction_entries`, `transaction_categories`, `liabilities`, `loan_repayments`, `calendar_events`, `event_categories` / 3차: `asset_snapshots`, `recurring_rules`, `savings_goals`, `goal_allocations`, `budget_adjustments`.

### 테스트 결과 (1차)

- `npm run test:db` — PGlite(브라우저용 Postgres)에서 마이그레이션 2회 실행 + RLS·초대·복원 32개 검사 통과
- `npm run test:calc` — 예산 계산 12개 검사 통과
- 화면 — 가짜 Supabase로 PC(1280px)·모바일(390px)에서 추가·수정·상태 변경·삭제·필터·금액 숨기기·초대 코드 36개 검사 통과

**실제 Supabase·Vercel 계정에서는 아직 테스트하지 못했어요.** 특히 아래는 실제 환경에서 처음 확인해야 해요.
- 회원가입 인증 메일, 비밀번호 재설정 메일
- 실시간 반영(두 기기에서 동시에 열기)
- 사진 올리기(Storage)
- PWA 설치
