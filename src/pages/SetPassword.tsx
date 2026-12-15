import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { ApiError } from '../lib/api';
import { Alert } from '../components/ui';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { AuthLayout } from './AuthLayout';
import { t } from '@/i18n';

/**
 * /set-password?token=&email=: the link in the email an administrator's "Add user" sends, or the
 * one Forgot password sends. The person picks their password and is signed in.
 */
export default function SetPassword() {
  const { setPassword } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const email = params.get('email') ?? '';
  // A Forgot password link (its token starts r.) rather than an administrator's.
  const isReset = token.startsWith('r.');
  const [form, setForm] = useState({ password: '', password_confirmation: '' });
  const [error, setError] = useState<string | null>(token && email ? null : t('This link is not complete. Open it again from the email.'));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    setSubmitting(true);
    try {
      await setPassword({ token, email, ...form });
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        const { token: tokenError, ...rest } = err.errors ?? {};
        setError(tokenError?.[0] ?? (Object.keys(rest).length ? null : err.message));
        setFieldErrors(rest);
      } else {
        setError(t('Something went wrong. Try again.'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  const fe = (field: string) => fieldErrors[field]?.[0];

  return (
    <AuthLayout title={isReset ? t('Choose a new password') : t('Set your password')} subtitle={email ? t('For {email}', { email }) : t('Choose a password to sign in.')}>
      <form onSubmit={onSubmit} className="flex flex-col gap-5">
        {error && <Alert>{error}</Alert>}
        <Input
          label={t('Password')}
          type="password"
          isRequired
          hideRequiredIndicator
          autoComplete="new-password"
          value={form.password}
          onChange={(password) => setForm({ ...form, password })}
          isInvalid={!!fe('password')}
          hint={fe('password')}
        />
        <Input
          label={t('Confirm password')}
          type="password"
          isRequired
          hideRequiredIndicator
          autoComplete="new-password"
          value={form.password_confirmation}
          onChange={(password_confirmation) => setForm({ ...form, password_confirmation })}
        />
        <Button type="submit" size="lg" isLoading={submitting} isDisabled={!token || !email} showTextWhileLoading className="mt-1 w-full">
          {submitting ? t('Saving…') : isReset ? t('Save and log in') : t('Set password and log in')}
        </Button>
      </form>
      <p className="mt-8 text-center text-sm text-tertiary">
        {isReset ? t('Remembered it?') : t('Already set it?')}{' '}
        <Link to="/login" className="font-semibold text-brand-secondary hover:text-brand-secondary_hover">
          {t('Log in')}
        </Link>
      </p>
    </AuthLayout>
  );
}
