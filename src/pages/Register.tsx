import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { returnPath } from '../auth/routes';
import { api, ApiError } from '../lib/api';
import { Alert } from '../components/ui';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { AuthLayout } from './AuthLayout';
import { GoogleSignIn } from './GoogleSignIn';
import { t } from '@/i18n';

/**
 * /register: signing up with an email. First only the email: a link is emailed to it. The link
 * (/register?email=&proof=) opens the rest one step at a time, name then password, and the
 * proof goes with the account to show the address is theirs.
 */
export default function Register() {
  const [params] = useSearchParams();
  const email = params.get('email');
  const proof = params.get('proof');
  return email && proof ? <FinishSignUp email={email} proof={proof} /> : <StartSignUp />;
}

const terms = <p className="mt-4 text-center text-xs text-tertiary">{t('By continuing, you agree to Wand’s Terms of Service and Privacy Policy.')}</p>;

const logInInstead = (
  <p className="mt-8 text-center text-sm text-tertiary">
    {t('Already have an account?')}{' '}
    <Link to="/login" className="font-semibold text-brand-secondary hover:text-brand-secondary_hover">
      {t('Log in')}
    </Link>
  </p>
);

/** The email, then "Check your email". */
function StartSignUp() {
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function send(to: string) {
    setError(null);
    setSubmitting(true);
    try {
      await api('/register/link', { method: 'POST', body: JSON.stringify({ email: to }) });
      setSentTo(to);
    } catch (err) {
      setError(err instanceof ApiError ? (err.errors?.email?.[0] ?? err.message) : t('Something went wrong. Try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(email);
  }

  if (sentTo) {
    return (
      <AuthLayout title={t('Check your email')} subtitle={t('We sent a link to {email}. Open it to finish signing up. It works for an hour.', { email: sentTo })}>
        <div className="flex flex-col gap-5">
          {error && <Alert>{error}</Alert>}
          <div className="flex gap-3">
            <Button size="lg" color="secondary" className="flex-1" isDisabled={submitting} onPress={() => setSentTo(null)}>
              {t('Use another email')}
            </Button>
            <Button size="lg" color="secondary" className="flex-1" isLoading={submitting} onPress={() => void send(sentTo)}>
              {t('Send it again')}
            </Button>
          </div>
        </div>
        {logInInstead}
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t('Get started')} subtitle={t('Create a new account')}>
      <GoogleSignIn />
      <form onSubmit={onSubmit} className="flex flex-col gap-5">
        <Input
          label={t('Email')}
          type="email"
          isRequired
          hideRequiredIndicator
          autoFocus
          autoComplete="email"
          value={email}
          onChange={(value) => {
            setEmail(value);
            setError(null);
          }}
          isInvalid={!!error}
          hint={error ?? undefined}
          placeholder={t('you@example.com')}
        />
        <Button type="submit" size="lg" isLoading={submitting} showTextWhileLoading className="mt-1 w-full">
          {t('Continue')}
        </Button>
      </form>
      {terms}
      {logInInstead}
    </AuthLayout>
  );
}

/** Opened from the emailed link: the name, then the password, then the account. */
const STEPS = ['name', 'password'] as const;

/** The step that holds each field, so a server error sends the user back to where it can be fixed. */
const STEP_OF_FIELD: Record<string, number> = { name: 0, password: 1, password_confirmation: 1 };

function FinishSignUp({ email, proof }: { email: string; proof: string }) {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', password: '', password_confirmation: '' });
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // The link itself was refused (run out, or an account already uses the email).
  const [linkError, setLinkError] = useState<string | null>(null);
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
      await register({ ...form, email, email_proof: proof });
      navigate(returnPath(), { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        const { email: emailError, email_proof: proofError, ...errors } = err.errors ?? {};
        if (emailError || proofError) {
          setLinkError((emailError ?? proofError)[0]);
          return;
        }
        setError(err.message);
        setFieldErrors(errors);
        const steps = Object.keys(errors).map((field) => STEP_OF_FIELD[field]).filter((s) => s !== undefined);
        if (steps.length) setStep(Math.min(...steps));
      } else {
        setError(t('Something went wrong. Try again.'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  // Laravel returns field errors as { email: ["..."] }; show the first message per field.
  const fe = (field: string) => fieldErrors[field]?.[0];

  if (linkError) {
    return (
      <AuthLayout title={t('This link no longer works')} subtitle={linkError}>
        <Button size="lg" className="w-full" onPress={() => navigate('/register', { replace: true })}>
          {t('Start again')}
        </Button>
        {logInInstead}
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t('Finish signing up')} subtitle={t('For {email}', { email })}>
      <form key={STEPS[step]} onSubmit={onSubmit} className="flex flex-col gap-5">
        <p className="text-sm font-medium text-tertiary">{t('Step {step} of {count}', { step: step + 1, count: STEPS.length })}</p>
        {error && !Object.keys(fieldErrors).length && <Alert>{error}</Alert>}
        {STEPS[step] === 'name' && (
          <Input
            label={t('Name')}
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
              label={t('Password')}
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
              label={t('Confirm password')}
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
              {t('Back')}
            </Button>
          )}
          <Button type="submit" size="lg" isLoading={submitting} showTextWhileLoading className="flex-1">
            {isLastStep ? (submitting ? t('Creating account…') : t('Create account')) : t('Continue')}
          </Button>
        </div>
      </form>
      {terms}
    </AuthLayout>
  );
}
