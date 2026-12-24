// The one place that knows the product's name and addresses.
export const BRAND=Object.freeze({
  id:'correchu',
  name:'코렉추',
  nameEn:'Correchu',
  // The app was called Juchu until version 2. macOS ties the camera permission to this name, so it stays.
  bundleId:'io.github.hanbeenmoon.juchu',
  repo:'https://github.com/HanbeenMoon/correchu',
  // The number GitHub knows the repository by. It stays when the repository gets another name.
  repoId:1508894135,
  releases:'https://github.com/HanbeenMoon/correchu/releases',
  // Everything after # stays on the phone: it never reaches the server that hosts this page.
  phoneUrl:'https://hanbeenmoon.github.io/correchu/phone/',
  scheme:'app',
});
