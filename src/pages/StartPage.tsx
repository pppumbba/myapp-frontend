import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Building07, Plus } from '@untitledui/icons';
import { useAuth } from '../auth/AuthContext';
import { returnPath } from '../auth/routes';
import { customerApi } from '../lib/customerApi';
import { CustomerForms, useOpenCustomer } from '../components/CustomerForms';
import { Alert } from '../components/ui';
import { Badge } from '@/components/base/badges/badges';
import { Button } from '@/components/base/buttons/button';
import { AuthLayout } from './AuthLayout';
import { t } from '@/i18n';

/**
 * /start — after signing up or in without a customer to work in: pick one of the person's
 * customers, make a new (empty) one as its admin, or join one with an invite code an admin gave.
 * The account menu and the profile make or join another in a modal (CustomerModal) instead.
 */
export default function StartPage() {
  const { user, customer, customers, logout } = useAuth();
  const navigate = useNavigate();
  const opener = useOpenCustomer(() => navigate(customer ? '/' : returnPath(), { replace: true }));
  const { busy, error, open } = opener;

  async function onLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  const others = customers.filter((c) => c.id !== customer?.id);
  const [adding, setAdding] = useState(false);

  return (
    <AuthLayout
      title={others.length && !customer ? t("Pick a company") : t("Your company")}
      subtitle={customers.length ? t("Open one, or make a new one.") : t("Create your company, or join one with an invite code.")}
    >
      <div className="flex flex-col gap-6">
        {error && <Alert>{error}</Alert>}

        {others.length > 0 && (
          <ul className="flex flex-col gap-2" aria-label={t("Your companies")}>
            {others.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => open(`c${c.id}`, () => customerApi.open(c.id))}
                  className="flex w-full items-center gap-3 rounded-lg px-3.5 py-3 text-left ring-1 ring-secondary outline-focus-ring transition duration-100 ease-linear hover:bg-primary_hover focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Building07 className="size-5 shrink-0 text-fg-quaternary" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-primary">{c.name}</span>
                  {c.is_admin && (
                    <Badge type="pill-color" size="sm" color="brand">
                      {t('Admin')}
                    </Badge>
                  )}
                  <ArrowRight className="size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {/* With a company already: a New company button, opening the make-or-join forms under the list. */}
        {customers.length && !adding ? (
          <Button size="lg" color="secondary" iconLeading={Plus} className="w-full" onPress={() => setAdding(true)}>
            {t('New company')}
          </Button>
        ) : (
          <CustomerForms opener={opener} />
        )}

        <p className="text-center text-sm text-tertiary">
          {customer ? (
            <Button color="link-gray" size="sm" onPress={() => navigate(-1)}>
              {t('Back')}
            </Button>
          ) : (
            <>
              {t('Signed in as {email}.', { email: user?.email ?? '' })}{' '}
              <Button color="link-color" size="sm" onPress={onLogout}>
                {t('Log out')}
              </Button>
            </>
          )}
        </p>
      </div>
    </AuthLayout>
  );
}
