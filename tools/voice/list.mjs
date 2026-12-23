// node tools/voice/list.mjs: what the coach can say, as JSON { ko: { key: written }, en: … }. make.py reads it.
import EN from '../../shared/en.mjs';
import { LANGS, setLang } from '../../shared/i18n.mjs';
import { spoken } from '../../shared/spoken.mjs';

console.log(JSON.stringify(Object.fromEntries(LANGS.map((lang) => { setLang(lang, EN); return [lang, Object.fromEntries(spoken())]; }))));
