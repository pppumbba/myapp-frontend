import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { useAuthProviders } from '../lib/authProviders';
import type { Feature } from '../lib/accessApi';
import { t } from '@/i18n';
import { FullPageLoader } from "../components/LogoLoader";

const RETURN_KEY = 'return_to';

/**
 * Where to go after signing in: the page that sent the user to log in (e.g. a link a director or
 * colleague was sent), else home. Kept in sessionStorage so it survives the trip through Google.
 */
export function returnPath(): string {
  try {
    const path = sessionStorage.getItem(RETURN_KEY);
    // Only a page of this app, never another site.
    return path && path.startsWith('/') && !path.startsWith('//') ? path : '/';
  } catch {
    return '/';
  }
}

function setReturnPath(path: string | null) {
  try {
    if (path) sessionStorage.setItem(RETURN_KEY, path);
    else sessionStorage.removeItem(RETURN_KEY);
  } catch {
    // Storage can be blocked; signing in then goes home.
  }
}

/** Sends a signed-out user to /login, remembering this page to come back to. */
function ToLogin() {
  const { pathname, search } = useLocation();
  if (pathname !== '/') setReturnPath(pathname + search);
  return <Navigate to="/login" replace />;
}

/** Forgets the page to return to once the user is on it. */
function Arrived({ children }: { children: ReactNode }) {
  const { pathname, search } = useLocation();
  if (returnPath() === pathname + search) setReturnPath(null);
  return <>{children}</>;
}

/** Only signed-in users may see this. Others go to /login; those without a customer yet, to /start. */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, customer, loading } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (!user) return <ToLogin />;
  if (!customer) return <ToStart />;
  return <Arrived>{children}</Arrived>;
}

/**
 * Home (/): signed in, the user's home as ProtectedRoute gives it; signed out, the public front
 * page, except in the single edition (no sign-up), where it goes to sign in as before.
 */
export function HomeRoute({ children, landing }: { children: ReactNode; landing: ReactNode }) {
  const { user, loading } = useAuth();
  const providers = useAuthProviders();
  if (loading) return <FullPageSpinner />;
  if (user) return <ProtectedRoute>{children}</ProtectedRoute>;
  if (!providers) return <FullPageSpinner />;
  return providers.register ? <>{landing}</> : <ToLogin />;
}

/** Signed in, with or without a customer: picking, making or joining one. */
export function SignedInRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (!user) return <ToLogin />;
  return <>{children}</>;
}

/** A signed-in person without a customer picks, makes or joins one first, then comes back here. */
function ToStart() {
  const { pathname, search } = useLocation();
  if (pathname !== '/') setReturnPath(pathname + search);
  return <Navigate to="/start" replace />;
}

/** Only admins: the builder and user management. Others go home. */
export function AdminRoute({ children }: { children: ReactNode }) {
  const { user, customer, isAdmin, loading } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (!user) return <ToLogin />;
  if (!customer) return <ToStart />;
  if (!isAdmin) {
    setReturnPath(null);
    return <Navigate to="/" replace />;
  }
  return <Arrived>{children}</Arrived>;
}

/** Only admins and builders, or with a feature only those whose roles give it. Others go home. */
export function BuilderRoute({ feature, children }: { feature?: Feature; children: ReactNode }) {
  const { user, customer, isBuilder, hasFeature, loading } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (!user) return <ToLogin />;
  if (!customer) return <ToStart />;
  if (feature ? !hasFeature(feature) : !isBuilder) {
    setReturnPath(null);
    return <Navigate to="/" replace />;
  }
  return <Arrived>{children}</Arrived>;
}

/** Signed-in users are sent away from login and register: back to where they were going. */
export function GuestRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (user) return <Navigate to={returnPath()} replace />;
  return <>{children}</>;
}

/** Sign-up: in the single edition there is none, so it goes to the login page. */
export function SignUpRoute({ children }: { children: ReactNode }) {
  const providers = useAuthProviders();
  if (!providers) return <FullPageSpinner />;
  if (!providers.register) return <Navigate to="/login" replace />;
  return <GuestRoute>{children}</GuestRoute>;
}

/** Many-customer pages (invite codes, making or joining a customer): home in the single edition. */
export function MultiOnlyRoute({ children }: { children: ReactNode }) {
  const providers = useAuthProviders();
  if (!providers) return <FullPageSpinner />;
  if (providers.single) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function FullPageSpinner() {
  return (
    <FullPageLoader />
  );
}
