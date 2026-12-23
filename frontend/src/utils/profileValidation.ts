// Include combining marks and joiners used in Sinhala and Tamil names.
const person = /^\p{L}[\p{L}\p{M}\u200C\u200D .,'’\-]*$/u;
const business = /^(?=.*\p{L})[\p{L}\p{M}\p{N}\u200C\u200D .,'’&()+/#\-]+$/u;
const place = /^\p{L}[\p{L}\p{M}\u200C\u200D .,'’()\-]*$/u;
const identifier = /^(?=.*[\p{L}\p{N}])[\p{L}\p{M}\p{N}\u200C\u200D ./()_\-]+$/u;
const address = /^(?=[\s\S]*[\p{L}\p{N}])[\p{L}\p{M}\p{N}\u200C\u200D .,'’&():+#/\r\n\-]+$/u;
const bio = /^(?=[\s\S]*[\p{L}\p{N}])[\p{L}\p{M}\p{N}\p{P}\p{S}\p{Zs}\u200C\u200D\r\n]+$/u;
const email = /^(?!\.)(?!.*\.\.)(?!.*\.@)[a-z0-9.!#$%&'*+/=?^_{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,63}$/i;

function validPhone(value: string) {
  if (!/^\+?\d+(?:[ -]\d+)*$/.test(value)) return false;
  const digits = value.replace(/[ -]/g, '');
  if (digits.startsWith('+94') || !digits.startsWith('+')) {
    return /^(?:0|\+?94)[1-9]\d{8}$/.test(digits);
  }
  return /^\+[1-9]\d{7,14}$/.test(digits);
}

const rules = {
  fullName: [person, 'Full name', 'Use letters, spaces, initials, apostrophes or hyphens.'],
  contactName: [person, 'Contact name', 'Use letters, spaces, initials, apostrophes or hyphens.'],
  farmName: [business, 'Farm name', 'Include a letter and use standard business punctuation.'],
  company: [business, 'Company name', 'Include a letter and use standard business punctuation.'],
  phone: [validPhone, 'Phone number', 'Use 077 123 4567 or a number with a country code, such as +94 77 123 4567.'],
  email: [email, 'Email', 'Enter an address such as name@example.lk.'],
  district: [place, 'District', 'Enter a district name without numbers or symbols.'],
  province: [place, 'Province', 'Enter a province name without numbers or symbols.'],
  address: [address, 'Address', 'Enter a street or village address, for example 42/A, Lake Road.'],
  registrationId: [identifier, 'Registration ID', 'Enter a registration number such as PV-10294.'],
  licence: [identifier, 'Licence', 'Enter a licence number such as BR-2024-KND-089.'],
  farmSize: [(value: string) => /^\d+(?:\.\d+)?$/.test(value) && Number.isFinite(Number(value)), 'Farm size', 'Enter acres as a number, for example 2.5.'],
  bio: [bio, 'Bio', 'Include some text and remove any unsupported control characters.'],
} as const;

type Field = keyof typeof rules;

export function validateProfileInputs(
  values: Partial<Record<Field, string>>,
  required: 'fullName' | 'company',
): string | undefined {
  if (!values[required]?.trim()) return rules[required][1] + ' is required.';
  for (const field of Object.keys(values) as Field[]) {
    const value = values[field]?.trim();
    if (!value) continue;
    const [rule, label, hint] = rules[field];
    const valid = typeof rule === 'function' ? rule(value) : rule.test(value);
    if (!valid) return label + ' — ' + hint;
  }
}
