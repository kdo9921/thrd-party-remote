# THR'd Party Remote

[English](README.md) · 한국어

Yamaha THR-II 시리즈를 위한 비공식 macOS 에디터입니다.

THR Remote에서 프리셋을 고르는 게 불편해서 손보다가 다른 기능도 하나둘 고쳐 봤습니다.

macOS에서 앱 언어가 한국어면 한국어로, 그 외에는 영어로 표시됩니다.

## 주요 기능

- 앰프, 캐비넷, 이펙터 시각화
- Yamaha, 아티스트, [커뮤니티 프리셋](https://docs.google.com/spreadsheets/d/1iCpzMCJel5KrscVNGrGS9esj6IM7rgZo2pEAmYHrj48/edit?gid=0#gid=0) 제공
- 사용자 프리셋 및 즐겨찾기 관리
- A/B 톤 비교

## 본체 음량

오른쪽 위 **GUITAR**는 기타 전체 음량을, **AUDIO**는 USB·AUX·Bluetooth 재생 음량을 조절합니다. 본체가 연결되면 노브를 위아래로 드래그하거나 선택 후 방향키로 조절하세요. 프리셋을 바꾸거나 AI 톤을 적용해도 이 두 값은 유지됩니다.

## AI Tone Designer

기본값인 **자동**은 현재 계정의 모델 목록에서 첫 번째 모델을 사용합니다. AI Tone Designer 상단에서 다른 모델을 선택하면 로그아웃하거나 앱을 종료할 때까지 계정별로 선택을 기억합니다.

상단 A/B 오른쪽의 ✨ 버튼에서 **Continue with ChatGPT**를 선택하고, 곡의 구간이나 원하는 분위기를 적어 보세요. 기타와 픽업을 함께 적으면 톤을 맞추는 데 도움이 됩니다. “고음만 조금 줄여 줘”처럼 추가로 요청할 수도 있습니다. **적용**을 누르면 현재 톤이 바뀝니다. 이전 설정으로 돌아가려면 **실행 취소**(⌘Z)를 누르세요.

이 기능은 [ChatGPT 플랜 사용 권한](https://developers.openai.com/siwc/token-sharing-open-source)이 있는 계정에서 선택적으로 사용할 수 있습니다. 생성할 때 입력한 내용과 톤 설정을 OpenAI에 보내며, 인증 정보는 Mac 키체인에 보관합니다.

## 지원 환경

- macOS
- Yamaha THR30II Wireless (테스트 완료)
- 기타 THR-II 시리즈도 호환될 것으로 예상하며, 확인 후 지원 목록에 추가할 예정입니다.

## 개발

이 프로젝트는 OpenAI Codex를 활용하여 개발했습니다.

## Disclaimer

본 프로젝트는 Yamaha Corporation과 제휴 관계가 없는 독립적인 비공식 프로젝트입니다. 언급된 모든 상표와 제품명의 권리는 각 소유자에게 있습니다.
