// During migration the remaining offline converters still import the old
// rules. Resolve their balance requests to the same data as native builds,
// including inside transitive imports when balance.js does not exist.
const fs = require('node:fs');
const path = require('node:path');
module.exports = function buildCampaign(root, file, options) {
  const resolved = fs.realpathSync(file);
  const legacy = path.join(fs.realpathSync(root), 'src/simulation/balance.js');
  const esbuild = require(path.join(root, 'node_modules/esbuild'));
  return esbuild.build({...options, plugins: [{
    name: 'campaign-balance',
    setup(build) {
      build.onResolve({filter: /(^|\/)balance\.js$/}, args => {
        if (path.resolve(args.resolveDir,args.path) === legacy) return {path:resolved};
      });
      build.onLoad({filter: /\.json$/}, args => {
        if (args.path === resolved) return {
          loader: 'json', contents: '{"BALANCE":' + fs.readFileSync(resolved,'utf8') + '}'
        };
      });
    }
  }]});
};
