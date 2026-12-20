# 첫 연결 시험판 패키지 만들기

1. 압축을 푼 새 소스 폴더에서 npm ci --ignore-scripts로 의존성을 준비하고 npm test를 실행합니다. PC용 ZIP에는 0.9.4의 배포본과 동일한 실행 의존성 파일 683개만 허용합니다. npm 버전에 따라 추가 문서가 생긴다면 해당 버전의 배포 ZIP에서 node_modules만 새 빌드 폴더로 복사합니다. 내용이 다르면 빌드를 중지합니다.
2. [Node.js v26.15.1](https://nodejs.org/dist/v26.15.1/)의 darwin-arm64, darwin-x64 tar.gz와 win-arm64, win-x64 zip, SHASUMS256.txt와 SHASUMS256.txt.sig를 저장소 밖의 새 폴더에 준비합니다. [공식 릴리스 서명 검증 안내](https://github.com/nodejs/node#verifying-binaries)를 따라 신뢰할 수 있는 공개 키 모음 pubring.kbx도 그 폴더에 준비합니다. 개인 키는 사용하지 않습니다.
3. gpgv와 Python 3가 있는 기기에서 python3 packaging/node_runtime.py /path/to/downloads 실행 후 확인된 런타임과 각 LICENSE를 사용합니다. 각 운영체제에서도 바이너리의 서명을 확인합니다.
4. python3 packaging/bundle.py /path/to/empty-output을 실행합니다. 빈 출력 폴더를 사용합니다. PC용에는 해당 운영체제의 실행 파일, 소스용에는 소스와 빌드 지침을 담습니다. 출력 ZIP을 다시 읽고 원본 바이트와 대조해 SHA256SUMS.txt를 만듭니다.
5. 두 운영체제에서 각 ZIP을 풀고 시작, 설치 안내, 로그인 대기, 기기 연결, 선택 저장, 복구, 종료를 다시 확인합니다. 실행을 위한 OS 보호 설정을 끄지 않습니다.

Tailscale 설치 파일은 포함하지 않습니다. 설치를 요청한 경우에만 공식 [패키지 서버](https://pkgs.tailscale.com/stable/)에서 내려받습니다. 버전을 변경하면 installer.mjs의 파일 이름과 크기, SHA-256 및 배포자 검증 기준을 함께 확인해야 합니다. 사용자 등록, 승인함 상태, 임시 다운로드, 앱 서명 자료와 개인 설정은 배포 목록에 없습니다.
