// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/core/http';
import { student } from './fixtures';

const auth = vi.hoisted(() => ({
  current: {
    status: 'anon', user: null as unknown, pending: [] as string[],
    login: vi.fn(), verifyTwoFactor: vi.fn(), changePassword: vi.fn(), logout: vi.fn(), retry: vi.fn(),
  },
}));
vi.mock('../../src/app/AuthContext', () => ({ useAuth: () => auth.current }));

import { ChangePasswordPage } from '../../src/pages/ChangePasswordPage';
import { LoginPage } from '../../src/pages/LoginPage';

beforeEach(() => {
  auth.current.login = vi.fn();
  auth.current.verifyTwoFactor = vi.fn();
  auth.current.changePassword = vi.fn();
  auth.current.user = null;
  window.history.replaceState(null, '', '/login');
});
afterEach(cleanup);

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('sign-in page', () => {
  it('keeps the button disabled until a login ID and password are typed', () => {
    render(<LoginPage />);
    const button = screen.getByRole('button', { name: 'Sign in' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    type('Login ID', 'asha.patil');
    expect(button.disabled).toBe(true);
    type('Password', 'secret-password');
    expect(button.disabled).toBe(false);
  });

  it('signs in with the typed values (login ID trimmed)', async () => {
    auth.current.login.mockResolvedValue({ challengeToken: null });
    render(<LoginPage />);
    type('Login ID', '  asha.patil ');
    type('Password', 'secret-password');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(auth.current.login).toHaveBeenCalledWith('asha.patil', 'secret-password'));
  });

  it('shows the server\'s message for a wrong password, and lets the person try again', async () => {
    auth.current.login.mockRejectedValue(new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid login ID or password.'));
    render(<LoginPage />);
    type('Login ID', 'asha.patil');
    type('Password', 'wrong-password');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Invalid login ID or password.');
    expect((screen.getByRole('button', { name: 'Sign in' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('says so plainly when the server cannot be reached', async () => {
    auth.current.login.mockRejectedValue(new ApiError(0, 'NETWORK', 'Cannot reach the server.'));
    render(<LoginPage />);
    type('Login ID', 'asha.patil');
    type('Password', 'secret-password');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Check your connection');
  });

  it('asks for the authenticator code when the account needs one, then verifies it', async () => {
    auth.current.login.mockResolvedValue({ challengeToken: 'challenge-1' });
    auth.current.verifyTwoFactor.mockResolvedValue(undefined);
    render(<LoginPage />);
    type('Login ID', 'iyer.hod');
    type('Password', 'secret-password');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByLabelText('Authenticator code');
    const verify = screen.getByRole('button', { name: 'Verify' }) as HTMLButtonElement;
    expect(verify.disabled).toBe(true);
    type('Authenticator code', '123456');
    fireEvent.click(verify);
    await waitFor(() => expect(auth.current.verifyTwoFactor).toHaveBeenCalledWith('challenge-1', '123456'));
  });
});

describe('forced password change page', () => {
  const fill = (current: string, next: string, again: string) => {
    type('Password you were given', current);
    type('New password', next);
    type('New password again', again);
  };
  const save = () => screen.getByRole('button', { name: 'Save new password' }) as HTMLButtonElement;

  it('explains each problem and enables saving only when everything is right', () => {
    auth.current.user = student;
    render(<ChangePasswordPage />);
    expect(save().disabled).toBe(true);
    fill('Temp-Password-1', 'short', '');
    expect(screen.getByRole('alert').textContent).toContain('at least 10');
    fill('Temp-Password-1', 'a-long-enough-password', 'something-else-entirely');
    expect(screen.getByRole('alert').textContent).toContain('do not match');
    fill('Temp-Password-1', 'Temp-Password-1', 'Temp-Password-1');
    expect(screen.getByRole('alert').textContent).toContain('different');
    fill('Temp-Password-1', 'a-long-enough-password', 'a-long-enough-password');
    expect(save().disabled).toBe(false);
  });

  it('sends the current and the new password', async () => {
    auth.current.user = student;
    auth.current.changePassword.mockResolvedValue(undefined);
    render(<ChangePasswordPage />);
    fill('Temp-Password-1', 'a-long-enough-password', 'a-long-enough-password');
    fireEvent.click(save());
    await waitFor(() => expect(auth.current.changePassword).toHaveBeenCalledWith('Temp-Password-1', 'a-long-enough-password'));
  });

  it('shows the server\'s refusal (for example a wrong current password)', async () => {
    auth.current.user = student;
    auth.current.changePassword.mockRejectedValue(new ApiError(401, 'INVALID_CREDENTIALS', 'The current password is not correct.'));
    render(<ChangePasswordPage />);
    fill('Wrong-Password-1', 'a-long-enough-password', 'a-long-enough-password');
    fireEvent.click(save());
    expect(await screen.findByText('The current password is not correct.')).toBeTruthy();
  });
});
