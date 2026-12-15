import type { ReactNode } from 'react';
import { Logo } from '../components/AppShell';

/** The sign-in pages (log in, sign up, passwords, start): the logo top left, the form in the middle of the screen. */
export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-primary px-4 py-6 sm:px-12 sm:py-8">
      <Logo />
      <main className="flex flex-1 items-center justify-center">
        <div className="w-full max-w-90 py-12">
          <h1 className="text-display-xs font-semibold text-primary sm:text-display-sm">{title}</h1>
          <p className="mt-2 text-md text-tertiary">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </main>
    </div>
  );
}
