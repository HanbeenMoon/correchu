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
  // The accounts, without the @. While one is empty, nothing on the site, on the cards or in the documents shows a place for it.
  // This is the only place to fill in: `npm test` and the next build take care of the rest.
  social:Object.freeze({instagram:'',threads:'',x:''}),
});

const HOME={instagram:(name)=>`https://www.instagram.com/${name}/`,threads:(name)=>`https://www.threads.com/@${name}`,x:(name)=>`https://x.com/${name}`},SITES={instagram:'Instagram',threads:'Threads',x:'X'};
/** The accounts that exist: [{id,site,handle,url}]. */
export const accounts=(social=BRAND.social)=>Object.keys(SITES).filter((id)=>social[id]).map((id)=>({id,site:SITES[id],handle:`@${social[id]}`,url:HOME[id](social[id])}));
/** The one that stands on a card, or null. */
export const cardHandle=(social=BRAND.social)=>accounts(social)[0]?.handle??null;
