import { Fragment, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-aria-components';
import { BrowserRouter, useHref, useNavigate } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './auth/AuthContext';
import { ThemeProvider } from './components/ThemeProvider';
import { bootLocale, useLocale } from './i18n';
import { siteHost } from './lib/siteApi';
import { registerPwa } from './lib/pwa';
import { installRubberBand } from './lib/rubberBand';
import { AnalyticsIdentity, startAnalytics } from './lib/analytics';
import { SiteHostApp } from './pages/sites/SiteView';
import { Notices } from './components/Notices';
import { CommandPaletteProvider } from './components/AppPalette';
import { FileViewerHost } from './render/FileViewer';
import './index.css';

/** Lets Untitled UI (React Aria) links navigate inside the app instead of reloading the page. */
function AriaRouter({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  return (
    <RouterProvider navigate={navigate} useHref={useHref}>
      {children}
    </RouterProvider>
  );
}

/** Draws the screens again in a new language: their text is translated as they render. */
function LocaleRoot({ children }: { children: ReactNode }) {
  const locale = useLocale();
  return <Fragment key={locale}>{children}</Fragment>;
}

// On a website's own domain the browser shows that site, not the app (see siteHost).
const host = siteHost();
if (!host) registerPwa();
// Scroll areas stretch past their edges and spring back, only when pushed on purpose (the app only, not websites).
if (!host) installRubberBand();
// Product analytics (PostHog), when VITE_POSTHOG_KEY is set: the app only, not customers' websites.
if (!host) startAnalytics();

bootLocale().finally(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BrowserRouter>
        <AriaRouter>
          <AuthProvider>
            <ThemeProvider>
              <LocaleRoot>
                {host ? (
                  <SiteHostApp host={host} />
                ) : (
                  // Ctrl/⌘ K opens the command palette on any page.
                  <CommandPaletteProvider>
                    <AnalyticsIdentity />
                    <App />
                    <Notices />
                    <FileViewerHost />
                  </CommandPaletteProvider>
                )}
              </LocaleRoot>
            </ThemeProvider>
          </AuthProvider>
        </AriaRouter>
      </BrowserRouter>
    </StrictMode>,
  ),
);
