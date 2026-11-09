/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** API origin when the client is hosted separately, e.g. https://api.myshop.com (no trailing slash) */
  readonly VITE_API_URL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
