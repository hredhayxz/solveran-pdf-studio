import { Icon } from '../icons';
import { Reveal } from '../motion/Reveal';
import type { IconName } from '../icons';

/**
 * Developer & brand identity: who builds Solveran, and how to reach them.
 *
 * The avatar is bundled (`public/developer-avatar.png`) rather than hot-linked
 * from GitHub, so the section adds no third-party request and still renders
 * offline. Social handles differ per network by design: `amhredhay` on
 * Facebook, `hredhayxz` everywhere else.
 */

interface Social {
  name: string;
  icon: IconName;
  href: string;
  /** Shown in the tooltip/accessible name when it differs from the name. */
  handle: string;
}

const SOCIALS: readonly Social[] = [
  { name: 'GitHub', icon: 'github', href: 'https://github.com/hredhayxz', handle: 'hredhayxz' },
  { name: 'Facebook', icon: 'facebook', href: 'https://facebook.com/amhredhay', handle: 'amhredhay' },
  { name: 'LinkedIn', icon: 'linkedin', href: 'https://linkedin.com/in/hredhayxz', handle: 'hredhayxz' },
  { name: 'X', icon: 'x', href: 'https://x.com/hredhayxz', handle: 'hredhayxz' },
  { name: 'LeetCode', icon: 'leetcode', href: 'https://leetcode.com/u/hredhayxz', handle: 'hredhayxz' },
  {
    name: 'Codeforces',
    icon: 'codeforces',
    href: 'https://codeforces.com/profile/hredhayxz',
    handle: 'hredhayxz',
  },
  {
    name: 'Email',
    icon: 'mail',
    href: 'mailto:amhredhay102@gmail.com',
    handle: 'amhredhay102@gmail.com',
  },
];

export function DeveloperSection() {
  return (
    <section id="developer" className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 sm:py-24">
      <span className="inline-flex h-8 items-center gap-2 rounded-full bg-tertiary-container px-4 text-xs font-medium text-on-tertiary-container">
        About the developer
      </span>
      <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
        Built by a privacy-first engineer
      </h2>

      <Reveal className="mx-auto mt-10 max-w-2xl">
        <article className="rounded-lg border border-outline-variant bg-surface-container-low p-6 sm:p-8">
          <div className="flex items-center gap-4">
            <img
              src="/developer-avatar.png"
              alt="Md Alhaz Mondal Hredhay"
              width={64}
              height={64}
              loading="lazy"
              decoding="async"
              className="h-16 w-16 shrink-0 rounded-full border border-outline-variant bg-surface-container object-cover"
            />
            <div className="min-w-0">
              <h3 className="text-xl font-semibold">Md Alhaz Mondal Hredhay</h3>
              <p className="text-sm text-on-surface-variant">
                @hredhayxz — Software Engineer · Founder of{' '}
                <span className="text-on-surface">Solveran</span>
              </p>
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-on-surface-variant">
            Building privacy-first, high-performance engineering and utility
            products — including Solveran Pulse and Solveran PDF Studio.
            Everything ships with a simple promise: your data stays on your
            device.
          </p>

          <nav aria-label="Developer social profiles" className="mt-6">
            <ul className="flex flex-wrap gap-2">
              {SOCIALS.map((social) => {
                const external = social.href.startsWith('http');
                return (
                  <li key={social.name}>
                    <a
                      href={social.href}
                      aria-label={`${social.name} — ${social.handle}`}
                      title={`${social.name} · ${social.handle}`}
                      {...(external
                        ? { target: '_blank', rel: 'noopener noreferrer' }
                        : {})}
                      className="m3-state flex h-11 w-11 items-center justify-center rounded-full border border-outline-variant text-on-surface-variant transition-colors ease-emphasized hover:bg-surface-container hover:text-on-surface"
                    >
                      <Icon name={social.icon} size={19} />
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>
        </article>
      </Reveal>
    </section>
  );
}