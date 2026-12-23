import assert from 'node:assert/strict';
import test from 'node:test';
import { validateProfileInputs } from '../src/utils/profileValidation.ts';

test('required fields depend on the form and optional fields can be blank', () => {
  assert.match(validateProfileInputs({ fullName: '  ' }, 'fullName'), /Full name/);
  assert.match(validateProfileInputs({ contactName: 'Silva' }, 'company'), /Company/);
  assert.equal(validateProfileInputs({ fullName: 'K. Silva', company: '', phone: ' ' }, 'fullName'), undefined);
  assert.equal(validateProfileInputs({ company: 'ABC (Pvt) Ltd.', contactName: '' }, 'company'), undefined);
});

test('multilingual names, places, business details and multiline notes', () => {
  assert.equal(validateProfileInputs({
    fullName: 'ශ්‍රීනි පෙරේරා', contactName: 'அருள் குமார்',
    company: 'Green & Co. (Pvt) Ltd', farmName: "O’Neil's Farm 2",
    district: 'නුවරඑළිය', province: 'மத்திய மாகாணம்',
    address: '42/A, Lake Road, Colombo 03', farmSize: '2.5',
    phone: '+94 81 222 4410', email: 'orders+farm@shop.com.lk',
    registrationId: 'PV-10294', licence: 'BR/2024/KND-089',
    bio: 'Fresh produce 🌱\nකෘෂිකර්මය • விவசாயம்',
  }, 'fullName'), undefined);
});

test('local mobile, landline and international phone formats', () => {
  for (const phone of ['0771234567', '011-234-5678', '+94 77 123 4567', '+44 20 7946 0958']) {
    assert.equal(validateProfileInputs({ fullName: 'Sam', phone }, 'fullName'), undefined);
  }
});

const invalid = {
  fullName: ['John123', '!!!'], contactName: ['123'], farmName: ['***'], company: ['@@@'],
  phone: ['abc', '07712', '+94 077 123 4567', '07712345678'],
  email: ['sam@', 'a..b@mail.lk', 'a@-host.lk', 'sam @mail.lk'],
  farmSize: ['-1', '1.2.3', '5kg', '1e2'], address: ['###'],
  district: ['Kandy123'], province: ['Central!'], licence: ['!!!'],
  registrationId: ['PV@123'], bio: ['!!!', 'text\u0000'],
};
for (const [field, samples] of Object.entries(invalid)) {
  test('rejects malformed ' + field, () => {
    for (const value of samples) {
      assert.ok(validateProfileInputs({ fullName: 'Sam', [field]: value }, 'fullName'), value);
    }
  });
}
