import { api } from './api';
import type { DataRow } from './dataApi';

/** The journal form (a form on gl_book) and its line form (on gl_book_dtl). */
export interface GlForms {
  journal_form_id: number;
  line_form_id: number;
}

/**
 * A form's gl field (data_type 'gl', backend GeneralLedger): the record's journal entry, kept
 * with the record. Its get meta (ref_meta_id) gives the lines for the form's values; the form
 * shows them through the journal's line form and sends them under the field's field_path.
 */
export const glApi = {
  /** Which forms the field shows its lines with. */
  field: (formId: number, paramId: number) => api<GlForms & { get_meta_id: number | null }>(`/metas/${formId}/gl/${paramId}`),
  /** The journal lines the field's get meta gives for these form values. Saves nothing. */
  lines: (formId: number, paramId: number, values: Record<string, unknown>) =>
    api<{ lines: DataRow[] }>(`/metas/${formId}/gl/${paramId}/lines`, { method: 'POST', body: JSON.stringify({ values }), notify: false }),
  /** The journal form, for the journal page (/gl/:id). */
  forms: () => api<GlForms>('/gl/forms'),
};
