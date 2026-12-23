// English for every Korean sentence on the screen. tests/i18n.test.mjs fails when one is missing.
import app from './en/app.mjs';
import exercises from './en/exercises.mjs';
import measure from './en/measure.mjs';
import server from './en/server.mjs';

export default { ...exercises, ...measure, ...app, ...server };
