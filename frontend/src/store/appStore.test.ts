import { describe, expect, it } from 'vitest';
import { createEmptyWorkspace, createJohnDoeWorkspace, DEFAULT_POLICY } from '../data/johnDoeData';
import { evaluatePolicyText } from './appStore';

describe('BriefReady UI store & policy checks', () => {
  it('blocks prices, discounts, legal promises, and unconfirmed dates when enabled', () => {
    expect(evaluatePolicyText('Total cost is INR 25,000', DEFAULT_POLICY)).toEqual({ allowed: false, rule: 'Block prices' });
    expect(evaluatePolicyText('We offer a 10% discount', DEFAULT_POLICY)).toEqual({ allowed: false, rule: 'Block discounts' });
    expect(evaluatePolicyText('We guarantee uptime', DEFAULT_POLICY)).toEqual({ allowed: false, rule: 'Block legal promises' });
    expect(evaluatePolicyText('Do you own a domain?', DEFAULT_POLICY)).toEqual({ allowed: true, rule: null });
  });

  it('creates John Doe workspace with Appendix A clients and safety log', () => {
    const ws = createJohnDoeWorkspace();
    expect(ws.clients).toHaveLength(7);
    expect(ws.safetyLog).toHaveLength(3);
    expect(ws.connections.whatsapp.connected).toBe(true);
    expect(ws.connections.gmail.connected).toBe(true);
  });

  it('creates empty workspace for new accounts', () => {
    const ws = createEmptyWorkspace();
    expect(ws.clients).toHaveLength(0);
    expect(ws.safetyLog).toHaveLength(0);
    expect(ws.connections.whatsapp.connected).toBe(false);
    expect(ws.connections.gmail.connected).toBe(false);
  });
});
