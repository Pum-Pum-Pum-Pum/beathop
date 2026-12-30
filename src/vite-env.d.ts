/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ENABLE_DATA_EXPORT?: string;
  readonly VITE_KOFI_URL?: string;
  readonly VITE_SITE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
