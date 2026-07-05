import { configureTrustProxy } from './trust-proxy';

describe('configureTrustProxy', () => {
  it('does nothing when hops is 0 (the default)', () => {
    const target = { set: jest.fn() };
    configureTrustProxy(target, 0);
    expect(target.set).not.toHaveBeenCalled();
  });

  it('does nothing for a negative value', () => {
    const target = { set: jest.fn() };
    configureTrustProxy(target, -1);
    expect(target.set).not.toHaveBeenCalled();
  });

  it('sets "trust proxy" to the exact configured hop count', () => {
    const target = { set: jest.fn() };
    configureTrustProxy(target, 1);
    expect(target.set).toHaveBeenCalledWith('trust proxy', 1);
  });

  it('supports more than one trusted hop', () => {
    const target = { set: jest.fn() };
    configureTrustProxy(target, 3);
    expect(target.set).toHaveBeenCalledWith('trust proxy', 3);
  });
});
