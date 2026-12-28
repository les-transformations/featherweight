/** Font files are built into the plugin as base64, see build-figma-plugin.ui.js */
declare module '*.woff2' {
  const base64: string
  export default base64
}
