// Records the Google Fonts CSS URLs next/font asks for (see fonts.mjs).
// Every lookup is appended to FONT_RECORD_FILE and answered with empty CSS.
const fs = require('node:fs');
module.exports = new Proxy({}, {
  get(_, url) {
    if (typeof url === 'string' && url.startsWith('https://')) fs.appendFileSync(process.env.FONT_RECORD_FILE || '/tmp/font-urls.txt', `${url}\n`);
    return '/* recorded */';
  },
});
