// English for every Korean sentence on the screen. tests/i18n.test.mjs fails when one is missing.
import app from './en/app.mjs';
import count from './en/count.mjs';
import demo from './en/demo.mjs';
import exercises from './en/exercises.mjs';
import measure from './en/measure.mjs';
import own from './en/own.mjs';
import phone from './en/phone.mjs';
import plan from './en/plan.mjs';
import server from './en/server.mjs';
import setup from './en/setup.mjs';
import share from './en/share.mjs';

export default { ...exercises, ...measure, ...app, ...server, ...own, ...plan, ...phone, ...setup, ...count, ...share, ...demo };
