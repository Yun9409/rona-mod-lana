import React, { useEffect, useRef, useState } from 'react';

export function stripLeadingZerosNumericDraft(raw: string): string {
  return raw.replace(/^(-?)0+(\d)/, '$1$2');
}

export function normalizeNumericDraftInput(raw: string, allowNegative = true): string {
  let normalized = raw
    .replace(/[−–—－]/g, '-')
    .replace(/．/g, '.')
    .replace(/^\+/, '');
  if (allowNegative) {
    if (/^\d*\.?\d*-$/.test(normalized) && normalized !== '-') {
      normalized = `-${normalized.slice(0, -1)}`;
    } else if (/^-\d*\.?\d*-$/.test(normalized)) {
      normalized = normalized.slice(1, -1);
    }
  }
  return stripLeadingZerosNumericDraft(normalized);
}

interface NumericInputProps {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  roundMultiple?: number;
  allowMinusOne?: boolean;
  allowNegative?: boolean;
  allowFloat?: boolean;
  fallbackOnEmpty?: number;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
  /** true이면 타이핑 중 onChange를 호출하지 않고 blur/Enter/외부 commitRef 실행 시에만 유효 범위로 확정 */
  commitOnBlurOnly?: boolean;
  /** true이면 사용자가 입력칸을 모두 지웠을 때 기본값을 강제로 다시 채우지 않고 빈 칸(placeholder)을 유지 */
  allowEmptyDisplay?: boolean;
  /** 생성/저장 버튼 클릭 직전 아직 blur 되지 않은 입력값을 즉시 확정해 반환하기 위한 ref */
  commitRef?: React.MutableRefObject<(() => number) | null>;
}

export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onChange,
  min,
  max,
  roundMultiple,
  allowMinusOne = false,
  allowNegative = false,
  allowFloat = false,
  fallbackOnEmpty = 0,
  placeholder,
  className = '',
  ariaLabel,
  disabled = false,
  commitOnBlurOnly = false,
  allowEmptyDisplay = false,
  commitRef,
}) => {
  const canBeNegative = Boolean(allowNegative || allowMinusOne || (min !== undefined && min < 0));
  const [draft, setDraft] = useState<string>(() => String(value));
  const [focused, setFocused] = useState(false);

  const focusedRef = useRef(false);
  const draftRef = useRef(draft);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const emptyClearedRef = useRef(false);

  draftRef.current = draft;
  valueRef.current = value;
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!focused) {
      if (allowEmptyDisplay && emptyClearedRef.current && value === fallbackOnEmpty) {
        return;
      }
      emptyClearedRef.current = false;
      const nextStr = String(value);
      setDraft(nextStr);
      draftRef.current = nextStr;
    }
  }, [value, focused, allowEmptyDisplay, fallbackOnEmpty]);

  const clampValue = (n: number): number => {
    if (allowMinusOne && n === -1) return -1;
    let res = allowFloat ? n : Math.trunc(n);
    if (!allowFloat && roundMultiple && roundMultiple > 1) {
      res = Math.round(res / roundMultiple) * roundMultiple;
    }
    if (min !== undefined && res < min) res = min;
    if (max !== undefined && res > max) res = max;
    return res;
  };

  const clampRef = useRef(clampValue);
  clampRef.current = clampValue;

  const commitDraft = (): number => {
    const trimmed = draftRef.current.trim();
    if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
      const rawNext =
        allowMinusOne && fallbackOnEmpty === -1 ? -1 : clampRef.current(fallbackOnEmpty);
      const next = Object.is(rawNext, -0) ? 0 : rawNext;
      if (allowEmptyDisplay && trimmed === '') {
        emptyClearedRef.current = true;
        if (next !== valueRef.current) {
          onChangeRef.current(next);
        }
        setDraft('');
        draftRef.current = '';
        return next;
      }
      emptyClearedRef.current = false;
      if (next !== valueRef.current) {
        onChangeRef.current(next);
      }
      const nextStr = String(next);
      setDraft(nextStr);
      draftRef.current = nextStr;
      return next;
    }
    emptyClearedRef.current = false;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      const prev = valueRef.current;
      const prevStr = String(prev);
      setDraft(prevStr);
      draftRef.current = prevStr;
      return prev;
    }
    const rawClamped = clampRef.current(parsed);
    const clamped = Object.is(rawClamped, -0) ? 0 : rawClamped;
    if (clamped !== valueRef.current) {
      onChangeRef.current(clamped);
    }
    const clampedStr = String(clamped);
    setDraft(clampedStr);
    draftRef.current = clampedStr;
    return clamped;
  };

  if (commitRef) {
    commitRef.current = commitDraft;
  }

  useEffect(() => {
    return () => {
      if (commitRef) {
        commitRef.current = null;
      }
    };
  }, [commitRef]);

  useEffect(() => {
    return () => {
      if (!focusedRef.current) return;
      const trimmed = draftRef.current.trim();
      if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
        return;
      }
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed)) return;
      const rawClamped = clampRef.current(parsed);
      const clamped = Object.is(rawClamped, -0) ? 0 : rawClamped;
      if (clamped !== valueRef.current) {
        onChangeRef.current(clamped);
      }
    };
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = normalizeNumericDraftInput(e.target.value, canBeNegative);
    if (!canBeNegative && raw.includes('-')) {
      return;
    }
    const isValidDraft = canBeNegative
      ? raw === '' ||
        raw === '-' ||
        (allowFloat && (raw === '.' || raw === '-.' || /^-?\d*\.?\d*$/.test(raw))) ||
        /^-?\d+$/.test(raw)
      : raw === '' ||
        (allowFloat && (raw === '.' || /^\d*\.?\d*$/.test(raw))) ||
        /^\d+$/.test(raw);
    if (isValidDraft) {
      if (raw === '' && allowEmptyDisplay) {
        emptyClearedRef.current = true;
      } else if (raw !== '') {
        emptyClearedRef.current = false;
      }
      setDraft(raw);
      draftRef.current = raw;
      if (!commitOnBlurOnly && raw !== '' && raw !== '-' && raw !== '.' && raw !== '-.') {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) {
          const cleanParsed = Object.is(parsed, -0) ? 0 : parsed;
          if (allowMinusOne && cleanParsed === -1) {
            onChange(-1);
          } else if (
            (min === undefined || cleanParsed >= min) &&
            (max === undefined || cleanParsed <= max)
          ) {
            const normalized = allowFloat
              ? cleanParsed
              : roundMultiple && roundMultiple > 1
                ? Math.round(cleanParsed / roundMultiple) * roundMultiple
                : Math.trunc(cleanParsed);
            onChange(Object.is(normalized, -0) ? 0 : normalized);
          }
        }
      }
    }
  };

  const handleBlur = () => {
    setFocused(false);
    focusedRef.current = false;
    commitDraft();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      commitDraft();
      e.currentTarget.blur();
    }
  };

  return (
    <input
      type="text"
      inputMode={canBeNegative ? 'text' : allowFloat ? 'decimal' : 'numeric'}
      value={draft}
      disabled={disabled}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onFocus={() => {
        setFocused(true);
        focusedRef.current = true;
      }}
      onChange={handleChange}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      className={className}
    />
  );
};
