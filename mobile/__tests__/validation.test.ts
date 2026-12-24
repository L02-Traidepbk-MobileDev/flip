import { validateNickname, validatePhoneNumber } from '../src/screens/auth/PhoneField';

describe('validatePhoneNumber', () => {
  it('accepts 10 digits', () => {
    expect(validatePhoneNumber('0912345678')).toBe('');
  });

  it.each([
    ['', 'Vui lòng nhập số điện thoại.'],
    ['09123abc78', 'Số điện thoại chỉ được chứa chữ số.'],
    ['091234567', 'Số điện thoại phải gồm đúng 10 chữ số.'],
    ['09123456789', 'Số điện thoại phải gồm đúng 10 chữ số.'],
  ])('rejects %p', (value, message) => {
    expect(validatePhoneNumber(value)).toBe(message);
  });
});

describe('validateNickname', () => {
  it('accepts 2 to 30 characters', () => {
    expect(validateNickname('An')).toBe('');
    expect(validateNickname('x'.repeat(30))).toBe('');
  });

  it('rejects empty, too short and too long names', () => {
    expect(validateNickname('   ')).toBe('Vui lòng nhập biệt danh.');
    expect(validateNickname('A')).not.toBe('');
    expect(validateNickname('x'.repeat(31))).not.toBe('');
  });
});
