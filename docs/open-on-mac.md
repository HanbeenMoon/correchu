# 처음 여는 방법

[English](open-on-mac.en.md)

Apple 칩 맥, macOS 13 이상이 필요해요.

## 1. 받고 확인하기

[Releases](https://github.com/HanbeenMoon/correchu/releases/latest)에서 `Correchu-<버전>-arm64.dmg`와 `SHA256SUMS`를 받으세요. 터미널에서 다음을 실행하세요.

```sh
cd ~/Downloads
grep arm64.dmg SHA256SUMS | shasum -a 256 -c
```

`Correchu-3.0.0-arm64.dmg: OK`가 나오면 릴리스에 올라온 파일과 같아요. 다르게 나오면 열지 말고 지우세요.

GitHub CLI가 있으면 이 파일이 저장소의 자동 빌드에서 나왔는지도 확인할 수 있어요.

```sh
gh attestation verify Correchu-3.0.0-arm64.dmg --repo HanbeenMoon/correchu
```

3.0.0보다 앞선 릴리스는 옛 저장소 이름으로 확인해요. 파일 이름은 `juchu-mac-arm64.dmg`, 마지막은 `--repo HanbeenMoon/juchu`예요.

## 2. 설치하기

dmg를 열고 **코렉추**를 **응용 프로그램** 폴더로 끌어다 놓으세요. macOS를 영어로 쓰면 이름이 **Correchu**로 보여요.

### 2 버전(주추)을 쓰고 있었다면

1. 주추를 끄세요.
2. 코렉추를 위처럼 설치해요. 처음 켤 때 앱이 기록 폴더(`Juchu`)의 이름을 `Correchu`로 바꿔 이어서 써요. 복사하거나 지우지 않아요.
3. 옛 `Juchu.app`은 휴지통으로 옮기세요. 터미널 설치 스크립트를 쓰면 새 앱을 확인한 뒤 스스로 지워요.
4. 폰은 홈 화면의 옛 아이콘을 지우고 맥의 QR을 다시 찍어요.

## 3. 처음 열기

이 앱은 Apple의 공증을 받지 않았어요. 그래서 macOS가 처음 한 번 막아요.

1. **코렉추**를 여세요. 경고가 나오면 **완료**를 누르세요. **휴지통으로 이동**은 누르지 마세요.
2. **Apple 메뉴 > 시스템 설정 > 개인정보 보호 및 보안**을 열고 아래로 내려가세요.
3. **코렉추** 옆의 **그래도 열기**를 누르세요.
4. 경고가 다시 나오면 **열기**를 누르고, 암호를 물으면 입력하세요.

**그래도 열기** 버튼은 앱을 열어 본 뒤 한동안만 보여요. 안 보이면 앱을 한 번 더 열고 다시 가세요.

내려받은 곳이 위의 GitHub 저장소인지 확인한 뒤에만 여세요. Apple의 설명은 [여기](https://support.apple.com/ko-kr/102445)에 있어요.

## 4. 권한

- **카메라**: 운동할 때 움직임을 보려면 필요해요.
- **로컬 네트워크**: 폰을 연결할 때만 필요해요.

잘못 눌렀다면 **시스템 설정 > 개인정보 보호 및 보안 > 카메라**(또는 **로컬 네트워크**)에서 바꾸세요.

## 터미널로 설치하기

```sh
curl -fsSLO https://raw.githubusercontent.com/HanbeenMoon/correchu/main/install.sh
less install.sh
sh install.sh
```

먼저 내용을 읽어 보고 실행하세요. 이 스크립트는 최신 릴리스의 zip을 받아 SHA-256이 맞는지, 이 프로젝트의 인증서로 서명됐는지 확인한 뒤 설치해요. 터미널로 받은 파일에는 보통 위의 경고가 붙지 않아요. 곧, macOS의 첫 실행 검사를 거치지 않는다는 뜻이에요.
