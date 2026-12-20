const common = require('./webpack.common.cjs')
const {merge} = require('webpack-merge')
const MinimizerPlugin = require('minimizer-webpack-plugin')

module.exports = merge(common, {
  mode: 'production',
  entry: {
    client: [
      './public/client.less',
      './src/client/index.tsx'
    ],
    'maplibre-gl-worker': 'maplibre-gl/dist/maplibre-gl-worker.mjs'
  },
  optimization: {
    // Webpack 5.114 minifies with its own built-in minifier by default. Its output breaks React:
    // createRoot().render() silently renders nothing. Terser's output works.
    minimizer: [new MinimizerPlugin({minify: MinimizerPlugin.terserMinify})]
  }
})
