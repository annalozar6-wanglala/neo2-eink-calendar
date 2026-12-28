import cn2025 from './CN-2025.json';
import cn2026 from './CN-2026.json';
import cn2027 from './CN-2027.json';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validate a single holiday year payload.
 * Returns { valid: boolean, error?: string }.
 */
export function validateHolidayDataset(data) {
  if (!data || typeof data !== 'object') {
    return { valid: false, error: 'Dataset must be an object' };
  }
  if (!Number.isInteger(data.year) || data.year < 2000 || data.year > 2100) {
    return { valid: false, error: 'Invalid year (expected integer 2000-2100)' };
  }
  if (data.schemaVersion !== 1) {
    return { valid: false, error: 'Unsupported schemaVersion (expected 1)' };
  }
  if (typeof data.dataVersion !== 'string' || !data.dataVersion.trim()) {
    return { valid: false, error: 'Missing dataVersion string' };
  }
  if (!Array.isArray(data.holidays) || !Array.isArray(data.workdays)) {
    return { valid: false, error: 'holidays and workdays must be arrays' };
  }

  const checkList = (list, expectedType) => {
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i];
      if (!item || typeof item !== 'object') {
        return `Invalid item at index ${i}`;
      }
      if (typeof item.date !== 'string' || !DATE_RE.test(item.date)) {
        return `Invalid date format: ${String(item.date)}`;
      }
      const itemYear = Number(item.date.slice(0, 4));
      if (itemYear !== data.year) {
        return `Date ${item.date} does not belong to year ${data.year}`;
      }
      if (typeof item.name !== 'string' || !item.name.trim()) {
        return `Missing name for ${item.date}`;
      }
      if (item.type !== expectedType) {
        return `Invalid type ${String(item.type)} for ${item.date}`;
      }
    }
    return null;
  };

  const errH = checkList(data.holidays, 'rest');
  if (errH) return { valid: false, error: errH };
  const errW = checkList(data.workdays, 'work');
  if (errW) return { valid: false, error: errW };

  return { valid: true };
}

/**
 * Statically bundled official China State Council holiday datasets.
 * Zero runtime fetch required — fully offline & single-file safe.
 */
export const BUILTIN_HOLIDAY_DATASETS = [cn2025, cn2026, cn2027];
