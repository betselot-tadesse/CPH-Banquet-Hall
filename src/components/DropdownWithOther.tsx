import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Check } from 'lucide-react';

interface DropdownWithOtherProps {
  label: string;
  value: string;
  onChange: (nextValue: string) => void;
  presetOptions: string[];
  storageKey: string;
  otherPlaceholder?: string;
  emptyOptionLabel?: string;
  labelClassName?: string;
}

const OTHER_SENTINEL = '__OTHER_CUSTOM__';

export const DROPDOWN_STORAGE_KEYS = {
  TABLE_CLOTH_COLORS: 'crystalplazabanquets_custom_tablecloth_colors',
  SEATING_STYLES: 'crystalplazabanquets_custom_seating_styles',
};

export const TABLE_CLOTH_COLOR_PRESETS = [
  'White',
  'Pink',
  'Gold',
  'Cream / Ivory',
  'Royal Blue',
  'Burgundy / Maroon',
  'Black',
  'Emerald Green',
  'Silver',
];

export const SEATING_STYLE_PRESETS = [
  'Round Table',
  'Banquet Setup',
  'Theater Style',
  'U-Shape',
  'Classroom',
  'Boardroom',
  'Cocktail / Standing',
];

function loadSavedCustomOptions(storageKey: string): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

function saveCustomOptions(storageKey: string, options: string[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(storageKey, JSON.stringify(options));
    }
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export const DropdownWithOther: React.FC<DropdownWithOtherProps> = ({
  label,
  value,
  onChange,
  presetOptions,
  storageKey,
  otherPlaceholder = 'Enter custom option...',
  emptyOptionLabel = 'Select option...',
  labelClassName = 'block text-xs font-bold text-[#192A24] mb-1',
}) => {
  const [customOptions, setCustomOptions] = useState<string[]>(() => loadSavedCustomOptions(storageKey));

  const allOptions = useMemo(() => {
    const seen = new Set<string>();
    const combined: string[] = [];
    for (const opt of [...presetOptions, ...customOptions]) {
      const trimmed = opt.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(trimmed);
      }
    }
    return combined;
  }, [presetOptions, customOptions]);

  const matchedOption = useMemo(() => {
    const clean = (value || '').trim().toLowerCase();
    if (!clean) return '';
    return allOptions.find(opt => opt.toLowerCase() === clean) || '';
  }, [value, allOptions]);

  const [isOtherMode, setIsOtherMode] = useState<boolean>(() => {
    const clean = (value || '').trim();
    return Boolean(clean && !allOptions.some(opt => opt.toLowerCase() === clean.toLowerCase()));
  });
  const [justAddedToast, setJustAddedToast] = useState(false);

  // Sync Other mode and saved options when an external edit modal populates a value
  useEffect(() => {
    setCustomOptions(loadSavedCustomOptions(storageKey));
  }, [storageKey]);

  useEffect(() => {
    const clean = (value || '').trim();
    if (!clean) {
      return;
    }
    const found = allOptions.some(opt => opt.toLowerCase() === clean.toLowerCase());
    setIsOtherMode(!found);
  }, [value, allOptions]);

  const selectValue = isOtherMode ? OTHER_SENTINEL : matchedOption;

  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const next = e.target.value;
    setJustAddedToast(false);
    if (next === OTHER_SENTINEL) {
      setIsOtherMode(true);
      if (matchedOption) {
        onChange('');
      }
      return;
    }
    setIsOtherMode(false);
    onChange(next);
  };

  const handleSaveToDropdown = () => {
    const trimmed = value.trim();
    if (!trimmed) return;
    const exists = allOptions.some(opt => opt.toLowerCase() === trimmed.toLowerCase());
    if (!exists) {
      const nextCustom = [...customOptions, trimmed];
      setCustomOptions(nextCustom);
      saveCustomOptions(storageKey, nextCustom);
    }
    onChange(trimmed);
    setIsOtherMode(false);
    setJustAddedToast(true);
    setTimeout(() => setJustAddedToast(false), 1800);
  };

  return (
    <div>
      <label className={labelClassName}>{label}</label>
      <select
        value={selectValue}
        onChange={handleSelectChange}
        aria-label={label}
        className="w-full min-h-[38px] bg-white border border-[#D5E5DE] rounded-xl px-3 py-2 text-xs font-bold text-[#192A24] focus:outline-none focus:border-[#236B50] cursor-pointer"
      >
        <option value="">{emptyOptionLabel}</option>
        {allOptions.map(opt => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
        <option value={OTHER_SENTINEL}>+ Other (Add custom text)</option>
      </select>

      {isOtherMode && (
        <div className="mt-2 flex items-center gap-1.5">
          <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={otherPlaceholder}
            aria-label={`Custom ${label}`}
            className="flex-1 min-w-0 min-h-[36px] bg-white border border-[#236B50] rounded-xl px-3 py-1.5 text-xs font-bold text-[#192A24] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleSaveToDropdown}
            disabled={!value.trim()}
            title="Save this custom text into the dropdown list"
            className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[#EBF3EF] hover:bg-[#DEEBE5] disabled:opacity-45 text-[#236B50] border border-[#C5E5D5] text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
          >
            {justAddedToast ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Added</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
};
