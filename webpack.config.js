const { resolve } = require('path');
const { readdirSync } = require('fs');
var path = require('path');

const HtmlWebpackPlugin = require('html-webpack-plugin');
const { EsbuildPlugin } = require('esbuild-loader');
const { ProvidePlugin, BannerPlugin } = require('webpack');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');

const CopyPlugin = require('copy-webpack-plugin');

const isProd = process.env.NODE_ENV === 'production';
const isDevelopment = !isProd;

const SANDBOX_SUFFIX = '-sandbox';
function widgetFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = `${directory}/${entry.name}`;
    return entry.isDirectory() ? widgetFiles(file) : file.endsWith('.tsx') ? [file] : [];
  });
}

const config = {
  mode: isProd ? 'production' : 'development',
  entry: widgetFiles('./src/widgets').reduce((obj, el) => {
    const rel = path
      .relative('src/widgets', el)
      .replace(/\.[tj]sx?$/, '')
      .replace(/\\/g, '/');

    obj[rel] = el;
    obj[`${rel}${SANDBOX_SUFFIX}`] = el;
    return obj;
  }, {}),

  output: {
    clean: true,
    path: resolve(__dirname, 'dist'),
    filename: `[name].js`,
    publicPath: '',
  },
  resolve: {
    extensions: ['.js', '.jsx', '.ts', '.tsx'],
  },
  module: {
    rules: [
      {
        test: /\.(ts|tsx|jsx|js)?$/,
        loader: 'esbuild-loader',
        options: {
          loader: 'tsx',
          target: 'es2020',
          minify: false,
        },
      },
      {
        test: /\.css$/i,
        use: [
          isDevelopment ? 'style-loader' : MiniCssExtractPlugin.loader,
          { loader: 'css-loader', options: { url: false } },
          'postcss-loader',
        ],
      },
    ],
  },
  plugins: [
    isDevelopment
      ? undefined
      : new MiniCssExtractPlugin({
          filename: '[name].css',
        }),
    new HtmlWebpackPlugin({
      templateContent: `
      <!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body></body>
      <script type="text/javascript">
      const urlSearchParams = new URLSearchParams(window.location.search);
      const queryParams = Object.fromEntries(urlSearchParams.entries());
      const widgetName = queryParams["preview"] === "1" ? "deepseek_tutor" : queryParams["widgetName"];
      if (widgetName == undefined) {
        document.body.innerHTML = '<main style="font:16px/1.6 Segoe UI,sans-serif;max-width:640px;margin:60px auto;padding:24px"><h1>RemNote DeepSeek Tutor</h1><p>Server đã sẵn sàng. Trong RemNote, mở Settings → Plugins → Build → Develop from localhost, rồi nhập URL gốc của server này.</p><p>Không nhập đường dẫn /manifest.json làm URL cài đặt.</p><p><a href="?preview=1">Xem trước giao diện Tutor</a> · <a href="manifest.json">Kiểm tra manifest</a> · <a href="README.md">Hướng dẫn cài đặt</a></p></main>';
      } else if (/^[a-zA-Z0-9_/-]+$/.test(widgetName) && !widgetName.includes('..')) {
      ${isProd ? `if (widgetName === 'deepseek_tutor') { const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = widgetName + '${SANDBOX_SUFFIX}.css'; document.head.appendChild(css); }` : ''}
      const s = document.createElement('script');
      s.type = "module";
      s.src = widgetName+"${SANDBOX_SUFFIX}.js";
      document.body.appendChild(s);
      }
      </script>
    `,
      filename: 'index.html',
      inject: false,
    }),
    new ProvidePlugin({
      React: 'react',
      reactDOM: 'react-dom',
    }),
    new BannerPlugin({
      banner: (file) => {
        return !file.chunk.name.includes(SANDBOX_SUFFIX) ? 'const IMPORT_META=import.meta;' : '';
      },
      raw: true,
    }),
    new CopyPlugin({
      patterns: [
        { from: 'public', to: '' },
        { from: 'README.md', to: '' },
      ],
    }),
  ].filter(Boolean),
};

if (isProd) {
  config.optimization = {
    minimize: isProd,
    minimizer: [new EsbuildPlugin()],
  };
} else {
  // for more information, see https://webpack.js.org/configuration/dev-server
  config.devServer = {
    host: '127.0.0.1',
    allowedOrigins: ['https://www.remnote.com', 'https://remnote.com', 'https://app.remnote.com'],
    // Prefer 8080 and use the next available port if it is already occupied.
    port: 'auto',
    open: true,
    hot: false,
    liveReload: true,
    compress: true,
    watchFiles: ['src/*'],
    headers: {
      'Access-Control-Allow-Headers': 'baggage, sentry-trace',
      'Access-Control-Allow-Private-Network': 'true',
    },
  };
}

module.exports = config;
