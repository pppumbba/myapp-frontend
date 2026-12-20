import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from '@untitledui/icons';
import { Button } from '@/components/base/buttons/button';
import { Alert } from '../components/ui';
import { ApiError } from '../lib/api';
import { glApi, type GlForms } from '../lib/glApi';
import { FormView } from '../render/FormView';
import { t } from '@/i18n';

/**
 * A journal entry on a page of its own (/gl/new, /gl/:id): the journal form (the form on
 * gl_book) with its lines and each sub number's debit, credit and difference under them. The
 * journal list's Add and Edit open it; saving a new entry moves to that entry's address.
 */
export default function GlJournalPage() {
  const { id = 'new' } = useParams();
  const navigate = useNavigate();
  const [forms, setForms] = useState<GlForms | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isNew = id === 'new';

  useEffect(() => {
    let live = true;
    glApi.forms().then(
      (f) => live && setForms(f),
      (err) => live && setError(err instanceof ApiError ? err.message : t('The journal could not be loaded.')),
    );
    return () => {
      live = false;
    };
  }, []);

  const back = () => (window.history.length > 1 ? navigate(-1) : navigate('/'));

  return (
    <div className="mx-auto w-full max-w-6xl">
      <div className="mb-4">
        <Button size="sm" color="link-gray" iconLeading={ArrowLeft} onPress={back}>
          {t('Back')}
        </Button>
      </div>
      {error ? (
        <Alert>{error}</Alert>
      ) : !forms ? (
        <div aria-hidden="true" className="h-72 animate-pulse rounded-xl bg-primary shadow-md motion-reduce:animate-none" />
      ) : (
        <FormView
          key={id}
          metaId={forms.journal_form_id}
          recordId={isNew ? null : id}
          onSaved={(row) => {
            if (isNew && row.id != null) navigate(`/gl/${row.id}`, { replace: true });
          }}
          onCancel={back}
        />
      )}
    </div>
  );
}
