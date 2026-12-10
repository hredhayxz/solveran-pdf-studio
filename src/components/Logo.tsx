import type { SVGProps } from 'react';

/**
 * Solveran PDF Studio mark.
 *
 * A blue gradient tile holding a white page with a folded corner and a
 * signature stroke across it — the two things the product is about: documents
 * and editing them locally. Drawn as geometry rather than a bundled logo file
 * so it stays crisp at 16px, costs zero requests, and themes with the app.
 *
 * The same shapes are reproduced by `scripts/generate-icons.mjs` for the PNG
 * app icons, so the installed app and the site carry one identity.
 */
export function Logo({
  size = 40,
  className,
  title,
  ...rest
}: SVGProps<SVGSVGElement> & { size?: number; title?: string }) {
  return (
    <svg
      viewBox="0 0 512 512"
      width={size}
      height={size}
      className={className}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
      {...rest}
    >
      {title && <title>{title}</title>}
      <defs>
        <linearGradient id="solveran-mark-gradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#0b57d0" />
          <stop offset="100%" stopColor="#4c8dff" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="112" fill="url(#solveran-mark-gradient)" />
      <path
        d="M176 104h116l60 60v244a16 16 0 0 1-16 16H176a16 16 0 0 1-16-16V120a16 16 0 0 1 16-16Z"
        fill="#ffffff"
      />
      <path d="M292 104l60 60h-60Z" fill="#aecbfa" />
      <path
        d="M198 258c26-42 54 36 82-2s44-36 62-8"
        fill="none"
        stroke="#0b57d0"
        strokeWidth="24"
        strokeLinecap="round"
      />
      <path
        d="M198 330h116"
        stroke="#0b57d0"
        strokeWidth="20"
        strokeLinecap="round"
        opacity="0.25"
      />
    </svg>
  );
}