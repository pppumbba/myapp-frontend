import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { Alert } from '../components/ui';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { AuthLayout } from './AuthLayout';
import { t } from '@/i18n';

/**
 * /forgot-password: asks for an email and sends a link to the Set password page. The answer is
 * the same whether or not an account uses the email, so the page says what to expect either way.
 */
export default function ForgotPassword() {
  const [params] = useSearchParams();
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await api('/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
      setSentTo(email);
    } catch (err) {
      setError(err instanceof ApiError ? (err.errors?.email?.[0] ?? err.message) : t('Something went wrong. Try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  const backToLogin = (
    <p className="mt-8 text-center text-sm text-tertiary">
      {t('Remembered it?')}{' '}
      <Link to="/login" className="font-semibold text-brand-secondary hover:text-brand-secondary_hover">
        {t('Log in')}
      </Link>
    </p>
  );

  if (sentTo) {
    return (
      <AuthLayout title={t('Check your email')} subtitle={t('If an account uses {email}, we sent it a link to choose a new password. The link works for an hour.', { email: sentTo })}>
        <Button size="lg" color="secondary" className="w-full" onPress={() => setSentTo(null)}>
          {t('Use another email')}
        </Button>
        {backToLogin}
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t('Forgot your password?')} subtitle={t("Enter your email and we'll send you a link to reset your password.")}>
      <form onSubmit={onSubmit} className="flex flex-col gap-5">
        {error && <Alert>{error}</Alert>}
        <Input
          label={t('Email')}
          type="email"
          autoComplete="email"
          isRequired
          hideRequiredIndicator
          value={email}
          onChange={setEmail}
          placeholder={t('you@example.com')}
        />
        <Button type="submit" size="lg" isLoading={submitting} showTextWhileLoading className="mt-1 w-full">
          {submitting ? t('Sending…') : t('Send link')}
        </Button>
      </form>
      {backToLogin}
    </AuthLayout>
  );
}
