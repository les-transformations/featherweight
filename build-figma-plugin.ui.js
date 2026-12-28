module.exports = function (buildOptions) {
  return {
    ...buildOptions,
    define: {
      ...buildOptions.define,
      __PLUGIN_VERSION__: JSON.stringify(require('./package.json').version)
    },
    loader: {
      ...buildOptions.loader,
      '.woff2': 'base64'
    }
  }
}
