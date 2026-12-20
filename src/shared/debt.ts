import { CustomTypeItem } from './types';

export type EntryFormMode = 'INCOME' | 'EXPENSE' | 'DEBT';

export function isDebtIncomeType(
  t?: Pick<CustomTypeItem, 'kind' | 'name'> | null,
): boolean {
  if (!t) return false;
  return t.kind === 'INCOME' && t.name.trim().toLowerCase() === 'debt';
}

export function isDebtRepaymentType(
  t?: Pick<CustomTypeItem, 'kind' | 'name'> | null,
): boolean {
  if (!t) return false;
  if (t.kind === 'INCOME') return false;
  const n = t.name.trim().toLowerCase();
  return n === 'debt repayment' || n === 'debt';
}

export function isAnyDebtType(
  t?: Pick<CustomTypeItem, 'kind' | 'name'> | null,
): boolean {
  return isDebtIncomeType(t) || isDebtRepaymentType(t);
}

export function findDebtIncomeType(
  types: CustomTypeItem[],
): CustomTypeItem | undefined {
  return types.find((t) => isDebtIncomeType(t));
}

export function findDebtRepaymentType(
  types: CustomTypeItem[],
): CustomTypeItem | undefined {
  return (
    types.find(
      (t) =>
        t.kind !== 'INCOME' &&
        t.name.trim().toLowerCase() === 'debt repayment',
    ) || types.find((t) => isDebtRepaymentType(t))
  );
}

export function getTypesForMode(
  types: CustomTypeItem[],
  mode: EntryFormMode,
  context: 'ledger' | 'todo',
  keepTypeId?: number,
): CustomTypeItem[] {
  if (mode === 'DEBT') {
    const fixed =
      context === 'ledger'
        ? findDebtIncomeType(types)
        : findDebtRepaymentType(types);
    return fixed ? [fixed] : [];
  }

  if (mode === 'INCOME') {
    const filtered = types.filter(
      (t) => t.kind === 'INCOME' && (!isDebtIncomeType(t) || t.id === keepTypeId),
    );
    return filtered.length > 0
      ? filtered
      : types.filter((t) => t.kind === 'INCOME');
  }

  // EXPENSE mode includes EXPENSE + SAVINGS outflows
  const filtered = types.filter(
    (t) =>
      (t.kind === 'EXPENSE' || t.kind === 'SAVINGS') &&
      (!isDebtRepaymentType(t) || t.id === keepTypeId),
  );
  return filtered.length > 0
    ? filtered
    : types.filter((t) => t.kind === 'EXPENSE' || t.kind === 'SAVINGS');
}

export function inferEntryModeFromType(
  typeItem: CustomTypeItem | undefined | null,
  context: 'ledger' | 'todo',
): EntryFormMode {
  if (!typeItem) return 'EXPENSE';
  if (context === 'ledger' && isDebtIncomeType(typeItem)) return 'DEBT';
  if (context === 'todo' && isDebtRepaymentType(typeItem)) return 'DEBT';
  if (typeItem.kind === 'INCOME') return 'INCOME';
  return 'EXPENSE';
}
