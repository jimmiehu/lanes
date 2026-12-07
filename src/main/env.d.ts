/** A script bundled at build time into one string: `agentScript` in electron.vite.config.ts. */
declare module '*?agent' {
  const script: string
  export default script
}
