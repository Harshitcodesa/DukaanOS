import { useState } from 'react';
import { extractIndianMobileDigits } from '../lib/phone';

interface IndianPhoneInputProps {
  /** Local 10-digit value (or raw stored phone; +91 prefix is handled automatically) */
  value: string;
  /** Always emits sanitized local digits (up to 10 digits, never includes +91) */
  onChange: (digits: string) => void;
  error?: string;
  placeholder?: string;
  required?: boolean;
  compact?: boolean;
  disabled?: boolean;
  id?: string;
}

export default function IndianPhoneInput({
  value,
  onChange,
  error,
  placeholder = '9876543210',
  required = false,
  compact = false,
  disabled = false,
  id,
}: IndianPhoneInputProps) {
  const [focused, setFocused] = useState(false);
  const digits = extractIndianMobileDigits(value);

  const handleChange = (raw: string) => {
    onChange(extractIndianMobileDigits(raw));
  };

  return (
    <div className="w-full">
      <div
        className={`flex items-center rounded-lg border bg-white overflow-hidden transition-colors ${
          error
            ? 'border-rose-400 ring-2 ring-rose-500/10'
            : focused
            ? 'border-indigo-500 ring-2 ring-indigo-500/15'
            : 'border-slate-200'
        } ${disabled ? 'opacity-60 bg-slate-50' : ''}`}
      >
        <span
          aria-hidden="true"
          className={`select-none shrink-0 font-semibold tabular-nums text-slate-600 bg-slate-50 border-r border-slate-200 flex items-center ${
            compact ? 'px-2 py-1.5 text-xs' : 'px-3 py-2 text-sm'
          }`}
        >
          +91
        </span>
        <input
          id={id}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          maxLength={10}
          required={required}
          disabled={disabled}
          value={digits}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => handleChange(e.target.value)}
          onPaste={(e) => {
            e.preventDefault();
            const pasted = e.clipboardData.getData('text');
            handleChange(pasted);
          }}
          placeholder={placeholder}
          aria-label="10-digit Indian mobile number"
          className={`w-full bg-transparent focus:outline-none tabular-nums text-slate-900 placeholder:text-slate-400 ${
            compact ? 'px-2 py-1.5 text-xs' : 'px-3 py-2 text-sm'
          }`}
        />
      </div>
      {error && <p className="text-[11px] text-rose-600 mt-1 leading-snug">{error}</p>}
    </div>
  );
}
