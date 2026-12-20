// The backend service's entry on Vercel (see vercel.json).
//
// Vercel checks that the entry file exists before it builds, and the bundle only exists after `npm run build`, so this
// small committed file hands over to it. `npm run build` bundles the whole Express app into dist/app.js
// (scripts/bundle-for-vercel.mjs). Both files are plain CommonJS, so nothing depends on the package's "type": "module"
// reaching the deployed function, which is what stopped the first deployment.
module.exports = require('./dist/app.js');
