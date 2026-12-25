// Input validation & normalization helpers for WHY NOT SHOP

export interface ValidationResult {
  valid: boolean
  normalized: string
  error?: string
}

// Valid Bangladesh mobile operator prefixes: 013, 014, 015, 016, 017, 018, 019
const BD_PHONE_REGEX = /^(?:\+?88)?(01[3-9][0-9]{8})$/
const ALL_SAME_DIGITS_REGEX = /^(\d)\1+$/
const TRIVIAL_SEQUENCES = new Set([
  '01234567',
  '12345678',
  '23456789',
  '98765432',
  '87654321',
  '76543210',
  '1234567890',
  '0123456789',
])

export function validateBangladeshPhone(
  raw: string,
  options?: { allowEmpty?: boolean; label?: string },
): ValidationResult {
  const label = options?.label ?? 'Phone number'
  const cleaned = raw.replace(/[\s\-()]/g, '').trim()

  if (!cleaned) {
    if (options?.allowEmpty) return { valid: true, normalized: '' }
    return {
      valid: false,
      normalized: '',
      error: `${label} is required (e.g. 01748129364).`,
    }
  }

  const match = cleaned.match(BD_PHONE_REGEX)
  if (!match) {
    return {
      valid: false,
      normalized: cleaned,
      error: `Enter a valid Bangladesh mobile number (11 digits starting with 013–019, e.g. 01748129364).`,
    }
  }

  const localNumber = match[1]
  const subscriberDigits = localNumber.slice(3) // last 8 digits
  if (
    ALL_SAME_DIGITS_REGEX.test(subscriberDigits) ||
    TRIVIAL_SEQUENCES.has(subscriberDigits)
  ) {
    return {
      valid: false,
      normalized: localNumber,
      error: `This ${label.toLowerCase()} looks invalid. Please enter a real active mobile number.`,
    }
  }

  return { valid: true, normalized: localNumber }
}

export function validateSenderAccount(
  methodCode: string,
  raw: string,
): ValidationResult {
  const code = methodCode.toLowerCase()
  const trimmed = raw.trim()

  if (!trimmed) {
    return {
      valid: false,
      normalized: '',
      error: 'Sender number / account ID is required.',
    }
  }

  if (code.includes('binance')) {
    const compact = trimmed.replace(/\s+/g, '')
    const isNumericPayId = /^\d{6,15}$/.test(compact) && !ALL_SAME_DIGITS_REGEX.test(compact)
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(compact)
    if (!isNumericPayId && !isEmail) {
      return {
        valid: false,
        normalized: compact,
        error: 'Enter a valid Binance Pay ID (6–15 digits) or Binance email address.',
      }
    }
    return { valid: true, normalized: compact }
  }

  return validateBangladeshPhone(trimmed, {
    allowEmpty: false,
    label: code.includes('nagad') ? 'Nagad sender number' : 'bKash sender number',
  })
}

export function validateTransactionRef(raw: string): ValidationResult {
  const cleaned = raw.trim().toUpperCase()
  if (!cleaned) {
    return {
      valid: false,
      normalized: '',
      error: 'Transaction ID / Reference is required.',
    }
  }
  if (!/^[A-Z0-9_-]{6,32}$/.test(cleaned)) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Transaction ID must be 6–32 characters (letters and numbers only, no spaces).',
    }
  }
  if (
    /^(.)\1+$/.test(cleaned) ||
    ['123456', '1234567', '12345678', '000000', 'ABCDEF', 'TEST123', 'QWERTY'].includes(
      cleaned,
    )
  ) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Enter a real Transaction ID from your payment confirmation SMS.',
    }
  }
  return { valid: true, normalized: cleaned }
}

export function validateGmailAddress(raw: string): ValidationResult {
  const cleaned = raw.trim().toLowerCase()
  if (!cleaned) {
    return { valid: false, normalized: '', error: 'Gmail address is required.' }
  }
  if (!/^[a-z0-9._%+-]+@(gmail|googlemail)\.com$/.test(cleaned)) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Please enter a valid Gmail address ending with @gmail.com.',
    }
  }
  return { valid: true, normalized: cleaned }
}

export function validateEmailAddress(raw: string): ValidationResult {
  const cleaned = raw.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleaned)) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Please enter a valid email address.',
    }
  }
  return { valid: true, normalized: cleaned }
}

export function validateDepositAmount(
  raw: string,
  minAmount: number,
  maxAmount = 100000,
): { valid: boolean; value: number; error?: string } {
  const value = Number(raw)
  if (!raw.trim() || Number.isNaN(value) || !Number.isFinite(value)) {
    return { valid: false, value: 0, error: 'Enter a valid deposit amount.' }
  }
  if (value < minAmount) {
    return {
      valid: false,
      value,
      error: `Minimum deposit amount is ${minAmount} BDT.`,
    }
  }
  if (value > maxAmount) {
    return {
      valid: false,
      value,
      error: `Maximum deposit amount is ${maxAmount} BDT.`,
    }
  }
  return { valid: true, value: Math.round(value * 100) / 100 }
}
