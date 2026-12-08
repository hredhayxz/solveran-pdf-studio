import type { JSX as ReactJSX, SVGProps } from 'react';

/**
 * Inline Material Symbols-style icon set — zero font downloads, zero extra
 * requests, fully offline. Every icon is a 24×24 filled path inheriting
 * `currentColor`.
 */

export type IconName =
  | 'edit'
  | 'draw'
  | 'signature'
  | 'redact'
  | 'form'
  | 'image'
  | 'lock-open'
  | 'lock'
  | 'merge'
  | 'compress'
  | 'convert'
  | 'ocr'
  | 'upload'
  | 'shield'
  | 'bolt'
  | 'cloud-off'
  | 'install'
  | 'github'
  | 'link'
  | 'keyboard'
  | 'check'
  | 'code';

const PATHS: Record<IconName, string> = {
  edit: 'M3 17.25V21h3.75L17.8 9.94l-3.75-3.75L3 17.25Zm17.71-9.96a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83Z',
  draw: 'M13.5 3c-1.1 0-2 .9-2 2 0 .35.09.68.25.96C9.4 6.72 7.5 9.1 7.5 12c0 1.5-.7 2.5-1.65 3.4.44.3.98.6 1.65.6.55 0 .92-.2 1.55-.5.75-.35 1.7-.75 3.2-.75 2.14 0 3.56.83 4.5 1.55A8 8 0 0 0 13.5 3Zm6.65 15.11-1.42-1.41c.32-.35.63-.72.91-1.1l1.48 1.47a7.5 7.5 0 0 1-.97 1.04ZM4 13.5A1.5 1.5 0 0 1 5.5 12 1.5 1.5 0 0 1 4 13.5Zm-2 3A2.5 2.5 0 0 0 4.5 14 2.5 2.5 0 0 0 2 16.5Zm18.5.5a2 2 0 0 0-2 2c0 1.1.9 2 2 2s2-.9 2-2-.9-2-2-2Z',
  signature: 'M12 3c-1.66 0-3 1.34-3 3v6.3l-2.55-2.05c-.6-.48-1.44-.48-2.04 0-.75.6-.85 1.7-.25 2.44L8.5 18H4v2h6.5c2.49 0 4.5-2.01 4.5-4.5V6c0-1.66-1.34-3-3-3Zm7.24 1.76-1.41 1.42A8.9 8.9 0 0 1 20 12v4h2v-4c0-2.63-1-5.21-2.76-7.24Z',
  redact: 'M4 4h16v3.5H4V4Zm0 5.75h16v3.5H4v-3.5ZM4 17h16v3H4v-3Zm3-5.75h10v3.5H7v-3.5Z',
  form: 'M4 4h16a1 1 0 0 1 1 1v4h-2V6H5v3H3V5a1 1 0 0 1 1-1Zm0 7h7v2H5.5v3H11v2H4v-7Zm9 0h7v7h-7v-7Zm2 2v3h3v-3h-3ZM3 19h18v1.5H3V19Z',
  image: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm0 2v10.5l3.5-3.5 3 3L16 10l3 3V5H5Zm3.5 2A1.5 1.5 0 1 1 7 8.5 1.5 1.5 0 0 1 8.5 7Z',
  'lock-open': 'M12 3a4 4 0 0 0-4 4h2a2 2 0 1 1 4 0v3H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-4V7a4 4 0 0 0-2-4Zm6 9v7H6v-7h12Zm-6 2a1.5 1.5 0 0 0-.5 2.91V19h1v-2.09A1.5 1.5 0 0 0 12 14Z',
  lock: 'M12 3a4 4 0 0 0-4 4v2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-2V7a4 4 0 0 0-4-4Zm-2 6V7a2 2 0 1 1 4 0v2h-4Zm6 2v7H6v-7h12Zm-6 2a1.5 1.5 0 0 0-.5 2.91V19h1v-2.09A1.5 1.5 0 0 0 12 14Z',
  merge: 'M4 4h7v2H6v5H4V4Zm13 0h3v7h-2V6h-1V4ZM4 13h2v5h5v2H4v-7Zm9 0h7v7h-7v-2h5v-3h-5v-2ZM11 4h2v3h-2V4Zm0 13h2v3h-2v-3Z',
  compress: 'M12 2 8 6h3v4h2V6h3l-4-4Zm0 20 4-4h-3v-4h-2v4H8l4 4ZM2 11h7v2H2v-2Zm13 0h7v2h-7v-2Z',
  convert: 'M7 3 3 7h3v4h2V7h3L7 3Zm10 10 4-4h-3V5h-2v4h-3l4 4ZM3 17h8v2H3v-2Zm10 0h8v2h-8v-2ZM3 20.5h5v1H3v-1Zm7 0h11v1H10v-1Z',
  ocr: 'M4 4h6v2H6v4H4V4Zm10 0h6v6h-2V6h-4V4ZM4 14h2v4h4v2H4v-6Zm14 0h2v6h-6v-2h4v-4ZM7 11h10v2H7v-2Z',
  upload: 'M11 3h2v8.17l2.59-2.58L17 10l-5 5-5-5 1.41-1.41L11 11.17V3Zm-6 14h14v4H5v-4Zm12 2H7v-2h10v2Z',
  shield: 'M12 2 4 5v6c0 5.25 3.4 9.74 8 11 4.6-1.26 8-5.75 8-11V5l-8-3Zm0 2.23 6 2.25v4.52c0 4.1-2.46 7.9-6 9.23-3.54-1.33-6-5.13-6-9.23V6.48l6-2.25ZM12 7a2 2 0 0 0-1 3.73V13h2v-2.27A2 2 0 0 0 12 7Zm-4 7.5c.9.9 2.1 1.5 4 1.5s3.1-.6 4-1.5v1.62c-.9.9-2.1 1.38-4 1.38s-3.1-.48-4-1.38V14.5Z',
  bolt: 'M11 21h-1l1-7H7.5c-.88 0-.33-.75-.31-.78C8.48 10.94 10.42 7.54 13.01 3h1l-1 7h3.51c.4 0 .62.19.4.66C12.97 17.55 11 21 11 21Z',
  'cloud-off': 'M3.27 2 22 20.73 20.73 22l-2.4-2.4A6 6 0 0 1 16 20.5H7a5 5 0 0 1-.93-9.92L2 6.54 3.27 2ZM5 13a3 3 0 0 0 2 5.5h9.23l-9.9-9.9A5 5 0 0 0 5 13Zm14.66 3.24L21 14.9A5 5 0 0 0 16.9 6H13a5 5 0 0 0-3.53 1.46l1.42 1.42A3 3 0 0 1 13 8h4a3 3 0 0 1 2.66 4.24Z',
  install: 'M11 3h2v8.17l2.59-2.58L17 10l-5 5-5-5 1.41-1.41L11 11.17V3Zm-6 14h14v4H5v-4Zm12 2H7v-2h10v2Z',
  github: 'M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.9-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.1.39-1.99 1.03-2.69-.1-.26-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.58 9.58 0 0 1 5 0c1.91-1.3 2.75-1.02 2.75-1.02.55 1.37.2 2.38.1 2.64.64.7 1.03 1.6 1.03 2.69 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2Z',
  link: 'M10.59 13.41a1 1 0 0 1 0-1.41l3.41-3.41a4 4 0 0 1 5.66 5.66l-1.42-1.42a2 2 0 1 0-2.83-2.83L12 13.41a1 1 0 0 1-1.41 0Zm2.83-2.82a1 1 0 0 1 0 1.41L10 15.41a4 4 0 1 1-5.66-5.66l1.42 1.42a2 2 0 1 0 2.83 2.83L12 10.59a1 1 0 0 1 1.42 0Z',
  keyboard: 'M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Zm1 2v2h2V8H5Zm4 0v2h2V8H9Zm4 0v2h2V8h-2Zm4 0v2h2V8h-2ZM5 12v2h2v-2H5Zm4 0v2h6v-2H9Zm8 0v2h2v-2h-2ZM7 15v1.5h10V15H7Z',
  check: 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2Z',
  code: 'M9.4 16.6 4.8 12l4.6-4.6L8 6l-6 6 6 6 1.4-1.4Zm5.2 0 4.6-4.6-4.6-4.6L16 6l6 6-6 6-1.4-1.4Z',
};

interface IconProps extends SVGProps<SVGSVGElement> {
  /** Known icon name; unknown names fall back to the generic code glyph. */
  name: string;
  size?: number;
}

export function Icon({ name, size = 24, ...rest }: IconProps) {
  const path = (PATHS as Record<string, string>)[name] ?? PATHS.code;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <path d={path} />
    </svg>
  );
}

export function getIcon(name: string): (props: { size?: number }) => ReactJSX.Element {
  return ({ size = 24 }) => <Icon name={name} size={size} />;
}
