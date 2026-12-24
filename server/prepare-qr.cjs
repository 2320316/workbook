// Serve these pinned libraries from the app's origin, including when the device is offline.
const esbuild = require('esbuild');
for (const [name, exportName] of [
  ['qrcode-generator', 'qrcode'],
  ['jsqr', 'jsQR'],
]) {
  esbuild.buildSync({
    entryPoints: [require.resolve(name)],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    globalName: exportName,
    minify: true,
    outfile: 'public/vendor/' + exportName + '.js',
  });
}
