import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** GitHub Pages cannot send headers, so the web version carries its rules in the page. Boards must not leave the browser. */
const webPage: Plugin = {
  name: 'web-page',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: "default-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; img-src 'self' data:" }, injectTo: 'head-prepend' },
    { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head' },
    { tag: 'meta', attrs: { name: 'robots', content: 'noindex' }, injectTo: 'head' },
  ],
}

export default defineConfig(({ mode, command }) => {
  const web = mode === 'web'
  return {
    base: web ? '/visual-board/' : '/',
    plugins: [react(), ...(web && command === 'build' ? [webPage] : [])],
    build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  }
})
