/** True in the web version, which has no server and keeps boards in this browser. Set by `vite build --mode web`. */
export const WEB: boolean = import.meta.env.MODE === 'web'

/** The web version is served from one static page, so its addresses live after the #. */
export const currentPath = () => (WEB ? location.hash.slice(1) || '/' : location.pathname)
export const linkTo = (path: string) => (WEB ? '#' + path : path)
