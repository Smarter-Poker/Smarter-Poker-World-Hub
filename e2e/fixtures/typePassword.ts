import type { Locator } from '@playwright/test';

/**
 * Types a password without it reaching any report.
 *
 * locator.fill() names its step with the text it typed, and the HTML report
 * lists every step. evaluate() records no arguments.
 * Law: __tests__/no-test-report-carries-a-password.law.test.mjs.
 */
export async function typePassword(field: Locator, password: string) {
  await field.evaluate((element, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }, password);
}
