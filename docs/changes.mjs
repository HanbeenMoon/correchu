// What a person can do now that they could not do before, newest first. The one source: `node docs/make-changes.mjs` writes CHANGELOG.md and site/changes/index.html from it.
// Three to six sentences for each language, about the person and not about the code. A picture is a path in site/ without its ending; `looks`: it exists light and dark.
export default [
  {
    version: '3.1.0', date: '2026-12-24',
    ko: { title: '오늘 한 운동을 카드로 만들어요', text: [
      '운동을 마치면 그림이 있는 카드 한 장으로 만들어 인스타그램 게시물이나 스토리 크기로 저장해요. 한 달 달력도 되고, 맥에서는 선 모습을 잰 날도 돼요.',
      '별명과 장소, 몸을 잰 숫자는 내가 켜야만 카드에 들어가요. 통증과 메모는 켤 수도 없어요.',
      '3D 사람을 끌어서 돌려 보고, 콕 누르면 반응해요. 운동하거나 몸을 재는 동안에는 반응하지 않아요.',
      '3D 사람의 어깨와 팔이 더 자연스러워졌어요. 허리에 올린 손도 이제 몸에 닿아요.',
      '앱을 깔기 전에 10초 데모를 볼 수 있어요. 맥 앱에서는 화면 맨 위의 Correchu 메뉴에서 ‘샘플로 둘러보기’를 누르면 돼요. 둘 다 샘플로만 움직여서 내 기록과 섞이지 않아요.',
      '홈페이지에서 웹앱을 바로 시작할 수 있어요. 맥이 없어도 돼요. 앱 아이콘의 글자는 ‘주’에서 ‘추’로 바뀌었어요.',
    ] },
    en: { title: 'Turn today’s exercise into a card', text: [
      'When you finish, make one card with a picture of what you did and save it in the size of an Instagram post or story. A month of your calendar works too, and on the Mac a day you measured how you stand.',
      'Your nickname, the place and the numbers about your body are on the card only if you switch them on. Pain and notes cannot be put on it at all.',
      'Drag the 3D figure to turn it, and tap it to see it react. It does not react while you exercise or measure.',
      'Its shoulders and arms look more natural, and hands placed on the waist now touch the body.',
      'Watch a 10-second demo before you install anything. In the Mac app, choose “Look Around with Samples” from the Correchu menu at the top of the screen. Both run on samples only, so they never mix with your records.',
      'Start the web app straight from the home page. You do not need a Mac for it. The app icon now shows 추, the last letter of the new name in Korean.',
    ] },
    picture: { src: 'press/card-done-post', w: 1080, h: 1350, ko: '오늘 한 운동을 그림과 함께 담은 카드', en: 'A card with a picture of the exercise done today' },
  },
  {
    version: '3.0.1', date: '2026-12-24',
    ko: { title: '내 영상이 운동이 되고, 이름이 코렉추가 됐어요', text: [
      '유튜브나 쇼츠 링크, 영상 파일을 넣으면 내 운동이 돼요. 영상을 보는 동안 앱이 시간이나 횟수를 세 줘요.',
      '세 번 보여 주면 그다음부터는 카메라가 횟수를 세 줘요.',
      '운동을 모아 루틴을 만들고 요일마다 되풀이해요. 한 달 동안 한 운동과 할 운동이 달력에 그림으로 보여요.',
      '폰은 홈 화면에 추가하면 앱처럼 열려요. 맥이 없거나 인터넷이 끊겨도 오늘 운동과 달력을 쓸 수 있어요.',
      '운동하는 장소와 별명을 직접 정해요.',
      '주추에서 코렉추로 이름이 바뀌었어요. 쓰던 기록은 그대로 이어져요.',
    ] },
    en: { title: 'Your own videos become moves, and Juchu becomes Correchu', text: [
      'Add a YouTube or Shorts link or a video file, and it becomes a move of yours. Follow the video while the app keeps the time or the count.',
      'Show the camera a move three times and it counts for you from then on.',
      'Put moves together as a routine and repeat it on the days you choose. A calendar shows in pictures what you did and what is planned.',
      'Add the phone page to your home screen and it opens like an app. Today’s exercise and the calendar work without the Mac and without the internet.',
      'You choose the places where you exercise, and your nickname.',
      'The app used to be called Juchu. Your records carry on.',
    ] },
    picture: { src: 'plan', w: 1920, h: 1230, looks: true, ko: '한 달 동안 한 운동과 할 운동이 그림으로 보이는 달력', en: 'The calendar: a month of what was done and what is planned, in pictures' },
  },
  {
    version: '2.1.0', date: '2026-12-24',
    ko: { title: '매트에 누워서도 화면이 읽혀요', text: [
      '운동 중에 묻는 화면이 크게 뜨고, 버튼은 늘 같은 자리에 있어요.',
      '카메라 밖으로 나가면 어떻게 서야 다시 보이는지 알려 줘요.',
      '한 발로 설 때 들어 올린 쪽 골반이 크게 처지면 알려 줘요.',
      '카메라가 막혔을 때 맥 설정에서 어떤 스위치를 켜야 하는지 그림으로 보여 줘요.',
      '내 몸 화면의 숫자마다 무엇을 쟀는지 적혀 있어요.',
      '폰을 몸 어디에 댈지 맥이 알려 줘요.',
    ] },
    en: { title: 'Readable from the mat', text: [
      'Questions during a session fill the screen, and the buttons keep their places.',
      'When you leave the picture, the app says how to stand so that it sees you again.',
      'On one leg, it tells you when the hip of the lifted leg hangs far down.',
      'When the camera is blocked, a drawing shows which switch to turn on in System Settings.',
      'Every number under My body says what was measured.',
      'The Mac says where on your body to place the phone.',
    ] },
  },
  {
    version: '2.0.0', date: '2026-12-24',
    ko: { title: '처음 나왔어요', text: [
      '3D 사람이 보여 주는 집 운동 25가지를 따라 해요. 맥 카메라가 지켜보며 말로 알려 줘요.',
      '운동 전과 후의 내 모습을 나란히 봐요.',
      'QR 코드를 찍으면 폰이 옆에서 보는 카메라, 각도기, 리모컨이 돼요.',
      '원하면 내 맥 안에서만 도는 AI 모델을 받아 물어볼 수 있어요.',
      '그때 이름은 주추였어요.',
    ] },
    en: { title: 'The first version', text: [
      'Follow 25 home exercises shown by a 3D figure. The Mac’s camera watches and the app tells you what to do.',
      'See yourself before and after, side by side.',
      'Scan a QR code and your phone becomes a camera at your side, a tilt meter and a remote.',
      'If you want, download an AI model that runs only on your Mac, and ask it questions.',
      'It was called Juchu then.',
    ] },
  },
];
