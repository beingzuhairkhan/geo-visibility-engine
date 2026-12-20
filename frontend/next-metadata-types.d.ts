// Next.js 14.2.35 ships the runtime metadata-interface.js without its declaration,
// while its generated App Router types import two type names from that path.
declare module 'next/dist/lib/metadata/types/metadata-interface.js' {
  export type ResolvingMetadata = any;
  export type ResolvingViewport = any;
}
