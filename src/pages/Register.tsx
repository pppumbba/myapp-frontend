import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { returnPath } from '../auth/routes';
import { ApiError } from '../lib/api';
import { Alert } from '../components/ui';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { AuthLayout } from './AuthLayout';
import { GoogleSignIn } from './GoogleSignIn';
import { t } from '@/i18n';

/** Sign-up goes one step at a time: email, then name, then the password. */
const STEPS = ['email', 'name', 'password'] as const;

/** The step that holds each field, so a server error sends the user back to where it can be fixed. */
const STEP_OF_FIELD: Record<string, number> = { email: 0, name: 1, password: 2, password_confirmation: 2 };

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', password_confirmation: '' });
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [submitting, setSubmitting] = useState(false);
  const isLastStep = step === STEPS.length - 1;

  function update(field: keyof typeof form) {
    return (value: string) => {
      setForm({ ...form, [field]: value });
      // A server error on this field no longer applies once the user changes it.
      if (fieldErrors[field]) setFieldErrors(({ [field]: _fixed, ...rest }) => rest);
    };
  }

  // Each step is its own form, so the browser checks that step's required fields before moving on.
  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isLastStep) {
      setStep(step + 1);
      return;
    }
    setError(null);
    setFieldErrors({});
    setSubmitting(true);
    try {
      await register(form);
      navigate(returnPath(), { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        const errors = err.errors ?? {};
        setError(err.message);
        setFieldErrors(errors);
        const steps = Object.keys(errors).map((field) => STEP_OF_FIELD[field]).filter((s) => s !== undefined);
        if (steps.length) setStep(Math.min(...steps));
      } else {
        setError(t("Something went wrong. Try again."));
      }
    } finally {
      setSubmitting(false);
    }
  }

  // Laravel returns field errors as { email: ["..."] }; show the first message per field.
  const fe = (field: string) => fieldErrors[field]?.[0];

  return (
    <AuthLayout title={t("Get started")} subtitle={t("Create a new account")}>
      {step === 0 && <GoogleSignIn />}
      <form key={STEPS[step]} onSubmit={onSubmit} className="flex flex-col gap-5">
        <p className="text-sm font-medium text-tertiary">{t('Step {step} of {count}', { step: step + 1, count: STEPS.length })}</p>
        {error && !Object.keys(fieldErrors).length && <Alert>{error}</Alert>}
        {STEPS[step] === 'email' && (
          <Input
            label={t("Email")}
            type="email"
            isRequired
            hideRequiredIndicator
            autoFocus
            autoComplete="email"
            value={form.email}
            onChange={update('email')}
            isInvalid={!!fe('email')}
            hint={fe('email')}
            placeholder={t("you@company.com")}
          />
        )}
        {STEPS[step] === 'name' && (
          <Input
            label={t("Name")}
            isRequired
            hideRequiredIndicator
            autoFocus
            autoComplete="name"
            value={form.name}
            onChange={update('name')}
            isInvalid={!!fe('name')}
            hint={fe('name')}
          />
        )}
        {STEPS[step] === 'password' && (
          <>
            <Input
              label={t("Password")}
              type="password"
              isRequired
              hideRequiredIndicator
              autoFocus
              autoComplete="new-password"
              value={form.password}
              onChange={update('password')}
              isInvalid={!!fe('password')}
              hint={fe('password')}
            />
            <Input
              label={t("Confirm password")}
              type="password"
              isRequired
              hideRequiredIndicator
              autoComplete="new-password"
              value={form.password_confirmation}
              onChange={update('password_confirmation')}
            />
          </>
        )}
        <div className="mt-1 flex gap-3">
          {step > 0 && (
            <Button type="button" color="secondary" size="lg" isDisabled={submitting} onPress={() => setStep(step - 1)} className="flex-1">
              {t("Back")}
            </Button>
          )}
          <Button type="submit" size="lg" isLoading={submitting} showTextWhileLoading className="flex-1">
            {isLastStep ? (submitting ? t("Creating account…") : t("Create account")) : t("Continue")}
          </Button>
        </div>
      </form>
      <p className="mt-8 text-center text-sm text-tertiary">
        {t('Already have an account?')}{' '}
        <Link to="/login" className="font-semibold text-brand-secondary hover:text-brand-secondary_hover">
          {t("Log in")}
        </Link>
      </p>
    </AuthLayout>
  );
}
