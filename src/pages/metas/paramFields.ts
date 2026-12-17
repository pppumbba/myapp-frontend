/**
 * Which of a param's optional settings each meta type reads, so the param dialog shows only
 * those. From what the views (render/*) and the backend use. A type missing here shows every
 * setting, and so does a setting that already has a value (see MetaParamsPanel).
 */
export type ParamSetting =
  | 'data_type'
  | 'ref_meta_id'
  | 'render_type'
  | 'default_value'
  | 'limits'
  | 'icon_cls'
  | 'is_select'
  | 'is_criteria'
  | 'is_primary'
  | 'is_label'
  | 'is_parent'
  | 'is_required';

const ALL_KNOWN = [
  'app', 'datagrid', 'form', 'calendar', 'gantt', 'map', 'tabs', 'get', 'workflow', 'dashboard', 'chart', 'statement', 'report',
  'excel_import', 'page', 'widget', 'widget_template', 'notification', 'workspace', 'matrix', 'stage_query', 'theme',
  'menu_style', 'structure', 'project',
];

/** Types that hold records or values (not menus, layouts or statuses). */
const NOT_DATA = ['app', 'tabs', 'dashboard', 'page', 'workspace', 'workflow'];

const USED: Record<ParamSetting, string[]> = {
  data_type: ALL_KNOWN.filter((type) => !NOT_DATA.includes(type)),
  ref_meta_id: ALL_KNOWN.filter((type) => type !== 'theme' && type !== 'menu_style'),
  render_type: ['datagrid', 'form', 'statement', 'matrix', 'report'],
  default_value: ['form', 'get', 'stage_query', 'excel_import', 'structure', 'report', 'widget', 'widget_template', 'chart', 'theme', 'menu_style'],
  limits: ['form', 'excel_import', 'structure', 'stage_query', 'get'],
  icon_cls: ['app', 'tabs', 'workspace', 'datagrid'],
  is_select: ['form', 'datagrid', 'calendar', 'gantt', 'map', 'statement', 'matrix', 'report', 'excel_import', 'stage_query', 'get', 'widget', 'structure', 'workspace'],
  is_criteria: ['datagrid', 'calendar', 'gantt', 'map', 'statement', 'matrix', 'report', 'structure'],
  is_primary: ['datagrid', 'form', 'calendar', 'gantt', 'map', 'statement', 'matrix', 'report', 'excel_import', 'get', 'stage_query', 'structure', 'workspace'],
  is_label: ['datagrid', 'form', 'report', 'workspace', 'structure', 'calendar', 'gantt', 'map', 'statement'],
  is_parent: ['datagrid'],
  is_required: ['form', 'excel_import', 'stage_query', 'get', 'structure', 'report'],
};

/** Whether a meta of this type reads the setting. */
export function typeUses(type: string | undefined, setting: ParamSetting): boolean {
  if (!type || !ALL_KNOWN.includes(type)) return true;
  return USED[setting].includes(type);
}
