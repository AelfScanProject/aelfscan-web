const path = require('node:path');
const { pbjs } = require('protobufjs-cli');
const compiler = require('next/dist/compiled/webpack/webpack');
compiler.init();

// Generate static decoders so the standalone recovery page never needs unsafe-eval.
pbjs.main(
  [
    '-t',
    'static-module',
    '-w',
    'commonjs',
    '--no-create',
    '--no-verify',
    '--no-convert',
    '--no-delimited',
    '-o',
    'src/maintenance/events.cjs',
    'src/maintenance/events.proto',
  ],
  (err) => {
    if (err) throw err;
    compiler.webpack(
      {
        mode: 'production',
        optimization: { minimize: false },
        entry: { receipt: './src/maintenance/receipt.mjs', balance: './src/maintenance/balance.mjs' },
        experiments: { outputModule: true },
        resolve: { fallback: { buffer: require.resolve('buffer/') } },
        output: {
          path: path.resolve('public/lookup'),
          filename: '[name].mjs',
          module: true,
          library: { type: 'module' },
        },
      },
      (error, stats) => {
        if (error) throw error;
        if (stats.hasErrors()) throw new Error(stats.toString({ all: false, errors: true }));
        console.log(stats.toString({ all: false, assets: true, warnings: true }));
      },
    );
  },
);
