/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ENABLE_DATA_EXPORT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
