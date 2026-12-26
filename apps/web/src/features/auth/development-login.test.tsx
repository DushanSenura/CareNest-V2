import { ROLE_DETAILS, ROLES } from '@carenest/permissions';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DevelopmentLogin } from './development-login';

const api = vi.hoisted(() => ({ getData: vi.fn(), send: vi.fn(), signedIn: vi.fn() }));
vi.mock('@/lib/api', () => ({
  getData: api.getData,
  send: api.send,
  errorMessage: (error: Error) => error.message,
}));
vi.mock('./session', () => ({ useSignedIn: () => api.signedIn }));

const roles = ROLES.map((role) => ({ role, label: ROLE_DETAILS[role].label }));
const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DevelopmentLogin />
    </QueryClientProvider>,
  );

const select = () => screen.findByRole<HTMLInputElement>('combobox', { name: 'Select role' });
const go = () =>
  screen.getByRole<HTMLButtonElement>('button', { name: 'Continue as selected role' });

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('development login', () => {
  it('offers every role the API lists and continues only with a chosen one', async () => {
    api.getData.mockResolvedValue(roles);
    api.send.mockResolvedValue({ status: 'authenticated', user: { id: 'u' } });
    show();
    const input = await select();
    expect(go().disabled).toBe(true);

    fireEvent.click(input);
    expect(screen.getAllByRole('option')).toHaveLength(ROLES.length);
    fireEvent.change(input, { target: { value: 'nurs' } });
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(go().disabled).toBe(true);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input.value).toBe('Nurse');
    fireEvent.click(go());

    await waitFor(() => expect(api.signedIn).toHaveBeenCalledWith({ id: 'u' }));
    expect(api.send).toHaveBeenCalledWith('POST', '/auth/development-login', { role: 'NURSE' });
  });

  it('shows why a sign-in failed', async () => {
    api.getData.mockResolvedValue(roles);
    api.send.mockRejectedValue(new Error('No usable test account.'));
    show();
    fireEvent.click(await select());
    fireEvent.click(screen.getByRole('option', { name: 'Doctor' }));
    fireEvent.click(go());
    expect(await screen.findByText('No usable test account.')).toBeTruthy();
  });

  it('is absent when the API does not offer it', async () => {
    api.getData.mockRejectedValue(new Error('Not found'));
    show();
    await waitFor(() => expect(api.getData).toHaveBeenCalled());
    expect(screen.queryByText('Development login')).toBeNull();
  });
});
