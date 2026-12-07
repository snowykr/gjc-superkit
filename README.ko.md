# gjc-superkit

[English](README.md) | 한국어 | [简体中文](README.zh-CN.md)

[GJC 0.22.3 native Astra/Sol extension: installation, scope and verification](gjc/AI-GUIDE.md). The OMP instructions below remain separate.

[Oh My Pi (OMP)](https://github.com/can1357/oh-my-pi)용 모델 프롬프트·코드모드·SUPER 워크플로 확장입니다. 도구·권한·실행은 OMP가 관리하고, 확장은 모델별 작업 방식과 계획·리서치·전문 스킬을 제공합니다.

## 시작하기

Git·Bun·OMP가 설치된 환경에서 실행합니다.

```bash
git clone --recurse-submodules https://github.com/snowykr/gjc-superkit.git
bun ./gjc-superkit/upstream/materialize-frontend-refs.mjs
omp -e ./gjc-superkit
```

대화형 TUI에서 `/super <작업>` 또는 `super <작업>`을 입력하면 SUPER가 활성화됩니다. 자동 이어가기가 멈춰 있지 않고 유지할 기존 목표가 없으면 OMP 네이티브 목표도 시작합니다. 일시정지·예산 제한 상태를 포함해 기존 목표는 유지합니다. RPC 클라이언트는 네이티브 목표를 별도로 생성해야 합니다.

슬래시 명령은 입력 맨 앞에 놓습니다. `Explain /super` 같은 언급만으로는 활성화되지 않습니다. 기본 SUPER 명령은 전문 워크플로를 자동으로 선택하지 않으며, 전문 명령은 기본 네이티브 목표를 따로 시작하지 않습니다. 설치된 확장을 변경한 뒤에는 OMP를 재시작합니다.

목표가 활성 상태일 때 한 단계가 실패했다고 모델이 전체 목표를 멈추거나 질문을 띄워 기다릴 수는 없습니다. 사용자가 그 동작을 요청했거나 외부 장애가 남은 작업 전체를 막는지 세션 모델이 확인합니다(모델 토큰 사용, 확인 창 없음). 계속할 일이 있으면 같은 근거로 `pause`와 `ask`를 번갈아 시도해도 다시 판정하지 않습니다. 새 사용자 지시나 새 결과에서 인용한 장애 근거가 있으면 다시 판정할 수 있습니다. 사용자가 전체 중지를 지시한 경우, 불필요한 질문을 거절해도 `pause`까지 막지는 않습니다. 사용자의 직접 goal 제어나 호스트 인터럽트는 바뀌지 않습니다.

### `/super`와 `/superstack`, 언제 쓰나요?

- `/super 중복 알림을 고치고 재시도 경로를 검증해`는 SUPER의 목표와 자동 이어가기 기능을 사용하되, 워크플로는 자동으로 선택하지 않습니다.
- `/superstack 재시도하면 왜 알림이 두 번 가? 수정하지 마.`는 조사 방법을 Superkit에 맡깁니다. 파일을 수정하지 않고 원인을 설명합니다. 이어서 `그럼 고치고, 재시도해도 알림이 한 번만 가는지 확인해.`라고 하면 `/superstack`을 다시 입력하지 않아도 수정과 검증을 요청할 수 있습니다.
- `/superstack 문샷: 기존 기능과 작업 부하를 유지하면서 콜드 스타트를 40초에서 4초로 줄여.`는 [높은 목표를 실제로 추진](skills/moonshot/SKILL.md)합니다. 결과에 따라 방법을 바꾸고, 목표를 입증하거나 실제 한계에 도달하면 멈춥니다.
- 여러 작업을 한 번에 맡기려면 Superstack 모드에서 `설정 화면에 옵션을 추가하고 좁은 화면에서도 확인해.`라고 해 보세요. 스킬 이름을 지정하지 않아도 구현과 화면 검증에 필요한 절차를 각각 선택합니다.

`/skill:moonshot <작업>`으로 Superstack 없이 Moonshot Engineering을 실행할 수 있습니다. 자릿수가 달라지는 성능 개선, 동작을 보존하는 대규모 코드 축소, 버그 이력의 속성 테스트 전환, 숨은 불변조건의 증명·반증 중 하나를 명시적으로 요청하면 메인 에이전트가 자동으로 선택할 수도 있습니다. 계획이나 감사 요청이 구현을 허용하지는 않습니다. 어느 경로도 네이티브 목표를 만들지 않으며, `--omo-ulw-workflows-disabled`는 자동 선택만 끕니다.

`/superstack`만 입력하면 작업을 시작하지 않고 모드만 켭니다. `/superstack <작업>`, 맨 앞의 `superstack <작업>`, OMP의 `/skill:superstack <작업>`으로 모드를 켜면서 작업을 요청할 수 있습니다. 모드는 현재 세션 브랜치의 후속 요청에 계속 적용되며, 대화가 압축되거나 해당 브랜치를 다시 열어도 유지됩니다. 새 세션이나 하위 작업자에게는 물려주지 않습니다. 끄려면 `off`만 인자로 전달하는 `/superstack off`를 사용하세요. SUPER를 끄거나 기존 목표의 일시정지 상태를 변경하지 않습니다.

`refactor`, `skill-authoring`, `trace-forensics`를 포함한 [pstack 계열 스킬](skills/superstack/references/pstack-catalog.md)은 Superstack이 필요합니다. 꺼져 있으면 OMP 명령 목록에 나오지 않고, 직접 호출하거나 스킬을 읽을 수도 없습니다. `/superstack`, SUPER, `moonshot`처럼 독립적인 스킬은 그대로입니다. 이 제한은 OMP에 적용되며 OS 파일 권한을 바꾸지는 않습니다.

한 턴에만 적용하려면 `super superstack orchestrate <작업>`처럼 요청 문장 안에 매직 키워드 `superstack`을 독립된 단어로 넣으세요. OMP 터미널 입력창에서 강조 표시되며 `magicKeywords.enabled` 설정을 따릅니다. 모드를 계속 켜 두거나 OMP 기본 키워드를 바꾸거나 명시적으로 지정한 워크플로를 덮어쓰지 않습니다. 활성화 없이 언급하려면 백틱으로 감싸세요.

[Superstack](skills/superstack/SKILL.md)은 명령 하나만 추가하며, 하위 명령을 따로 늘리지 않습니다. 외부 봇·예약 작업·터널을 자동으로 설정하지 않으며, 모드를 켠다고 도구 설치·커밋·PR 생성·배포·비용 지출이 허용되는 것도 아닙니다.

### Moonshot Engineering 작업자

[Moonshot 스킬](skills/moonshot/SKILL.md#delegate-a-bounded-slice)은 네 가지 모드 중 하나에서 범위가 명확한 일을 별도 [`moonshot-task` 작업자](agents/moonshot-task.md)에게 맡길 수 있습니다. 예: `moonshot-task에게 최근 6개월간의 내보내기 버그를 원인별로 묶고 실행 가능한 속성을 제안하게 해줘. 제품 코드는 수정하지 마.` 작업자는 해당 모드에 맞는 증거를 반환하고, 메인이 채택 여부와 통합 결과를 검증합니다.

기본값은 OMP의 **SLOW** 역할(`@slow`)입니다. 사용 가능하면 **GPT‑6.2 Astra**를 추천합니다. `/model`의 Roles에서 SLOW에 지정하거나, 한 번만 쓰려면 `--slow`에 사용 중인 제공자의 정확한 모델 선택자를 지정하세요. `moonshot-task`는 별도 슬래시 명령이 아니라 네이티브 `task` 에이전트입니다.

## 워크플로와 스킬

| 명령 | 용도 | 기본 OMP 키워드 |
| --- | --- | --- |
| `/super` | 세션에서 SUPER 활성화 | — |
| `/superstack` | 현재 세션 브랜치의 요청에 맞는 워크플로 선택 | — |
| `/super-plan` | 구현 없이 검토된 계획 작성 | `ultrathink` |
| `/super-run` | 계획 실행과 진행 추적 | `orchestrate` |
| `/super-loop` | 목표·의존성·증거 추적 | `orchestrate` |
| `/super-graph` | 영속 의존성 그래프 실행 | `workflowz` |
| `/super-research` | 출처와 반론을 포함한 조사 | `workflowz` |

표의 명령은 앞의 `/` 없이도 사용할 수 있습니다. 스킬 ID는 표의 명령 이름과 같습니다. 제거된 ULW 명령과 스킬 별칭 대신 SUPER 이름을 사용하세요. CLI 플래그와 저장된 세션·목표·워크플로 데이터는 옮길 필요가 없습니다.

`/stop-continuation`은 계획이나 증거를 삭제하지 않고 현재 세션의 SUPER 자동 이어가기를 멈춥니다. `/resume-continuation`은 이어갈 수 있는 작업을 다시 허용합니다. 실행 중인 작업자를 취소하지는 않습니다. TUI에서는 이 세션의 기본 SUPER 호출이 만든 네이티브 목표도 일시정지하고, 그때 멈춘 목표만 재개할 수 있습니다. OMP가 사용 중이라 목표를 멈추지 못했다는 안내가 나오면 자동 이어가기만 멈춘 상태입니다. 목표까지 멈추려면 현재 턴이 끝난 뒤 `/stop-continuation`을 다시 실행하세요. 다른 목표에는 손대지 않습니다. RPC 클라이언트는 네이티브 목표를 별도의 goal API로 제어합니다.

TUI에서 SUPER 목표의 턴이 미완료 TODO를 남기고 끝났는데 OMP가 백그라운드 작업을 기다리는 경우, SUPER는 그 작업과 독립적인 일을 처리하도록 목표당 한 번 이어갈 수 있습니다. OMP의 요청 단위 승인 API와 `goal.continuationModes`의 `interactive`가 필요하며, `/stop-continuation`과 `--omo-ulw-continuation-disabled`도 따릅니다. 이 API가 없는 OMP에서는 보호되지 않은 턴을 열지 않고 OMP의 작업 결과 전달을 기다립니다. 어느 쪽도 백그라운드 작업을 다시 실행하지 않습니다.

기본 키워드가 있는 명령은 이미 지정한 키워드가 없을 때 이를 추가하며, OMP의 키워드 설정과 도구 조건을 따릅니다. RPC에서는 `prompt`와 적절한 `streamingBehavior`를 사용합니다. 별도 `steer`·`follow_up` 요청은 키워드 처리를 건너뜁니다. `/skill:`로 직접 호출할 때는 설치된 스킬 ID를 사용합니다. 키워드를 사용하는 워크플로는 직접 호출이나 초기 CLI 텍스트가 입력 훅을 거치지 않을 때 키워드를 명시해야 합니다.

그 밖의 진입점:

- **코드·리뷰:** `/debugging`, `/programming`, `/review-work`, `/refactor`. 구조 검색과 언어 서버 작업에는 기본 `ast_grep`, `ast_edit`, `lsp` 도구를 사용합니다.
- **UI·평가:** `/frontend`, `/visual-qa`, `/visualize`, `/data-scientist`, `/eval-integrity`
- **브라우저·데스크톱:** `/web-browser`는 OMP의 네이티브 브라우저 Eval API를 사용합니다. 데스크톱 작업에는 OMP의 `computer` 프렐류드(`help://eval/computer`)를 사용합니다. 기본 `/browser`·`/computer` 제어 명령은 그대로입니다. 접근이 막힌 출처, 아카이브, 플랫폼 콘텐츠는 [출처 검증 참고자료](skills/browser/references/source-evidence.md)를 확인하세요.
- **저장소 지침:** 루트 `AGENTS.md`는 OMP 기본 `/init`으로 생성합니다. 기존 지침을 갱신할 때는 먼저 읽고 사용자가 작성한 규칙을 보존합니다. 하위 `AGENTS.md`는 별도 규칙이 필요한 곳에만 두고 상위 지침을 반복하지 않습니다. 문서에 적은 명령과 경로는 실제로 확인합니다.
- **세션·메모리:** `/reflection`
- **pstack 작업 스킬:** 기존 `/superstack`이 [pstack 작업 스킬과 판단 원칙](skills/superstack/references/pstack-catalog.md) 중 필요한 것만 연결합니다. 별도 pstack 모드는 없습니다.

시작 프롬프트에는 번들 스킬을 표시하지 않습니다. 사용 가능한 스킬은 기존 명령 또는 `/skill:<id>`로 호출하거나 `skill://<id>`로 읽을 수 있습니다. [pstack 파생 목록](skills/superstack/references/pstack-catalog.md)의 스킬은 먼저 `/superstack`을 켜야 합니다. 별도로 설치한 스킬의 노출 설정은 바꾸지 않습니다. 상세 지침은 [skills/](skills/)에 있습니다. OMP 세션 기록과 요약은 네이티브 Eval `archive`(`help://eval/archive`)로 확인합니다.

## 프롬프트와 코드모드

슈퍼킷이 자체 관리하는 모델 프리셋을 메인 세션과 지원되는 자식 세션에 각각 적용합니다. 전문 역할·프로젝트 지침·권한·완료 프로토콜은 보존합니다. 커스텀 템플릿과 미지원 모델은 native 동작을 유지합니다. 명시적인 조사·계획 전용 요청에서는 prewalk를 잠시 억제하고, 구현 요청으로 전환하면 이 확장이 소유한 override만 복원합니다.

표시명이나 모델 ID·논리 ID의 모델 이름 부분에 `gemini`가 들어가면 대소문자와 관계없이 공통 [`gemini-4-argon` 프리셋](prompts/models/gemini.js)을 사용합니다. 공급자나 게이트웨이 이름만으로는 적용하지 않습니다. Senpi의 Argon 프롬프트와 OMO의 Gemini 워크플로 지침을 슈퍼킷에 맞게 반영하며, 실제 요청 모델은 바꾸지 않습니다.

Eval이 있는 요청에서는 같은 도구가 직접 노출돼 있어도, 단건을 포함한 일반 브리지 호출에 Eval을 우선하도록 안내합니다. Eval이 없으면 기존 호출 경로를 유지합니다. Google 형식에서는 요청에 실제로 노출된 도구를 기준으로 안내합니다. ACP 기반 Antigravity CLI는 도구 전송을 직접 관리하므로, 도구 선언을 수정하는 대신 세션 프롬프트에 조건부 Eval 지침을 넣습니다. 슈퍼킷은 도구를 숨기거나 스키마를 복제하거나 권한을 부여하지 않습니다.

- JS가 기본입니다. Python 라이브러리·API나 기존 셀 상태가 필요하거나 JS를 쓸 수 없을 때 Python을 사용합니다. 등록 도구는 `await tool["name"](args)`로 호출하고, 마운트된 명령의 도움말은 `tool.bash`로 봅니다.
- 일반 비동기 작업자는 현재 스키마에 맞춰 `tool.task`로 시작합니다. 블로킹 작업자는 사용량 집계를 위해 `task`를 직접 호출합니다. Windows에서 Python 커널 도구를 넘길 때도 셀을 끝낸 뒤 `task`를 직접 호출합니다. Prewalk의 모델 전환, 승인·대기·세션 제어·첨부는 네이티브 경로를 따릅니다. 마운트된 `propose`, `resolve`, `reject`는 Eval이 아닌 바깥쪽 `bash`에서 실행합니다.
- 독립적인 읽기·검색·조회는 병렬 실행할 수 있습니다. 변경·승인·대기·의존 호출은 순차 실행합니다.

**코드모드는 모델의 호출 방식을 유도하는 지침이며 샌드박스나 실행 보안 경계가 아닙니다.**

저장소 구조: [확장 진입점](index.ts), [요청 처리 및 모델 지침](src/request/), [SUPER 워크플로](src/workflows/). OMP 리소스는 `prompts/`, `skills/`, `agents/`에 있고, `upstream/`은 고정된 프런트엔드 원본과 생성 도구를 담습니다. Bun 테스트는 [`tests/unit/`](tests/unit/)에, 실제 OMP 검증은 `tests/*-host-check.ts`에 있습니다.

## Google AI Ultra 미포함

이 포크는 OMP Google AI Ultra 런타임 제공자와 그 독립 확장을 포함하지 않습니다. upstream 소스는 해당 OAuth 통합이 Google의 승인을 pi에 한정한다고 명시하며, gjc-superkit에 대한 별도 승인은 확인되지 않았습니다. 이는 미해결 승인 문제이며, 통합이 금지되었거나 Google이 거부했거나 손상되었다는 의미가 아닙니다. 전체 upstream 이력은 [`710f1d6`](https://github.com/dbc-hbin/omp-superkit/commit/710f1d6726d1199f727734cc3db67fff3d6b06e0)까지 이 포크의 Git 이력에 그대로 보존되며, 다른 OMP 기능과 네이티브 GJC 동작은 바뀌지 않습니다. 네이티브 GJC는 계속 `gjc/index.ts`만 로드합니다.

## 업데이트와 테스트

OMP의 메인 대화형 TUI가 시작되면 Superkit은 백그라운드에서 [GitHub Releases](https://github.com/snowykr/gjc-superkit/releases)를 확인합니다. 최신 안정 릴리스가 설치된 Superkit 버전보다 새로우면 해당 릴리스 링크를 표시합니다. 확인 결과는 UTC 날짜별로 캐시합니다. Git을 실행하거나, 사용자에게 묻거나, 설치 또는 자동 업데이트를 하지 않습니다. OMP를 `--offline`으로 시작하거나 `startup.checkUpdate`를 `false`로 설정하면 확인과 알림이 모두 꺼집니다.

저장소를 갱신한 뒤 고정된 서브모듈에서 frontend 참조를 다시 생성합니다.

```bash
git submodule update --init --recursive
bun upstream/materialize-frontend-refs.mjs
```

GitHub 소스 압축 파일에는 서브모듈과 생성 참조가 없습니다. Git 없이 배포할 때는 생성이 완료된 `skills/` 트리 전체를 복사합니다. 초기화와 upstream 갱신에는 네트워크가 필요하며, 참조 생성은 로컬에서 수행합니다.

[GPT‑6.2 Astra/Sol](prompts/models/gpt-6.2.ts)을 포함한 모델별 템플릿은 [prompts/models/](prompts/models/)에서 직접 수정합니다. [모델 라우팅](prompts/models/model-routing.js)이 별칭을 판별하고, [presets.ts](src/request/presets.ts)가 OMP의 활성 도구와 세션에 맞춰 템플릿을 조합합니다. OMO·Senpi에서 프리셋을 가져오거나 다시 생성하지 않습니다.

```bash
bun run check
bun run test:host
```

`test:host`는 매번 최신 정식 OMP를 찾아 공식 바이너리의 SHA-256을 검증한 뒤, 격리된 상태와 로컬 응답기로 실행합니다. 설치된 OMP는 바꾸지 않습니다. 하나만 확인하려면 `bun run test:host tests/super-host-check.ts --superstack-only`를 사용하세요. macOS의 `bun run test:host:release`도 같은 방식으로 최신 OMP를 선택하고 OMP 프로세스의 네트워크를 차단한 채 업데이트 알림을 검사합니다. 이 테스트는 통합·전송 경로를 확인하며, 외부 모델의 지침 준수까지 검증하지는 않습니다.

요청 단위 승인도 검증하려면 별도의 OMP `v19.4.5` 체크아웃(`0c829830874b67f7e2a7759126e42890ca4d44c3`)에 [`upstream/omp-19.4.5-guarded-message.patch`](upstream/omp-19.4.5-guarded-message.patch)를 적용하세요. 그곳에서 `bun install --frozen-lockfile`을 실행하고 같은 버전의 네이티브 애드온을 사용하세요(`bun run build:native`로 소스 빌드 가능). `bun /절대/경로/omp/packages/coding-agent/src/cli.ts "$@"`를 호출하는 실행 스크립트를 지정하면 설치된 OMP를 바꾸지 않아도 됩니다. 승인은 TUI 컨텍스트와 OMP의 모델 호출 전 훅 뒤에서 검사하며, 이후에 실행되는 공급자별 요청 훅까지 취소하는 기능은 아닙니다.

```bash
OMO_SUPER_GOAL_OMP=/absolute/path/to/launcher bun run test:host:guarded-goal
```

## 출처

프리셋 원본 출처와 [MIT 라이선스](prompts/models/LICENSE)는 [카탈로그](prompts/models/catalog.js)와 함께 보존합니다. 스킬 출처와 라이선스는 [Superstack 출처](skills/superstack/ATTRIBUTION.md)처럼 각 스킬의 attribution 파일에 기록합니다.
