[![English](https://img.shields.io/badge/English-README-134538)](README.md) [![한국어](https://img.shields.io/badge/한국어-README-E985A2)](README.ko.md)

# CMDS Share
Obsidian 노트를 웹페이지로 발행하고, 공유 전에 호스팅과 개인정보 범위를 선택합니다.

**버전 2.5.7 | 커뮤니티 플러그인에서 설치할 수 있습니다.**

Obsidian 1.7.2 이상 | 데스크톱과 모바일.

## 주요 활용
- 재공유 때 암호화와 기존 만료 시각을 유지합니다. CMS의 **Needs attention**에서 확인이 필요한 기록을 검토하세요.
- 명령 팔레트에서 노트를 발행/갱신하고 링크를 복사합니다.
- 노트뿐 아니라 Excalidraw 드로잉, 캔버스(이동·확대 뷰어), Bases(평가된 표·카드)도 공유합니다. Base는 공개할 뷰를 고를 수 있고, 독자는 Obsidian처럼 내용에 맞춘 표를 보면서 줄바꿈 전환·열 너비 조절·행 펼치기를 할 수 있습니다.
- 공유된 모든 파일(노트·Base·캔버스·드로잉)의 뷰 헤더에 지구본 버튼이 생겨 URL 확인과 열기·복사·재공유·공유 해제를 바로 할 수 있습니다.
- 노트 제목을 페이지 제목으로 표시합니다(선택; 본문이 H1으로 시작하면 생략).
- 기본 GitHub Pages 또는 호환 관리형/자체 백엔드를 선택합니다.
- 목차, 테마 전환, Markdown 복사/다운로드를 독자에게 제공합니다.
- 내 Obsidian 테마 그대로 공유할 수 있습니다: **색상만** 또는 테마·스니펫·Style Settings를 고정 스냅샷으로 담는 **전체 모양**. 라이트/다크/독자 선택 모드도 고를 수 있습니다.
- Mermaid 도식을 [Pele](https://github.com/obsidianmd/pele)로 그립니다(버전 고정, 라이트/다크를 다시 그리지 않고 따라가는 SVG). Pele가 그리지 못하는 도식은 Mermaid로 대신 그립니다.
- 노트에서 바로 공유를 제어합니다: 공유 속성 체크를 해제하면 페이지를 내리고(거버넌스 서버에서는 다시 체크하면 복구), 링크 속성 옆에 재공유·복사·공유 해제 버튼이 붙습니다.
- 노트 암호화를 선택할 수 있으며 거버넌스 기능은 선택한 호스트에 따라 다릅니다.

## 설치와 첫 사용
**커뮤니티 설치:** 설정 → 커뮤니티 플러그인 → 탐색 → **CMDS Share** → 설치 → 활성화.

**수동 설치:** [최신 릴리스](https://github.com/johnfkoo951/cmds-share/releases/latest)의 `main.js`, `manifest.json`, `styles.css`를 `<vault>/.obsidian/plugins/cmds-share/`에 넣고 다시 로드한 뒤 활성화합니다. 기존 설정을 백업하고 다른 사용자의 `data.json`을 복사하지 않습니다.

비민감 예제를 준비합니다. GitHub Pages의 **공개 저장소** 설정을 검토하고 연결을 시험한 뒤 **Share current note to web**를 실행합니다. Pages 빌드를 기다리고 로그아웃한 브라우저에서 페이지와 원문을 확인합니다.

## 설명서
- [English user guide](docs/guide.md)
- [한국어 사용설명서](docs/guide.ko.md)
- [Web manual](https://apps.cmdspace.work/plugins/cmds-share/)
- [Product family](https://apps.cmdspace.work/plugins/)
- [Issues and support](https://github.com/johnfkoo951/cmds-share/issues)

## 개인정보와 한계
GitHub Pages는 공개 저장소를 사용합니다. 암호화 노트도 이미지와 드로잉 폰트는 **평문 업로드**합니다. Base를 공유하면 필터에 걸린 모든 행이 공개되므로 결과를 먼저 확인하세요. 서버 만료 강제, 조회수, 철회/복구는 모든 호스트의 공통 기능이 아닙니다. CMDSPACE 관리형 인스턴스는 초대제입니다.

## 개발
```sh
npm ci
npm test
npm run build
```
로컬 개발용 플러그인 파일을 빌드합니다.

## 제작자와 라이선스
**Yohan Koo (CMDSPACE)**, https://cmdspace.work. **MIT**, [LICENSE](LICENSE).
공유 페이지의 도식은 [Pele](https://github.com/obsidianmd/pele)(MIT, Obsidian)가 그리며, `vendor/cmds-pele/cmds-pele.version.json`에 고정한 버전을 jsDelivr에서 불러옵니다.
